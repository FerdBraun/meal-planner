import { describe, expect, it } from 'vitest';
import { computeNeeds, scaleQty } from './calc';
import { generateMeals, replaceMeal, seededRng, type GenContext } from './generator';
import { parseItemLine, parseRecipeText } from './parse';
import { buildList, listToText, overrideKey } from './shopping';
import type { Category, Ingredient, Meal, PantryItem, Plan, Recipe, ShoppingState, User } from './types';
import { ALL } from './types';
import { formatQty, toBase } from './units';

const now = 0;
const cat = (id: string, name: string, order: number): Category => ({ id, name, order, updatedAt: now });
const categories = [cat('meat', 'Мясо и рыба', 1), cat('dairy', 'Молочные', 2), cat('veg', 'Овощи', 3), cat('grocery', 'Бакалея', 4), cat('cat-other', 'Другое', 9)];

const ing = (id: string, name: string, categoryId: string, unit: Ingredient['unit'] = 'g', extra: Partial<Ingredient> = {}): Ingredient => ({
  id, name, categoryId, unit, updatedAt: now, ...extra,
});
const ingredients = new Map(
  [
    ing('chia', 'Семена чиа', 'grocery'),
    ing('planto', 'Planto банан', 'dairy', 'ml'),
    ing('yogurt', 'Греческий йогурт 2%', 'dairy'),
    ing('banana', 'Бананы', 'veg', 'g', { edibleNote: 'без кожуры' }),
    ing('blueberry', 'Голубика', 'veg', 'g', { alternatives: ['любая ягода', 'яблоко'] }),
    ing('chicken', 'Куриное филе', 'meat'),
    ing('potato', 'Картофель', 'veg'),
    ing('oil', 'Оливковое масло', 'grocery'),
    ing('cucumber', 'Огурцы', 'veg'),
    ing('tomato', 'Помидоры', 'veg'),
    ing('cherry', 'Помидоры черри', 'veg'),
    ing('salmon', 'Лосось', 'meat'),
    ing('turkey', 'Филе индейки', 'meat'),
    ing('coffee', 'Кофе', 'grocery', 'taste'),
    ing('salt', 'Соль', 'grocery', 'taste'),
    ing('lemon', 'Лимон', 'veg', 'pcs'),
  ].map((i) => [i.id, i]),
);

const recipe = (id: string, title: string, category: Recipe['category'], items: Recipe['items'], extra: Partial<Recipe> = {}): Recipe => ({
  id, title, category, servings: 1, items, steps: ['Приготовить'], equipment: [], tags: [], favorite: false, updatedAt: now, ...extra,
});

// Пример 1 из ТЗ: завтрак, 1 порция.
const chiaBreakfast = recipe('r-chia', 'Чиа-пудинг', 'breakfast', [
  { ingredientId: 'chia', qty: 20, unit: 'g' },
  { ingredientId: 'planto', qty: 150, unit: 'ml' },
  { ingredientId: 'yogurt', qty: 160, unit: 'g' },
  { ingredientId: 'banana', qty: 100, unit: 'g' },
  { ingredientId: 'blueberry', qty: 50, unit: 'g' },
]);
// Пример 2: обед, 1 порция.
const chickenLunch = recipe('r-chicken', 'Курица с картофелем', 'lunch', [
  { ingredientId: 'chicken', qty: 200, unit: 'g' },
  { ingredientId: 'potato', qty: 350, unit: 'g' },
  { ingredientId: 'oil', qty: 8, unit: 'g' },
  { ingredientId: 'yogurt', qty: 100, unit: 'g' },
  { ingredientId: 'cucumber', qty: 100, unit: 'g' },
  { ingredientId: 'tomato', qty: 70, unit: 'g' },
], { protein: 'chicken', side: 'картофель' });
// Ужин на 2 порции с картофелем — для проверки суммирования.
const salmonDinner = recipe('r-salmon', 'Лосось с картофелем', 'dinner', [
  { ingredientId: 'salmon', qty: 0.34, unit: 'kg' },
  { ingredientId: 'potato', qty: 400, unit: 'g' },
  { ingredientId: 'cherry', qty: 200, unit: 'g' },
  { ingredientId: 'lemon', qty: 1, unit: 'pcs' },
  { ingredientId: 'salt', qty: null, unit: 'taste' },
], { servings: 2, protein: 'fish', side: 'картофель' });
const turkeyDinner = recipe('r-turkey', 'Индейка с овощами', 'dinner', [
  { ingredientId: 'turkey', qty: 250, unit: 'g' },
  { ingredientId: 'tomato', qty: 150, unit: 'g' },
], { protein: 'turkey' });

const recipes = new Map([chiaBreakfast, chickenLunch, salmonDinner, turkeyDinner].map((r) => [r.id, r]));

const user = (id: string, name: string, order: number, extra: Partial<User> = {}): User => ({
  id, name, order, preferences: '', dislikes: [], excluded: [], allergens: '', favoriteRecipes: [],
  portions: { breakfast: 1, lunch: 1, dinner: 1, snack: 0, dessert: 0 }, personalItems: [], updatedAt: now, ...extra,
});
const me = user('me', 'Я', 1);
const kise = user('kise', 'Кисе', 2);
const users = [me, kise];

const meal = (slot: Meal['slot'], recipeId: string, days: number[], portions: Record<string, number>): Meal => ({
  id: `${slot}-${recipeId}-${days.join('')}`, slot, recipeId, days, portions, pinned: false,
});
const plan = (meals: Meal[], days = 3): Pick<Plan, 'meals' | 'days'> => ({ meals, days });
const qtyOf = (lines: { ingredientId: string; qty: number | null }[], id: string) => lines.find((l) => l.ingredientId === id)?.qty;

describe('units', () => {
  it('kg → g, l → ml, pieces untouched', () => {
    expect(toBase(1.5, 'kg')).toEqual({ qty: 1500, unit: 'g' });
    expect(toBase(0.9, 'l')).toEqual({ qty: 900, unit: 'ml' });
    expect(toBase(2, 'pcs')).toEqual({ qty: 2, unit: 'pcs' });
  });
  it('formats like the sample lists', () => {
    expect(formatQty(1260, 'g')).toBe('1 260 г');
    expect(formatQty(1500, 'g')).toBe('1,5 кг');
    expect(formatQty(900, 'ml')).toBe('900 мл');
    expect(formatQty(1, 'head')).toBe('1 головка');
    expect(formatQty(3, 'pcs')).toBe('3 шт.');
    expect(formatQty(6, 'g')).toBe('6 г');
    expect(formatQty(null, 'taste')).toBe('');
    expect(formatQty(2, 'tsp')).toBe('2 ч. л.');
    expect(formatQty(4, 'tbsp')).toBe('4 ст. л.');
  });
  it('ложки складываются: 3 ч. л. + 3 ст. л. = 4 ст. л.', () => {
    const r = recipe('sp', 'Ложки', 'dinner', [
      { ingredientId: 'oil', qty: 1, unit: 'tsp' },
      { ingredientId: 'oil', qty: 1, unit: 'tbsp' },
    ]);
    const n = computeNeeds(plan([meal('dinner', 'sp', [0, 1, 2], { me: 1 })]), new Map([[r.id, r]]), users);
    expect(n.me).toHaveLength(1);
    expect(formatQty(n.me[0].qty, n.me[0].unit)).toBe('4 ст. л.');
  });
  it('штучное в списке покупок округляется вверх, расчёт остаётся точным', () => {
    const needs = computeNeeds(plan([meal('dinner', 'r-salmon', [0, 1, 2], { me: 1 })]), recipes, users);
    const list = buildList({ owner: 'me', needs: needs.me, ingredients, categories, pantry: [], state: undefined });
    const lemon = list.groups.flatMap((g) => g.lines).find((l) => l.ingredientId === 'lemon')!;
    expect(lemon.calcQty).toBe(1.5);
    expect(lemon.qty).toBe(2);
  });
});

describe('scaling', () => {
  it('base × actual / base servings', () => {
    expect(scaleQty({ ingredientId: 'x', qty: 340, unit: 'g' }, 2, 3)).toBe(510);
    expect(scaleQty({ ingredientId: 'x', qty: null, unit: 'taste' }, 2, 3)).toBeNull();
  });
});

describe('Тест 1: завтрак на двоих три дня', () => {
  const needs = computeNeeds(plan([meal('breakfast', 'r-chia', [0, 1, 2], { me: 1, kise: 1 })]), recipes, users);
  it('6 порций в общем списке', () => {
    expect(qtyOf(needs[ALL], 'chia')).toBe(120);
    expect(qtyOf(needs[ALL], 'planto')).toBe(900);
    expect(qtyOf(needs[ALL], 'yogurt')).toBe(960);
    expect(qtyOf(needs[ALL], 'banana')).toBe(600);
    expect(qtyOf(needs[ALL], 'blueberry')).toBe(300);
  });
  it('по 3 порции каждому', () => {
    expect(qtyOf(needs.me, 'chia')).toBe(60);
    expect(qtyOf(needs.kise, 'chia')).toBe(60);
  });
});

describe('Тест 2: обед для одного', () => {
  const needs = computeNeeds(plan([meal('lunch', 'r-chicken', [0, 1, 2], { me: 1 })]), recipes, users);
  it('3 порции у меня', () => {
    expect(qtyOf(needs.me, 'chicken')).toBe(600);
    expect(qtyOf(needs.me, 'potato')).toBe(1050);
    expect(qtyOf(needs.me, 'oil')).toBe(24);
    expect(qtyOf(needs.me, 'tomato')).toBe(210);
  });
  it('у Кисе пусто', () => {
    expect(needs.kise).toEqual([]);
  });
});

describe('Тест 3: картофель в обеде и ужине суммируется', () => {
  const needs = computeNeeds(
    plan([meal('lunch', 'r-chicken', [0, 1, 2], { me: 1 }), meal('dinner', 'r-salmon', [0, 1, 2], { me: 1 })]),
    recipes,
    users,
  );
  it('одна строка картофеля', () => {
    expect(needs.me.filter((l) => l.ingredientId === 'potato')).toHaveLength(1);
    expect(qtyOf(needs.me, 'potato')).toBe(1050 + 600);
  });
  it('кг в рецепте приводится к граммам: лосось 510 г', () => {
    expect(qtyOf(needs.me, 'salmon')).toBe(510);
  });
  it('помидоры и черри — разные строки', () => {
    expect(qtyOf(needs.me, 'tomato')).toBe(210);
    expect(qtyOf(needs.me, 'cherry')).toBe(300);
  });
  it('штуки не превращаются в граммы', () => {
    const lemon = needs.me.find((l) => l.ingredientId === 'lemon')!;
    expect(lemon.unit).toBe('pcs');
    expect(lemon.qty).toBe(1.5);
  });
  it('соль по вкусу — строка без количества', () => {
    const salt = needs.me.find((l) => l.ingredientId === 'salt')!;
    expect(salt.qty).toBeNull();
  });
});

describe('Тест 4: разные порции у разных людей', () => {
  // Мне 1 порция в день (600 г за 3 дня), Кисе 1,5 порции (900 г).
  const needs = computeNeeds(plan([meal('lunch', 'r-chicken', [0, 1, 2], { me: 1, kise: 1.5 })]), recipes, users);
  it('600 / 900 / 1500', () => {
    expect(qtyOf(needs.me, 'chicken')).toBe(600);
    expect(qtyOf(needs.kise, 'chicken')).toBe(900);
    expect(qtyOf(needs[ALL], 'chicken')).toBe(1500);
  });
  it('в общем списке 1,5 кг', () => {
    const list = buildList({ owner: ALL, needs: needs[ALL], ingredients, categories, pantry: [], state: undefined });
    const text = listToText('Всем', list);
    expect(text).toContain('☐ Куриное филе — 1,5 кг');
  });
});

describe('Тест 5: домашние запасы', () => {
  const withSalt = computeNeeds(plan([meal('dinner', 'r-salmon', [0], { me: 2 })], 1), recipes, users);
  const pantry: PantryItem[] = [
    { id: 'p1', ingredientId: 'salt', status: 'have', updatedAt: now },
    { id: 'p2', ingredientId: 'coffee', status: 'have', updatedAt: now },
    { id: 'p3', ingredientId: 'oil', status: 'low', updatedAt: now },
  ];
  it('соль и кофе не в покупках, а в «дома есть»', () => {
    const list = buildList({ owner: ALL, needs: withSalt[ALL], ingredients, categories, pantry, state: undefined });
    const names = list.groups.flatMap((g) => g.lines.map((l) => l.name));
    expect(names).not.toContain('Соль');
    expect(names).not.toContain('Кофе');
    expect(list.atHome.map((a) => a.name)).toContain('Соль');
  });
  it('«заканчивается» — в блоке «Проверить дома»', () => {
    const list = buildList({ owner: ALL, needs: withSalt[ALL], ingredients, categories, pantry, state: undefined });
    expect(list.checkHome.map((l) => l.name)).toContain('Оливковое масло');
  });
  it('«нужно купить» добавляется в общий список, даже если нет в рецептах', () => {
    const p: PantryItem[] = [{ id: 'p4', ingredientId: 'coffee', status: 'buy', updatedAt: now }];
    const list = buildList({ owner: ALL, needs: [], ingredients, categories, pantry: p, state: undefined });
    expect(list.groups.flatMap((g) => g.lines.map((l) => l.name))).toContain('Кофе');
  });
  it('остаток дома вычитается из нужного', () => {
    const needs = computeNeeds(plan([meal('lunch', 'r-chicken', [0, 1, 2], { me: 1 })]), recipes, users);
    const p: PantryItem[] = [{ id: 'p5', ingredientId: 'potato', status: 'have', amount: 1, unit: 'kg', updatedAt: now }];
    const list = buildList({ owner: 'me', needs: needs.me, ingredients, categories, pantry: p, state: undefined });
    const potato = list.groups.flatMap((g) => g.lines).find((l) => l.ingredientId === 'potato')!;
    expect(potato.qty).toBe(50);
  });
});

describe('Тест 6: замена ужина', () => {
  const before = plan([meal('dinner', 'r-salmon', [0, 1, 2], { me: 1 })]);
  const after = plan([meal('dinner', 'r-turkey', [0, 1, 2], { me: 1 })]);
  const needsBefore = computeNeeds(before, recipes, users);
  const needsAfter = computeNeeds(after, recipes, users);
  it('старые продукты уходят, новые приходят', () => {
    expect(qtyOf(needsAfter.me, 'salmon')).toBeUndefined();
    expect(qtyOf(needsAfter.me, 'turkey')).toBe(750);
    expect(qtyOf(needsBefore.me, 'salmon')).toBe(510);
  });
  it('купленное и ручное не теряется молча', () => {
    const salmonKey = overrideKey('me', 'salmon:g');
    const state: ShoppingState = {
      id: 'plan', updatedAt: now, dismissedStale: [],
      overrides: { [salmonKey]: { checked: true, lastQty: 510, lastName: 'Лосось', lastUnit: 'g' } },
      manual: [{ id: 'm1', owner: 'me', name: 'Хлеб', qty: 1, unit: 'pcs', categoryId: 'grocery', checked: false }],
    };
    const list = buildList({ owner: 'me', needs: needsAfter.me, ingredients, categories, pantry: [], state });
    expect(list.stale.map((s) => s.name)).toEqual(['Лосось']);
    expect(list.groups.flatMap((g) => g.lines.map((l) => l.name))).toContain('Хлеб');
  });
  it('если количество изменилось после отметки — видно, сколько было', () => {
    const key = overrideKey('me', 'potato:g');
    const state: ShoppingState = {
      id: 'plan', updatedAt: now, dismissedStale: [], manual: [],
      overrides: { [key]: { checked: true, lastQty: 1050 } },
    };
    const needs = computeNeeds(
      plan([meal('lunch', 'r-chicken', [0, 1, 2], { me: 1 }), meal('dinner', 'r-salmon', [0, 1, 2], { me: 1 })]),
      recipes,
      users,
    );
    const list = buildList({ owner: 'me', needs: needs.me, ingredients, categories, pantry: [], state });
    const potato = list.groups.flatMap((g) => g.lines).find((l) => l.ingredientId === 'potato')!;
    expect(potato.changedFrom).toBe(1050);
    expect(potato.qty).toBe(1650);
  });
});

describe('Тест 7: разнообразие и история', () => {
  const dinners = Array.from({ length: 5 }, (_, i) =>
    recipe(`d${i}`, `Ужин ${i}`, 'dinner', [{ ingredientId: 'chicken', qty: 200, unit: 'g' }], {
      protein: (['chicken', 'fish', 'turkey', 'meat', 'eggs'] as const)[i],
    }),
  );
  const base: GenContext = {
    startDate: '2026-12-01',
    days: 5,
    recipes: dinners,
    users,
    settings: {
      batchDays: 1, repeatWindowDays: 14, maxTimeMin: null, equipment: [],
      enabledSlots: { breakfast: false, lunch: false, dinner: true, snack: false, dessert: false },
      sharedSlots: { breakfast: true, lunch: true, dinner: true, snack: true, dessert: false },
    },
    history: [],
  };
  it('5 дней — 5 разных ужинов', () => {
    const meals = generateMeals({ ...base, rng: seededRng(7) });
    expect(new Set(meals.map((m) => m.recipeId)).size).toBe(5);
  });
  it('недавно приготовленное не предлагается, пока есть другое', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const meals = generateMeals({
        ...base, days: 1, rng: seededRng(seed),
        history: [{ recipeId: 'd0', date: '2026-11-30' }, { recipeId: 'd1', date: '2026-11-29' }],
      });
      expect(['d0', 'd1']).not.toContain(meals[0].recipeId);
    }
  });
  it('блюд меньше, чем дней — повторяет, а не оставляет пусто', () => {
    const meals = generateMeals({ ...base, recipes: dinners.slice(0, 2), days: 4, rng: seededRng(3) });
    expect(meals.every((m) => m.recipeId)).toBe(true);
  });
  it('закреплённое блюдо не меняется при обновлении', () => {
    const first = generateMeals({ ...base, days: 3, rng: seededRng(1) });
    first[1] = { ...first[1], pinned: true };
    const second = generateMeals({ ...base, days: 3, rng: seededRng(99) }, first);
    expect(second.find((m) => m.id === first[1].id)?.recipeId).toBe(first[1].recipeId);
    expect(second.filter((m) => m.days.includes(first[1].days[0]))).toHaveLength(1);
  });
  it('закреплённое на один день из батча — остальные дни батча всё равно заполняются', () => {
    const batch = { ...base, days: 3, settings: { ...base.settings, batchDays: 3 } };
    const pinnedOne: Meal = { id: 'p', slot: 'dinner', recipeId: 'd0', days: [0], portions: { me: 1, kise: 1 }, pinned: true };
    const meals = generateMeals({ ...batch, rng: seededRng(7) }, [pinnedOne]);
    expect(meals).toHaveLength(2);
    expect(meals[1].days).toEqual([1, 2]);
  });
  it('исключённый продукт не попадает', () => {
    const fish = recipe('fish', 'Рыба', 'dinner', [{ ingredientId: 'salmon', qty: 100, unit: 'g' }]);
    const meals = generateMeals({
      ...base, days: 1, recipes: [fish, dinners[0]], users: [me, { ...kise, excluded: ['salmon'] }], rng: seededRng(5),
    });
    expect(meals[0].recipeId).toBe('d0');
  });
  it('каждому своё блюдо, если приём не общий; батч на 3 дня', () => {
    const meals = generateMeals({
      ...base, days: 3, rng: seededRng(2),
      settings: { ...base.settings, batchDays: 3, sharedSlots: { ...base.settings.sharedSlots, dinner: false } },
    });
    expect(meals).toHaveLength(2);
    expect(meals[0].days).toEqual([0, 1, 2]);
    expect(Object.keys(meals[0].portions)).toEqual(['me']);
  });
  it('замена даёт другое блюдо', () => {
    const meals = generateMeals({ ...base, days: 1, rng: seededRng(4) });
    const replaced = replaceMeal(meals[0], meals, { ...base, rng: seededRng(8) });
    expect(replaced.recipeId).not.toBe(meals[0].recipeId);
  });
});

describe('Личные сладости', () => {
  it('попадают только в список своего человека', () => {
    const u1 = { ...me, personalItems: [{ ingredientId: 'lemon', qtyPerDay: 1, unit: 'pcs' as const }] };
    const needs = computeNeeds(plan([], 3), recipes, [u1, kise]);
    expect(qtyOf(needs.me, 'lemon')).toBe(3);
    expect(qtyOf(needs.kise, 'lemon')).toBeUndefined();
    expect(qtyOf(needs[ALL], 'lemon')).toBe(3);
  });
});

describe('Текст списка', () => {
  it('формат как в образце', () => {
    const needs = computeNeeds(plan([meal('breakfast', 'r-chia', [0, 1, 2], { me: 2 })]), recipes, users);
    const list = buildList({ owner: 'me', needs: needs.me, ingredients, categories, pantry: [], state: undefined });
    const text = listToText('Мне', list);
    expect(text.startsWith('МНЕ\n\n')).toBe(true);
    expect(text).toContain('☐ Бананы — 600 г без кожуры');
    expect(text).toContain('☐ Голубика или любая ягода, яблоко — 300 г');
    expect(text).toContain('☐ Planto банан — 900 мл');
  });
});

describe('Разбор текста рецепта', () => {
  it('строки ингредиентов', () => {
    expect(parseItemLine('- Куриное филе — 300 г')).toMatchObject({ name: 'Куриное филе', qty: 300, unit: 'g' });
    expect(parseItemLine('Молоко 3,2% — 200 мл')).toMatchObject({ name: 'Молоко 3,2%', qty: 200, unit: 'ml' });
    expect(parseItemLine('1,5 кг картофеля')).toMatchObject({ name: 'картофеля', qty: 1.5, unit: 'kg' });
    expect(parseItemLine('Яйца — 2 шт.')).toMatchObject({ name: 'Яйца', qty: 2, unit: 'pcs' });
    expect(parseItemLine('Соль — по вкусу')).toMatchObject({ name: 'Соль', qty: null, unit: 'taste' });
    expect(parseItemLine('Оливковое масло 1 ст. л.')).toMatchObject({ name: 'Оливковое масло', qty: 1, unit: 'tbsp' });
    expect(parseItemLine('Чеснок 2 зубчика')).toMatchObject({ name: 'Чеснок', qty: 2, unit: 'clove' });
  });
  it('целый рецепт', () => {
    const r = parseRecipeText(`Курица с картофелем
На 2 порции

Ингредиенты:
- Куриное филе — 400 г
- Картофель — 700 г
- Соль — по вкусу

Приготовление:
1. Нарезать.
2. Запечь в аэрогриле 25 минут.`);
    expect(r.title).toBe('Курица с картофелем');
    expect(r.servings).toBe(2);
    expect(r.items).toHaveLength(3);
    expect(r.steps).toEqual(['Нарезать.', 'Запечь в аэрогриле 25 минут.']);
  });
});
