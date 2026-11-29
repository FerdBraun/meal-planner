import { useState } from 'react';
import { newId } from '../core/generator';
import { PANTRY_LABEL, type PantryItem, type PantryStatus } from '../core/types';
import { formatQty } from '../core/units';
import { IngredientInput, numStr, parseNum, Sheet, UnitSelect, useToast } from '../components/ui';
import { deletePantry, findOrCreateIngredient, savePantry } from '../db/repo';
import { useAppData } from '../hooks';

const ORDER: PantryStatus[] = ['buy', 'low', 'have', 'untracked'];
const SHORT: Record<PantryStatus, string> = { have: 'Есть', low: 'Мало', buy: 'Купить', untracked: '—' };

export default function PantryPage() {
  const { ready, pantry, ingredients } = useAppData();
  const toast = useToast();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<PantryItem | null>(null);
  if (!ready || !ingredients) return null;

  const nameOf = (p: PantryItem) => ingredients.map.get(p.ingredientId)?.name ?? 'Удалённый продукт';
  const sorted = [...pantry].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || nameOf(a).localeCompare(nameOf(b), 'ru'));
  const low = sorted.filter((p) => p.status === 'low');

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    const ing = await findOrCreateIngredient(n, 'taste');
    if (pantry.some((p) => p.ingredientId === ing.id)) {
      toast('Уже есть в запасах');
    } else {
      await savePantry({ id: newId(), ingredientId: ing.id, status: 'have', updatedAt: Date.now() });
      toast(`«${ing.name}» добавлен`);
    }
    setName('');
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Дома есть</h1>
          <div className="sub">Постоянные продукты: кофе, чай, специи, масло…</div>
        </div>
      </div>

      {low.length > 0 && (
        <div className="banner">
          <b>Проверить дома:</b> {low.map(nameOf).join(', ')}
        </div>
      )}

      <div className="card small muted">
        <b>Есть</b> — не попадает в покупки. <b>Мало</b> — в списке в блоке «Проверить дома». <b>Купить</b> — попадает в общий список.
        Если указать остаток, он вычтется из нужного по меню.
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <div className="grow"><IngredientInput value={name} onChange={setName} names={ingredients.list.map((i) => i.name)} placeholder="Добавить продукт" /></div>
        <button className="btn-primary" onClick={add} disabled={!name.trim()}>+</button>
      </div>

      <div className="card flat">
        {sorted.map((p) => (
          <div key={p.id} className="list-item" style={{ flexWrap: 'wrap' }}>
            <div className="grow" role="button" onClick={() => setEditing(p)} style={{ minWidth: 140 }}>
              <div className="title">{nameOf(p)}</div>
              {p.amount != null && (
                <div className="small muted">
                  остаток {formatQty(p.amount, p.unit ?? 'g')}{p.minAmount != null ? `, минимум ${formatQty(p.minAmount, p.unit ?? 'g')}` : ''}
                </div>
              )}
            </div>
            <div className="seg" style={{ minWidth: 220 }}>
              {ORDER.map((s) => (
                <button key={s} className={p.status === s ? 'on' : ''} onClick={() => savePantry({ ...p, status: s })} title={PANTRY_LABEL[s]}>
                  {SHORT[s]}
                </button>
              ))}
            </div>
          </div>
        ))}
        {!sorted.length && <div className="empty">Пока пусто</div>}
      </div>

      {editing && <PantrySheet item={editing} name={nameOf(editing)} defaultUnit={ingredients.map.get(editing.ingredientId)?.unit} onClose={() => setEditing(null)} />}
    </>
  );
}

function PantrySheet({ item, name, defaultUnit, onClose }: { item: PantryItem; name: string; defaultUnit?: PantryItem['unit']; onClose: () => void }) {
  const [amount, setAmount] = useState(numStr(item.amount));
  const [min, setMin] = useState(numStr(item.minAmount));
  const [unit, setUnit] = useState(item.unit ?? (defaultUnit && defaultUnit !== 'taste' ? defaultUnit : 'g'));
  const save = async () => {
    await savePantry({ ...item, amount: parseNum(amount), minAmount: parseNum(min), unit });
    onClose();
  };
  return (
    <Sheet title={name} onClose={save}>
      <div className="stack">
        <div className="field-row">
          <label className="field"><span>Остаток дома</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="не знаю" /></label>
          <label className="field"><span>Минимальный запас</span><input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="—" /></label>
        </div>
        <label className="field"><span>Единица</span><UnitSelect value={unit} onChange={setUnit} /></label>
        <p className="small muted">Пример: масла дома 300 г, минимум 100 г — значит на меню можно потратить 200 г, остальное попадёт в покупки.</p>
        <div className="row">
          <button className="btn-primary grow" onClick={save}>Сохранить</button>
          <button className="btn-danger" onClick={async () => { await deletePantry(item.id); onClose(); }}>Убрать из запасов</button>
        </div>
      </div>
    </Sheet>
  );
}
