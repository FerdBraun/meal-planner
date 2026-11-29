import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { recipeTable } from '../core/calc';
import { PROTEIN_LABEL, SLOT_LABEL } from '../core/types';
import { formatQty } from '../core/units';
import { Icon, Stepper, useToast } from '../components/ui';
import { deleteRecipe, duplicateRecipe, saveRecipe, useRecipe } from '../db/repo';
import { useAppData } from '../hooks';
import { plural } from './MenuPage';
import { formatKcal, isPP } from '../core/nutrition';
import { formatRub, recipeCost } from '../core/prices';

export default function RecipePage() {
  const { id } = useParams();
  const recipe = useRecipe(id);
  const { ingredients, plan, users, nutrition, prices, priceStore } = useAppData();
  const navigate = useNavigate();
  const toast = useToast();

  // По умолчанию — сколько порций этого блюда в текущем меню, иначе 1 порция × дни периода.
  const planPortions = useMemo(() => {
    if (!plan || !recipe) return 0;
    let total = 0;
    for (const m of plan.meals) {
      if (m.recipeId !== recipe.id) continue;
      const days = m.days.filter((d) => d < plan.days).length;
      for (const u of users) total += (m.portions[u.id] ?? 0) * days;
    }
    return total;
  }, [plan, recipe, users]);
  const [portions, setPortions] = useState<number | null>(null);
  const periodDays = plan?.days ?? 3;
  const effective = portions ?? (planPortions || periodDays);

  if (recipe === undefined || !ingredients) return null;
  if (!recipe || recipe.deletedAt) return <div className="empty">Рецепт не найден. <Link to="/recipes">К рецептам</Link></div>;

  const rows = recipeTable(recipe, effective, ingredients.map);
  const nut = nutrition.get(recipe.id);
  const per = nut?.perServing;
  const cost = prices ? recipeCost(recipe, ingredients.map, prices, priceStore) : null;
  const toggleFav = () => saveRecipe({ ...recipe, favorite: !recipe.favorite });

  return (
    <>
      <div className="page-head no-print">
        <button className="btn-ghost" onClick={() => navigate(-1)}><Icon name="back" /> Назад</button>
        <div className="row">
          <button className="icon-btn" aria-label="Избранное" onClick={toggleFav} style={recipe.favorite ? { color: 'var(--danger)' } : undefined}>
            <Icon name="heart" filled={recipe.favorite} />
          </button>
          <Link to={`/recipes/${recipe.id}/edit`} className="btn">Изменить</Link>
        </div>
      </div>

      {recipe.photo && <img className="recipe-photo" src={recipe.photo} alt="" />}
      <h1 style={{ marginBottom: 6 }}>{recipe.title}</h1>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        <span className="tag">{SLOT_LABEL[recipe.category]}</span>
        {per && recipe.category !== 'dessert' && isPP(per) && <span className="tag">ПП</span>}
        {recipe.protein && <span className="tag gray">{PROTEIN_LABEL[recipe.protein]}</span>}
        {recipe.timeMin ? <span className="tag gray">{recipe.timeMin} мин</span> : null}
        {recipe.equipment.map((e) => <span key={e} className="tag gray">{e}</span>)}
        {recipe.tempC ? <span className="tag gray">{recipe.tempC} °C{recipe.cookTimeMin ? `, ${recipe.cookTimeMin} мин` : ''}</span> : null}
        {recipe.tags.map((t) => <span key={t} className="tag gray">#{t}</span>)}
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <span className="small muted">Оценка:</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} className="btn-ghost icon-btn" aria-label={`${n} из 5`} style={{ minHeight: 36, color: n <= (recipe.rating ?? 0) ? 'var(--warn)' : 'var(--line)' }}
            onClick={() => saveRecipe({ ...recipe, rating: recipe.rating === n ? undefined : n })}>
            <Icon name="star" filled />
          </button>
        ))}
      </div>

      {per && per.kcal > 0 && (
        <div className="card">
          <div className="row between wrap">
            <h2 style={{ margin: 0 }}>{formatKcal(per.kcal)} <span className="small muted" style={{ fontWeight: 400 }}>в 1 порции</span></h2>
            {effective !== 1 && <span className="small muted">на {String(effective).replace('.', ',')}: {formatKcal(per.kcal * effective)}</span>}
          </div>
          <div className="macros">
            <div><b>{Math.round(per.protein)} г</b><span>белки</span></div>
            <div><b>{Math.round(per.fat)} г</b><span>жиры</span></div>
            <div><b>{Math.round(per.carbs)} г</b><span>углеводы</span></div>
          </div>
          {cost && cost.perServing > 0 && (
            <p className="small" style={{ margin: '8px 0 0' }}>
              ≈ {formatRub(cost.perServing)} за порцию <span className="muted">({prices?.stores[priceStore]?.name}{cost.missing ? `, без цены: ${cost.missing}` : ''})</span>
            </p>
          )}
          {nut.missing.length > 0 && (
            <p className="small muted" style={{ margin: '8px 0 0' }}>Без учёта: {nut.missing.join(', ')} — нет данных о калорийности. Их можно добавить в Настройки → Продукты.</p>
          )}
        </div>
      )}

      <div className="card">
        <div className="row between wrap" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Ингредиенты</h2>
          <div className="row small">
            <span className="muted">порций:</span>
            <Stepper value={effective} step={1} min={1} onChange={setPortions} label="Порций" />
          </div>
        </div>
        <div className="chips no-print" style={{ marginBottom: 8 }}>
          <button className={`chip ${effective === 1 ? 'on' : ''}`} onClick={() => setPortions(1)}>1 порция</button>
          <button className={`chip ${effective === users.length ? 'on' : ''}`} onClick={() => setPortions(Math.max(1, users.length))}>на день ({users.length})</button>
          <button className={`chip ${effective === periodDays ? 'on' : ''}`} onClick={() => setPortions(periodDays)}>на {periodDays} {plural(periodDays, ['день', 'дня', 'дней'])}</button>
          {planPortions > 0 && (
            <button className={`chip ${effective === planPortions ? 'on' : ''}`} onClick={() => setPortions(planPortions)}>как в меню ({planPortions})</button>
          )}
        </div>
        <table className="qty-table">
          <thead>
            <tr><th>Продукт</th><th className="num">1 порция</th><th className="num">{effective === 1 ? '' : `На ${String(effective).replace('.', ',')}`}</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const ing = ingredients.map.get(r.item.ingredientId);
              return (
                <tr key={i}>
                  <td>{r.name}{ing?.edibleNote ? <span className="muted small"> ({ing.edibleNote})</span> : null}</td>
                  <td className="num">{r.perPortion == null ? 'по вкусу' : formatQty(r.perPortion, r.item.unit)}</td>
                  <td className="num">{effective === 1 ? '' : r.total == null ? '' : formatQty(r.total, r.item.unit)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="small muted" style={{ marginTop: 8 }}>
          Исходный рецепт рассчитан на {recipe.servings} {plural(recipe.servings, ['порцию', 'порции', 'порций'])}.
        </p>
      </div>

      <div className="card">
        <h2>Приготовление</h2>
        {recipe.steps.length ? (
          <ol className="steps">{recipe.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        ) : (
          <p className="muted">Шаги не заполнены.</p>
        )}
      </div>

      {(recipe.notes || recipe.sourceUrl || recipe.lastCookedAt) && (
        <div className="card small">
          {recipe.notes && <p style={{ whiteSpace: 'pre-wrap' }}>{recipe.notes}</p>}
          {recipe.lastCookedAt && <p className="muted">Последний раз в меню: {new Date(recipe.lastCookedAt).toLocaleDateString('ru-RU')}</p>}
          {recipe.sourceUrl && <p><a href={recipe.sourceUrl} target="_blank" rel="noreferrer">Источник рецепта</a></p>}
        </div>
      )}

      <div className="row wrap no-print">
        <button className="grow" onClick={async () => { const nid = await duplicateRecipe(recipe); toast('Копия создана'); navigate(`/recipes/${nid}/edit`); }}>
          <Icon name="copy" /> Копировать
        </button>
        <button className="grow" onClick={() => window.print()}>Печать</button>
        <button className="grow btn-danger" onClick={async () => {
          if (!confirm(`Удалить рецепт «${recipe.title}»?`)) return;
          await deleteRecipe(recipe.id);
          toast('Рецепт удалён');
          navigate('/recipes');
        }}>Удалить</button>
      </div>
    </>
  );
}
