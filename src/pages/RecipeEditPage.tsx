import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { parseRecipeText } from '../core/parse';
import { EQUIPMENT, PROTEIN_LABEL, SLOT_LABEL, SLOTS, type Protein, type Recipe, type Unit } from '../core/types';
import { Icon, IngredientInput, numStr, parseNum, Sheet, UnitSelect, useToast } from '../components/ui';
import { emptyRecipe, findOrCreateIngredient, saveRecipe, useRecipe } from '../db/repo';
import { useAppData } from '../hooks';

interface Row { name: string; qty: string; unit: Unit }

export default function RecipeEditPage() {
  const { id } = useParams();
  const existing = useRecipe(id);
  const { ingredients } = useAppData();
  const navigate = useNavigate();
  const toast = useToast();
  const [r, setR] = useState<Recipe | null>(id ? null : emptyRecipe());
  const [rows, setRows] = useState<Row[]>(id ? [] : [{ name: '', qty: '', unit: 'g' }]);
  const [stepsText, setStepsText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id || !existing || !ingredients || r) return;
    setR(existing);
    setRows(existing.items.map((i) => ({ name: ingredients.map.get(i.ingredientId)?.name ?? '', qty: numStr(i.qty), unit: i.unit })));
    setStepsText(existing.steps.join('\n'));
    setTagsText(existing.tags.join(', '));
  }, [id, existing, ingredients, r]);

  if (!r || !ingredients) return null;
  const set = (patch: Partial<Recipe>) => setR({ ...r, ...patch });
  const names = ingredients.list.map((i) => i.name);

  const applyPaste = () => {
    const p = parseRecipeText(pasteText);
    if (!p.items.length && !p.title) {
      toast('Не удалось разобрать текст');
      return;
    }
    set({ title: p.title || r.title, servings: p.servings ?? r.servings });
    if (p.items.length) {
      setRows(p.items.map((i) => {
        // Если продукт уже есть в справочнике — подставляем его точное название.
        const known = ingredients.list.find((x) => x.name.toLowerCase() === i.name.toLowerCase());
        return { name: known?.name ?? i.name, qty: numStr(i.qty), unit: i.unit };
      }));
    }
    if (p.steps.length) setStepsText(p.steps.join('\n'));
    setPasteOpen(false);
    toast('Проверьте ингредиенты и количества');
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    set({ photo: await resizeImage(file, 900) });
  };

  const save = async () => {
    if (!r.title.trim()) {
      toast('Укажите название');
      return;
    }
    setSaving(true);
    try {
      const items = [];
      for (const row of rows) {
        if (!row.name.trim()) continue;
        const ing = await findOrCreateIngredient(row.name, row.unit);
        const qty = row.unit === 'taste' ? null : parseNum(row.qty);
        items.push({ ingredientId: ing.id, qty, unit: qty == null ? 'taste' as Unit : row.unit });
      }
      const steps = stepsText.split('\n').map((s) => s.replace(/^\d+[.)]\s*/, '').trim()).filter(Boolean);
      const tags = tagsText.split(',').map((t) => t.trim()).filter(Boolean);
      await saveRecipe({ ...r, title: r.title.trim(), items, steps, tags, servings: r.servings > 0 ? r.servings : 1 });
      toast('Сохранено');
      navigate(`/recipes/${r.id}`, { replace: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <button className="btn-ghost" onClick={() => navigate(-1)}><Icon name="back" /> Отмена</button>
        <button className="btn-primary" onClick={save} disabled={saving}>Сохранить</button>
      </div>
      <h1 style={{ marginBottom: 12 }}>{id ? 'Редактирование' : 'Новый рецепт'}</h1>

      <button className="btn-block" style={{ marginBottom: 12 }} onClick={() => setPasteOpen(true)}>Вставить рецепт текстом</button>

      <div className="card stack">
        <label className="field"><span>Название</span>
          <input value={r.title} onChange={(e) => set({ title: e.target.value })} placeholder="Например, курица с картофелем" />
        </label>
        <div className="field-row">
          <label className="field"><span>Категория</span>
            <select value={r.category} onChange={(e) => set({ category: e.target.value as Recipe['category'] })}>
              {SLOTS.map((s) => <option key={s} value={s}>{SLOT_LABEL[s]}</option>)}
            </select>
          </label>
          <label className="field"><span>Порций в рецепте</span>
            <input inputMode="decimal" value={numStr(r.servings)} onChange={(e) => set({ servings: parseNum(e.target.value) ?? 0 })} />
          </label>
        </div>
        <div className="field-row">
          <label className="field"><span>Основной белок</span>
            <select value={r.protein ?? ''} onChange={(e) => set({ protein: (e.target.value || null) as Protein | null })}>
              <option value="">—</option>
              {Object.entries(PROTEIN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field"><span>Гарнир / основа</span>
            <input value={r.side ?? ''} onChange={(e) => set({ side: e.target.value.trim().toLowerCase() || undefined })} placeholder="рис, картофель…" />
          </label>
        </div>
        <div className="field-row">
          <label className="field"><span>Время, мин</span>
            <input inputMode="numeric" value={numStr(r.timeMin)} onChange={(e) => set({ timeMin: parseNum(e.target.value) ?? undefined })} />
          </label>
          <label className="field"><span>Температура, °C</span>
            <input inputMode="numeric" value={numStr(r.tempC)} onChange={(e) => set({ tempC: parseNum(e.target.value) ?? undefined })} />
          </label>
        </div>
        <label className="field"><span>Время в духовке / аэрогриле, мин</span>
          <input inputMode="numeric" value={numStr(r.cookTimeMin)} onChange={(e) => set({ cookTimeMin: parseNum(e.target.value) ?? undefined })} />
        </label>
        <div>
          <span className="small muted">Техника</span>
          <div className="chips" style={{ marginTop: 4 }}>
            {EQUIPMENT.map((e) => (
              <button key={e} className={`chip ${r.equipment.includes(e) ? 'on' : ''}`}
                onClick={() => set({ equipment: r.equipment.includes(e) ? r.equipment.filter((x) => x !== e) : [...r.equipment, e] })}>
                {e}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card stack">
        <h2>Ингредиенты</h2>
        <p className="small muted">Количество — на {r.servings || 1} порц. «По вкусу» не попадает в расчёт количества.</p>
        {rows.map((row, i) => (
          <div key={i} className="stack" style={{ paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
            <IngredientInput value={row.name} names={names} onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, name: v } : x)))} />
            <div className="row">
              <input style={{ width: 100 }} inputMode="decimal" placeholder="кол-во" value={row.unit === 'taste' ? '' : row.qty}
                disabled={row.unit === 'taste'}
                onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
              <div className="grow"><UnitSelect value={row.unit} onChange={(u) => setRows(rows.map((x, j) => (j === i ? { ...x, unit: u } : x)))} /></div>
              <button className="icon-btn btn-danger" aria-label="Удалить" onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
            </div>
          </div>
        ))}
        <button onClick={() => {
          const last = rows[rows.length - 1];
          setRows([...rows, { name: '', qty: '', unit: last?.unit === 'taste' ? 'g' : last?.unit ?? 'g' }]);
        }}><Icon name="plus" /> Добавить ингредиент</button>
      </div>

      <div className="card stack">
        <h2>Приготовление</h2>
        <label className="field"><span>Каждый шаг с новой строки</span>
          <textarea value={stepsText} onChange={(e) => setStepsText(e.target.value)} rows={8} />
        </label>
        <label className="field"><span>Заметки</span>
          <textarea value={r.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} rows={3} style={{ minHeight: 70 }} />
        </label>
        <label className="field"><span>Теги через запятую</span>
          <input value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="быстро, контейнеры" />
        </label>
        <label className="field"><span>Ссылка на источник</span>
          <input value={r.sourceUrl ?? ''} onChange={(e) => set({ sourceUrl: e.target.value || undefined })} />
        </label>
        <label className="field"><span>Фото</span>
          <input type="file" accept="image/*" onChange={(e) => onPhoto(e.target.files?.[0])} />
        </label>
        {r.photo && (
          <div>
            <img className="recipe-photo" src={r.photo} alt="" />
            <button className="btn-small btn-danger" onClick={() => set({ photo: null })}>Убрать фото</button>
          </div>
        )}
      </div>

      <button className="btn-primary btn-block" onClick={save} disabled={saving}>Сохранить рецепт</button>

      {pasteOpen && (
        <Sheet title="Вставить текстом" onClose={() => setPasteOpen(false)}>
          <div className="stack">
            <p className="small muted">Формат: название, строка «Ингредиенты:», продукты по строкам («Куриное филе — 300 г»), строка «Приготовление:», шаги. После разбора обязательно проверьте количества.</p>
            <textarea rows={12} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={'Курица с картофелем\nНа 2 порции\n\nИнгредиенты:\n- Куриное филе — 400 г\n- Картофель — 700 г\n- Соль — по вкусу\n\nПриготовление:\n1. …'} />
            <button className="btn-primary" onClick={applyPaste}>Разобрать</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function resizeImage(file: File, max: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
