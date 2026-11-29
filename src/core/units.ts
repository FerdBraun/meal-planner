import type { Unit } from './types';

/** Единицы, которые переводятся друг в друга: масса и объём. Остальные — сами по себе. */
const TO_BASE: Partial<Record<Unit, { base: Unit; factor: number }>> = {
  g: { base: 'g', factor: 1 },
  kg: { base: 'g', factor: 1000 },
  ml: { base: 'ml', factor: 1 },
  l: { base: 'ml', factor: 1000 },
  // Ложки: 1 ст. л. = 3 ч. л. — точное соотношение мер, не пересчёт в граммы.
  tsp: { base: 'tsp', factor: 1 },
  tbsp: { base: 'tsp', factor: 3 },
};

/** Единицы, которые в магазине покупают целиком: 4,75 луковицы → 5 шт. */
export const COUNTABLE: Unit[] = ['pcs', 'clove', 'head', 'bunch', 'pack'];

/** Количество для покупки: штучное округляем вверх, весовое оставляем как есть. */
export function toBuy(qty: number | null, unit: Unit): number | null {
  if (qty == null) return null;
  return COUNTABLE.includes(unit) ? Math.ceil(qty - 1e-9) : qty;
}

export function baseUnit(unit: Unit): Unit {
  return TO_BASE[unit]?.base ?? unit;
}

/** Приводит количество к базовой единице (кг → г, л → мл). Штуки, ложки и т.п. не трогает. */
export function toBase(qty: number | null, unit: Unit): { qty: number | null; unit: Unit } {
  const conv = TO_BASE[unit];
  if (!conv || qty == null) return { qty, unit: conv?.base ?? unit };
  return { qty: qty * conv.factor, unit: conv.base };
}

export function compatible(a: Unit, b: Unit): boolean {
  return baseUnit(a) === baseUnit(b);
}

/** Убирает хвосты плавающей точки (0.1 + 0.2), не огрубляя малые количества. */
export function clean(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export const UNIT_OPTIONS: { value: Unit; label: string }[] = [
  { value: 'g', label: 'г' },
  { value: 'kg', label: 'кг' },
  { value: 'ml', label: 'мл' },
  { value: 'l', label: 'л' },
  { value: 'pcs', label: 'шт.' },
  { value: 'tsp', label: 'ч. л.' },
  { value: 'tbsp', label: 'ст. л.' },
  { value: 'clove', label: 'зубчик' },
  { value: 'head', label: 'головка' },
  { value: 'bunch', label: 'пучок' },
  { value: 'pinch', label: 'щепотка' },
  { value: 'pack', label: 'упаковка' },
  { value: 'taste', label: 'по вкусу' },
];

const WORDS: Partial<Record<Unit, [string, string, string]>> = {
  clove: ['зубчик', 'зубчика', 'зубчиков'],
  head: ['головка', 'головки', 'головок'],
  bunch: ['пучок', 'пучка', 'пучков'],
  pinch: ['щепотка', 'щепотки', 'щепоток'],
  pack: ['упаковка', 'упаковки', 'упаковок'],
};

const SHORT: Partial<Record<Unit, string>> = {
  g: 'г', kg: 'кг', ml: 'мл', l: 'л', pcs: 'шт.', tsp: 'ч. л.', tbsp: 'ст. л.',
};

function plural(n: number, forms: [string, string, string]): string {
  if (!Number.isInteger(n)) return forms[1];
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
  return forms[2];
}

/** Число по-русски: запятая, пробел между разрядами, без лишних нулей. */
export function formatNumber(n: number): string {
  const digits = Math.abs(n) < 10 ? 2 : Math.abs(n) < 100 ? 1 : 0;
  const rounded = Number(n.toFixed(digits));
  const [int, frac] = String(rounded).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return frac ? `${grouped},${frac}` : grouped;
}

/**
 * Количество с единицей: «600 г», «1 260 г», «1,5 кг», «1 головка».
 * Граммы показываем килограммами только для круглых значений (1 500 → 1,5 кг),
 * чтобы не терять точность: 1 260 г остаются граммами.
 */
export function formatQty(qty: number | null, unit: Unit): string {
  if (unit === 'taste' || qty == null) return '';
  const { qty: q, unit: u } = toBase(qty, unit);
  const v = q as number;
  if ((u === 'g' || u === 'ml') && v >= 1000 && Math.round(v) % 100 === 0) {
    return `${formatNumber(v / 1000)} ${u === 'g' ? 'кг' : 'л'}`;
  }
  if (u === 'tsp' && v >= 3) {
    const tbsp = v / 3;
    return `${formatNumber(tbsp)} ст. л.`;
  }
  const words = WORDS[u];
  if (words) return `${formatNumber(v)} ${plural(v, words)}`;
  return `${formatNumber(v)} ${SHORT[u] ?? ''}`.trim();
}

/** Разбор единицы из текста рецепта. */
export function parseUnit(raw: string): Unit | null {
  const s = raw.trim().toLowerCase().replace(/\.$/, '');
  const map: [RegExp, Unit][] = [
    [/^(г|гр|грамм(а|ов)?)$/, 'g'],
    [/^(кг|килограмм(а|ов)?)$/, 'kg'],
    [/^(мл|миллилитр(а|ов)?)$/, 'ml'],
    [/^(л|литр(а|ов)?)$/, 'l'],
    [/^(шт|штук(а|и)?)$/, 'pcs'],
    [/^(ч\.?\s?л|чайн(ая|ые|ых) ложк(а|и|ек))$/, 'tsp'],
    [/^(ст\.?\s?л|столов(ая|ые|ых) ложк(а|и|ек))$/, 'tbsp'],
    [/^зубч(ик|ика|иков)$/, 'clove'],
    [/^голов(ка|ки|ок)$/, 'head'],
    [/^пуч(ок|ка|ков)$/, 'bunch'],
    [/^щеп(отка|отки|оток)$/, 'pinch'],
    [/^(уп|упаковк(а|и)|упаковок)$/, 'pack'],
    [/^по вкусу$/, 'taste'],
  ];
  for (const [re, u] of map) if (re.test(s)) return u;
  return null;
}
