import { useState } from 'react';
import { Link } from 'react-router-dom';
import { newId } from '../core/generator';
import { lineText, listToText, type DisplayLine } from '../core/shopping';
import { ALL, type Category, type Unit } from '../core/types';
import { formatQty } from '../core/units';
import { copyText, IngredientInput, numStr, parseNum, Sheet, UnitSelect, useToast } from '../components/ui';
import { guessCategory } from '../db/seed';
import {
  dismissStale, keepStaleAsManual, markAlwaysHome, patchLine, removeManual, resetChecks, toggleBought, upsertManual,
} from '../db/repo';
import { useAppData, useShoppingLists } from '../hooks';
import { costOf, formatRub, priceFor, type PricesFile } from '../core/prices';
import type { Ingredient } from '../core/types';
import { PricePicker } from '../components/PricePicker';

export default function ShoppingPage() {
  const { ready, plan, categories, ingredients, prices, priceStore } = useAppData();
  const data = useShoppingLists(plan);
  const toast = useToast();
  const [owner, setOwner] = useState<string>(() => {
    try { return localStorage.getItem('shopping-owner') ?? ALL; } catch { return ALL; }
  });
  const [editing, setEditing] = useState<DisplayLine | null>(null);
  const [adding, setAdding] = useState(false);
  const [hideDone, setHideDone] = useState(false);

  if (!ready) return null;
  if (!plan || !data || !ingredients) {
    return (
      <div className="empty">
        <p>Сначала составьте меню — список покупок построится по нему.</p>
        <Link to="/" className="btn btn-primary">К меню</Link>
      </div>
    );
  }

  const owners = data.owners;
  const current = owners.some((o) => o.id === owner) ? owner : ALL;
  const list = data.lists[current];
  const ownerName = owners.find((o) => o.id === current)?.name ?? '';
  const title = current === ALL ? 'Всем' : ownerName === 'Я' ? 'Мне' : ownerName;

  const choose = (id: string) => {
    setOwner(id);
    try { localStorage.setItem('shopping-owner', id); } catch { /* приватный режим */ }
  };

  const toggle = (l: DisplayLine) => {
    if (l.kind === 'manual') {
      const m = data.state?.manual.find((x) => x.id === l.manualId);
      if (m) void upsertManual(plan.id, { ...m, checked: !m.checked });
      return;
    }
    void toggleBought(plan.id, l, !l.checked);
  };

  const copy = async (id: string, onlyRemaining = false) => {
    const o = owners.find((x) => x.id === id)!;
    const name = id === ALL ? 'Всем' : o.name === 'Я' ? 'Мне' : o.name;
    const ok = await copyText(listToText(name, data.lists[id], { onlyRemaining }));
    toast(ok ? 'Список скопирован' : 'Не удалось скопировать');
  };

  const copyAll = async () => {
    const text = owners.filter((o) => o.id !== ALL).map((o) => listToText(o.name === 'Я' ? 'Мне' : o.name, data.lists[o.id])).join('\n\n');
    toast((await copyText(text)) ? 'Личные списки скопированы' : 'Не удалось скопировать');
  };

  const done = list.total - list.remaining;
  const lineCost = (l: DisplayLine): number | null => {
    if (l.kind !== 'calc' || !l.ingredientId) return null;
    const ing = ingredients.map.get(l.ingredientId);
    return costOf(l.qty, l.unit, l.ingredientId, ing, priceFor(ing, l.ingredientId, prices, priceStore));
  };
  const remainingCost = list.groups.flatMap((g) => g.lines).filter((l) => !l.checked).reduce((a, l) => a + (lineCost(l) ?? 0), 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Покупки</h1>
          <div className="sub">
            {list.remaining ? `Осталось ${list.remaining} из ${list.total}` : list.total ? 'Всё куплено' : 'Список пуст'}
            {remainingCost > 0 ? ` · ≈ ${formatRub(remainingCost)}` : ''}
          </div>
        </div>
      </div>

      <div className="seg no-print" style={{ marginBottom: 10 }}>
        {owners.map((o) => (
          <button key={o.id} className={current === o.id ? 'on' : ''} onClick={() => choose(o.id)}>
            {o.id === ALL ? 'Общий' : o.name}
          </button>
        ))}
      </div>
      {list.total > 0 && <div className="progress no-print" style={{ marginBottom: 12 }}><div style={{ width: `${(done / list.total) * 100}%` }} /></div>}

      <div className="row wrap no-print" style={{ marginBottom: 12 }}>
        <button className="btn-small" onClick={() => copy(current)}>Копировать</button>
        <button className="btn-small" onClick={() => copy(current, true)}>Только некупленное</button>
        {current === ALL && <button className="btn-small" onClick={copyAll}>Оба личных</button>}
        <button className="btn-small" onClick={() => window.print()}>Печать / PDF</button>
        <button className={`btn-small ${hideDone ? 'btn-primary' : ''}`} onClick={() => setHideDone(!hideDone)}>Скрыть купленное</button>
      </div>

      <h2 className="print-only">{title.toUpperCase()}</h2>

      {list.stale.length > 0 && (
        <div className="banner">
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Меню изменилось — эти позиции больше не нужны по рецептам</div>
          {list.stale.map((s) => (
            <div key={s.key} className="row between" style={{ padding: '4px 0' }}>
              <span className="grow">{s.name}{s.qty != null ? ` — ${formatQty(s.qty, s.unit)}` : ''}{s.checked ? ' (уже куплено)' : ''}</span>
              <button className="btn-small" onClick={() => keepStaleAsManual(plan.id, s.key, {
                owner: current, name: s.name, qty: s.qty, unit: s.unit, categoryId: guessCategory(s.name), checked: s.checked,
              })}>Оставить</button>
              <button className="btn-small" onClick={() => dismissStale(plan.id, s.key)}>Убрать</button>
            </div>
          ))}
        </div>
      )}

      {list.groups.map((g) => {
        const lines = g.lines.filter((l) => !hideDone || !l.checked);
        if (!lines.length) return null;
        return (
          <section key={g.category.id}>
            <h3 style={{ margin: '16px 4px 6px' }}>{g.category.name}</h3>
            <div className="card flat">
              {lines.map((l) => <Line key={l.key} l={l} cost={lineCost(l)} onToggle={() => toggle(l)} onEdit={() => setEditing(l)} />)}
            </div>
          </section>
        );
      })}

      {list.checkHome.length > 0 && (
        <section>
          <h3 style={{ margin: '16px 4px 6px', color: 'var(--warn)' }}>Проверить дома</h3>
          <div className="card flat">
            {list.checkHome.filter((l) => !hideDone || !l.checked).map((l) => (
              <Line key={l.key} l={l} onToggle={() => toggle(l)} onEdit={() => setEditing(l)} />
            ))}
          </div>
        </section>
      )}

      {list.atHome.length > 0 && (
        <p className="small muted" style={{ margin: '14px 4px' }}>
          Дома есть: {list.atHome.map((a) => a.name + (a.note ? ` (${a.note})` : '')).join(', ')}.{' '}
          <Link to="/pantry">Запасы</Link>
        </p>
      )}

      {!list.total && !list.stale.length && <div className="empty">В меню нет блюд для этого списка.</div>}

      <div className="row wrap no-print" style={{ marginTop: 16 }}>
        <button className="grow" onClick={() => setAdding(true)}>+ Добавить продукт</button>
        {done > 0 && (
          <button className="grow" onClick={() => confirm('Снять все отметки в этом списке?') && resetChecks(plan.id, current)}>Снять отметки</button>
        )}
      </div>

      {editing && (
        <LineSheet line={editing} planId={plan.id} categories={categories} owner={current}
          prices={prices} store={priceStore} ing={editing.ingredientId ? ingredients.map.get(editing.ingredientId) : undefined}
          manual={data.state?.manual.find((m) => m.id === editing.manualId)}
          onClose={() => setEditing(null)} />
      )}
      {adding && (
        <AddSheet planId={plan.id} owner={current} categories={categories} names={ingredients.list.map((i) => i.name)}
          catOf={(name) => ingredients.list.find((i) => i.name.toLowerCase() === name.toLowerCase())?.categoryId ?? guessCategory(name)}
          onClose={() => setAdding(false)} />
      )}
    </>
  );
}

function Line({ l, cost, onToggle, onEdit }: { l: DisplayLine; cost?: number | null; onToggle: () => void; onEdit: () => void }) {
  const q = formatQty(l.qty, l.unit);
  return (
    <div className={`list-item ${l.checked ? 'done' : ''}`}>
      <input type="checkbox" checked={l.checked} onChange={onToggle} aria-label={`Куплено: ${l.name}`} />
      <div className="grow" role="button" onClick={onEdit}>
        <div className="title">{l.name}</div>
        {(l.note || l.pantryNote || l.changedFrom !== undefined || (l.edibleNote && q)) && (
          <div className="small muted">
            {[l.edibleNote && q ? l.edibleNote : '', l.note, l.pantryNote].filter(Boolean).join(' · ')}
            {l.changedFrom !== undefined && (
              <span className="tag warn" style={{ marginLeft: 6 }}>
                было {l.changedFrom == null ? '—' : formatQty(l.changedFrom, l.unit)}, по меню {l.calcQty == null ? '—' : formatQty(l.calcQty, l.unit)}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="qty" role="button" onClick={onEdit}>
        {q}
        {cost ? <div className="small muted" style={{ fontWeight: 400 }}>≈ {formatRub(cost)}</div> : null}
      </div>
    </div>
  );
}

function LineSheet({ line, planId, categories, owner, manual, prices, store, ing, onClose }: {
  line: DisplayLine; planId: string; categories: Category[]; owner: string;
  prices: PricesFile | null; store: string; ing?: Ingredient;
  manual?: { id: string; owner: string; name: string; qty: number | null; unit: Unit; categoryId: string; checked: boolean; note?: string };
  onClose: () => void;
}) {
  const [qty, setQty] = useState(numStr(line.qty));
  const [note, setNote] = useState(line.note ?? '');
  const [cat, setCat] = useState(line.categoryId);
  const [chosen, setChosen] = useState(line.chosen ?? '');
  const [name, setName] = useState(line.name);
  const [unit, setUnit] = useState<Unit>(line.unit);

  const save = async () => {
    if (line.kind === 'manual' && manual) {
      await upsertManual(planId, { ...manual, name: name.trim() || manual.name, qty: parseNum(qty), unit, note: note || undefined, categoryId: cat });
    } else {
      const parsed = parseNum(qty);
      await patchLine(planId, line.key, {
        qty: parsed != null && parsed !== line.calcQty ? parsed : null,
        note: note || undefined,
        categoryId: cat,
        chosen: chosen || undefined,
        lastQty: line.calcQty,
        lastName: chosen || line.name,
        lastUnit: line.unit,
      });
    }
    onClose();
  };

  const remove = async () => {
    if (line.kind === 'manual' && line.manualId) await removeManual(planId, line.manualId);
    else await patchLine(planId, line.key, { removed: true, lastName: line.name, lastQty: line.calcQty, lastUnit: line.unit });
    onClose();
  };

  return (
    <Sheet title={line.kind === 'manual' ? 'Своя позиция' : line.name} onClose={save}>
      <div className="stack">
        {line.kind === 'manual' && (
          <label className="field"><span>Название</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        )}
        <div className="row">
          <label className="field grow"><span>Количество</span>
            <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="без количества" />
          </label>
          {line.kind === 'manual' ? (
            <label className="field" style={{ width: 130 }}><span>Ед.</span><UnitSelect value={unit} onChange={setUnit} /></label>
          ) : (
            <span className="muted" style={{ paddingTop: 22 }}>{formatQty(1, line.unit).replace(/^1\s/, '')}</span>
          )}
        </div>
        {line.kind === 'calc' && line.calcQty != null && (
          <p className="small muted">По меню: {formatQty(line.calcQty, line.unit)}. Ручное количество сохранится при пересчёте меню.</p>
        )}
        {line.alternatives?.length ? (
          <div>
            <span className="small muted">Что купить</span>
            <div className="chips" style={{ marginTop: 4 }}>
              {[line.name.split(' или ')[0], ...line.alternatives].map((a, i) => {
                const val = i === 0 ? '' : a;
                return <button key={a} className={`chip ${chosen === val ? 'on' : ''}`} onClick={() => setChosen(val)}>{a}</button>;
              })}
            </div>
          </div>
        ) : null}
        {line.kind === 'calc' && line.ingredientId && (
          <PricePicker ingredientId={line.ingredientId} ing={ing} prices={prices} store={store} />
        )}
        <label className="field"><span>Категория</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Заметка</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="например, брать охлаждённое" />
        </label>
        {line.sources.length > 0 && (
          <div className="small muted">
            <div style={{ fontWeight: 600 }}>Из чего сложилось{owner === ALL ? ' (все)' : ''}:</div>
            {line.sources.map((s, i) => <div key={i}>{s.label}{s.qty != null ? ` — ${formatQty(s.qty, line.unit)}` : ''}</div>)}
          </div>
        )}
        <div className="row">
          <button className="btn-primary grow" onClick={save}>Сохранить</button>
          <button className="btn-danger" onClick={remove}>Удалить из списка</button>
        </div>
        {line.kind === 'calc' && line.ingredientId && (
          <button className="btn-block" onClick={async () => { await markAlwaysHome(line.ingredientId!); onClose(); }}>
            Это всегда есть дома
          </button>
        )}
        <p className="small muted">Текст для копирования: {lineText({ ...line, qty: parseNum(qty), note })}</p>
      </div>
    </Sheet>
  );
}

function AddSheet({ planId, owner, categories, names, catOf, onClose }: {
  planId: string; owner: string; categories: Category[]; names: string[]; catOf: (name: string) => string; onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState<Unit>('pcs');
  const [cat, setCat] = useState<string | null>(null);
  const category = cat ?? (name ? catOf(name) : 'cat-other');

  const add = async () => {
    if (!name.trim()) return;
    await upsertManual(planId, {
      id: newId(), owner, name: name.trim(), qty: parseNum(qty), unit, categoryId: category, checked: false,
    });
    setName('');
    setQty('');
    setCat(null);
  };

  return (
    <Sheet title="Добавить продукт" onClose={onClose}>
      <div className="stack">
        <IngredientInput value={name} onChange={setName} names={names} placeholder="Например, хлеб" autoFocus />
        <div className="row">
          <input style={{ width: 110 }} inputMode="decimal" placeholder="кол-во" value={qty} onChange={(e) => setQty(e.target.value)} />
          <div className="grow"><UnitSelect value={unit} onChange={setUnit} /></div>
        </div>
        <select value={category} onChange={(e) => setCat(e.target.value)} aria-label="Категория">
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="btn-primary" onClick={add} disabled={!name.trim()}>Добавить</button>
        <p className="small muted">Позиция добавится в текущий список и не пропадёт при изменении меню.</p>
      </div>
    </Sheet>
  );
}

