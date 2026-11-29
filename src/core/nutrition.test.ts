import { describe, expect, it } from 'vitest';
import { dayTotals, fitPortions, isPP, nutritionRow, recipeNutrition, toGrams } from './nutrition';
import type { Ingredient, Meal, Plan, Recipe, User } from './types';
import seedWeb from '../db/seed-web.json';
import seedWeb2 from '../db/seed-web-2.json';
import seedWeb3 from '../db/seed-web-3.json';
import seedWeb4 from '../db/seed-web-4.json';
import seedWeb5 from '../db/seed-web-5.json';
import { DESSERT_RECIPES, OWN_RECIPES, ingredientId } from '../db/seed';

const ings = new Map<string, Ingredient>();
const recipe = (id: string, servings: number, items: [string, number | null, Recipe['items'][0]['unit']][]): Recipe => ({
  id, title: id, category: 'lunch', servings, steps: [], equipment: [], tags: [], favorite: false, updatedAt: 0,
  items: items.map(([name, qty, unit]) => ({ ingredientId: ingredientId(name), qty, unit })),
});
const user = (id: string, kcal: number | null): User => ({
  id, name: id, order: 1, preferences: '', dislikes: [], excluded: [], allergens: '', favoriteRecipes: [], personalItems: [],
  portions: { breakfast: 1, lunch: 1, dinner: 1, snack: 0, dessert: 1 }, updatedAt: 0,
  goals: kcal ? { kcal, protein: 100, fat: 60, carbs: 200 } : null,
});

describe('КБЖУ', () => {
  it('переводит единицы в граммы', () => {
    const egg = nutritionRow(ingredientId('Яйца'))!;
    expect(toGrams(2, 'pcs', egg)).toBe(110);
    const oil = nutritionRow(ingredientId('Оливковое масло'))!;
    expect(toGrams(1, 'tbsp', oil)).toBeCloseTo(13.8, 1);
    expect(toGrams(1, 'l', nutritionRow(ingredientId('Молоко'))!)).toBeCloseTo(1030);
  });

  it('считает порцию и пропускает «по вкусу»', () => {
    const r = recipe('chicken', 2, [['Куриное филе', 400, 'g'], ['Рис', 160, 'g'], ['Соль', null, 'taste']]);
    const n = recipeNutrition(r, ings);
    expect(n.missing).toEqual([]);
    expect(Math.round(n.perServing.kcal)).toBe(Math.round((113 * 4 + 344 * 1.6) / 2));
    expect(Math.round(n.perServing.protein)).toBe(Math.round((23.6 * 4 + 6.7 * 1.6) / 2));
  });

  it('называет продукты без данных', () => {
    const n = recipeNutrition(recipe('x', 1, [['Неведомый продукт', 100, 'g'], ['Яйца', 1, 'pcs']]), ings);
    expect(n.missing).toEqual(['неведомый продукт']);
    expect(Math.round(n.perServing.kcal)).toBe(86);
  });

  it('ручные значения продукта важнее таблицы', () => {
    const custom = new Map([[ingredientId('Яйца'), {
      id: ingredientId('Яйца'), name: 'Яйца', categoryId: 'x', unit: 'pcs', updatedAt: 0,
      nutrition: { kcal: 100, protein: 10, fat: 5, carbs: 1, pieceG: 50 },
    } as Ingredient]]);
    expect(recipeNutrition(recipe('e', 1, [['Яйца', 2, 'pcs']]), custom).perServing.kcal).toBe(100);
  });

  it('ПП: курица с рисом да, паста с беконом нет', () => {
    expect(isPP(recipeNutrition(recipe('a', 1, [['Куриное филе', 200, 'g'], ['Рис', 60, 'g']]), ings).perServing)).toBe(true);
    expect(isPP(recipeNutrition(recipe('b', 1, [['Паста', 100, 'g'], ['Бекон', 60, 'g'], ['Сливки 20%', 100, 'ml']]), ings).perServing)).toBe(false);
  });

  it('у всех стартовых рецептов есть данные почти по всем продуктам', () => {
    const all = [...OWN_RECIPES, ...seedWeb, ...seedWeb2, ...seedWeb3, ...seedWeb4, ...seedWeb5, ...DESSERT_RECIPES] as {
      title: string; servings: number; items: { name: string; qty: number | null; unit: Recipe['items'][0]['unit'] }[];
    }[];
    const missing = new Set<string>();
    for (const s of all) {
      const n = recipeNutrition(recipe(s.title, s.servings, s.items.map((i) => [i.name, i.qty, i.unit])), ings);
      n.missing.forEach((m) => missing.add(`${s.title}: ${m}`));
    }
    expect([...missing]).toEqual([]);
  });

  it('сладкое — не больше 150 ккал', () => {
    for (const s of DESSERT_RECIPES) {
      const n = recipeNutrition(recipe(s.title, 1, s.items.map((i) => [i.name, i.qty, i.unit])), ings);
      expect(n.perServing.kcal, s.title).toBeLessThanOrEqual(150);
      expect(n.perServing.kcal, s.title).toBeGreaterThan(60);
    }
  });
});

describe('Подгонка порций под цель', () => {
  const lunch = recipe('lunch', 1, [['Куриное филе', 200, 'g'], ['Рис', 80, 'g']]); // ~501
  const dinner = recipe('dinner', 1, [['Лосось', 150, 'g'], ['Брокколи', 200, 'g']]); // ~380
  const breakfast = recipe('breakfast', 1, [['Овсяные хлопья', 60, 'g'], ['Молоко', 200, 'ml']]); // ~318
  const sweet = recipe('sweet', 1, [['Milky Way 26 г', 1, 'pcs']]); // ~117
  const nutrition = new Map([lunch, dinner, breakfast, sweet].map((r) => [r.id, recipeNutrition(r, ings)]));
  const meal = (id: string, slot: Meal['slot'], days: number[], portions: Record<string, number>, pinned = false): Meal =>
    ({ id, slot, recipeId: id === 'sweet1' ? 'sweet' : slot, days, portions, pinned });

  it('выводит каждого близко к его цели, сладкое не трогает', () => {
    const me = user('me', 1900);
    const kise = user('kise', 1500);
    const meals = [
      meal('breakfast', 'breakfast', [0, 1], { me: 1, kise: 1 }),
      meal('lunch', 'lunch', [0, 1], { me: 1, kise: 1 }),
      meal('dinner', 'dinner', [0, 1], { me: 1, kise: 1 }),
      meal('sweet1', 'dessert', [0], { me: 1, kise: 1 }),
    ];
    const fitted = fitPortions(meals, 2, nutrition, [me, kise]);
    expect(fitted.find((m) => m.slot === 'dessert')!.portions).toEqual({ me: 1, kise: 1 });
    const totals = dayTotals({ days: 2, meals: fitted } as Plan, nutrition, [me, kise]);
    for (const d of [0, 1]) {
      expect(Math.abs(totals[d].me.kcal - 1900)).toBeLessThan(120);
      expect(Math.abs(totals[d].kise.kcal - 1500)).toBeLessThan(120);
    }
    expect(fitted[0].portions.me).toBeGreaterThan(fitted[0].portions.kise);
  });

  it('закреплённые блюда и люди без цели остаются как были', () => {
    const me = user('me', 1900);
    const guest = user('guest', null);
    const meals = [
      meal('lunch', 'lunch', [0], { me: 1, guest: 1 }, true),
      meal('dinner', 'dinner', [0], { me: 1, guest: 1 }),
    ];
    const fitted = fitPortions(meals, 1, nutrition, [me, guest]);
    expect(fitted[0].portions).toEqual({ me: 1, guest: 1 });
    expect(fitted[1].portions.guest).toBe(1);
    expect(fitted[1].portions.me).toBe(2); // упирается в потолок ×2
  });
});
