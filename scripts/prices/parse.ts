// Разбор страниц поиска магазинов. Работает только с публичными страницами,
// которые сайт отдаёт обычному браузеру без входа в аккаунт.
import { parseSize, type Offer } from '../../src/core/prices';

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&thinsp;|&#160;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<\/?[a-z]+>/gi, '')
    .replace(/­/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const num = (s: string | undefined) => (s ? parseFloat(s.replace(/[\s  ]/g, '').replace(',', '.')) : NaN);

/** ВкусВилл: https://vkusvill.ru/search/?q=… */
export function parseVkusVill(html: string, limit = 4): Offer[] {
  const out: Offer[] = [];
  for (const card of html.split(/class="ProductCard\s+js-product/).slice(1)) {
    const id = card.match(/data-id="(\d+)"/)?.[1];
    const title = card.match(/js-product-v-tizer__title-text">([^<]*)/)?.[1];
    const href = card.match(/class="ProductCard__link[^"]*"[^>]*href="([^"]+)"/)?.[1] ?? card.match(/href="(\/goods\/[^"]+)"/)?.[1];
    const price = num(card.match(/js-datalayer-catalog-list-price hidden">([^<]*)/)?.[1]);
    const old = num(card.match(/js-datalayer-catalog-list-price-old hidden">([^<]*)/)?.[1]);
    if (!id || !title || !(price > 0)) continue;
    const priceBlock = card.match(/class="ProductCard__price">([\s\S]*?)<span class="js-datalayer/)?.[1] ?? '';
    const weight = card.match(/ProductCard__linkWeight[^>]*>([\s\S]*?)</)?.[1] ?? '';
    const t = decode(title);
    let size = null as Offer['size'];
    if (/\/\s*кг/.test(decode(priceBlock.replace(/<[^>]+>/g, '')))) size = { qty: 1000, base: 'g' };
    else size = parseSize(decode(weight)) ?? parseSize(t);
    out.push({
      id, title: t, price, ...(old > price ? { oldPrice: old } : {}), size,
      url: href ? `https://vkusvill.ru${href}` : `https://vkusvill.ru/goods/${id}/`,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Яндекс Лавка: https://lavka.yandex.ru/search?text=… (цены для адреса по умолчанию). */
export function parseLavka(html: string, limit = 4): Offer[] {
  const out: Offer[] = [];
  for (const card of html.split(/data-testid="product-id-/).slice(1)) {
    const id = card.match(/^([0-9a-f]+)"/)?.[1];
    const href = card.match(/href="(\/good\/[^"]+)"/)?.[1];
    const title = card.match(/role="text">([^<]+)<\/span><\/a>/)?.[1] ?? card.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1]?.replace(/<[^>]+>/g, '');
    const priceText = card.match(/data-testid="price-block"><span[^>]*role="text">([^<]+)</)?.[1];
    if (!id || !title || !priceText) continue;
    const nums = decode(priceText).match(/\d[\d\s]*(?:[.,]\d+)?(?=\s*₽)/g) ?? [];
    const price = num(nums[0]);
    const old = num(nums[1]);
    if (!(price > 0)) continue;
    const t = decode(title);
    out.push({
      id, title: t, price, ...(old > price ? { oldPrice: old } : {}), size: parseSize(t),
      url: href ? `https://lavka.yandex.ru${href}` : 'https://lavka.yandex.ru/',
    });
    if (out.length >= limit) break;
  }
  return out;
}
