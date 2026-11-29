import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLavka, parseVkusVill } from './parse';

// Фрагменты настоящих страниц поиска «куриное филе» (ноябрь 2026).
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('Разбор страниц магазинов', () => {
  it('ВкусВилл: весовой товар — цена за кг, фасованный — вес из подписи', () => {
    const offers = parseVkusVill(fixture('vkusvill.html'));
    expect(offers).toHaveLength(3);
    expect(offers[0]).toMatchObject({ id: '488', title: 'Филе грудки цыпленка-бройлера', price: 676, size: { qty: 1000, base: 'g' } });
    expect(offers[0].url).toBe('https://vkusvill.ru/goods/file-grudki-tsyplenka-broylera-488/');
    expect(offers[1]).toMatchObject({ price: 373, size: { qty: 450, base: 'g' } });
  });

  it('Лавка: цена со скидкой, старая цена и вес из названия', () => {
    const offers = parseLavka(fixture('lavka.html'));
    expect(offers).toHaveLength(3);
    expect(offers[0]).toMatchObject({
      title: 'Филе цыплёнка-бройлера Троекурово 900 г', price: 289, oldPrice: 579, size: { qty: 900, base: 'g' },
    });
    expect(offers[0].url).toMatch(/^https:\/\/lavka\.yandex\.ru\/good\//);
    expect(offers.every((o) => !/[<>]/.test(o.title))).toBe(true);
  });

  it('пустая или чужая страница — пустой список, а не ошибка', () => {
    expect(parseVkusVill('<html>проверка браузера</html>')).toEqual([]);
    expect(parseLavka('')).toEqual([]);
  });
});
