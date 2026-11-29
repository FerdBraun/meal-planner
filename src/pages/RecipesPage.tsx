import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PROTEIN_LABEL, SLOT_LABEL, SLOTS, type Slot } from '../core/types';
import { Icon } from '../components/ui';
import { useAppData } from '../hooks';
import { isPP } from '../core/nutrition';

export default function RecipesPage() {
  const { ready, recipes, nutrition } = useAppData();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<Slot | 'all' | 'fav'>('all');
  if (!ready) return null;

  const q = query.trim().toLowerCase();
  const shown = recipes.filter(
    (r) =>
      (cat === 'all' || (cat === 'fav' ? r.favorite : r.category === cat)) &&
      (!q || r.title.toLowerCase().includes(q) || r.tags.some((t) => t.toLowerCase().includes(q))),
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Рецепты</h1>
          <div className="sub">{recipes.length} в библиотеке</div>
        </div>
        <Link to="/recipes/new" className="btn btn-primary"><Icon name="plus" /> Добавить</Link>
      </div>
      <input placeholder="Поиск по названию или тегу" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="chips" style={{ margin: '10px 0 14px' }}>
        <button className={`chip ${cat === 'all' ? 'on' : ''}`} onClick={() => setCat('all')}>Все</button>
        {SLOTS.map((s) => (
          <button key={s} className={`chip ${cat === s ? 'on' : ''}`} onClick={() => setCat(s)}>{SLOT_LABEL[s]}</button>
        ))}
        <button className={`chip ${cat === 'fav' ? 'on' : ''}`} onClick={() => setCat('fav')}>♥ Избранное</button>
      </div>
      <div className="card flat">
        {shown.map((r) => {
          const n = nutrition.get(r.id)?.perServing;
          return (
          <Link key={r.id} to={`/recipes/${r.id}`} className="list-item" style={{ color: 'inherit' }}>
            <div className="grow">
              <div className="title">{r.title}{r.favorite ? ' ♥' : ''}</div>
              <div className="small muted">
                {[n && n.kcal > 0 ? `${Math.round(n.kcal)} ккал` : '', SLOT_LABEL[r.category], r.protein ? PROTEIN_LABEL[r.protein] : '', r.timeMin ? `${r.timeMin} мин` : '', r.equipment.join(', ')]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
            {n && r.category !== 'dessert' && isPP(n) ? <span className="tag">ПП</span> : null}
            {r.rating ? <span className="small muted">★ {r.rating}</span> : null}
          </Link>
          );
        })}
        {!shown.length && <div className="empty">Ничего не найдено</div>}
      </div>
    </>
  );
}
