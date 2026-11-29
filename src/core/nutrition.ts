// Калорийность и КБЖУ: продукта, порции блюда, дня; подгонка порций под дневную цель.
import { NUTRITION_TABLE } from './nutrition-data';
import type { Goals, Ingredient, Meal, NutritionInfo, Plan, Recipe, RecipeItem, Slot, Unit, User } from './types';

export interface Macros {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

export const ZERO: Macros = { kcal: 0, protein: 0, fat: 0, carbs: 0 };

interface Row extends NutritionInfo {
  tsp?: number;
  ml?: number;
  head?: number;
  bunch?: number;
  pack?: number;
  clove?: number;
}

const norm = (name: string) => name.trim().toLowerCase().replace(/ё/g, 'е');

const TABLE: Map<string, Row> = (() => {
  const map = new Map<string, Row>();
  for (const line of NUTRITION_TABLE.split('\n')) {
    const parts = line.split('|');
    if (parts.length < 5) continue;
    const [name, kcal, protein, fat, carbs, extra] = parts;
    const row: Row = { kcal: +kcal, protein: +protein, fat: +fat, carbs: +carbs };
    for (const kv of (extra ?? '').trim().split(/\s+/).filter(Boolean)) {
      const [k, v] = kv.split('=');
      if (k === 'pc') row.pieceG = +v;
      else (row as unknown as Record<string, number>)[k] = +v;
    }
    map.set(norm(name), row);
  }
  return map;
})();

export const tableSize = TABLE.size;

/** Данные о продукте: ручные значения из справочника важнее встроенной таблицы. */
export function nutritionRow(ingredientId: string, ing?: Ingredient): Row | undefined {
  const base = TABLE.get(ingredientId.replace(/^ing:/, '')) ?? (ing ? TABLE.get(norm(ing.name)) : undefined);
  if (ing?.nutrition) return { ...base, ...ing.nutrition, pieceG: ing.nutrition.pieceG ?? base?.pieceG };
  return base;
}

/** Сколько граммов в количестве продукта. null — перевести нельзя (нет веса штуки и т.п.). */
export function toGrams(qty: number, unit: Unit, row: Row): number | null {
  const density = row.ml ?? 1;
  const tsp = row.tsp ?? 5 * density;
  switch (unit) {
    case 'g': return qty;
    case 'kg': return qty * 1000;
    case 'ml': return qty * density;
    case 'l': return qty * 1000 * density;
    case 'tsp': return qty * tsp;
    case 'tbsp': return qty * tsp * 3;
    case 'pinch': return qty * 0.5;
    case 'clove': return qty * (row.clove ?? 5);
    case 'bunch': return qty * (row.bunch ?? 30);
    case 'head': return row.head ? qty * row.head : null;
    case 'pcs': return row.pieceG ? qty * row.pieceG : null;
    case 'pack': return row.pack ? qty * row.pack : null;
    case 'taste': return 0;
  }
}

export function add(a: Macros, b: Macros, k = 1): Macros {
  return { kcal: a.kcal + b.kcal * k, protein: a.protein + b.protein * k, fat: a.fat + b.fat * k, carbs: a.carbs + b.carbs * k };
}

export interface RecipeNutrition {
  /** На одну порцию. */
  perServing: Macros;
  /** Продукты, которые не удалось посчитать (нет данных или веса штуки). */
  missing: string[];
}

function itemMacros(item: RecipeItem, ing: Ingredient | undefined): Macros | null {
  if (item.qty == null || item.unit === 'taste') return ZERO;
  const row = nutritionRow(item.ingredientId, ing);
  if (!row) return null;
  const g = toGrams(item.qty, item.unit, row);
  if (g == null) return null;
  const k = g / 100;
  return { kcal: row.kcal * k, protein: row.protein * k, fat: row.fat * k, carbs: row.carbs * k };
}

export function recipeNutrition(r: Recipe, ingredients: Map<string, Ingredient>): RecipeNutrition {
  let total = ZERO;
  const missing: string[] = [];
  for (const item of r.items) {
    const ing = ingredients.get(item.ingredientId);
    const m = itemMacros(item, ing);
    if (m) total = add(total, m);
    else missing.push(ing?.name ?? item.ingredientId.replace(/^ing:/, ''));
  }
  const s = r.servings || 1;
  return { perServing: { kcal: total.kcal / s, protein: total.protein / s, fat: total.fat / s, carbs: total.carbs / s }, missing };
}

export function nutritionMap(recipes: Recipe[], ingredients: Map<string, Ingredient>): Map<string, RecipeNutrition> {
  return new Map(recipes.map((r) => [r.id, recipeNutrition(r, ingredients)]));
}

/**
 * Насколько блюдо «ПП»: от −2 до 2. Плюс за долю белка в калориях выше 18 %,
 * минус за долю жира выше 40 %. Генератор в ПП-режиме прибавляет это к оценке.
 */
export function ppScore(m: Macros): number {
  if (m.kcal <= 0) return 0;
  const p = (m.protein * 4) / m.kcal;
  const f = (m.fat * 9) / m.kcal;
  return Math.max(-2, Math.min(2, 6 * (p - 0.18) - 4 * (f - 0.4)));
}

/** Значок «ПП»: много белка при умеренном жире. */
export function isPP(m: Macros): boolean {
  return ppScore(m) >= 0.5;
}

/** Сумма КБЖУ человека по дням меню: [день][userId]. */
export function dayTotals(plan: Plan, nutrition: Map<string, RecipeNutrition>, users: User[]): Record<string, Macros>[] {
  const res: Record<string, Macros>[] = Array.from({ length: plan.days }, () => ({}));
  for (const m of plan.meals) {
    const n = m.recipeId ? nutrition.get(m.recipeId) : undefined;
    if (!n) continue;
    for (const d of m.days) {
      if (d >= plan.days) continue;
      for (const u of users) {
        const p = m.portions[u.id] ?? 0;
        if (p > 0) res[d][u.id] = add(res[d][u.id] ?? ZERO, n.perServing, p);
      }
    }
  }
  return res;
}

/** Доли дневных калорий по приёмам пищи (сладкое считается отдельно). */
const SHARE: Record<Exclude<Slot, 'dessert'>, number> = { breakfast: 25, lunch: 35, dinner: 30, snack: 10 };
export const DESSERT_KCAL = 120;

/** Сколько калорий ждём от одной порции в этом приёме пищи при данной цели. */
export function slotTarget(slot: Slot, goalKcal: number, enabled: Record<Slot, boolean>): number {
  if (slot === 'dessert') return DESSERT_KCAL;
  const rest = goalKcal - (enabled.dessert ? DESSERT_KCAL : 0);
  const keys = (Object.keys(SHARE) as (keyof typeof SHARE)[]).filter((s) => enabled[s] || s === slot);
  const sum = keys.reduce((a, s) => a + SHARE[s], 0);
  return (rest * SHARE[slot]) / sum;
}

export const PORTION_STEP = 0.1;
export const PORTION_MIN = 0.5;
export const PORTION_MAX = 2;

/**
 * Подгоняет порции под дневную цель каждого человека. Меняются только незакреплённые
 * блюда (кроме сладкого): их порции умножаются на общий для дня коэффициент, так что
 * пропорции между завтраком, обедом и ужином сохраняются.
 */
export function fitPortions(
  meals: Meal[],
  days: number,
  nutrition: Map<string, RecipeNutrition>,
  users: User[],
): Meal[] {
  const out = meals.map((m) => ({ ...m, portions: { ...m.portions } }));
  for (const u of users) {
    const goal = u.goals?.kcal;
    if (!goal) continue;
    const kcalOf = (m: Meal) => (m.recipeId ? nutrition.get(m.recipeId)?.perServing.kcal ?? 0 : 0);
    const adjustable = out.filter((m) => !m.pinned && m.slot !== 'dessert' && (m.portions[u.id] ?? 0) > 0 && kcalOf(m) > 0);
    const adjSet = new Set(adjustable.map((m) => m.id));
    const base = new Map(adjustable.map((m) => [m.id, (u.portions[m.slot] ?? 0) > 0 ? u.portions[m.slot] : m.portions[u.id]]));

    const factor: (number | null)[] = [];
    for (let d = 0; d < days; d++) {
      let fixed = 0;
      let adj = 0;
      for (const m of out) {
        if (!m.days.includes(d)) continue;
        const p = m.portions[u.id] ?? 0;
        if (p <= 0) continue;
        if (adjSet.has(m.id)) adj += kcalOf(m) * base.get(m.id)!;
        else fixed += kcalOf(m) * p;
      }
      factor.push(adj > 0 ? Math.max(0, goal - fixed) / adj : null);
    }

    for (const m of adjustable) {
      const fs = m.days.filter((d) => d < days).map((d) => factor[d]).filter((f): f is number => f != null);
      if (!fs.length) continue;
      const f = fs.reduce((a, b) => a + b, 0) / fs.length;
      const raw = base.get(m.id)! * f;
      const p = Math.round(raw / PORTION_STEP) * PORTION_STEP;
      m.portions[u.id] = +Math.min(PORTION_MAX, Math.max(PORTION_MIN, p)).toFixed(2);
    }
  }
  return out;
}

/** Цель по умолчанию: 1900 ккал, белок ~23 %, жиры ~31 %, углеводы ~45 %. */
export function defaultGoals(kcal = 1900): Goals {
  return {
    kcal,
    protein: Math.round((kcal * 0.23) / 4),
    fat: Math.round((kcal * 0.31) / 9),
    carbs: Math.round((kcal * 0.46) / 4),
  };
}

export function formatKcal(n: number): string {
  return `${Math.round(n).toLocaleString('ru-RU')} ккал`;
}

export function formatMacros(m: Macros): string {
  return `Б ${Math.round(m.protein)} · Ж ${Math.round(m.fat)} · У ${Math.round(m.carbs)}`;
}
