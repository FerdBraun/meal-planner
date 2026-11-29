// Цены продуктов: формат файла prices.json, который собирает робот GitHub,
// разбор фасовки и расчёт стоимости списка покупок.
import { nutritionRow, toGrams } from './nutrition';
import type { Ingredient, Recipe, Slot, Unit } from './types';
import { toBase } from './units';

export type PriceBase = 'g' | 'ml' | 'pcs';

/** Товар в магазине. */
export interface Offer {
  id: string;
  title: string;
  /** Цена за товар (или за кг/л, если товар весовой — тогда size = 1000 г). */
  price: number;
  /** Цена без скидки, если есть скидка. */
  oldPrice?: number;
  /** Фасовка в базовой единице: 900 г, 1000 мл, 10 шт. null — неизвестна. */
  size: { qty: number; base: PriceBase } | null;
  url: string;
}

export interface StoreInfo {
  name: string;
  /** Для какого города/адреса цены. */
  region: string;
}

export interface PricesFile {
  updatedAt: string;
  stores: Record<string, StoreInfo>;
  /** ingredientId → магазин → варианты товаров (лучшие совпадения поиска). */
  items: Record<string, Record<string, Offer[]>>;
}

/** Своя цена продукта: «Чижик, 1 кг — 389 ₽». */
export interface OwnPrice {
  price: number;
  qty: number;
  base: PriceBase;
  store?: string;
}

/** Разбирает фасовку из названия или подписи: «900 г», «1,5 кг», «0,9 л», «10 шт». */
export function parseSize(text: string): { qty: number; base: PriceBase } | null {
  const t = text.replace(/­/g, '').replace(/ | |&nbsp;/g, ' ').toLowerCase();
  // Берём последнее совпадение: вес обычно в конце названия.
  const re = /(\d+(?:[.,]\d+)?)\s*(?:[x×х]\s*(\d+(?:[.,]\d+)?)\s*)?(кг|г|гр|л|мл|шт)(?![а-яё])/g;
  let m: RegExpExecArray | null;
  let last: RegExpExecArray | null = null;
  while ((m = re.exec(t))) last = m;
  if (!last) return null;
  let qty = parseFloat(last[1].replace(',', '.'));
  if (last[2]) qty *= parseFloat(last[2].replace(',', '.'));
  const unit = last[3];
  if (!(qty > 0)) return null;
  if (unit === 'кг') return { qty: qty * 1000, base: 'g' };
  if (unit === 'г' || unit === 'гр') return { qty, base: 'g' };
  if (unit === 'л') return { qty: qty * 1000, base: 'ml' };
  if (unit === 'мл') return { qty, base: 'ml' };
  return { qty, base: 'pcs' };
}

/** Цена за единицу базы (₽ за 1 г / 1 мл / 1 шт). */
export function unitPrice(p: { price: number; size: { qty: number; base: PriceBase } | null }): { perBase: number; base: PriceBase } | null {
  if (!p.size || !(p.price > 0)) return null;
  return { perBase: p.price / p.size.qty, base: p.size.base };
}

export function ownUnitPrice(p: OwnPrice): { perBase: number; base: PriceBase } | null {
  return p.price > 0 && p.qty > 0 ? { perBase: p.price / p.qty, base: p.base } : null;
}

/** Переводит количество продукта в базу цены: через граммы, плотность и вес штуки из таблицы КБЖУ. */
export function qtyInBase(qty: number, unit: Unit, base: PriceBase, ingredientId: string, ing?: Ingredient): number | null {
  const b = toBase(qty, unit);
  if (b.qty == null) return null;
  if (b.unit === base) return b.qty;
  const row = nutritionRow(ingredientId, ing);
  const grams = row ? toGrams(qty, unit, row) : b.unit === 'g' ? b.qty : null;
  if (grams == null) return null;
  const density = (row as { ml?: number } | undefined)?.ml ?? 1;
  if (base === 'g') return grams;
  if (base === 'ml') return grams / density;
  return row?.pieceG ? grams / row.pieceG : null;
}

export interface PriceChoice {
  perBase: number;
  base: PriceBase;
  /** Откуда цена: название магазина и товара — для подписи. */
  label: string;
  /** Подобрано автоматически (первый результат поиска), а не выбрано вручную. */
  guessed: boolean;
  url?: string;
}

/**
 * Какой ценой считать продукт: своя цена важнее всего, затем выбранный товар
 * в магазине, затем первый подходящий результат поиска.
 */
export function priceFor(
  ing: Ingredient | undefined,
  ingredientId: string,
  prices: PricesFile | null | undefined,
  store: string,
): PriceChoice | null {
  if (ing?.ownPrice) {
    const u = ownUnitPrice(ing.ownPrice);
    if (u) return { ...u, label: ing.ownPrice.store || 'своя цена', guessed: false };
  }
  const offers = prices?.items[ingredientId]?.[store] ?? [];
  const storeName = prices?.stores[store]?.name ?? store;
  const chosenId = ing?.offers?.[store];
  if (chosenId) {
    const o = offers.find((x) => x.id === chosenId);
    const u = o && unitPrice(o);
    if (o && u) return { ...u, label: `${storeName}: ${o.title}`, guessed: false, url: o.url };
  }
  const best = guessOffer(ing?.name ?? ingredientId.replace(/^ing:/, ''), offers);
  const u = best && unitPrice(best);
  if (best && u) return { ...u, label: `${storeName}: ${best.title}`, guessed: true, url: best.url };
  return null;
}

const READY = /(?:^|\s)(?:с|в|под)\s|соус|салат|гриль|запеч|жарен|копч|слабосол|малосол|ломтик|бульон|рублен|паштет|pate|маринов|готов|суп|котлет|пирог|сэндвич|ролл|паста с/i;

/**
 * Какой товар взять, если человек сам не выбрал: тот, в названии которого есть слова
 * продукта и нет признаков готового блюда («в соусе», «запечённый»); при равенстве — выше в поиске.
 */
export function guessOffer(name: string, offers: Offer[]): Offer | null {
  const stems = name.toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z\s]/g, ' ').split(/\s+/)
    .filter((w) => w.length >= 3).map((w) => w.slice(0, Math.max(3, Math.min(5, w.length - 2))));
  let best: Offer | null = null;
  let bestScore = -Infinity;
  offers.forEach((o, i) => {
    if (!unitPrice(o)) return;
    const t = o.title.toLowerCase().replace(/ё/g, 'е');
    let score = -i * 0.5;
    for (const st of stems) if (t.includes(st)) score += 2;
    if (READY.test(t) && !READY.test(name)) score -= 3;
    if (score > bestScore) {
      bestScore = score;
      best = o;
    }
  });
  return best;
}

/** Стоимость количества продукта; null — посчитать нельзя. */
export function costOf(qty: number | null, unit: Unit, ingredientId: string, ing: Ingredient | undefined, choice: PriceChoice | null): number | null {
  if (qty == null || !choice) return null;
  const q = qtyInBase(qty, unit, choice.base, ingredientId, ing);
  return q == null ? null : q * choice.perBase;
}

export function formatRub(n: number): string {
  return `${Math.round(n).toLocaleString('ru-RU')} ₽`;
}

/** Стоимость одной порции рецепта по выбранному магазину; продукты без цены пропускаются. */
export function recipeCost(
  r: Recipe,
  ingredients: Map<string, Ingredient>,
  prices: PricesFile | null | undefined,
  store: string,
): { perServing: number; missing: number } {
  let total = 0;
  let missing = 0;
  for (const item of r.items) {
    if (item.qty == null || item.unit === 'taste') continue;
    const ing = ingredients.get(item.ingredientId);
    const c = costOf(item.qty, item.unit, item.ingredientId, ing, priceFor(ing, item.ingredientId, prices, store));
    if (c == null) missing++;
    else total += c;
  }
  return { perServing: total / (r.servings || 1), missing };
}

export function costMap(recipes: Recipe[], ingredients: Map<string, Ingredient>, prices: PricesFile | null | undefined, store: string) {
  return new Map(recipes.map((r) => [r.id, recipeCost(r, ingredients, prices, store)]));
}

/** Доли дневного бюджета по приёмам пищи. */
const MONEY_SHARE: Record<Slot, number> = { breakfast: 20, lunch: 35, dinner: 35, snack: 10, dessert: 8 };

/** Сколько ₽ «положено» на одну порцию в этом приёме пищи при дневном бюджете на всех. */
export function budgetTarget(slot: Slot, budgetPerDay: number, enabled: Record<Slot, boolean>, people: number): number {
  const sum = (Object.keys(MONEY_SHARE) as Slot[]).filter((s) => enabled[s] || s === slot).reduce((a, s) => a + MONEY_SHARE[s], 0);
  return (budgetPerDay * MONEY_SHARE[slot]) / sum / Math.max(1, people);
}

/** Стоимость списка потребностей (строки меню): итог и сколько строк без цены. */
export function needsCost(
  lines: { ingredientId: string; qty: number | null; unit: Unit }[],
  ingredients: Map<string, Ingredient>,
  prices: PricesFile | null | undefined,
  store: string,
): { total: number; missing: string[] } {
  let total = 0;
  const missing: string[] = [];
  for (const l of lines) {
    if (l.qty == null) continue;
    const ing = ingredients.get(l.ingredientId);
    const c = costOf(l.qty, l.unit, l.ingredientId, ing, priceFor(ing, l.ingredientId, prices, store));
    if (c == null) missing.push(ing?.name ?? l.ingredientId);
    else total += c;
  }
  return { total, missing };
}

/** «676 ₽/кг», «89 ₽/шт». */
export function unitPriceLabel(u: { perBase: number; base: PriceBase }): string {
  if (u.base === 'pcs') return `${formatRub(u.perBase)}/шт`;
  return `${formatRub(u.perBase * 1000)}/${u.base === 'g' ? 'кг' : 'л'}`;
}

/** «900 г», «1 л», «10 шт». */
export function sizeLabel(size: Offer['size']): string {
  if (!size) return '';
  if (size.base === 'pcs') return `${size.qty} шт`;
  if (size.qty >= 1000) return `${String(size.qty / 1000).replace('.', ',')} ${size.base === 'g' ? 'кг' : 'л'}`;
  return `${size.qty} ${size.base === 'g' ? 'г' : 'мл'}`;
}
