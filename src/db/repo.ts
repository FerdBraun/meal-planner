// Весь доступ к базе — только через этот модуль. Когда появится синхронизация,
// она подключается здесь: каждая запись уже несёт id, updatedAt и deletedAt.
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, generateMeals, newId, replaceMeal, type GenContext } from '../core/generator';
import type {
  Category, HistoryEntry, Ingredient, LineOverride, ManualItem, Meal, PantryItem, Plan, Recipe,
  Settings, ShoppingState, Unit, User,
} from '../core/types';
import { baseUnit } from '../core/units';
import { db, TABLES } from './db';
import {
  CATALOG, guessCategory, ingredientId, OWN_RECIPES, SEED_PANTRY, seedCategories, seedIngredients,
  type SeedRecipe,
} from './seed';

const SEED_VERSION = 4;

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
    enabledSlots: { breakfast: true, lunch: true, dinner: true, snack: false },
    sharedSlots: { breakfast: true, lunch: false, dinner: false, snack: false },
    maxTimeMin: null,
    equipment: [],
    lastBackupAt: null,
    seedVersion: 0,
  };
}

function defaultUsers(t: number): User[] {
  const base = {
    preferences: '', dislikes: [], excluded: [], allergens: '', favoriteRecipes: [],
    portions: { breakfast: 1, lunch: 1, dinner: 1, snack: 0 }, updatedAt: t,
  };
  const sweets = [
    { ingredientId: ingredientId('Kinder Молочный ломтик'), qtyPerDay: 1, unit: 'pcs' as Unit },
    { ingredientId: ingredientId('Milky Way 26 г'), qtyPerDay: 1, unit: 'pcs' as Unit },
  ];
  return [
    { ...base, id: newId(), name: 'Я', order: 1, personalItems: sweets },
    { ...base, id: newId(), name: 'Кисе', order: 2, personalItems: sweets },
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
  seeding ??= db.transaction('rw', db.tables, async () => {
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
      const recipes = [...OWN_RECIPES, ...webRecipes()]
        .filter((r) => r.title && !titles.has(r.title.toLowerCase()))
        .map((r) => recipeFromSeed(r, ingredients, created, t));
      await db.ingredients.bulkPut(created);
      await db.recipes.bulkPut(recipes);
      settings = { ...settings, seedVersion: SEED_VERSION, updatedAt: t };
    }
    await db.settings.put(settings);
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
  const [recipes, users, settings, history] = await Promise.all([
    db.recipes.toArray(), db.users.toArray(), db.settings.get('main'), db.history.toArray(),
  ]);
  return {
    startDate, days,
    recipes: live(recipes),
    users: live(users).sort((a, b) => a.order - b.order),
    settings: settings ?? defaultSettings(),
    history: live(history),
  };
}

/** Новое меню на период (или пересоставить текущее, сохранив закреплённые блюда). */
export async function generatePlan(days: number, startDate: string, keepFrom?: Plan | null): Promise<Plan> {
  const ctx = await genContext(days, startDate);
  const meals = generateMeals(ctx, keepFrom?.meals ?? []);
  const t = now();
  const plan: Plan = keepFrom
    ? { ...keepFrom, days, startDate, meals, savedAt: null, updatedAt: t }
    : { id: newId(), days, startDate, meals, createdAt: t, updatedAt: t, savedAt: null };
  await db.plans.put(plan);
  await updateSettings({ currentPlanId: plan.id, defaultDays: days });
  return plan;
}

export async function savePlan(plan: Plan) {
  await db.plans.put({ ...plan, updatedAt: now() });
}

export async function replacePlanMeal(plan: Plan, mealId: string) {
  const ctx = await genContext(plan.days, plan.startDate);
  const meal = plan.meals.find((m) => m.id === mealId);
  if (!meal) return;
  const next = replaceMeal(meal, plan.meals, ctx);
  await savePlan({ ...plan, meals: plan.meals.map((m) => (m.id === mealId ? next : m)) });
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
