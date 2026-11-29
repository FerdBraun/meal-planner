import { useRef, useState } from 'react';
import { newId } from '../core/generator';
import { EQUIPMENT, SLOT_LABEL, SLOTS, type Category, type Ingredient, type Recipe, type Settings, type User } from '../core/types';
import { defaultGoals, nutritionRow } from '../core/nutrition';
import { UNIT_OPTIONS } from '../core/units';
import { IngredientInput, numStr, parseNum, Sheet, Stepper, UnitSelect, useToast } from '../components/ui';
import {
  clearHistory, deleteCategory, deleteIngredient, exportAll, findOrCreateIngredient, importAll, requestPersistence,
  refreshPrices, saveCategory, saveIngredient, saveUser, updateSettings, useHistory, usePrices,
} from '../db/repo';
import { useAppData } from '../hooks';

export default function SettingsPage() {
  const { ready, settings, users, ingredients, categories, recipes } = useAppData();
  if (!ready || !settings || !ingredients) return null;
  return (
    <>
      <div className="page-head"><h1>Настройки</h1></div>
      <h3 className="section">Люди</h3>
      {users.map((u) => <UserCard key={u.id} user={u} ingredients={ingredients.list} recipes={recipes} />)}
      <h3 className="section">Составление меню</h3>
      <GeneratorCard settings={settings} />
      <h3 className="section">Продукты и категории</h3>
      <CatalogCard ingredients={ingredients.list} categories={categories} />
      <h3 className="section">Данные</h3>
      <DataCard settings={settings} />
      <h3 className="section">Установка на телефон</h3>
      <div className="card small">
        <p><b>iPhone:</b> откройте сайт в Safari → кнопка «Поделиться» → «На экран “Домой”». Приложение откроется без адресной строки и будет работать без интернета.</p>
        <p><b>Android:</b> Chrome → меню ⋮ → «Установить приложение».</p>
        <p className="muted">Данные хранятся только на этом устройстве. Делайте резервную копию хотя бы раз в пару недель.</p>
      </div>
    </>
  );
}

function UserCard({ user, ingredients, recipes }: { user: User; ingredients: Ingredient[]; recipes: Recipe[] }) {
  const [open, setOpen] = useState(false);
  const save = (patch: Partial<User>) => saveUser({ ...user, ...patch });
  const names = ingredients.map((i) => i.name);
  const nameOf = (id: string) => ingredients.find((i) => i.id === id)?.name ?? '?';
  return (
    <div className="card stack">
      <div className="row between">
        <input value={user.name} onChange={(e) => save({ name: e.target.value })} aria-label="Имя" style={{ fontWeight: 600, maxWidth: 220 }} />
        <button className="btn-ghost" onClick={() => setOpen(!open)}>{open ? 'Свернуть' : 'Подробнее'}</button>
      </div>
      <div>
        <span className="small muted">Порций в день по умолчанию (0 — не ест)</span>
        {SLOTS.map((s) => (
          <div key={s} className="row between" style={{ marginTop: 6 }}>
            <span>{SLOT_LABEL[s]}</span>
            <Stepper value={user.portions[s] ?? 0} step={0.5} label={`${user.name}: ${SLOT_LABEL[s]}`}
              onChange={(v) => save({ portions: { ...user.portions, [s]: v } })} />
          </div>
        ))}
      </div>
      <GoalsEditor user={user} onChange={(goals) => save({ goals })} />
      {open && (
        <>
          <IdChips title="Исключённые продукты и аллергены — рецепты с ними не предлагаются" ids={user.excluded} nameOf={nameOf} names={names}
            onChange={(excluded) => save({ excluded })} />
          <IdChips title="Нелюбимые продукты — предлагаются реже" ids={user.dislikes} nameOf={nameOf} names={names}
            onChange={(dislikes) => save({ dislikes })} />
          <label className="field"><span>Аллергены (заметка)</span>
            <input value={user.allergens} onChange={(e) => save({ allergens: e.target.value })} />
          </label>
          <label className="field"><span>Пищевые предпочтения</span>
            <textarea value={user.preferences} onChange={(e) => save({ preferences: e.target.value })} style={{ minHeight: 60 }} />
          </label>
          <div>
            <span className="small muted">Любимые блюда — генератор предлагает их чаще</span>
            <div className="chips" style={{ margin: '4px 0' }}>
              {user.favoriteRecipes.map((id) => (
                <button key={id} className="chip on" onClick={() => save({ favoriteRecipes: user.favoriteRecipes.filter((x) => x !== id) })}>
                  {recipes.find((r) => r.id === id)?.title ?? '?'} ×
                </button>
              ))}
            </div>
            <select value="" onChange={(e) => e.target.value && save({ favoriteRecipes: [...user.favoriteRecipes, e.target.value] })}>
              <option value="">+ добавить любимое блюдо</option>
              {recipes.filter((r) => !user.favoriteRecipes.includes(r.id)).map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </select>
          </div>
          <PersonalItems user={user} names={names} nameOf={nameOf} onChange={(personalItems) => save({ personalItems })} />
        </>
      )}
    </div>
  );
}

function PricesSettings({ settings, set }: { settings: Settings; set: (p: Partial<Settings>) => void }) {
  const row = usePrices();
  const toast = useToast();
  const store = settings.priceStore ?? 'vkusvill';
  const stores = row?.data.stores ?? { vkusvill: { name: 'ВкусВилл', region: '' }, lavka: { name: 'Яндекс Лавка', region: '' } };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="small muted">Цены и бюджет</span>
      <div className="seg">
        {Object.entries(stores).map(([key, info]) => (
          <button key={key} className={store === key ? 'on' : ''} onClick={() => set({ priceStore: key })}>{info.name}</button>
        ))}
      </div>
      <label className="field" style={{ margin: 0 }}>
        <span>Бюджет на день на всех, ₽ (пусто — без ограничения)</span>
        <input inputMode="numeric" value={numStr(settings.budgetPerDay ?? null)} onChange={(e) => set({ budgetPerDay: parseNum(e.target.value) })} />
      </label>
      <div className="row between small">
        <span className="muted">
          {row ? `Цены от ${new Date(row.data.updatedAt).toLocaleDateString('ru-RU')}${stores[store]?.region ? `, ${stores[store].region}` : ''}` : 'Цены ещё не загружены'}
        </span>
        <button className="btn-small" onClick={async () => {
          try { toast((await refreshPrices()) ? 'Цены обновлены' : 'Файл цен недоступен'); } catch { toast('Нет связи'); }
        }}>Загрузить</button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Цены собираются раз в неделю из поиска магазина и подтягиваются, когда составляется меню. Свою цену продукта
        (например, из Чижика) можно задать в списке покупок — нажмите на продукт.
      </p>
    </div>
  );
}

function GoalsEditor({ user, onChange }: { user: User; onChange: (g: User['goals']) => void }) {
  const g = user.goals;
  if (!g) {
    return (
      <div className="row between">
        <span className="small muted">Цель по калориям не задана</span>
        <button className="btn-small" onClick={() => onChange(defaultGoals())}>Задать цель</button>
      </div>
    );
  }
  const field = (key: keyof NonNullable<User['goals']>, label: string) => (
    <label className="field" style={{ margin: 0 }}>
      <span>{label}</span>
      <input inputMode="numeric" value={g[key] || ''}
        onChange={(e) => onChange({ ...g, [key]: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
    </label>
  );
  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="small muted">Цель на день — генератор подгоняет порции под калории</span>
      <div className="row" style={{ gap: 8 }}>
        {field('kcal', 'Ккал')}
        {field('protein', 'Белки, г')}
        {field('fat', 'Жиры, г')}
        {field('carbs', 'Углев., г')}
      </div>
      <div className="row wrap">
        <button className="btn-small" onClick={() => onChange(defaultGoals(g.kcal || 1900))}>Рассчитать БЖУ из калорий</button>
        <button className="btn-small btn-ghost" onClick={() => onChange(null)}>Не считать калории</button>
      </div>
    </div>
  );
}

function IdChips({ title, ids, nameOf, names, onChange }: {
  title: string; ids: string[]; nameOf: (id: string) => string; names: string[]; onChange: (ids: string[]) => void;
}) {
  const [v, setV] = useState('');
  const add = async () => {
    if (!v.trim()) return;
    const ing = await findOrCreateIngredient(v, 'g');
    if (!ids.includes(ing.id)) onChange([...ids, ing.id]);
    setV('');
  };
  return (
    <div>
      <span className="small muted">{title}</span>
      <div className="chips" style={{ margin: '4px 0' }}>
        {ids.map((id) => <button key={id} className="chip on" onClick={() => onChange(ids.filter((x) => x !== id))}>{nameOf(id)} ×</button>)}
      </div>
      <div className="row">
        <div className="grow"><IngredientInput value={v} onChange={setV} names={names} /></div>
        <button onClick={add} disabled={!v.trim()}>+</button>
      </div>
    </div>
  );
}

function PersonalItems({ user, names, nameOf, onChange }: {
  user: User; names: string[]; nameOf: (id: string) => string; onChange: (items: User['personalItems']) => void;
}) {
  const [v, setV] = useState('');
  const items = user.personalItems;
  return (
    <div>
      <span className="small muted">Личные перекусы и сладости — на один день, в список идут × дни периода</span>
      {items.map((p, i) => (
        <div key={p.ingredientId} className="row" style={{ marginTop: 6 }}>
          <span className="grow">{nameOf(p.ingredientId)}</span>
          <input style={{ width: 70 }} inputMode="decimal" value={numStr(p.qtyPerDay)}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, qtyPerDay: parseNum(e.target.value) } : x)))} />
          <div style={{ width: 110 }}><UnitSelect value={p.unit} onChange={(u) => onChange(items.map((x, j) => (j === i ? { ...x, unit: u } : x)))} /></div>
          <button className="icon-btn btn-danger" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Удалить">×</button>
        </div>
      ))}
      <div className="row" style={{ marginTop: 6 }}>
        <div className="grow"><IngredientInput value={v} onChange={setV} names={names} placeholder="Например, Milky Way" /></div>
        <button disabled={!v.trim()} onClick={async () => {
          const ing = await findOrCreateIngredient(v, 'pcs');
          if (!items.some((x) => x.ingredientId === ing.id)) {
            onChange([...items, { ingredientId: ing.id, qtyPerDay: 1, unit: ing.unit === 'taste' ? 'pcs' : ing.unit }]);
          }
          setV('');
        }}>+</button>
      </div>
    </div>
  );
}

function GeneratorCard({ settings }: { settings: Settings }) {
  const set = (patch: Partial<Settings>) => updateSettings(patch);
  return (
    <div className="card stack">
      <div className="row between">
        <span>Готовлю одно блюдо сразу на</span>
        <Stepper value={settings.batchDays} min={1} onChange={(v) => set({ batchDays: Math.max(1, Math.round(v)) })} label="Дней на одно блюдо" />
      </div>
      <p className="small muted" style={{ marginTop: -4 }}>1 — каждый день новое блюдо; 3 — одно блюдо на три дня (заготовки в контейнерах).</p>
      <div>
        <span className="small muted">Не повторять блюдо</span>
        <div className="chips" style={{ marginTop: 4 }}>
          {[7, 14, 30].map((n) => (
            <button key={n} className={`chip ${settings.repeatWindowDays === n ? 'on' : ''}`} onClick={() => set({ repeatWindowDays: n })}>{n} дней</button>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 4 }}>Если рецептов не хватает, генератор всё же повторит — но самые давние.</p>
      </div>
      <PricesSettings settings={settings} set={set} />
      <label className="row">
        <input type="checkbox" checked={!!settings.ppMode} onChange={(e) => set({ ppMode: e.target.checked })} />
        <span>ПП-режим: чаще предлагать блюда с высоким белком и умеренным жиром</span>
      </label>
      <div>
        <span className="small muted">Какие приёмы пищи планировать и общие ли они</span>
        {SLOTS.map((s) => (
          <div key={s} className="row between" style={{ marginTop: 6 }}>
            <label className="row"><input type="checkbox" checked={settings.enabledSlots[s]} onChange={(e) => set({ enabledSlots: { ...settings.enabledSlots, [s]: e.target.checked } })} /> {SLOT_LABEL[s]}</label>
            <div className="seg" style={{ width: 190 }}>
              <button className={settings.sharedSlots[s] ? 'on' : ''} onClick={() => set({ sharedSlots: { ...settings.sharedSlots, [s]: true } })}>одно на всех</button>
              <button className={!settings.sharedSlots[s] ? 'on' : ''} onClick={() => set({ sharedSlots: { ...settings.sharedSlots, [s]: false } })}>каждому своё</button>
            </div>
          </div>
        ))}
      </div>
      <label className="field"><span>Максимум времени на блюдо, мин (пусто — без ограничения)</span>
        <input inputMode="numeric" value={numStr(settings.maxTimeMin)} onChange={(e) => set({ maxTimeMin: parseNum(e.target.value) })} />
      </label>
      <div>
        <span className="small muted">Техника на кухне (пусто — любая)</span>
        <div className="chips" style={{ marginTop: 4 }}>
          {EQUIPMENT.filter((e) => e !== 'Без готовки').map((e) => (
            <button key={e} className={`chip ${settings.equipment.includes(e) ? 'on' : ''}`}
              onClick={() => set({ equipment: settings.equipment.includes(e) ? settings.equipment.filter((x) => x !== e) : [...settings.equipment, e] })}>
              {e}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function CatalogCard({ ingredients, categories }: { ingredients: Ingredient[]; categories: Category[] }) {
  const [cats, setCats] = useState(false);
  const [prods, setProds] = useState(false);
  return (
    <div className="card row wrap">
      <button className="grow" onClick={() => setProds(true)}>Продукты ({ingredients.length})</button>
      <button className="grow" onClick={() => setCats(true)}>Категории ({categories.length})</button>
      {cats && <CategoriesSheet categories={categories} onClose={() => setCats(false)} />}
      {prods && <ProductsSheet ingredients={ingredients} categories={categories} onClose={() => setProds(false)} />}
    </div>
  );
}

function CategoriesSheet({ categories, onClose }: { categories: Category[]; onClose: () => void }) {
  const toast = useToast();
  const move = async (i: number, dir: -1 | 1) => {
    const a = categories[i];
    const b = categories[i + dir];
    if (!a || !b) return;
    await saveCategory({ ...a, order: b.order });
    await saveCategory({ ...b, order: a.order });
  };
  return (
    <Sheet title="Категории" onClose={onClose}>
      <div className="stack">
        {categories.map((c, i) => (
          <div key={c.id} className="row">
            <input className="grow" defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && saveCategory({ ...c, name: e.target.value.trim() })} />
            <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Выше">↑</button>
            <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === categories.length - 1} aria-label="Ниже">↓</button>
            <button className="icon-btn btn-danger" disabled={c.id === 'cat-other'} aria-label="Удалить"
              onClick={() => confirm(`Удалить категорию «${c.name}»? Продукты переедут в «Другое».`) && deleteCategory(c.id).then(() => toast('Удалено'))}>×</button>
          </div>
        ))}
        <button onClick={() => saveCategory({ id: newId(), name: 'Новая категория', order: Math.max(0, ...categories.map((c) => c.order)) + 1, updatedAt: Date.now() })}>
          + Добавить категорию
        </button>
      </div>
    </Sheet>
  );
}

function ProductsSheet({ ingredients, categories, onClose }: { ingredients: Ingredient[]; categories: Category[]; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Ingredient | null>(null);
  const toast = useToast();
  const shown = ingredients.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase()));
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '—';
  if (edit) {
    return (
      <Sheet title={edit.name || 'Продукт'} onClose={() => setEdit(null)}>
        <div className="stack">
          <label className="field"><span>Название</span><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
          <label className="field"><span>Категория</span>
            <select value={edit.categoryId} onChange={(e) => setEdit({ ...edit, categoryId: e.target.value })}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Основная единица</span>
            <select value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value as Ingredient['unit'] })}>
              {UNIT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="field"><span>Уточнение в списке («без кожуры», «мякоти»)</span>
            <input value={edit.edibleNote ?? ''} onChange={(e) => setEdit({ ...edit, edibleNote: e.target.value || undefined })} />
          </label>
          <NutritionEditor ing={edit} onChange={(nutrition) => setEdit({ ...edit, nutrition })} />
          <label className="field"><span>Замены через запятую — покупается что-то одно</span>
            <input value={(edit.alternatives ?? []).join(', ')}
              onChange={(e) => setEdit({ ...edit, alternatives: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
          </label>
          <div className="row">
            <button className="btn-primary grow" onClick={async () => { await saveIngredient({ ...edit, name: edit.name.trim() || edit.name }); setEdit(null); }}>Сохранить</button>
            <button className="btn-danger" onClick={async () => {
              try { await deleteIngredient(edit.id); setEdit(null); toast('Удалено'); } catch (e) { toast((e as Error).message); }
            }}>Удалить</button>
          </div>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title="Продукты" onClose={onClose}>
      <div className="stack">
        <input placeholder="Поиск" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="card flat">
          {shown.map((i) => (
            <div key={i.id} className="list-item" role="button" onClick={() => setEdit(i)}>
              <div className="grow">
                <div className="title">{i.name}</div>
                <div className="small muted">{catName(i.categoryId)}{i.alternatives?.length ? ` · замены: ${i.alternatives.join(', ')}` : ''}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

function NutritionEditor({ ing, onChange }: { ing: Ingredient; onChange: (n: Ingredient['nutrition']) => void }) {
  const builtIn = nutritionRow(ing.id);
  const n = ing.nutrition ?? (builtIn ? { kcal: builtIn.kcal, protein: builtIn.protein, fat: builtIn.fat, carbs: builtIn.carbs, pieceG: builtIn.pieceG } : undefined);
  const set = (key: keyof NonNullable<Ingredient['nutrition']>, raw: string) => {
    const v = raw.trim() === '' ? undefined : Number(raw.replace(',', '.'));
    if (v !== undefined && !Number.isFinite(v)) return;
    const base = n ?? { kcal: 0, protein: 0, fat: 0, carbs: 0 };
    onChange({ ...base, [key]: key === 'pieceG' ? v : v ?? 0 });
  };
  const f = (key: keyof NonNullable<Ingredient['nutrition']>, label: string) => (
    <label className="field" style={{ margin: 0 }}>
      <span>{label}</span>
      <input inputMode="decimal" value={n?.[key] ?? ''} onChange={(e) => set(key, e.target.value)} />
    </label>
  );
  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="small muted">
        КБЖУ на 100 г{!ing.nutrition && builtIn ? ' (из встроенной таблицы)' : ''}{!n ? ' — нет данных, блюда с этим продуктом посчитаются без него' : ''}
      </span>
      <div className="row" style={{ gap: 8 }}>
        {f('kcal', 'Ккал')}
        {f('protein', 'Б')}
        {f('fat', 'Ж')}
        {f('carbs', 'У')}
      </div>
      {f('pieceG', 'Вес 1 шт, г (если продукт идёт штуками)')}
      {ing.nutrition && builtIn && (
        <button className="btn-small btn-ghost" onClick={() => onChange(undefined)}>Вернуть значения из таблицы</button>
      )}
    </div>
  );
}

function DataCard({ settings }: { settings: Settings }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const history = useHistory();
  const [persisted, setPersisted] = useState<boolean | null | undefined>(undefined);
  const daysSinceBackup = settings.lastBackupAt ? Math.floor((Date.now() - settings.lastBackupAt) / 86_400_000) : null;

  const doExport = async () => {
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `menu-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Резервная копия сохранена');
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      if (!confirm('Заменить все данные на этом устройстве данными из файла? Текущие данные будут удалены.')) return;
      await importAll(json);
      toast('Данные восстановлены');
      setTimeout(() => location.reload(), 600);
    } catch (e) {
      toast(`Ошибка: ${(e as Error).message}`);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="card stack">
      {(daysSinceBackup == null || daysSinceBackup > 14) && (
        <div className="banner" style={{ marginBottom: 0 }}>
          {daysSinceBackup == null ? 'Резервной копии ещё не было.' : `Последняя копия ${daysSinceBackup} дн. назад.`} Сохраните файл — например, в «Файлы» или отправьте себе в Telegram.
        </div>
      )}
      <div className="row wrap">
        <button className="btn-primary grow" onClick={doExport}>Сохранить резервную копию</button>
        <button className="grow" onClick={() => fileRef.current?.click()}>Восстановить из файла</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => doImport(e.target.files?.[0])} />
      </div>
      <p className="small muted">Через файл можно перенести всё на другой телефон: сохранить копию здесь и восстановить там.</p>
      <div className="row between small">
        <span className="muted">
          Защита данных от очистки: {persisted === undefined ? '—' : persisted ? 'включена' : persisted === null ? 'не поддерживается' : 'браузер отказал'}
        </span>
        <button className="btn-small" onClick={async () => setPersisted(await requestPersistence())}>Проверить</button>
      </div>
      <div className="row between small">
        <span className="muted">История меню: {history?.length ?? 0} записей</span>
        <button className="btn-small btn-danger" onClick={() => confirm('Очистить историю приготовлений? Генератор забудет, что вы ели раньше.') && clearHistory().then(() => toast('История очищена'))}>Очистить</button>
      </div>
    </div>
  );
}
