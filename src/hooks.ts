import { useMemo } from 'react';
import { computeNeeds } from './core/calc';
import { buildList } from './core/shopping';
import { nutritionMap } from './core/nutrition';
import { ALL, type Plan } from './core/types';
import {
  useCategories, useCurrentPlan, useIngredients, usePantry, usePrices, useRecipes, useSettings, useShopping, useUsers,
} from './db/repo';

export function useAppData() {
  const settings = useSettings();
  const users = useUsers();
  const ingredients = useIngredients();
  const recipes = useRecipes();
  const categories = useCategories();
  const plan = useCurrentPlan();
  const pantry = usePantry();
  const pricesRow = usePrices();
  const prices = pricesRow?.data ?? null;
  const priceStore = settings?.priceStore ?? 'vkusvill';
  const recipeMap = useMemo(() => new Map((recipes ?? []).map((r) => [r.id, r])), [recipes]);
  // КБЖУ на порцию для каждого рецепта.
  const nutrition = useMemo(() => nutritionMap(recipes ?? [], ingredients?.map ?? new Map()), [recipes, ingredients]);
  const ready = !!(settings && users && ingredients && recipes && categories && pantry && plan !== undefined);
  return { ready, settings, users: users ?? [], ingredients, recipes: recipes ?? [], recipeMap, nutrition, categories: categories ?? [], plan, pantry: pantry ?? [], prices, priceStore };
}

/** Потребности по текущему меню + собранные списки для каждого владельца. */
export function useShoppingLists(plan: Plan | null | undefined) {
  const { users, ingredients, recipeMap, categories, pantry } = useAppData();
  const state = useShopping(plan?.id);
  return useMemo(() => {
    if (!plan || !ingredients) return null;
    const needs = computeNeeds(plan, recipeMap, users);
    const owners = [...users.map((u) => ({ id: u.id, name: u.name })), { id: ALL, name: 'Всем' }];
    const lists = Object.fromEntries(
      owners.map((o) => [
        o.id,
        buildList({ owner: o.id, needs: needs[o.id] ?? [], ingredients: ingredients.map, categories, pantry, state }),
      ]),
    );
    return { needs, owners, lists, state };
  }, [plan, ingredients, recipeMap, users, categories, pantry, state]);
}
