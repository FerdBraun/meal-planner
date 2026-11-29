import type { Ingredient, Plan, Recipe, RecipeItem, Unit, User } from './types';
import { ALL } from './types';
import { baseUnit, clean, toBase } from './units';

/** Одна строка потребности: продукт + базовая единица. */
export interface NeedLine {
  /** ingredientId + базовая единица: «помидоры в граммах» и «помидоры в штуках» — разные строки. */
  key: string;
  ingredientId: string;
  qty: number | null;
  unit: Unit;
  /** Откуда взялось количество — для подсказки «из каких блюд». */
  sources: { label: string; qty: number | null }[];
}

export type Needs = Record<string, NeedLine[]>; // owner → строки

export function lineKey(ingredientId: string, unit: Unit): string {
  return `${ingredientId}:${baseUnit(unit)}`;
}

/**
 * Количество ингредиента под фактические порции:
 * базовое количество × фактические порции / базовые порции рецепта.
 */
export function scaleQty(item: RecipeItem, recipeServings: number, portions: number): number | null {
  if (item.qty == null || item.unit === 'taste') return null;
  const servings = recipeServings > 0 ? recipeServings : 1;
  return (item.qty * portions) / servings;
}

/** Накопитель строк одного списка: складывает одинаковые продукты в одной единице. */
class LineBag {
  private map = new Map<string, NeedLine>();

  add(ingredientId: string, qty: number | null, unit: Unit, label: string) {
    const b = toBase(qty, unit);
    const u = qty == null ? (unit === 'taste' ? 'taste' : b.unit) : b.unit;
    const key = lineKey(ingredientId, u);
    const cur = this.map.get(key);
    if (cur) {
      if (b.qty != null) cur.qty = clean((cur.qty ?? 0) + b.qty);
      cur.sources.push({ label, qty: b.qty });
    } else {
      this.map.set(key, {
        key,
        ingredientId,
        qty: b.qty == null ? null : clean(b.qty),
        unit: u,
        sources: [{ label, qty: b.qty }],
      });
    }
  }

  lines(): NeedLine[] {
    const all = [...this.map.values()];
    // «Соль по вкусу» не нужна отдельной строкой, если соль уже есть с количеством.
    const withQty = new Set(all.filter((l) => l.qty != null).map((l) => l.ingredientId));
    return all.filter((l) => !(l.qty == null && withQty.has(l.ingredientId)));
  }
}

/**
 * Считает, сколько каких продуктов нужно каждому человеку и всем вместе.
 * Каждый получает ингредиенты только за свои порции; общий список — сумма личных.
 */
export function computeNeeds(
  plan: Pick<Plan, 'meals' | 'days'>,
  recipes: Map<string, Recipe>,
  users: User[],
): Needs {
  const bags = new Map<string, LineBag>();
  for (const u of users) bags.set(u.id, new LineBag());
  const all = new LineBag();

  for (const meal of plan.meals) {
    if (!meal.recipeId) continue;
    const r = recipes.get(meal.recipeId);
    if (!r || r.deletedAt) continue;
    const days = meal.days.filter((d) => d >= 0 && d < plan.days).length;
    if (days === 0) continue;
    for (const u of users) {
      const perDay = meal.portions[u.id] ?? 0;
      if (perDay <= 0) continue;
      const portions = perDay * days;
      for (const item of r.items) {
        const qty = scaleQty(item, r.servings, portions);
        const label = `${r.title} × ${formatPortions(portions)}`;
        bags.get(u.id)!.add(item.ingredientId, qty, item.unit, label);
        all.add(item.ingredientId, qty, item.unit, `${r.title} (${u.name})`);
      }
    }
  }

  for (const u of users) {
    for (const p of u.personalItems) {
      const qty = p.qtyPerDay == null ? null : p.qtyPerDay * plan.days;
      bags.get(u.id)!.add(p.ingredientId, qty, p.unit, 'Личное');
      all.add(p.ingredientId, qty, p.unit, `Личное (${u.name})`);
    }
  }

  const res: Needs = { [ALL]: all.lines() };
  for (const u of users) res[u.id] = bags.get(u.id)!.lines();
  return res;
}

function formatPortions(n: number): string {
  return `${clean(n)} порц.`;
}

/** Таблица рецепта: на одну порцию и на заданное число порций. */
export function recipeTable(r: Recipe, portions: number, ingredients: Map<string, Ingredient>) {
  return r.items.map((item) => ({
    item,
    name: ingredients.get(item.ingredientId)?.name ?? '???',
    perPortion: scaleQty(item, r.servings, 1),
    total: scaleQty(item, r.servings, portions),
  }));
}
