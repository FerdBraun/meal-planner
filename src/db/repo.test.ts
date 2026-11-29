import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildList } from '../core/shopping';
import { db } from './db';
import { ensureSeed, toggleBought } from './repo';
import { ingredientId } from './seed';

const PLAN = 'plan-1';
const pantryOf = async (name: string) =>
  (await db.pantry.where('ingredientId').equals(ingredientId(name)).toArray()).filter((p) => !p.deletedAt)[0];
const line = (name: string, qty: number | null, unit: 'g' | 'ml' | 'pcs' | 'taste' = 'g') => ({
  key: `all|${ingredientId(name)}:${unit}`, ingredientId: ingredientId(name), name, qty, calcQty: qty, unit,
});

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeed();
});

describe('купленное → запасы', () => {
  it('«Мало» становится «Есть», снятие галочки возвращает как было', async () => {
    const coffee = await pantryOf('Кофе');
    await db.pantry.put({ ...coffee, status: 'low' });
    const l = line('Кофе', null, 'taste');
    await toggleBought(PLAN, l, true);
    expect((await pantryOf('Кофе')).status).toBe('have');
    await toggleBought(PLAN, l, false);
    expect((await pantryOf('Кофе')).status).toBe('low');
  });

  it('известный остаток увеличивается на купленное и уменьшается обратно', async () => {
    const oil = await pantryOf('Оливковое масло');
    await db.pantry.put({ ...oil, status: 'buy', amount: 0.1, minAmount: 0.1, unit: 'kg' });
    const l = line('Оливковое масло', 500);
    await toggleBought(PLAN, l, true);
    let p = await pantryOf('Оливковое масло');
    expect(p.status).toBe('have');
    expect(p.amount).toBe(0.6);
    await toggleBought(PLAN, l, false);
    p = await pantryOf('Оливковое масло');
    expect(p.status).toBe('buy');
    expect(p.amount).toBe(0.1);
  });

  it('специи и «по вкусу» сами заводятся в запасах, мясо — нет', async () => {
    await toggleBought(PLAN, line('Корица', null, 'taste'), true);
    expect((await pantryOf('Корица'))?.status).toBe('have');
    await toggleBought(PLAN, line('Куриное филе', 600), true);
    expect(await pantryOf('Куриное филе')).toBeUndefined();
    await toggleBought(PLAN, line('Корица', null, 'taste'), false);
    expect(await pantryOf('Корица')).toBeUndefined();
  });

  it('отмеченная строка не пропадает из списка, хотя запас стал «Есть»', async () => {
    const coffee = await pantryOf('Кофе');
    await db.pantry.put({ ...coffee, status: 'low' });
    const l = line('Кофе', null, 'taste');
    await toggleBought(PLAN, l, true);
    const ingredients = new Map((await db.ingredients.toArray()).map((i) => [i.id, i]));
    const list = buildList({
      owner: 'all',
      needs: [{ key: `${ingredientId('Кофе')}:taste`, ingredientId: ingredientId('Кофе'), qty: null, unit: 'taste', sources: [] }],
      ingredients,
      categories: await db.categories.toArray(),
      pantry: await db.pantry.toArray(),
      state: await db.shopping.get(PLAN),
    });
    const shown = list.checkHome.find((x) => x.ingredientId === ingredientId('Кофе'));
    expect(shown?.checked).toBe(true);
    expect(list.stale).toHaveLength(0);
  });
});
