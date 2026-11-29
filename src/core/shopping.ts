import type { NeedLine } from './calc';
import type {
  Category, Ingredient, LineOverride, ManualItem, PantryItem, ShoppingState, Unit,
} from './types';
import { ALL } from './types';
import { clean, compatible, formatQty, toBase, toBuy } from './units';

export interface DisplayLine {
  /** Ключ для отметок: owner|lineKey или manual:id. */
  key: string;
  kind: 'calc' | 'manual';
  ingredientId?: string;
  name: string;
  qty: number | null;
  /** Сколько насчитано по меню (до ручной правки и вычета запасов). */
  calcQty: number | null;
  unit: Unit;
  categoryId: string;
  checked: boolean;
  note?: string;
  edibleNote?: string;
  alternatives?: string[];
  chosen?: string;
  /** Меню изменилось после того, как строку отметили или поправили. */
  changedFrom?: number | null;
  pantryNote?: string;
  sources: { label: string; qty: number | null }[];
  manualId?: string;
}

export interface StaleLine {
  key: string;
  name: string;
  qty: number | null;
  unit: Unit;
  checked: boolean;
}

export interface BuiltList {
  groups: { category: Category; lines: DisplayLine[] }[];
  checkHome: DisplayLine[];
  atHome: { name: string; note?: string }[];
  stale: StaleLine[];
  total: number;
  remaining: number;
}

export const OTHER_CATEGORY = 'cat-other';

export function overrideKey(owner: string, lineKey: string): string {
  return `${owner}|${lineKey}`;
}

export function displayName(ing: Ingredient | undefined, chosen?: string): string {
  if (!ing) return 'Удалённый продукт';
  if (chosen) return chosen;
  if (ing.alternatives?.length) return `${ing.name} или ${ing.alternatives.join(', ')}`;
  return ing.name;
}

/**
 * Собирает список покупок для одного владельца: строки по меню, запасы дома,
 * ручные правки и позиции, а также строки, которые пропали после изменения меню.
 */
export function buildList(args: {
  owner: string;
  needs: NeedLine[];
  ingredients: Map<string, Ingredient>;
  categories: Category[];
  pantry: PantryItem[];
  state: ShoppingState | undefined;
}): BuiltList {
  const { owner, needs, ingredients, categories, state } = args;
  const overrides = state?.overrides ?? {};
  const pantry = new Map(args.pantry.filter((p) => !p.deletedAt).map((p) => [p.ingredientId, p]));
  const catIds = new Set(categories.map((c) => c.id));
  const fallbackCat = catIds.has(OTHER_CATEGORY) ? OTHER_CATEGORY : categories[categories.length - 1]?.id;

  const lines: DisplayLine[] = [];
  const checkHome: DisplayLine[] = [];
  const atHome: { name: string; note?: string }[] = [];
  const presentKeys = new Set<string>();

  const pushCalc = (need: NeedLine, fromPantryOnly = false) => {
    const ing = ingredients.get(need.ingredientId);
    const key = overrideKey(owner, need.key);
    presentKeys.add(key);
    const ov: LineOverride = overrides[key] ?? {};
    if (ov.removed) return;

    let qty = need.qty;
    let pantryNote: string | undefined;
    let bucket: 'list' | 'check' | 'home' = 'list';
    const p = pantry.get(need.ingredientId);
    if (p && p.status !== 'untracked') {
      if (p.amount != null && p.unit && qty != null && compatible(p.unit, need.unit)) {
        const have = toBase(p.amount, p.unit).qty ?? 0;
        const min = p.minAmount != null ? toBase(p.minAmount, p.unit).qty ?? 0 : 0;
        const available = Math.max(0, have - min);
        if (available >= qty) {
          bucket = 'home';
          pantryNote = `дома ${formatQty(have, need.unit)}`;
        } else if (available > 0) {
          pantryNote = `дома ${formatQty(have, need.unit)}, докупить`;
          qty = clean(qty - available);
        }
      } else if (p.status === 'have') bucket = 'home';
      else if (p.status === 'low') bucket = 'check';
    } else if (fromPantryOnly) {
      return;
    }

    // Строку отметили купленной — и из-за этого запас стал «Есть». Не прячем её,
    // пока человек в магазине: она остаётся на своём месте с галочкой.
    if (ov.checked && ov.pantryPrev) {
      bucket = ov.pantryPrev === 'low' ? 'check' : 'list';
      pantryNote = 'теперь дома есть';
    }
    const name = displayName(ing, ov.chosen);
    if (bucket === 'home') {
      atHome.push({ name, note: pantryNote });
      return;
    }
    const tracked = ov.checked || ov.qty != null;
    const changed = tracked && ov.lastQty !== undefined && ov.lastQty !== need.qty;
    const line: DisplayLine = {
      key,
      kind: 'calc',
      ingredientId: need.ingredientId,
      name,
      qty: ov.qty != null ? ov.qty : toBuy(qty, need.unit),
      calcQty: need.qty,
      unit: need.unit,
      categoryId: ov.categoryId && catIds.has(ov.categoryId) ? ov.categoryId : ing?.categoryId && catIds.has(ing.categoryId) ? ing.categoryId : fallbackCat,
      checked: !!ov.checked,
      note: ov.note,
      edibleNote: ing?.edibleNote,
      alternatives: ing?.alternatives,
      chosen: ov.chosen,
      changedFrom: changed ? ov.lastQty ?? null : undefined,
      pantryNote,
      sources: need.sources,
    };
    (bucket === 'check' ? checkHome : lines).push(line);
  };

  for (const need of needs) pushCalc(need);

  // В общий список попадают запасы со статусом «нужно купить» / «заканчивается»,
  // даже если они не нужны ни в одном рецепте (кофе, чай).
  if (owner === ALL) {
    const neededIds = new Set(needs.map((n) => n.ingredientId));
    for (const p of pantry.values()) {
      if (neededIds.has(p.ingredientId)) continue;
      const ov = overrides[overrideKey(owner, `${p.ingredientId}:pantry`)];
      const boughtNow = ov?.checked && ov.pantryPrev;
      if (p.status !== 'buy' && p.status !== 'low' && !boughtNow) continue;
      const ing = ingredients.get(p.ingredientId);
      if (!ing) continue;
      const unit = p.unit ?? ing.unit;
      let qty: number | null = null;
      if ((p.status === 'buy' || boughtNow) && p.minAmount != null && !boughtNow) {
        const have = p.amount != null ? toBase(p.amount, unit).qty ?? 0 : 0;
        const need = (toBase(p.minAmount, unit).qty ?? 0) - have;
        qty = need > 0 ? clean(need) : null;
      }
      pushCalc({
        key: `${p.ingredientId}:pantry`,
        ingredientId: p.ingredientId,
        qty,
        unit: toBase(qty, unit).unit,
        sources: [{ label: 'Запасы', qty }],
      });
    }
  }

  for (const m of state?.manual ?? []) {
    if (m.owner !== owner) continue;
    lines.push(manualLine(m, catIds.has(m.categoryId) ? m.categoryId : fallbackCat));
  }

  const stale: StaleLine[] = [];
  const dismissed = new Set(state?.dismissedStale ?? []);
  for (const [key, ov] of Object.entries(overrides)) {
    if (!key.startsWith(`${owner}|`) || presentKeys.has(key) || dismissed.has(key)) continue;
    if (ov.removed || !(ov.checked || ov.qty != null || ov.note)) continue;
    stale.push({
      key,
      name: ov.lastName ?? 'Продукт',
      qty: ov.qty ?? ov.lastQty ?? null,
      unit: ov.lastUnit ?? 'g',
      checked: !!ov.checked,
    });
  }

  const sorted = [...categories].filter((c) => !c.deletedAt).sort((a, b) => a.order - b.order);
  const groups = sorted
    .map((category) => ({
      category,
      lines: lines
        .filter((l) => l.categoryId === category.id)
        .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    }))
    .filter((g) => g.lines.length > 0);

  const all = [...lines, ...checkHome];
  return {
    groups,
    checkHome,
    atHome: atHome.sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    stale,
    total: all.length,
    remaining: all.filter((l) => !l.checked).length,
  };
}

function manualLine(m: ManualItem, categoryId: string): DisplayLine {
  return {
    key: `manual:${m.id}`,
    kind: 'manual',
    name: m.name,
    qty: m.qty,
    calcQty: m.qty,
    unit: m.unit,
    categoryId,
    checked: m.checked,
    note: m.note,
    sources: [],
    manualId: m.id,
  };
}

export function lineText(l: DisplayLine): string {
  const q = formatQty(l.qty, l.unit);
  const extra = [l.edibleNote && q ? l.edibleNote : '', l.note ? `(${l.note})` : ''].filter(Boolean).join(' ');
  return [l.name, q ? `— ${q}` : '', extra].filter(Boolean).join(' ');
}

/** Список обычным текстом — для Telegram или заметок. */
export function listToText(title: string, list: BuiltList, opts: { onlyRemaining?: boolean } = {}): string {
  const out: string[] = [title.toUpperCase(), ''];
  const keep = (l: DisplayLine) => !opts.onlyRemaining || !l.checked;
  for (const g of list.groups) {
    const ls = g.lines.filter(keep);
    if (!ls.length) continue;
    out.push(g.category.name);
    for (const l of ls) out.push(`${l.checked ? '☑' : '☐'} ${lineText(l)}`);
    out.push('');
  }
  const check = list.checkHome.filter(keep);
  if (check.length) {
    out.push('Проверить дома');
    for (const l of check) out.push(`☐ ${lineText(l)}`);
    out.push('');
  }
  if (list.atHome.length) {
    out.push(`Дома есть: ${list.atHome.map((a) => a.name).join(', ')}`);
  }
  return out.join('\n').trim() + '\n';
}
