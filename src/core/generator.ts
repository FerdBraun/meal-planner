import type { HistoryEntry, Meal, Recipe, Settings, Slot, User } from './types';
import { SLOTS } from './types';
import { DESSERT_KCAL, ppScore, slotTarget, type RecipeNutrition } from './nutrition';
import { budgetTarget } from './prices';

export type Rng = () => number;

/** Детерминированный генератор случайных чисел — для воспроизводимых тестов. */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86_400_000);
}

export interface GenContext {
  startDate: string;
  days: number;
  recipes: Recipe[];
  users: User[];
  settings: Pick<Settings, 'batchDays' | 'repeatWindowDays' | 'enabledSlots' | 'sharedSlots' | 'maxTimeMin' | 'equipment'> & { ppMode?: boolean; budgetPerDay?: number | null };
  history: Pick<HistoryEntry, 'recipeId' | 'date'>[];
  rng?: Rng;
  /** КБЖУ рецептов на порцию — для ПП-режима и подбора под цель по калориям. */
  nutrition?: Map<string, RecipeNutrition>;
  /** Стоимость порции рецепта, ₽ — для бюджета. */
  costs?: Map<string, { perServing: number; missing: number }>;
}

/** Рецепт подходит этим людям: нет исключённых продуктов, хватает времени и техники. */
export function isAllowed(r: Recipe, eaters: User[], ctx: Pick<GenContext, 'settings'>): boolean {
  if (r.deletedAt) return false;
  const ids = new Set(r.items.map((i) => i.ingredientId));
  for (const u of eaters) for (const ex of u.excluded) if (ids.has(ex)) return false;
  const s = ctx.settings;
  if (s.maxTimeMin && r.timeMin && r.timeMin > s.maxTimeMin) return false;
  if (s.equipment.length && r.equipment.length && !r.equipment.every((e) => e === 'Без готовки' || s.equipment.includes(e))) {
    return false;
  }
  return true;
}

/**
 * Оценка кандидата: чем выше, тем лучше. Повторы штрафуются, а не запрещаются —
 * иначе при маленькой библиотеке генератору быстро становится нечего предложить.
 */
export function scoreRecipe(
  r: Recipe,
  eaters: User[],
  days: number[],
  slot: Slot,
  meals: Meal[],
  recipes: Map<string, Recipe>,
  ctx: GenContext,
): number {
  const rng = ctx.rng ?? Math.random;
  let score = rng() * 1.5;

  if (r.favorite) score += 1;
  if (eaters.some((u) => u.favoriteRecipes.includes(r.id))) score += 1.5;
  if (r.rating) score += (r.rating - 3) * 0.4;

  const ids = new Set(r.items.map((i) => i.ingredientId));
  for (const u of eaters) for (const d of u.dislikes) if (ids.has(d)) score -= 3;

  // Недавно готовили — штраф тем сильнее, чем ближе.
  const window = Math.max(1, ctx.settings.repeatWindowDays);
  const firstDay = Math.min(...days);
  const planDate = addDays(ctx.startDate, firstDay);
  for (const h of ctx.history) {
    if (h.recipeId !== r.id) continue;
    const ago = daysBetween(h.date, planDate);
    if (ago >= 0 && ago < window) score -= 4 + 6 * (1 - ago / window);
  }

  const daySet = new Set(days);
  const prevDays = new Set(days.map((d) => d - days.length));
  for (const m of meals) {
    if (!m.recipeId) continue;
    const other = recipes.get(m.recipeId);
    if (!other) continue;
    const overlaps = m.days.some((d) => daySet.has(d));
    const adjacent = m.days.some((d) => prevDays.has(d) || d === firstDay - 1);
    // То же блюдо уже есть в этом меню.
    if (other.id === r.id) score -= overlaps ? 12 : adjacent ? 8 : 5;
    // Один и тот же белок в обед и ужин одного дня, или подряд в одном приёме.
    if (r.protein && other.protein === r.protein && slot !== 'breakfast' && slot !== 'snack') {
      if (overlaps && m.slot !== slot && m.slot !== 'breakfast' && m.slot !== 'snack') score -= 2;
      if (adjacent && m.slot === slot) score -= 1.5;
    }
    if (r.side && other.side === r.side && (overlaps || adjacent)) score -= 1.2;
  }

  const n = ctx.nutrition?.get(r.id)?.perServing;
  if (n && n.kcal > 0) {
    if (slot === 'dessert') {
      if (n.kcal > DESSERT_KCAL + 40) score -= 5;
    } else {
      if (ctx.settings.ppMode) score += ppScore(n);
      // Порция должна быть близка к нужной доле дневной цели, иначе её придётся
      // сильно растягивать или урезать.
      const goals = eaters.map((u) => u.goals?.kcal).filter((g): g is number => !!g);
      if (goals.length) {
        const goal = goals.reduce((a, b) => a + b, 0) / goals.length;
        const target = slotTarget(slot, goal, ctx.settings.enabledSlots);
        score -= 3 * Math.abs(Math.log(n.kcal / target));
      }
    }
  }
  // Бюджет: дороже «положенного» на порцию — штраф, дешевле — небольшой плюс.
  const budget = ctx.settings.budgetPerDay;
  const cost = ctx.costs?.get(r.id)?.perServing;
  if (budget && cost && cost > 0) {
    const people = ctx.users.filter((u) => !u.deletedAt).length;
    const target = budgetTarget(slot, budget, ctx.settings.enabledSlots, people);
    const ratio = Math.log(cost / target);
    score -= 2.5 * Math.max(0, ratio);
    score += 0.4 * Math.min(1, Math.max(0, -ratio));
  }
  return score;
}

function pickRecipe(
  slot: Slot,
  eaters: User[],
  days: number[],
  meals: Meal[],
  ctx: GenContext,
  recipesById: Map<string, Recipe>,
  exclude: string[] = [],
): string | null {
  const candidates = ctx.recipes.filter((r) => r.category === slot && !exclude.includes(r.id) && isAllowed(r, eaters, ctx));
  if (!candidates.length) return null;
  let best: Recipe | null = null;
  let bestScore = -Infinity;
  for (const r of candidates) {
    const s = scoreRecipe(r, eaters, days, slot, meals, recipesById, ctx);
    if (s > bestScore) {
      bestScore = s;
      best = r;
    }
  }
  return best?.id ?? null;
}

function chunks(days: number, batch: number): number[][] {
  const res: number[][] = [];
  const size = Math.max(1, batch);
  for (let d = 0; d < days; d += size) {
    res.push(Array.from({ length: Math.min(size, days - d) }, (_, i) => d + i));
  }
  return res;
}

/**
 * Составляет меню на период. Закреплённые блюда из прежнего меню сохраняются как есть,
 * остальное подбирается заново.
 */
export function generateMeals(ctx: GenContext, existing: Meal[] = []): Meal[] {
  const recipesById = new Map(ctx.recipes.map((r) => [r.id, r]));
  const pinned = existing
    .filter((m) => m.pinned)
    .map((m) => ({ ...m, days: m.days.filter((d) => d < ctx.days) }))
    .filter((m) => m.days.length > 0);
  const meals: Meal[] = [...pinned];
  const users = [...ctx.users].filter((u) => !u.deletedAt).sort((a, b) => a.order - b.order);

  for (const slot of SLOTS) {
    if (!ctx.settings.enabledSlots[slot]) continue;
    // Сладкое не готовят впрок — каждый день своё.
    for (const days of chunks(ctx.days, slot === 'dessert' ? 1 : ctx.settings.batchDays)) {
      const eaters = users.filter((u) => (u.portions[slot] ?? 0) > 0);
      if (!eaters.length) continue;
      const groups = ctx.settings.sharedSlots[slot] ? [eaters] : eaters.map((u) => [u]);
      for (const group of groups) {
        // Дни, которые уже заняты закреплённым блюдом, пропускаем; остальные заполняем.
        const free = days.filter(
          (d) => !pinned.some((m) => m.slot === slot && m.days.includes(d) && group.some((u) => (m.portions[u.id] ?? 0) > 0)),
        );
        if (!free.length) continue;
        const portions: Record<string, number> = {};
        for (const u of group) portions[u.id] = u.portions[slot] ?? 0;
        meals.push({
          id: newId(),
          slot,
          days: free,
          portions,
          pinned: false,
          recipeId: pickRecipe(slot, group, free, meals, ctx, recipesById),
        });
      }
    }
  }
  return meals;
}

/** Подбирает другое блюдо для одного приёма пищи. */
export function replaceMeal(meal: Meal, allMeals: Meal[], ctx: GenContext): Meal {
  const recipesById = new Map(ctx.recipes.map((r) => [r.id, r]));
  const eaters = ctx.users.filter((u) => (meal.portions[u.id] ?? 0) > 0);
  const others = allMeals.filter((m) => m.id !== meal.id);
  const exclude = meal.recipeId ? [meal.recipeId] : [];
  const recipeId = pickRecipe(meal.slot, eaters, meal.days, others, ctx, recipesById, exclude) ?? meal.recipeId;
  return { ...meal, recipeId };
}
