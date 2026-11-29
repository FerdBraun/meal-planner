import { useState } from 'react';
import {
  formatRub, priceFor, sizeLabel, unitPrice, unitPriceLabel, type OwnPrice, type PriceBase, type PricesFile,
} from '../core/prices';
import type { Ingredient } from '../core/types';
import { setOffer, setOwnPrice } from '../db/repo';

const BASE_LABEL: Record<PriceBase, string> = { g: 'г', ml: 'мл', pcs: 'шт' };

/** Цена продукта: выбор товара в магазине или своя цена («в Чижике 1 кг — 389 ₽»). */
export function PricePicker({ ingredientId, ing, prices, store }: {
  ingredientId: string; ing?: Ingredient; prices: PricesFile | null; store: string;
}) {
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState<{ price: string; qty: string; base: PriceBase; store: string }>(() => ({
    price: ing?.ownPrice ? String(ing.ownPrice.price) : '',
    qty: ing?.ownPrice ? String(ing.ownPrice.qty) : '1000',
    base: ing?.ownPrice?.base ?? (ing?.unit === 'pcs' ? 'pcs' : ing?.unit === 'ml' || ing?.unit === 'l' ? 'ml' : 'g'),
    store: ing?.ownPrice?.store ?? '',
  }));
  const choice = priceFor(ing, ingredientId, prices, store);
  const offers = prices?.items[ingredientId]?.[store] ?? [];
  const storeName = prices?.stores[store]?.name ?? store;
  const chosenId = ing?.offers?.[store];

  const saveOwn = async () => {
    const price = Number(own.price.replace(',', '.'));
    const qty = Number(own.qty.replace(',', '.'));
    if (!(price > 0) || !(qty > 0)) return;
    const p: OwnPrice = { price, qty, base: own.base, ...(own.store.trim() ? { store: own.store.trim() } : {}) };
    await setOwnPrice(ingredientId, p);
  };

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row between">
        <div className="grow small">
          <b>Цена: </b>
          {choice ? (
            <>
              {unitPriceLabel(choice)} <span className="muted">· {choice.label}{choice.guessed ? ' (подобрано само)' : ''}</span>
            </>
          ) : (
            <span className="muted">нет данных</span>
          )}
        </div>
        <button className="btn-small" onClick={() => setOpen(!open)}>{open ? 'Свернуть' : 'Изменить'}</button>
      </div>
      {open && (
        <>
          {!ing?.ownPrice && (
            <>
              <span className="small muted">Товар во «{storeName}»{prices ? '' : ' — цены ещё не загружены'}</span>
              {offers.map((o) => {
                const u = unitPrice(o);
                const on = chosenId ? chosenId === o.id : choice?.guessed && choice.url === o.url;
                return (
                  <div key={o.id} className="list-item" role="button" style={on ? { background: 'var(--accent-soft)' } : undefined}
                    onClick={() => setOffer(ingredientId, store, o.id)}>
                    <div className="grow">
                      <div className="title">{o.title}</div>
                      <div className="small muted">
                        {formatRub(o.price)}{o.oldPrice ? ` (без скидки ${formatRub(o.oldPrice)})` : ''}
                        {o.size ? ` · ${sizeLabel(o.size)}` : ''}{u ? ` · ${unitPriceLabel(u)}` : ' · фасовка неизвестна'}
                      </div>
                    </div>
                    <a href={o.url} target="_blank" rel="noreferrer" className="small" onClick={(e) => e.stopPropagation()}>сайт</a>
                  </div>
                );
              })}
              {prices && !offers.length && <p className="small muted" style={{ margin: 0 }}>В этом магазине товар не нашёлся — задайте свою цену.</p>}
              {chosenId && <button className="btn-small btn-ghost" onClick={() => setOffer(ingredientId, store, null)}>Подбирать автоматически</button>}
            </>
          )}
          <span className="small muted">Своя цена — например, из Чижика. Она важнее магазинной.</span>
          <div className="row" style={{ gap: 6 }}>
            <input inputMode="decimal" placeholder="₽" value={own.price} style={{ width: 80 }} onChange={(e) => setOwn({ ...own, price: e.target.value })} aria-label="Цена" />
            <span className="muted">за</span>
            <input inputMode="decimal" value={own.qty} style={{ width: 70 }} onChange={(e) => setOwn({ ...own, qty: e.target.value })} aria-label="Количество" />
            <select value={own.base} onChange={(e) => setOwn({ ...own, base: e.target.value as PriceBase })} aria-label="Единица" style={{ width: 70 }}>
              {(Object.keys(BASE_LABEL) as PriceBase[]).map((b) => <option key={b} value={b}>{BASE_LABEL[b]}</option>)}
            </select>
          </div>
          <input placeholder="Магазин (необязательно)" value={own.store} onChange={(e) => setOwn({ ...own, store: e.target.value })} />
          <div className="row">
            <button className="btn-small btn-primary" onClick={saveOwn}>Сохранить свою цену</button>
            {ing?.ownPrice && <button className="btn-small btn-ghost" onClick={() => setOwnPrice(ingredientId, undefined)}>Убрать свою цену</button>}
          </div>
        </>
      )}
    </div>
  );
}
