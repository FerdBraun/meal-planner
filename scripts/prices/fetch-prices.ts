// Собирает цены на продукты из публичного поиска ВкусВилла и Яндекс Лавки и пишет
// public/prices.json. Запускается роботом GitHub (см. .github/workflows/prices.yml)
// или вручную: npx vite-node scripts/prices/fetch-prices.ts
//
// Вежливо: один запрос в секунду на магазин, только страницы поиска, без входа.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { CATALOG, OWN_RECIPES, DESSERT_RECIPES, guessCategory, ingredientId } from '../../src/db/seed';
import type { Offer, PricesFile, StoreInfo } from '../../src/core/prices';
import { parseLavka, parseVkusVill } from './parse';
import web1 from '../../src/db/seed-web.json';
import web2 from '../../src/db/seed-web-2.json';
import web3 from '../../src/db/seed-web-3.json';
import web4 from '../../src/db/seed-web-4.json';
import web5 from '../../src/db/seed-web-5.json';

const OUT = 'public/prices.json';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const DELAY_MS = 1100;
const LIMIT = Number(process.env.PRICES_LIMIT ?? 0); // для отладки: сколько продуктов взять

interface Store {
  key: string;
  info: StoreInfo;
  url: (q: string) => string;
  parse: (html: string) => Offer[];
}

const STORES: Store[] = [
  {
    key: 'vkusvill',
    info: { name: 'ВкусВилл', region: 'Москва (цены сайта по умолчанию)' },
    url: (q) => `https://vkusvill.ru/search/?q=${encodeURIComponent(q)}`,
    parse: parseVkusVill,
  },
  {
    key: 'lavka',
    info: { name: 'Яндекс Лавка', region: 'Москва (адрес по умолчанию)' },
    url: (q) => `https://lavka.yandex.ru/search?text=${encodeURIComponent(q)}`,
    parse: parseLavka,
  },
];

/** Продукты, на которые нужны цены: всё из справочника и рецептов, кроме специй и «по вкусу». */
function queries(): { id: string; query: string }[] {
  const byId = new Map<string, { name: string; counted: boolean; cat: string }>();
  const add = (name: string, counted: boolean, cat?: string) => {
    const id = ingredientId(name);
    const prev = byId.get(id);
    byId.set(id, { name: prev?.name ?? name, counted: (prev?.counted ?? false) || counted, cat: prev?.cat ?? cat ?? guessCategory(name) });
  };
  for (const [name, cat, unit] of CATALOG) add(name, unit !== 'taste', cat);
  const recipes = [...OWN_RECIPES, ...DESSERT_RECIPES, ...web1, ...web2, ...web3, ...web4, ...web5] as {
    items: { name: string; qty: number | null; unit: string }[];
  }[];
  for (const r of recipes) for (const i of r.items) add(i.name, i.qty != null && i.unit !== 'taste');
  return [...byId.entries()]
    .filter(([, v]) => v.counted && v.cat !== 'cat-spices' && v.cat !== 'cat-drinks')
    .map(([id, v]) => ({
      id,
      // «Milky Way 26 г» → «Milky Way»; скобки убираем.
      query: v.name.replace(/\([^)]*\)/g, '').replace(/\d+(?:[.,]\d+)?\s*(г|кг|мл|л)(?![а-яё])/gi, '').replace(/\s+/g, ' ').trim(),
    }));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ru-RU,ru;q=0.9' }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return await res.text();
      console.warn(`  ${res.status} ${url}`);
    } catch (e) {
      console.warn(`  ошибка ${url}: ${(e as Error).message}`);
    }
    await sleep(3000);
  }
  return null;
}

async function scrapeStore(store: Store, list: { id: string; query: string }[]) {
  const items: Record<string, Offer[]> = {};
  let ok = 0;
  let failed = 0;
  for (const { id, query } of list) {
    const html = await get(store.url(query));
    if (html == null) failed++;
    else {
      const offers = store.parse(html);
      if (offers.length) {
        items[id] = offers;
        ok++;
      }
    }
    await sleep(DELAY_MS);
  }
  console.log(`${store.info.name}: найдено ${ok} из ${list.length}, ошибок ${failed}`);
  return { items, ok, failed };
}

async function main() {
  let list = queries();
  if (LIMIT) list = list.slice(0, LIMIT);
  console.log(`Продуктов для поиска: ${list.length}`);

  const prev: PricesFile | null = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
  const results = await Promise.all(STORES.map((s) => scrapeStore(s, list)));

  const file: PricesFile = { updatedAt: new Date().toISOString(), stores: {}, items: {} };
  STORES.forEach((store, i) => {
    const r = results[i];
    // Магазин не ответил или сломалась вёрстка — оставляем прошлые цены, а не затираем их пустыми.
    const broken = r.ok < list.length * 0.3;
    if (broken) console.warn(`${store.info.name}: похоже, сайт не отдал цены — оставляю прошлые данные`);
    file.stores[store.key] = broken && prev?.stores[store.key] ? prev.stores[store.key] : store.info;
    for (const { id } of list) {
      const offers = broken ? prev?.items[id]?.[store.key] : r.items[id];
      if (offers?.length) (file.items[id] ??= {})[store.key] = offers;
    }
  });
  writeFileSync(OUT, JSON.stringify(file));
  console.log(`Записано: ${OUT}, продуктов с ценами: ${Object.keys(file.items).length}`);
  if (results.every((r) => r.ok === 0)) process.exit(1);
}

void main();
