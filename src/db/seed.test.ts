import { describe, expect, it } from 'vitest';
import { guessCategory } from './seed';

describe('guessCategory', () => {
  it.each([
    ['Яблочный сок', 'cat-drinks'],
    ['Мёд', 'cat-grocery'],
    ['Куриная печень', 'cat-meat'],
    ['Финики', 'cat-grocery'],
    ['Брынза', 'cat-dairy'],
    ['Итальянские травы', 'cat-spices'],
    ['Розмарин', 'cat-veg'],
    ['Перец чили', 'cat-veg'],
    ['Чёрный перец', 'cat-spices'],
    ['Болгарский перец', 'cat-veg'],
    ['Оливковое масло', 'cat-grocery'],
    ['Нут', 'cat-grocery'],
    ['Лайм', 'cat-veg'],
    ['Фрикадельки', 'cat-meat'],
    ['Горький шоколад', 'cat-sweets'],
  ])('%s → %s', (name, cat) => {
    expect(guessCategory(name)).toBe(cat);
  });
});
