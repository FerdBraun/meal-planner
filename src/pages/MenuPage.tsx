import { useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, newId } from '../core/generator';
import { ALL, SLOT_LABEL, SLOTS, type Ingredient, type Meal, type Plan, type Recipe, type Slot, type User } from '../core/types';
import { formatDate, Icon, Sheet, Stepper, useToast } from '../components/ui';
import {
  addMeal, commitPlanToHistory, fitPlanPortions, generatePlan, removeMeal, replacePlanMeal, savePlan, splitMealDay, today, updateMeal,
} from '../db/repo';
import { isConnectionLost, reloadOnce } from '../db/recovery';
import { useAppData, useShoppingLists } from '../hooks';
import { recipeTable } from '../core/calc';
import { dayTotals, formatKcal, formatMacros, type Macros, type RecipeNutrition } from '../core/nutrition';
import { formatQty } from '../core/units';
import { formatRub, needsCost } from '../core/prices';

const DAY_OPTIONS = [1, 3, 5, 7];

export default function MenuPage() {
  const { ready, settings, users, recipes, recipeMap, nutrition, ingredients, plan, prices, priceStore } = useAppData();
  const lists = useShoppingLists(plan);
  const toast = useToast();
  const [editing, setEditing] = useState<{ mealId: string; day: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [customDays, setCustomDays] = useState('');

  if (!ready || !settings) return null;

  const days = plan?.days ?? settings.defaultDays;
  const startDate = plan?.startDate ?? today();

  const run = async (fn: () => Promise<unknown>, msg?: string) => {
    setBusy(true);
    try {
      await fn();
      if (msg) toast(msg);
    } catch (e) {
      if (isConnectionLost(e) && reloadOnce()) return;
      toast(`Не получилось: ${(e as Error)?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  const setDays = (n: number) => {
    if (!Number.isFinite(n) || n < 1 || n > 31) return;
    if (plan) void savePlan({ ...plan, days: n, savedAt: null });
    else void generatePlan(n, startDate);
  };

  const newPlan = () => {
    const next = plan ? addDays(plan.startDate, plan.days) : today();
    void run(() => generatePlan(plan?.days ?? settings.defaultDays, next), 'Новое меню составлено');
  };

  const all = lists?.lists[ALL];
  const totals = plan ? dayTotals(plan, nutrition, users) : [];
  const hasGoals = users.some((u) => u.goals?.kcal);
  const cost = plan && lists && ingredients ? needsCost(lists.needs[ALL] ?? [], ingredients.map, prices, priceStore) : null;
  const perDay = cost && plan ? cost.total / plan.days : 0;
  const budget = settings.budgetPerDay ?? null;
  const editMeal = editing && plan ? plan.meals.find((m) => m.id === editing.mealId) : undefined;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Меню</h1>
          {plan && (
            <div className="sub">
              {formatDate(plan.startDate, { day: 'numeric', month: 'long' })} — {formatDate(addDays(plan.startDate, plan.days - 1), { day: 'numeric', month: 'long' })}
              {' · '}
              {plan.days} {plural(plan.days, ['день', 'дня', 'дней'])}
            </div>
          )}
        </div>
      </div>

      <div className="card stack">
        <div>
          <h3>Период</h3>
          <div className="chips">
            {DAY_OPTIONS.map((n) => (
              <button key={n} className={`chip ${days === n ? 'on' : ''}`} onClick={() => setDays(n)}>
                {n} {plural(n, ['день', 'дня', 'дней'])}
              </button>
            ))}
            <input
              style={{ width: 90, minHeight: 36, padding: '4px 10px' }}
              inputMode="numeric"
              placeholder="другое"
              value={customDays}
              onChange={(e) => setCustomDays(e.target.value.replace(/\D/g, ''))}
              onBlur={() => {
                if (customDays) setDays(Number(customDays));
                setCustomDays('');
              }}
            />
          </div>
        </div>
        <label className="field">
          <span>Начало</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => e.target.value && (plan ? savePlan({ ...plan, startDate: e.target.value }) : generatePlan(days, e.target.value))}
          />
        </label>
        <div className="row wrap">
          {!plan ? (
            <button className="btn-primary grow" disabled={busy} onClick={() => run(() => generatePlan(days, startDate), 'Меню составлено')}>
              Составить меню
            </button>
          ) : (
            <>
              <button className="btn-primary grow" disabled={busy} onClick={() => run(() => generatePlan(plan.days, plan.startDate, plan), 'Меню обновлено, закреплённое осталось')}>
                <Icon name="refresh" /> Обновить всё меню
              </button>
              <button className="grow" disabled={busy} onClick={() => run(() => commitPlanToHistory(plan), 'Меню сохранено в историю')}>
                {plan.savedAt ? 'Сохранено ✓' : 'Сохранить меню'}
              </button>
            </>
          )}
        </div>
        {plan && (
          <div className="row between small">
            <span className="muted">Закреплённые блюда <Icon name="pin" size={14} /> при обновлении не меняются</span>
            <button className="btn-ghost btn-small" onClick={newPlan} disabled={busy}>Следующий период →</button>
          </div>
        )}
        {plan && hasGoals && (
          <button className="btn-small" disabled={busy} onClick={() => run(() => fitPlanPortions(plan), 'Порции подогнаны под цель')}>
            Подогнать порции под калории
          </button>
        )}
      </div>

      {plan && all && (
        <Link to="/shopping" className="card row between" style={{ color: 'inherit' }}>
          <div>
            <div style={{ fontWeight: 600 }}>Покупки</div>
            <div className="small muted">
              {all.remaining ? `Осталось купить ${all.remaining} из ${all.total}` : all.total ? 'Всё куплено' : 'Список пуст'}
              {all.checkHome.length ? ` · проверить дома: ${all.checkHome.length}` : ''}
            </div>
          </div>
          <Icon name="cart" />
        </Link>
      )}

      {plan && cost && cost.total > 0 && (
        <div className="card">
          <div className="row between">
            <div style={{ fontWeight: 600 }}>Стоимость меню ≈ {formatRub(cost.total)}</div>
            <span className="small muted">{formatRub(perDay)} в день</span>
          </div>
          {budget ? (
            <>
              <div className={`goal-bar ${perDay > budget * 1.03 ? 'over' : ''}`}><i style={{ width: `${Math.min(100, (perDay / budget) * 100)}%` }} /></div>
              <div className="small muted" style={{ marginTop: 4 }}>
                Бюджет {formatRub(budget)} в день{perDay > budget * 1.03 ? ` — превышен на ${formatRub(perDay - budget)}` : ''}
              </div>
            </>
          ) : null}
          <div className="small muted" style={{ marginTop: 4 }}>
            По ценам: {prices?.stores[priceStore]?.name ?? 'нет данных'}{prices ? ` от ${new Date(prices.updatedAt).toLocaleDateString('ru-RU')}` : ''}
            {cost.missing.length ? ` · без цены: ${cost.missing.length}` : ''}. Всё, что уже есть дома, тоже посчитано.
          </div>
        </div>
      )}

      {!plan && (
        <div className="empty">
          <p>Меню ещё нет.</p>
          <p className="small">Выберите период и нажмите «Составить меню» — блюда подберутся из библиотеки рецептов с учётом предпочтений и истории.</p>
        </div>
      )}

      {plan && Array.from({ length: plan.days }, (_, d) => (
        <DayBlock key={d} plan={plan} day={d} users={users} recipeMap={recipeMap} enabled={settings.enabledSlots}
          nutrition={nutrition} totals={totals[d] ?? {}}
          onEdit={(mealId) => setEditing({ mealId, day: d })}
          onAdd={async (slot) => {
            const portions: Record<string, number> = {};
            for (const u of users) if ((u.portions[slot] ?? 0) > 0) portions[u.id] = u.portions[slot];
            if (!Object.keys(portions).length && users[0]) portions[users[0].id] = 1;
            const meal: Meal = { id: newId(), slot, recipeId: null, days: [d], portions, pinned: false };
            await addMeal(plan, meal);
            setEditing({ mealId: meal.id, day: d });
          }}
        />
      ))}

      {plan && editMeal && editing && (
        <MealSheet plan={plan} meal={editMeal} day={editing.day} users={users} recipes={recipes}
          nutrition={nutrition} ingredients={ingredients?.map ?? new Map()}
          onClose={() => setEditing(null)}
          onSplit={async () => {
            const id = await splitMealDay(plan, editMeal.id, editing.day);
            if (id) setEditing({ mealId: id, day: editing.day });
          }}
        />
      )}
    </>
  );
}

function DayBlock({ plan, day, users, recipeMap, enabled, nutrition, totals, onEdit, onAdd }: {
  plan: Plan; day: number; users: User[]; recipeMap: Map<string, Recipe>; enabled: Record<Slot, boolean>;
  nutrition: Map<string, RecipeNutrition>; totals: Record<string, Macros>;
  onEdit: (mealId: string) => void; onAdd: (slot: Slot) => void;
}) {
  const date = addDays(plan.startDate, day);
  const slots = SLOTS.filter((s) => enabled[s] || plan.meals.some((m) => m.slot === s && m.days.includes(day)));
  return (
    <section>
      <div className="day-title">
        <b>День {day + 1}</b>
        <span className="muted small">{formatDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}</span>
      </div>
      <div className="card flat">
        {slots.map((slot) => {
          const meals = plan.meals.filter((m) => m.slot === slot && m.days.includes(day));
          return (
            <div key={slot}>
              {meals.map((m) => {
                const r = m.recipeId ? recipeMap.get(m.recipeId) : undefined;
                const eaters = users.filter((u) => (m.portions[u.id] ?? 0) > 0);
                const kcal = m.recipeId ? nutrition.get(m.recipeId)?.perServing.kcal ?? 0 : 0;
                return (
                  <div key={m.id} className={`meal ${r ? '' : 'empty'}`} onClick={() => onEdit(m.id)} role="button">
                    <div className="slot">{SLOT_LABEL[slot]}</div>
                    <div className="grow">
                      <div className="name">{r?.title ?? 'Блюдо не выбрано'}</div>
                      <div className="small muted">
                        {eaters.map((u) => {
                          const p = m.portions[u.id];
                          return `${u.name}${p !== 1 ? ` ×${String(p).replace('.', ',')}` : ''}${kcal > 0 ? ` ${Math.round(kcal * p)} ккал` : ''}`;
                        }).join(' · ') || 'никто не ест'}
                        {m.days.length > 1 && ` · на ${m.days.length} ${plural(m.days.length, ['день', 'дня', 'дней'])}`}
                      </div>
                    </div>
                    {m.pinned && <span className="muted"><Icon name="pin" size={18} /></span>}
                  </div>
                );
              })}
              {meals.length === 0 && (
                <div className="meal empty" role="button" onClick={() => onAdd(slot)}>
                  <div className="slot">{SLOT_LABEL[slot]}</div>
                  <div className="grow name">+ добавить</div>
                </div>
              )}
            </div>
          );
        })}
        {users.filter((u) => totals[u.id]).map((u) => <DayGoal key={u.id} user={u} total={totals[u.id]} />)}
      </div>
    </section>
  );
}

function DayGoal({ user, total }: { user: User; total: Macros }) {
  const goal = user.goals?.kcal;
  const pct = goal ? total.kcal / goal : 0;
  return (
    <div className="day-goal">
      <div className="row between">
        <b>{user.name}</b>
        <span>{Math.round(total.kcal).toLocaleString('ru-RU')}{goal ? ` / ${goal.toLocaleString('ru-RU')}` : ''} ккал</span>
      </div>
      {goal ? <div className={`goal-bar ${pct > 1.07 ? 'over' : ''}`}><i style={{ width: `${Math.min(100, pct * 100)}%` }} /></div> : null}
      <div className="muted small" style={{ marginTop: 3 }}>
        {formatMacros(total)}
        {user.goals ? ` (цель ${user.goals.protein} · ${user.goals.fat} · ${user.goals.carbs})` : ''}
      </div>
    </div>
  );
}

function MealSheet({ plan, meal, day, users, recipes, nutrition, ingredients, onClose, onSplit }: {
  plan: Plan; meal: Meal; day: number; users: User[]; recipes: Recipe[];
  nutrition: Map<string, RecipeNutrition>; ingredients: Map<string, Ingredient>;
  onClose: () => void; onSplit: () => void;
}) {
  const [query, setQuery] = useState('');
  const [allCats, setAllCats] = useState(false);
  const save = (patch: Partial<Meal>) => updateMeal(plan, { ...meal, ...patch });
  const current = recipes.find((r) => r.id === meal.recipeId);
  const per = current ? nutrition.get(current.id)?.perServing : undefined;
  const eaters = users.filter((u) => (meal.portions[u.id] ?? 0) > 0);
  const q = query.trim().toLowerCase();
  const options = recipes
    .filter((r) => (allCats || r.category === meal.slot) && (!q || r.title.toLowerCase().includes(q)))
    .slice(0, 60);

  return (
    <Sheet title={`${SLOT_LABEL[meal.slot]} · день ${day + 1}`} onClose={onClose}>
      <div className="stack">
        <div className="card">
          <div className="row between">
            <div className="grow">
              <div style={{ fontWeight: 600 }}>{current?.title ?? 'Блюдо не выбрано'}</div>
              {current && <Link to={`/recipes/${current.id}`} className="small">Открыть рецепт</Link>}
            </div>
            <button className={`btn-small ${meal.pinned ? 'btn-primary' : ''}`} onClick={() => save({ pinned: !meal.pinned })}>
              <Icon name="pin" size={16} /> {meal.pinned ? 'Закреплено' : 'Закрепить'}
            </button>
          </div>
          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn-small" onClick={() => replacePlanMeal(plan, meal.id)}>
              <Icon name="refresh" size={16} /> Заменить это блюдо
            </button>
            {meal.days.length > 1 && (
              <button className="btn-small" onClick={onSplit}>Только день {day + 1}</button>
            )}
          </div>
          {meal.days.length > 1 && (
            <p className="small muted" style={{ marginTop: 8 }}>
              Блюдо готовится сразу на {meal.days.length} {plural(meal.days.length, ['день', 'дня', 'дней'])}. Изменения действуют на все эти дни; «Только день {day + 1}» отделит этот день.
            </p>
          )}
        </div>

        <div className="card stack">
          <h3>Кто ест и сколько порций в день</h3>
          {users.map((u) => (
            <div key={u.id} className="row between">
              <span>{u.name}</span>
              <Stepper value={meal.portions[u.id] ?? 0} step={0.25} label={`Порции: ${u.name}`}
                onChange={(v) => {
                  const portions = { ...meal.portions };
                  if (v > 0) portions[u.id] = v;
                  else delete portions[u.id];
                  void save({ portions });
                }} />
            </div>
          ))}
          <div>
            <h3>Дни</h3>
            <div className="chips">
              {Array.from({ length: plan.days }, (_, d) => (
                <button key={d} className={`chip ${meal.days.includes(d) ? 'on' : ''}`}
                  onClick={() => {
                    const next = meal.days.includes(d) ? meal.days.filter((x) => x !== d) : [...meal.days, d].sort((a, b) => a - b);
                    if (next.length) void save({ days: next });
                  }}>
                  День {d + 1}
                </button>
              ))}
            </div>
          </div>
        </div>

        {current && eaters.length > 0 && (
          <div className="card stack">
            <h3>Сколько кому положить</h3>
            {eaters.map((u) => {
              const p = meal.portions[u.id];
              return (
                <div key={u.id}>
                  <div className="row between">
                    <b>{u.name}{p !== 1 ? ` · ${String(p).replace('.', ',')} порции` : ''}</b>
                    {per && per.kcal > 0 && <span className="small">{formatKcal(per.kcal * p)}</span>}
                  </div>
                  {per && per.kcal > 0 && (
                    <div className="small muted">{formatMacros({ ...per, protein: per.protein * p, fat: per.fat * p, carbs: per.carbs * p })}</div>
                  )}
                  <ul className="grams">
                    {recipeTable(current, p, ingredients).filter((r) => r.total != null).map((r, i) => (
                      <li key={i}><span>{r.name}</span><span className="muted">{formatQty(roundGrams(r.total!, r.item.unit), r.item.unit)}</span></li>
                    ))}
                  </ul>
                </div>
              );
            })}
            <p className="small muted" style={{ margin: 0 }}>Граммовки продуктов на один день, до готовки.</p>
          </div>
        )}

        <div className="card stack">
          <h3>Выбрать рецепт</h3>
          <input placeholder="Поиск" value={query} onChange={(e) => setQuery(e.target.value)} />
          <label className="row small muted">
            <input type="checkbox" checked={allCats} onChange={(e) => setAllCats(e.target.checked)} /> Показывать все категории
          </label>
          <div className="card flat" style={{ marginBottom: 0 }}>
            {options.map((r) => (
              <div key={r.id} className="list-item" role="button" onClick={() => save({ recipeId: r.id })}
                style={r.id === meal.recipeId ? { background: 'var(--accent-soft)' } : undefined}>
                <div className="grow">
                  <div className="title">{r.title}</div>
                  <div className="small muted">
                    {[nutrition.get(r.id)?.perServing.kcal ? `${Math.round(nutrition.get(r.id)!.perServing.kcal)} ккал` : '', r.timeMin ? `${r.timeMin} мин` : '', r.equipment.join(', '), r.favorite ? '♥' : ''].filter(Boolean).join(' · ')}
                  </div>
                </div>
                {r.id === meal.recipeId && <span className="tag">выбрано</span>}
              </div>
            ))}
            {!options.length && <div className="empty small">Нет рецептов</div>}
          </div>
        </div>

        <button className="btn-danger btn-block" onClick={() => { void removeMeal(plan, meal.id); onClose(); }}>
          Убрать блюдо из меню
        </button>
      </div>
    </Sheet>
  );
}

/** В подсказке «сколько положить» граммы от 10 и больше — целыми. */
function roundGrams(q: number, unit: string): number {
  return (unit === 'g' || unit === 'ml') && q >= 10 ? Math.round(q) : q;
}

export function plural(n: number, forms: [string, string, string]) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
  return forms[2];
}
