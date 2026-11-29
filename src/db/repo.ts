// Весь доступ к базе — только через этот модуль. Когда появится синхронизация,
// она подключается здесь: каждая запись уже несёт id, updatedAt и deletedAt.
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, generateMeals, newId, replaceMeal, type GenContext } from '../core/generator';
import type {
  Category, HistoryEntry, Ingredient, LineOverride, ManualItem, Meal, PantryItem, Plan, Recipe,
  Settings, ShoppingState, Unit, User,
} from '../core/types';
import { baseUnit, clean, compatible, toBase } from '../core/units';
import { defaultGoals, fitPortions, nutritionMap } from '../core/nutrition';
import { costMap, type OwnPrice, type PricesFile } from '../core/prices';
import { db, TABLES } from './db';
import {
  CATALOG, DESSERT_RECIPES, guessCategory, ingredientId, OWN_RECIPES, SEED_PANTRY, seedCategories, seedIngredients,
  type SeedRecipe,
} from './seed';

const SEED_VERSION = 5;

/** Рецепты из интернета (собраны отдельно, лежат в seed-web*.json). */
function webRecipes(): SeedRecipe[] {
  const mods = import.meta.glob<{ default: SeedRecipe[] }>('./seed-web*.json', { eager: true });
  return Object.keys(mods)
    .sort()
    .flatMap((k) => (Array.isArray(mods[k].default) ? mods[k].default : []));
}

const now = () => Date.now();
const live = <T extends { deletedAt?: number | null }>(rows: T[]) => rows.filter((r) => !r.deletedAt);

export function today(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

// ---------- Стартовые данные ----------

function defaultSettings(): Settings {
  return {
    id: 'main',
    updatedAt: now(),
    currentPlanId: null,
    defaultDays: 3,
    batchDays: 3,
    repeatWindowDays: 14,
    enabledSlots: { breakfast: true, lunch: true, dinner: true, snack: false, dessert: true },
    sharedSlots: { breakfast: true, lunch: false, dinner: false, snack: false, dessert: false },
    maxTimeMin: null,
    ppMode: true,
    priceStore: 'vkusvill',
    budgetPerDay: null,
    equipment: [],
    lastBackupAt: null,
    seedVersion: 0,
  };
}

function defaultUsers(t: number): User[] {
  const base = {
    preferences: '', dislikes: [], excluded: [], allergens: '', favoriteRecipes: [],
    portions: { breakfast: 1, lunch: 1, dinner: 1, snack: 0, dessert: 1 }, updatedAt: t,
    personalItems: [], goals: defaultGoals(),
  };
  return [
    { ...base, id: newId(), name: 'Я', order: 1 },
    { ...base, id: newId(), name: 'Кисе', order: 2 },
  ];
}

function recipeFromSeed(s: SeedRecipe, ingredients: Map<string, Ingredient>, created: Ingredient[], t: number): Recipe {
  const items = s.items.map((it) => {
    const id = ingredientId(it.name);
    if (!ingredients.has(id)) {
      const ing: Ingredient = {
        id, name: it.name.trim(), categoryId: guessCategory(it.name), unit: baseUnit(it.unit), updatedAt: t,
      };
      ingredients.set(id, ing);
      created.push(ing);
    }
    return { ingredientId: id, qty: it.qty, unit: it.unit };
  });
  return {
    id: newId(),
    title: s.title,
    category: s.category,
    servings: s.servings || 1,
    items,
    steps: s.steps ?? [],
    timeMin: s.timeMin,
    equipment: s.equipment ?? [],
    tempC: s.tempC,
    cookTimeMin: s.cookTimeMin,
    notes: s.notes,
    tags: s.tags ?? [],
    favorite: false,
    protein: s.protein ?? null,
    side: s.side,
    sourceUrl: s.sourceUrl,
    lastCookedAt: null,
    updatedAt: t,
  };
}

let seeding: Promise<void> | null = null;

/** Заполняет пустую базу и добавляет новые стартовые рецепты, не трогая изменённые пользователем. */
export function ensureSeed(): Promise<void> {
  if (seeding) return seeding;
  seeding = db.transaction('rw', db.tables, async () => {
    const t = now();
    let settings = await db.settings.get('main');
    if (!settings) {
      settings = defaultSettings();
      await db.categories.bulkPut(seedCategories(t));
      await db.ingredients.bulkPut(seedIngredients(t));
      await db.users.bulkPut(defaultUsers(t));
      await db.pantry.bulkPut(
        SEED_PANTRY.map(([name, status]) => ({ id: newId(), ingredientId: ingredientId(name), status, updatedAt: t })),
      );
    }
    if ((settings.seedVersion ?? 0) < SEED_VERSION) {
      const ingredients = new Map((await db.ingredients.toArray()).map((i) => [i.id, i]));
      // Справочник мог пополниться — добавляем недостающие продукты.
      const missing = seedIngredients(t).filter((i) => !ingredients.has(i.id));
      for (const i of missing) ingredients.set(i.id, i);
      const titles = new Set((await db.recipes.toArray()).map((r) => r.title.toLowerCase()));
      const created: Ingredient[] = [...missing];
      const recipes = [...OWN_RECIPES, ...webRecipes(), ...DESSERT_RECIPES]
        .filter((r) => r.title && !titles.has(r.title.toLowerCase()))
        .map((r) => recipeFromSeed(r, ingredients, created, t));
      await db.ingredients.bulkPut(created);
      await db.recipes.bulkPut(recipes);
      if ((settings.seedVersion ?? 0) < 5) {
        // Калории и сладкое: включаем приём «Сладкое», ПП-режим и цель 1900 ккал.
        // Сладости из «личных продуктов» переезжают в меню, чтобы не считать их дважды.
        settings = {
          ...settings,
          ppMode: true,
          enabledSlots: { ...settings.enabledSlots, dessert: true },
          sharedSlots: { ...settings.sharedSlots, dessert: false },
        };
        // В хумусе была указана 1 порция на всю миску.
        const hummus = (await db.recipes.toArray()).find((r) => r.title === 'Хумус' && r.servings === 1);
        if (hummus) await db.recipes.put({ ...hummus, servings: 8, updatedAt: t });
        const sweetIds = new Set([ingredientId('Kinder Молочный ломтик'), ingredientId('Milky Way 26 г')]);
        const users = await db.users.toArray();
        await db.users.bulkPut(users.map((u) => ({
          ...u,
          portions: { ...u.portions, dessert: u.portions.dessert ?? 1 },
          goals: u.goals === undefined ? defaultGoals() : u.goals,
          personalItems: u.personalItems.filter((p) => !sweetIds.has(p.ingredientId)),
          updatedAt: t,
        })));
      }
      settings = { ...settings, seedVersion: SEED_VERSION, updatedAt: t };
    }
    await db.settings.put(settings);
  }).finally(() => {
    // Защищаемся только от одновременных вызовов: повторный запуск после завершения безопасен.
    seeding = null;
  });
  return seeding;
}

export const catalogSize = CATALOG.length;

// ---------- Хуки чтения ----------

export function useSettings() {
  return useLiveQuery(() => db.settings.get('main'));
}
export function useUsers() {
  return useLiveQuery(async () => live(await db.users.orderBy('order').toArray()));
}
export function useCategories() {
  return useLiveQuery(async () => live(await db.categories.orderBy('order').toArray()));
}
export function useIngredients() {
  return useLiveQuery(async () => {
    const rows = live(await db.ingredients.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    return { list: rows, map: new Map(rows.map((r) => [r.id, r])) };
  });
}
export function useRecipes() {
  return useLiveQuery(async () => live(await db.recipes.toArray()).sort((a, b) => a.title.localeCompare(b.title, 'ru')));
}
export function useRecipe(id: string | undefined) {
  return useLiveQuery(() => (id ? db.recipes.get(id) : undefined), [id]);
}
export function useCurrentPlan() {
  return useLiveQuery(async () => {
    const s = await db.settings.get('main');
    return s?.currentPlanId ? (await db.plans.get(s.currentPlanId)) ?? null : null;
  });
}
export function useShopping(planId: string | undefined) {
  return useLiveQuery(() => (planId ? db.shopping.get(planId) : undefined), [planId]);
}
export function usePantry() {
  return useLiveQuery(async () => live(await db.pantry.toArray()));
}
export function useHistory() {
  return useLiveQuery(async () => live(await db.history.orderBy('date').reverse().toArray()));
}

// ---------- Настройки и люди ----------

export async function updateSettings(patch: Partial<Settings>) {
  await db.settings.update('main', { ...patch, updatedAt: now() });
}

export async function saveUser(u: User) {
  await db.users.put({ ...u, updatedAt: now() });
}

// ---------- Продукты и категории ----------

export async function saveIngredient(i: Ingredient) {
  await db.ingredients.put({ ...i, updatedAt: now() });
}

/** Находит продукт по названию или создаёт новый с угаданной категорией. */
export async function findOrCreateIngredient(name: string, unit: Unit): Promise<Ingredient> {
  const clean = name.trim();
  const id = ingredientId(clean);
  const existing = await db.ingredients.get(id);
  if (existing && !existing.deletedAt) return existing;
  const lower = clean.toLowerCase();
  const byName = live(await db.ingredients.toArray()).find((i) => i.name.toLowerCase() === lower);
  if (byName) return byName;
  const ing: Ingredient = {
    id, name: clean, categoryId: guessCategory(clean), unit: unit === 'taste' ? 'taste' : baseUnit(unit), updatedAt: now(),
  };
  await db.ingredients.put(ing);
  return ing;
}

export async function deleteIngredient(id: string) {
  const used = live(await db.recipes.toArray()).filter((r) => r.items.some((i) => i.ingredientId === id));
  if (used.length) throw new Error(`Продукт используется в рецептах: ${used.map((r) => r.title).join(', ')}`);
  await db.ingredients.update(id, { deletedAt: now(), updatedAt: now() });
}

export async function saveCategory(c: Category) {
  await db.categories.put({ ...c, updatedAt: now() });
}

export async function deleteCategory(id: string) {
  const t = now();
  await db.transaction('rw', db.categories, db.ingredients, async () => {
    await db.ingredients.where('categoryId').equals(id).modify({ categoryId: 'cat-other', updatedAt: t });
    await db.categories.update(id, { deletedAt: t, updatedAt: t });
  });
}

// ---------- Рецепты ----------

export async function saveRecipe(r: Recipe) {
  await db.recipes.put({ ...r, updatedAt: now() });
  return r.id;
}

export async function deleteRecipe(id: string) {
  await db.recipes.update(id, { deletedAt: now(), updatedAt: now() });
}

export async function duplicateRecipe(r: Recipe): Promise<string> {
  const copy: Recipe = { ...r, id: newId(), title: `${r.title} (копия)`, favorite: false, lastCookedAt: null, updatedAt: now() };
  await db.recipes.put(copy);
  return copy.id;
}

export function emptyRecipe(category: Recipe['category'] = 'lunch'): Recipe {
  return {
    id: newId(), title: '', category, servings: 1, items: [], steps: [], equipment: [], tags: [], favorite: false,
    updatedAt: now(), lastCookedAt: null,
  };
}

// ---------- Меню ----------

async function genContext(days: number, startDate: string): Promise<GenContext> {
  const [recipes, users, settings, history, ingredients] = await Promise.all([
    db.recipes.toArray(), db.users.toArray(), db.settings.get('main'), db.history.toArray(), db.ingredients.toArray(),
  ]);
  const liveRecipes = live(recipes);
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const prices = (await db.meta.get('prices'))?.data;
  const s = settings ?? defaultSettings();
  return {
    startDate, days,
    recipes: liveRecipes,
    nutrition: nutritionMap(liveRecipes, ingMap),
    costs: s.budgetPerDay ? costMap(liveRecipes, ingMap, prices, s.priceStore ?? 'vkusvill') : undefined,
    users: live(users).sort((a, b) => a.order - b.order),
    settings: settings ?? defaultSettings(),
    history: live(history),
  };
}

/** Новое меню на период (или пересоставить текущее, сохранив закреплённые блюда). */
export async function generatePlan(days: number, startDate: string, keepFrom?: Plan | null): Promise<Plan> {
  // Цены проверяем только при составлении меню; если сети нет — считаем по прошлым.
  await refreshPrices(4000).catch(() => null);
  const ctx = await genContext(days, startDate);
  const meals = fitPortions(generateMeals(ctx, keepFrom?.meals ?? []), days, ctx.nutrition!, ctx.users);
  const t = now();
  const plan: Plan = keepFrom
    ? { ...keepFrom, days, startDate, meals, savedAt: null, updatedAt: t }
    : { id: newId(), days, startDate, meals, createdAt: t, updatedAt: t, savedAt: null };
  await db.plans.put(plan);
  await updateSettings({ currentPlanId: plan.id, defaultDays: days });
  return plan;
}

// ---------- Цены ----------

export function usePrices() {
  return useLiveQuery(async () => (await db.meta.get('prices')) ?? null);
}

/**
 * Загружает свежий prices.json (его собирает scripts/prices/fetch-prices.ts).
 * Возвращает дату цен или null, если файл недоступен.
 */
export async function refreshPrices(timeoutMs = 10_000): Promise<string | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}prices.json`, { cache: 'no-cache', signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) return null;
  const data = (await res.json()) as PricesFile;
  if (!data?.items || !data.updatedAt) return null;
  const prev = await db.meta.get('prices');
  if (!prev || prev.data.updatedAt !== data.updatedAt) await db.meta.put({ id: 'prices', data, fetchedAt: now() });
  return data.updatedAt;
}

/** Запомнить выбранный товар магазина для продукта (null — снова подбирать автоматически). */
export async function setOffer(ingredientId: string, store: string, offerId: string | null) {
  const ing = await db.ingredients.get(ingredientId);
  if (!ing) return;
  const offers = { ...(ing.offers ?? {}) };
  if (offerId) offers[store] = offerId;
  else delete offers[store];
  await saveIngredient({ ...ing, offers });
}

export async function setOwnPrice(ingredientId: string, ownPrice: OwnPrice | undefined) {
  const ing = await db.ingredients.get(ingredientId);
  if (!ing) return;
  await saveIngredient({ ...ing, ownPrice });
}

export async function savePlan(plan: Plan) {
  await db.plans.put({ ...plan, updatedAt: now() });
}

export async function replacePlanMeal(plan: Plan, mealId: string) {
  const ctx = await genContext(plan.days, plan.startDate);
  const meal = plan.meals.find((m) => m.id === mealId);
  if (!meal) return;
  const next = replaceMeal(meal, plan.meals, ctx);
  const meals = plan.meals.map((m) => (m.id === mealId ? next : m));
  await savePlan({ ...plan, meals: fitPortions(meals, plan.days, ctx.nutrition!, ctx.users) });
}

/** Подогнать порции текущего меню под дневные цели (закреплённые блюда не трогаются). */
export async function fitPlanPortions(plan: Plan) {
  const ctx = await genContext(plan.days, plan.startDate);
  await savePlan({ ...plan, meals: fitPortions(plan.meals, plan.days, ctx.nutrition!, ctx.users) });
}

export async function updateMeal(plan: Plan, meal: Meal) {
  await savePlan({ ...plan, meals: plan.meals.map((m) => (m.id === meal.id ? meal : m)) });
}

export async function addMeal(plan: Plan, meal: Meal) {
  await savePlan({ ...plan, meals: [...plan.meals, meal] });
}

export async function removeMeal(plan: Plan, mealId: string) {
  await savePlan({ ...plan, meals: plan.meals.filter((m) => m.id !== mealId) });
}

/** Отделяет один день от блюда, приготовленного на несколько дней, — чтобы заменить только его. */
export async function splitMealDay(plan: Plan, mealId: string, day: number): Promise<string | null> {
  const meal = plan.meals.find((m) => m.id === mealId);
  if (!meal || meal.days.length < 2) return mealId;
  const single: Meal = { ...meal, id: newId(), days: [day], pinned: false };
  const rest: Meal = { ...meal, days: meal.days.filter((d) => d !== day) };
  await savePlan({ ...plan, meals: [...plan.meals.map((m) => (m.id === mealId ? rest : m)), single] });
  return single.id;
}

/** «Сохранить меню»: записывает блюда в историю — генератор будет учитывать их дальше. */
export async function commitPlanToHistory(plan: Plan) {
  const t = now();
  await db.transaction('rw', db.history, db.plans, db.recipes, async () => {
    await db.history.where('planId').equals(plan.id).delete();
    const entries: HistoryEntry[] = [];
    for (const m of plan.meals) {
      if (!m.recipeId) continue;
      for (const d of m.days) {
        if (d >= plan.days) continue;
        entries.push({ id: newId(), recipeId: m.recipeId, date: addDays(plan.startDate, d), planId: plan.id, updatedAt: t });
      }
    }
    await db.history.bulkPut(entries);
    const last = new Map<string, number>();
    for (const e of entries) {
      const ts = new Date(`${e.date}T12:00:00`).getTime();
      last.set(e.recipeId, Math.max(last.get(e.recipeId) ?? 0, ts));
    }
    for (const [id, ts] of last) {
      const r = await db.recipes.get(id);
      if (r && (r.lastCookedAt ?? 0) < ts) await db.recipes.update(id, { lastCookedAt: ts, updatedAt: t });
    }
    await db.plans.update(plan.id, { savedAt: t, updatedAt: t });
  });
}

export async function clearHistory() {
  await db.history.clear();
}

// ---------- Покупки ----------

async function getState(planId: string): Promise<ShoppingState> {
  return (await db.shopping.get(planId)) ?? { id: planId, updatedAt: now(), overrides: {}, manual: [], dismissedStale: [] };
}

export async function patchLine(planId: string, key: string, patch: LineOverride) {
  await db.transaction('rw', db.shopping, async () => {
    const s = await getState(planId);
    const prev = s.overrides[key] ?? {};
    s.overrides = { ...s.overrides, [key]: { ...prev, ...patch } };
    s.dismissedStale = s.dismissedStale.filter((k) => k !== key);
    await db.shopping.put({ ...s, updatedAt: now() });
  });
}

/**
 * Отметить строку купленной (или снять отметку). Если продукт есть в запасах со статусом
 * «Мало» или «Купить», он сам становится «Есть», а известный остаток увеличивается
 * на купленное. Снятие галочки возвращает запас как было.
 */
export async function toggleBought(
  planId: string,
  line: { key: string; ingredientId?: string; name: string; qty: number | null; calcQty: number | null; unit: Unit },
  checked: boolean,
) {
  await db.transaction('rw', db.shopping, db.pantry, db.ingredients, async () => {
    const s = await getState(planId);
    const prev = s.overrides[line.key] ?? {};
    const next: LineOverride = { ...prev, checked, lastQty: line.calcQty, lastName: line.name, lastUnit: line.unit };
    const p = line.ingredientId
      ? live(await db.pantry.where('ingredientId').equals(line.ingredientId).toArray())[0]
      : undefined;
    if (p && p.status !== 'untracked') {
      const t = now();
      if (checked) {
        let amount = p.amount;
        let added: number | undefined;
        if (p.amount != null && p.unit && line.qty != null && compatible(p.unit, line.unit)) {
          // Остаток храним в единице запаса; купленное переводим в неё же.
          const boughtBase = toBase(line.qty, line.unit).qty ?? 0;
          const factor = (toBase(1, p.unit).qty ?? 1);
          added = clean(boughtBase / factor);
          amount = clean(p.amount + added);
        }
        if (p.status === 'low' || p.status === 'buy' || added) {
          next.pantryPrev = p.status;
          next.pantryAdded = added;
          await db.pantry.put({ ...p, status: 'have', amount, updatedAt: t });
        }
      } else if (prev.pantryPrev && !prev.pantryCreated) {
        const amount = p.amount != null && prev.pantryAdded ? clean(Math.max(0, p.amount - prev.pantryAdded)) : p.amount;
        await db.pantry.put({ ...p, status: prev.pantryPrev, amount, updatedAt: t });
        next.pantryPrev = undefined;
        next.pantryAdded = undefined;
      }
    }
    // Долгоиграющее (специи, чай/кофе, «по вкусу») после покупки само попадает в запасы.
    // Мясо, овощи, молочное и крупы под меню — нет, иначе в следующий раз они
    // посчитались бы «дома есть», хотя их уже съели.
    if (!p && line.ingredientId) {
      if (checked) {
        const ing = await db.ingredients.get(line.ingredientId);
        if (ing && isStaple(ing.categoryId, line.qty)) {
          const id = newId();
          await db.pantry.put({ id, ingredientId: line.ingredientId, status: 'have', updatedAt: now() });
          next.pantryPrev = 'untracked';
          next.pantryCreated = id;
        }
      }
    } else if (!checked && prev.pantryCreated) {
      await db.pantry.delete(prev.pantryCreated);
      next.pantryPrev = undefined;
      next.pantryCreated = undefined;
    }
    s.overrides = { ...s.overrides, [line.key]: next };
    s.dismissedStale = s.dismissedStale.filter((k) => k !== line.key);
    await db.shopping.put({ ...s, updatedAt: now() });
  });
}

/** Продукты, которые покупают впрок: после покупки их можно считать «дома есть». */
export function isStaple(categoryId: string, qty: number | null): boolean {
  return categoryId === 'cat-spices' || categoryId === 'cat-drinks' || qty == null;
}

/** «Это всегда есть дома»: продукт уходит из списков покупок в «Дома есть». */
export async function markAlwaysHome(ingredientId: string) {
  const existing = live(await db.pantry.where('ingredientId').equals(ingredientId).toArray())[0];
  if (existing) await db.pantry.put({ ...existing, status: 'have', updatedAt: now() });
  else await db.pantry.put({ id: newId(), ingredientId, status: 'have', updatedAt: now() });
}

export async function dismissStale(planId: string, key: string) {
  await db.transaction('rw', db.shopping, async () => {
    const s = await getState(planId);
    const { [key]: _drop, ...rest } = s.overrides;
    void _drop;
    s.overrides = rest;
    await db.shopping.put({ ...s, updatedAt: now() });
  });
}

/** Строку, пропавшую после изменения меню, оставить как ручную позицию. */
export async function keepStaleAsManual(planId: string, key: string, item: Omit<ManualItem, 'id'>) {
  await db.transaction('rw', db.shopping, async () => {
    const s = await getState(planId);
    const { [key]: _drop, ...rest } = s.overrides;
    void _drop;
    s.overrides = rest;
    s.manual = [...s.manual, { ...item, id: newId() }];
    await db.shopping.put({ ...s, updatedAt: now() });
  });
}

export async function upsertManual(planId: string, item: ManualItem) {
  await db.transaction('rw', db.shopping, async () => {
    const s = await getState(planId);
    const exists = s.manual.some((m) => m.id === item.id);
    s.manual = exists ? s.manual.map((m) => (m.id === item.id ? item : m)) : [...s.manual, item];
    await db.shopping.put({ ...s, updatedAt: now() });
  });
}

export async function removeManual(planId: string, id: string) {
  await db.transaction('rw', db.shopping, async () => {
    const s = await getState(planId);
    s.manual = s.manual.filter((m) => m.id !== id);
    await db.shopping.put({ ...s, updatedAt: now() });
  });
}

export async function resetChecks(planId: string, owner: string) {
  await db.transaction('rw', db.shopping, async () => {
    const s = await getState(planId);
    const overrides: Record<string, LineOverride> = {};
    for (const [k, v] of Object.entries(s.overrides)) overrides[k] = k.startsWith(`${owner}|`) ? { ...v, checked: false } : v;
    s.overrides = overrides;
    s.manual = s.manual.map((m) => (m.owner === owner ? { ...m, checked: false } : m));
    await db.shopping.put({ ...s, updatedAt: now() });
  });
}

// ---------- Запасы ----------

export async function savePantry(p: PantryItem) {
  await db.pantry.put({ ...p, updatedAt: now() });
}

export async function deletePantry(id: string) {
  await db.pantry.update(id, { deletedAt: now(), updatedAt: now() });
}

// ---------- Резервная копия ----------

export interface Backup {
  app: 'meal-planner';
  version: 1;
  exportedAt: string;
  data: Record<string, unknown[]>;
}

export async function exportAll(): Promise<Backup> {
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t] = await db.table(t).toArray();
  await updateSettings({ lastBackupAt: now() });
  return { app: 'meal-planner', version: 1, exportedAt: new Date().toISOString(), data };
}

/** Восстановление из файла. Всё в одной транзакции: при ошибке база остаётся как была. */
export async function importAll(json: unknown) {
  const b = json as Backup;
  if (!b || b.app !== 'meal-planner' || typeof b.data !== 'object') throw new Error('Это не резервная копия приложения');
  for (const t of TABLES) if (!Array.isArray(b.data[t])) throw new Error(`В файле нет раздела «${t}»`);
  await db.transaction('rw', db.tables, async () => {
    for (const t of TABLES) {
      await db.table(t).clear();
      await db.table(t).bulkPut(b.data[t]);
    }
  });
}

export async function requestPersistence(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
