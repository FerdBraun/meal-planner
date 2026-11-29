import Dexie, { type Table } from 'dexie';
import type { PricesFile } from '../core/prices';
import type {
  Category, HistoryEntry, Ingredient, PantryItem, Plan, Recipe, Settings, ShoppingState, User,
} from '../core/types';

export class MealDB extends Dexie {
  users!: Table<User, string>;
  categories!: Table<Category, string>;
  ingredients!: Table<Ingredient, string>;
  recipes!: Table<Recipe, string>;
  plans!: Table<Plan, string>;
  history!: Table<HistoryEntry, string>;
  shopping!: Table<ShoppingState, string>;
  pantry!: Table<PantryItem, string>;
  settings!: Table<Settings, string>;
  /** Служебное: последний загруженный файл цен. В резервную копию не входит. */
  meta!: Table<{ id: string; data: PricesFile; fetchedAt: number }, string>;

  constructor() {
    super('meal-planner');
    this.version(1).stores({
      users: 'id, order',
      categories: 'id, order',
      ingredients: 'id, name, categoryId',
      recipes: 'id, category, title',
      plans: 'id, createdAt',
      history: 'id, recipeId, date, planId',
      shopping: 'id',
      pantry: 'id, ingredientId',
      settings: 'id',
    });
    this.version(2).stores({ meta: 'id' });
  }
}

export const db = new MealDB();

export const TABLES = ['users', 'categories', 'ingredients', 'recipes', 'plans', 'history', 'shopping', 'pantry', 'settings'] as const;
export type TableName = (typeof TABLES)[number];
