import type { OwnPrice } from './prices';

// Все сущности приложения. У каждой записи UUID, updatedAt и мягкое удаление —
// это задел под будущую синхронизацию между устройствами.

export interface Syncable {
  id: string;
  updatedAt: number;
  deletedAt?: number | null;
}

export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'dessert';
export const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'];
export const SLOT_LABEL: Record<Slot, string> = {
  breakfast: 'Завтрак',
  lunch: 'Обед',
  dinner: 'Ужин',
  snack: 'Перекус',
  dessert: 'Сладкое',
};

/**
 * Единицы измерения. g/kg и ml/l переводятся друг в друга, остальные — нет:
 * штуки, ложки, пучки в граммы без заданного веса не конвертируем.
 */
export type Unit =
  | 'g' | 'kg' | 'ml' | 'l'
  | 'pcs' | 'tsp' | 'tbsp' | 'bunch' | 'head' | 'clove' | 'pinch' | 'pack'
  | 'taste';

export type Protein = 'chicken' | 'turkey' | 'fish' | 'meat' | 'eggs' | 'dairy' | 'plant';
export const PROTEIN_LABEL: Record<Protein, string> = {
  chicken: 'Курица',
  turkey: 'Индейка',
  fish: 'Рыба',
  meat: 'Мясо',
  eggs: 'Яйца',
  dairy: 'Творог / молочное',
  plant: 'Растительный',
};

export interface Category extends Syncable {
  name: string;
  order: number;
}

export interface Ingredient extends Syncable {
  name: string;
  categoryId: string;
  /** Единица, в которой продукт считается по умолчанию. */
  unit: Unit;
  /** Уточнение для списка: «без кожуры», «мякоти». */
  edibleNote?: string;
  /** Чем можно заменить: «любая ягода», «яблоко». Покупается что-то одно. */
  alternatives?: string[];
  /** КБЖУ на 100 г, если продукта нет во встроенной таблице или её значения не подходят. */
  nutrition?: NutritionInfo;
  /** Своя цена — важнее магазинной. */
  ownPrice?: OwnPrice;
  /** Выбранный товар в каждом магазине: магазин → id товара. */
  offers?: Record<string, string>;
}

export interface NutritionInfo {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  /** Вес 1 шт в граммах — чтобы считать продукты, которые идут штуками. */
  pieceG?: number;
}

/** Дневная цель человека. */
export interface Goals {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

export interface RecipeItem {
  ingredientId: string;
  /** null — «по вкусу», количество не считается. */
  qty: number | null;
  unit: Unit;
  note?: string;
}

export interface Recipe extends Syncable {
  title: string;
  category: Slot;
  /** На сколько порций указаны количества ингредиентов. */
  servings: number;
  items: RecipeItem[];
  steps: string[];
  timeMin?: number;
  equipment: string[];
  tempC?: number;
  cookTimeMin?: number;
  notes?: string;
  tags: string[];
  favorite: boolean;
  rating?: number;
  lastCookedAt?: number | null;
  photo?: string | null;
  sourceUrl?: string;
  protein?: Protein | null;
  /** Гарнир/основа: картофель, рис, гречка… — для разнообразия. */
  side?: string;
}

export interface PersonalItem {
  ingredientId: string;
  /** Сколько на один день. В список идёт qtyPerDay × дни. */
  qtyPerDay: number | null;
  unit: Unit;
}

export interface User extends Syncable {
  name: string;
  order: number;
  preferences: string;
  /** Нелюбимые продукты — генератор их избегает, но не запрещает. */
  dislikes: string[];
  /** Исключённые продукты и аллергены — рецепты с ними не предлагаются. */
  excluded: string[];
  allergens: string;
  favoriteRecipes: string[];
  /** Порций на приём пищи в день по умолчанию. 0 — не ест в этот приём. */
  portions: Record<Slot, number>;
  personalItems: PersonalItem[];
  /** Цель по КБЖУ на день; null — не считать. Генератор подгоняет под неё порции. */
  goals?: Goals | null;
}

export interface Meal {
  id: string;
  slot: Slot;
  recipeId: string | null;
  /** Индексы дней периода, на которые готовится блюдо (0 — первый день). */
  days: number[];
  /** Порций в день на каждого человека: userId → порции. */
  portions: Record<string, number>;
  pinned: boolean;
}

export interface Plan extends Syncable {
  startDate: string; // YYYY-MM-DD
  days: number;
  meals: Meal[];
  savedAt?: number | null;
  createdAt: number;
}

export interface HistoryEntry extends Syncable {
  recipeId: string;
  date: string; // YYYY-MM-DD
  planId: string;
}

export type PantryStatus = 'have' | 'low' | 'buy' | 'untracked';
export const PANTRY_LABEL: Record<PantryStatus, string> = {
  have: 'Есть',
  low: 'Заканчивается',
  buy: 'Нужно купить',
  untracked: 'Не отслеживается',
};

export interface PantryItem extends Syncable {
  ingredientId: string;
  status: PantryStatus;
  amount?: number | null;
  minAmount?: number | null;
  unit?: Unit;
}

/** Владелец списка: id пользователя или 'all' для общего. */
export type ListOwner = string;
export const ALL = 'all';

export interface LineOverride {
  checked?: boolean;
  qty?: number | null;
  note?: string;
  categoryId?: string;
  removed?: boolean;
  /** Выбранная замена из alternatives. */
  chosen?: string;
  /** Последнее рассчитанное количество — чтобы заметить изменения. */
  lastQty?: number | null;
  lastName?: string;
  lastUnit?: Unit;
  /** Статус запаса до отметки «куплено» — чтобы вернуть его, если галочку снимут. */
  pantryPrev?: PantryStatus;
  /** Сколько прибавлено к остатку дома при отметке (в базовой единице запаса). */
  pantryAdded?: number;
  /** Запас создан автоматически при отметке — при снятии галочки удаляется. */
  pantryCreated?: string;
}

export interface ManualItem {
  id: string;
  owner: ListOwner;
  name: string;
  qty: number | null;
  unit: Unit;
  categoryId: string;
  checked: boolean;
  note?: string;
}

export interface ShoppingState extends Syncable {
  /** id совпадает с id плана. */
  overrides: Record<string, LineOverride>;
  manual: ManualItem[];
  /** Ключи строк, по которым пользователь уже решил, что делать после изменения меню. */
  dismissedStale: string[];
}

export interface Settings extends Syncable {
  currentPlanId: string | null;
  defaultDays: number;
  /** Сколько дней подряд готовится одно блюдо (1 — каждый день новое). */
  batchDays: number;
  /** Не повторять блюдо N дней. */
  repeatWindowDays: number;
  /** Приёмы пищи, которые генератор заполняет. */
  enabledSlots: Record<Slot, boolean>;
  /** true — одно блюдо на всех; false — каждому своё. */
  sharedSlots: Record<Slot, boolean>;
  maxTimeMin: number | null;
  equipment: string[];
  /** ПП-режим: генератор предпочитает блюда с высоким белком и умеренным жиром. */
  ppMode?: boolean;
  /** По ценам какого магазина считать: 'vkusvill' | 'lavka'. Свои цены продуктов важнее. */
  priceStore?: string;
  /** Бюджет на день на всех, ₽. null — без ограничения. */
  budgetPerDay?: number | null;
  lastBackupAt: number | null;
  /** Версия стартовых данных — чтобы добавлять новые рецепты, не трогая старые. */
  seedVersion: number;
}

export const EQUIPMENT = ['Аэрогриль', 'Духовка', 'Сковорода', 'Кастрюля', 'Блендер', 'Мультиварка', 'Без готовки'];
