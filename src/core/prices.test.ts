import { describe, expect, it } from 'vitest';
import { budgetTarget, costOf, needsCost, parseSize, priceFor, unitPriceLabel, type PricesFile } from './prices';
import type { Ingredient } from './types';

const prices: PricesFile = {
  updatedAt: '2026-11-30T02:00:00Z',
  stores: { vkusvill: { name: 'ВкусВилл', region: 'Москва' } },
  items: {
    'ing:куриное филе': {
      vkusvill: [
        { id: 'a', title: 'Филе грудки', price: 676, size: { qty: 1000, base: 'g' }, url: 'u1' },
        { id: 'b', title: 'Стейк из филе, 450 г', price: 373, size: { qty: 450, base: 'g' }, url: 'u2' },
      ],
    },
    'ing:яйца': { vkusvill: [{ id: 'e', title: 'Яйца С1, 10 шт', price: 150, size: { qty: 10, base: 'pcs' }, url: 'u3' }] },
    'ing:молоко': { vkusvill: [{ id: 'm', title: 'Молоко 2,5%, 900 мл', price: 90, size: { qty: 900, base: 'ml' }, url: 'u4' }] },
  },
};
const ing = (name: string, extra: Partial<Ingredient> = {}): Ingredient =>
  ({ id: `ing:${name.toLowerCase()}`, name, categoryId: 'x', unit: 'g', updatedAt: 0, ...extra });

describe('Цены', () => {
  it('разбирает фасовку', () => {
    expect(parseSize('Филе цыплёнка Троекурово 900 г')).toEqual({ qty: 900, base: 'g' });
    expect(parseSize('Сок 1,5 л')).toEqual({ qty: 1500, base: 'ml' });
    expect(parseSize('Яйца С1 10 шт')).toEqual({ qty: 10, base: 'pcs' });
    expect(parseSize('Йогурт 4×125 г')).toEqual({ qty: 500, base: 'g' });
    expect(parseSize('Творог 5%, 0,35 кг')).toEqual({ qty: 350, base: 'g' });
    expect(parseSize('Хлеб бородинский')).toBeNull();
  });

  it('своя цена важнее выбранного товара, выбранный — важнее первого в поиске', () => {
    const plain = ing('Куриное филе');
    expect(priceFor(plain, plain.id, prices, 'vkusvill')).toMatchObject({ perBase: 0.676, guessed: true });
    const chosen = ing('Куриное филе', { offers: { vkusvill: 'b' } });
    expect(priceFor(chosen, chosen.id, prices, 'vkusvill')!.perBase).toBeCloseTo(373 / 450);
    const own = ing('Куриное филе', { offers: { vkusvill: 'b' }, ownPrice: { price: 389, qty: 1000, base: 'g', store: 'Чижик' } });
    expect(priceFor(own, own.id, prices, 'vkusvill')).toMatchObject({ perBase: 0.389, label: 'Чижик', guessed: false });
  });

  it('считает стоимость: граммы, кг, штуки, мл', () => {
    const f = ing('Куриное филе');
    const c = priceFor(f, f.id, prices, 'vkusvill');
    expect(costOf(600, 'g', f.id, f, c)).toBeCloseTo(405.6);
    expect(costOf(1.5, 'kg', f.id, f, c)).toBeCloseTo(1014);
    const e = ing('Яйца', { unit: 'pcs' });
    expect(costOf(4, 'pcs', e.id, e, priceFor(e, e.id, prices, 'vkusvill'))).toBeCloseTo(60);
    const m = ing('Молоко', { unit: 'ml' });
    expect(costOf(1, 'l', m.id, m, priceFor(m, m.id, prices, 'vkusvill'))).toBeCloseTo(100);
  });

  it('штуки в граммах переводятся через вес штуки из таблицы КБЖУ', () => {
    // Цена яиц за штуку, а в рецепте — граммы: 110 г = 2 яйца по 55 г.
    const e = ing('Яйца', { unit: 'pcs' });
    expect(costOf(110, 'g', e.id, e, priceFor(e, e.id, prices, 'vkusvill'))).toBeCloseTo(30);
  });

  it('итог по списку и продукты без цены', () => {
    const map = new Map([ing('Куриное филе'), ing('Яйца', { unit: 'pcs' })].map((i) => [i.id, i]));
    const r = needsCost([
      { ingredientId: 'ing:куриное филе', qty: 500, unit: 'g' },
      { ingredientId: 'ing:яйца', qty: 10, unit: 'pcs' },
      { ingredientId: 'ing:шафран', qty: 1, unit: 'pinch' },
      { ingredientId: 'ing:соль', qty: null, unit: 'taste' },
    ], map, prices, 'vkusvill');
    expect(r.total).toBeCloseTo(338 + 150);
    expect(r.missing).toEqual(['ing:шафран']);
  });

  it('бюджет делится по приёмам пищи и людям', () => {
    const enabled = { breakfast: true, lunch: true, dinner: true, snack: false, dessert: true };
    expect(budgetTarget('lunch', 1000, enabled, 2)).toBeCloseTo((1000 * 35) / 98 / 2);
    expect(unitPriceLabel({ perBase: 0.676, base: 'g' })).toBe('676 ₽/кг');
  });
});

import { guessOffer } from './prices';
describe('Автоподбор товара', () => {
  const o = (id: string, title: string) => ({ id, title, price: 100, size: { qty: 100, base: 'g' as const }, url: id });
  it('пропускает готовые блюда и чужие товары', () => {
    expect(guessOffer('Лосось', [o('1', 'Лосось с пастой в соусе 240 г'), o('2', 'Семга слабосоленая 100 г'), o('3', 'Филе лосося охлаждённое 300 г')])!.id).toBe('3');
    expect(guessOffer('Куриное филе', [o('1', 'Филе грудки цыпленка'), o('2', 'Куриное филе в хрустящей корочке с соусом')])!.id).toBe('1');
  });
  it('если всё подходит — берёт первый', () => {
    expect(guessOffer('Гречка', [o('1', 'Крупа гречневая 900 г'), o('2', 'Гречка ядрица 800 г')])!.id).toBe('1');
  });
});

describe('Пересчёт единиц для цены', () => {
  it('ложки, зубчики и пучки переводятся в граммы', async () => {
    const { qtyInBase } = await import('./prices');
    expect(qtyInBase(1, 'tbsp', 'ml', 'ing:оливковое масло')).toBeCloseTo(15);
    expect(qtyInBase(2, 'clove', 'g', 'ing:чеснок')).toBe(10);
    expect(qtyInBase(1, 'bunch', 'g', 'ing:укроп')).toBe(30);
    expect(qtyInBase(1, 'tsp', 'g', 'ing:соль')).toBe(6);
  });
});
