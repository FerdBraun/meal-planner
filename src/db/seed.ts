import type { Category, Ingredient, PantryStatus, Protein, Recipe, Slot, Unit } from '../core/types';

export const SEED_CATEGORIES: [string, string][] = [
  ['cat-meat', 'Мясо и рыба'],
  ['cat-dairy', 'Молочные и растительные продукты'],
  ['cat-veg', 'Овощи, фрукты и ягоды'],
  ['cat-grocery', 'Крупы, семена и бакалея'],
  ['cat-sweets', 'Сладости и перекусы'],
  ['cat-drinks', 'Напитки'],
  ['cat-spices', 'Специи и приправы'],
  ['cat-other', 'Другое'],
];

export function seedCategories(now: number): Category[] {
  return SEED_CATEGORIES.map(([id, name], i) => ({ id, name, order: i + 1, updatedAt: now }));
}

type CatalogRow = [name: string, cat: string, unit: Unit, edibleNote?: string, alternatives?: string[]];

/** Справочник продуктов. Названия — как в списке покупок. */
export const CATALOG: CatalogRow[] = [
  ['Куриное филе', 'cat-meat', 'g'],
  ['Куриные бёдра', 'cat-meat', 'g'],
  ['Филе грудки индейки', 'cat-meat', 'g'],
  ['Фарш из индейки', 'cat-meat', 'g'],
  ['Говядина', 'cat-meat', 'g'],
  ['Фарш говяжий', 'cat-meat', 'g'],
  ['Лосось', 'cat-meat', 'g'],
  ['Треска', 'cat-meat', 'g'],
  ['Минтай', 'cat-meat', 'g'],
  ['Тунец консервированный', 'cat-meat', 'g'],
  ['Креветки', 'cat-meat', 'g'],
  ['Яйца', 'cat-dairy', 'pcs'],
  ['Греческий йогурт 2%', 'cat-dairy', 'g'],
  ['Творог 5%', 'cat-dairy', 'g'],
  ['Planto банан', 'cat-dairy', 'ml'],
  ['Молоко', 'cat-dairy', 'ml'],
  ['Молоко для кофе', 'cat-dairy', 'ml'],
  ['Сметана', 'cat-dairy', 'g'],
  ['Сливочное масло', 'cat-dairy', 'g'],
  ['Сыр твёрдый', 'cat-dairy', 'g'],
  ['Фета', 'cat-dairy', 'g'],
  ['Бананы', 'cat-veg', 'g', 'без кожуры'],
  ['Голубика', 'cat-veg', 'g', undefined, ['другая ягода', 'яблоко', 'хурма']],
  ['Авокадо', 'cat-veg', 'g', 'мякоти'],
  ['Картофель', 'cat-veg', 'g'],
  ['Морковь', 'cat-veg', 'g'],
  ['Лук репчатый', 'cat-veg', 'g'],
  ['Чеснок', 'cat-veg', 'clove'],
  ['Помидоры', 'cat-veg', 'g'],
  ['Помидоры черри', 'cat-veg', 'g'],
  ['Огурцы', 'cat-veg', 'g'],
  ['Болгарский перец', 'cat-veg', 'g'],
  ['Брокколи', 'cat-veg', 'g'],
  ['Кабачки', 'cat-veg', 'g'],
  ['Шампиньоны', 'cat-veg', 'g'],
  ['Укроп', 'cat-veg', 'bunch'],
  ['Петрушка', 'cat-veg', 'bunch'],
  ['Лимон', 'cat-veg', 'pcs'],
  ['Лимонный сок', 'cat-veg', 'g'],
  ['Рис басмати', 'cat-grocery', 'g'],
  ['Рис', 'cat-grocery', 'g'],
  ['Гречка', 'cat-grocery', 'g'],
  ['Булгур', 'cat-grocery', 'g'],
  ['Чечевица красная', 'cat-grocery', 'g'],
  ['Овсяные хлопья', 'cat-grocery', 'g'],
  ['Паста', 'cat-grocery', 'g'],
  ['Мука пшеничная', 'cat-grocery', 'g'],
  ['Семена чиа', 'cat-grocery', 'g'],
  ['Оливковое масло', 'cat-grocery', 'g'],
  ['Растительное масло', 'cat-grocery', 'ml'],
  ['Томатная паста', 'cat-grocery', 'g'],
  ['Мёд', 'cat-grocery', 'g'],
  ['Сахар', 'cat-grocery', 'g'],
  ['Kinder Молочный ломтик', 'cat-sweets', 'pcs'],
  ['Milky Way 26 г', 'cat-sweets', 'pcs'],
  ['Kinder Chocolate', 'cat-sweets', 'pcs'],
  ['Kinder Bueno', 'cat-sweets', 'pcs'],
  ['Choco Pie', 'cat-sweets', 'pcs'],
  ['Snickers Minis', 'cat-sweets', 'pcs'],
  ['Зефир', 'cat-sweets', 'pcs'],
  ['Пастила', 'cat-sweets', 'g'],
  ['Мармелад', 'cat-sweets', 'g'],
  ['Молочный шоколад', 'cat-sweets', 'g'],
  ['Горький шоколад', 'cat-sweets', 'g'],
  ['Халва подсолнечная', 'cat-sweets', 'g'],
  ['Ванильное мороженое', 'cat-dairy', 'g'],
  ['Финики', 'cat-grocery', 'g'],
  ['Кофе', 'cat-drinks', 'taste'],
  ['Чай', 'cat-drinks', 'taste'],
  ['Соль', 'cat-spices', 'taste'],
  ['Чёрный перец', 'cat-spices', 'taste'],
  ['Паприка', 'cat-spices', 'taste'],
  ['Сушёный чеснок', 'cat-spices', 'taste'],
  ['Ванилин', 'cat-spices', 'taste'],
  ['Зира', 'cat-spices', 'taste'],
  ['Корица', 'cat-spices', 'taste'],
  ['Лавровый лист', 'cat-spices', 'taste'],
  ['Карри', 'cat-spices', 'taste'],
  ['Разрыхлитель', 'cat-grocery', 'tsp'],
  ['Кефир', 'cat-dairy', 'ml'],
  ['Сливки 20%', 'cat-dairy', 'ml'],
  ['Пармезан', 'cat-dairy', 'g'],
  ['Курица', 'cat-meat', 'g'],
  ['Свинина', 'cat-meat', 'g'],
  ['Фарш свино-говяжий', 'cat-meat', 'g'],
  ['Бекон', 'cat-meat', 'g'],
  ['Яблоки', 'cat-veg', 'pcs'],
  ['Тыква', 'cat-veg', 'g'],
  ['Капуста белокочанная', 'cat-veg', 'g'],
  ['Свёкла', 'cat-veg', 'g'],
  ['Огурцы солёные', 'cat-veg', 'g'],
  ['Манная крупа', 'cat-grocery', 'g'],
  ['Пшено', 'cat-grocery', 'g'],
  ['Перловка', 'cat-grocery', 'g'],
  ['Горох колотый', 'cat-grocery', 'g'],
  ['Нут', 'cat-grocery', 'g'],
  ['Фасоль красная консервированная', 'cat-grocery', 'g'],
  ['Лапша яичная', 'cat-grocery', 'g'],
  ['Рис для ризотто', 'cat-grocery', 'g'],
  ['Томаты в собственном соку', 'cat-grocery', 'g'],
  ['Соевый соус', 'cat-grocery', 'ml'],
  ['Хлеб', 'cat-grocery', 'pcs'],
];

export function ingredientId(name: string): string {
  return `ing:${name.trim().toLowerCase().replace(/ё/g, 'е')}`;
}

export function seedIngredients(now: number): Ingredient[] {
  return CATALOG.map(([name, categoryId, unit, edibleNote, alternatives]) => ({
    id: ingredientId(name),
    name,
    categoryId,
    unit,
    ...(edibleNote ? { edibleNote } : {}),
    ...(alternatives ? { alternatives } : {}),
    updatedAt: now,
  }));
}

/** Угадывает категорию нового продукта по названию. */
export function guessCategory(name: string): string {
  const n = name.toLowerCase();
  //  в JS не работает с кириллицей — границу слова задаём через (?![а-яё]).
  const rules: [RegExp, string][] = [
    [/вино|сок(?![а-яё])|соки|вода|компот|морс|кофе|чай(?![а-яё])/, 'cat-drinks'],
    [/болгар|сладк\S* перец|перец болг|чили|халапень|веточ|заморож|маслин|каперс|овощн/, 'cat-veg'],
    [/анчоус|сельд|скумбр|фрикадел/, 'cat-meat'],
    [/горчи|бульон|кетчуп|майонез|тахини|сухар|фунчоз|лазань|дрожж|варен|багет|изюм|финик|клюкв|миндал|кокос|кунжут|курага|чернослив|инжир|ананасы конс/, 'cat-grocery'],
    [/сушен|сушён|молот|специ|приправ|соль|перец|перцев|паприк|ванил|кориц|зира|кумин|куркум|орегано|лавров|карри|хмели|шафран|травы|мускат|гвоздик/, 'cat-spices'],
    [/кур|индей|говя|свин|баран|фарш|лосос|сёмг|семг|форел|рыб|тунец|кревет|треск|минтай|хек|мяс|бекон|ветчин|колбас|печень/, 'cat-meat'],
    [/молок|йогурт|творог|сыр|брынз|фета|сливк|кефир|сметан|сливочн|planto|ряженк|моцарел|пармезан|яйц|яйко|мороженое/, 'cat-dairy'],
    [/kinder|milky|шокол|конфет|печенье|батончик|зефир|мармелад|пудра/, 'cat-sweets'],
    [/рис|греч|круп|мук|макарон|паст|спагет|овсян|хлоп|семен|семя|семеч|чиа|масло|мёд|мед(?![а-яё])|сахар|орех|хлеб|булгур|киноа|чечев|нут(?![а-яё])|фасол|горох|соус|уксус|крахмал|разрыхл|сода|пшено|перлов|лапш/, 'cat-grocery'],
    [/картоф|морков|лук|чеснок|помид|томат|огур|капуст|брокк|кабач|цукин|баклаж|тыкв|свекл|свёкл|шпинат|салат|зелен|укроп|петруш|кинз|базилик|мят|розмарин|тимьян|имбир|гриб|шампин|яблок|банан|ягод|голуб|клубн|малин|лимон|лайм|апельс|ананас|персик|авокад|хурм|груш|киви|виноград|редис|сельдер|перец/, 'cat-veg'],
  ];
  for (const [re, cat] of rules) if (re.test(n)) return cat;
  return 'cat-other';
}

export interface SeedRecipe {
  title: string;
  category: Slot;
  servings: number;
  items: { name: string; qty: number | null; unit: Unit }[];
  steps: string[];
  timeMin?: number;
  equipment?: string[];
  tempC?: number;
  cookTimeMin?: number;
  protein?: Protein;
  side?: string;
  tags?: string[];
  notes?: string;
  sourceUrl?: string;
}

/** Блюда из образцов списков друга — граммовки на 1 порцию взяты из его недельных списков. */
export const OWN_RECIPES: SeedRecipe[] = [
  {
    title: 'Чиа-пудинг с йогуртом, бананом и ягодами',
    category: 'breakfast',
    servings: 1,
    items: [
      { name: 'Семена чиа', qty: 20, unit: 'g' },
      { name: 'Planto банан', qty: 150, unit: 'ml' },
      { name: 'Греческий йогурт 2%', qty: 160, unit: 'g' },
      { name: 'Бананы', qty: 100, unit: 'g' },
      { name: 'Голубика', qty: 50, unit: 'g' },
      { name: 'Мёд', qty: 7, unit: 'g' },
      { name: 'Ванилин', qty: null, unit: 'taste' },
    ],
    steps: [
      'Смешать семена чиа с Planto, мёдом и щепоткой ванилина, хорошо размешать.',
      'Через 5 минут размешать ещё раз, чтобы не было комков, и убрать в холодильник на ночь (минимум на 3 часа).',
      'Утром выложить сверху греческий йогурт.',
      'Нарезать банан, добавить ягоды или другой фрукт.',
    ],
    timeMin: 10,
    equipment: ['Без готовки'],
    protein: 'dairy',
    tags: ['заранее', 'без готовки'],
    notes: 'Можно сразу приготовить на 3 дня в отдельных баночках.',
  },
  {
    title: 'Курица с картофелем и овощным салатом',
    category: 'lunch',
    servings: 1,
    items: [
      { name: 'Куриное филе', qty: 200, unit: 'g' },
      { name: 'Картофель', qty: 350, unit: 'g' },
      { name: 'Оливковое масло', qty: 8, unit: 'g' },
      { name: 'Греческий йогурт 2%', qty: 100, unit: 'g' },
      { name: 'Огурцы', qty: 100, unit: 'g' },
      { name: 'Помидоры', qty: 70, unit: 'g' },
      { name: 'Чеснок', qty: 1, unit: 'clove' },
      { name: 'Соль', qty: null, unit: 'taste' },
      { name: 'Паприка', qty: null, unit: 'taste' },
    ],
    steps: [
      'Картофель нарезать дольками, перемешать с половиной масла, солью и паприкой.',
      'Курицу нарезать, посолить, добавить паприку и оставшееся масло.',
      'Запечь картофель в аэрогриле при 200 °C 10 минут, добавить курицу и готовить ещё 15 минут, один раз перемешав.',
      'Нарезать огурцы и помидоры.',
      'Для соуса смешать йогурт с измельчённым чесноком и щепоткой соли.',
      'Разложить по контейнерам: картофель, курица, салат, соус отдельно.',
    ],
    timeMin: 40,
    equipment: ['Аэрогриль'],
    tempC: 200,
    cookTimeMin: 25,
    protein: 'chicken',
    side: 'картофель',
    tags: ['контейнеры'],
  },
  {
    title: 'Лосось с брокколи, кабачками и фетой',
    category: 'dinner',
    servings: 1,
    items: [
      { name: 'Лосось', qty: 170, unit: 'g' },
      { name: 'Брокколи', qty: 150, unit: 'g' },
      { name: 'Кабачки', qty: 150, unit: 'g' },
      { name: 'Помидоры черри', qty: 100, unit: 'g' },
      { name: 'Фета', qty: 25, unit: 'g' },
      { name: 'Оливковое масло', qty: 2, unit: 'g' },
      { name: 'Лимонный сок', qty: 10, unit: 'g' },
      { name: 'Укроп', qty: null, unit: 'taste' },
      { name: 'Соль', qty: null, unit: 'taste' },
      { name: 'Чёрный перец', qty: null, unit: 'taste' },
    ],
    steps: [
      'Брокколи разобрать на соцветия, кабачок нарезать полукружьями, черри разрезать пополам.',
      'Овощи перемешать с маслом, солью и перцем.',
      'Лосось посолить, сбрызнуть лимонным соком.',
      'Выложить рыбу и овощи на противень или в аэрогриль, готовить при 190 °C 15–18 минут.',
      'Посыпать раскрошенной фетой и рубленым укропом.',
    ],
    timeMin: 30,
    equipment: ['Аэрогриль'],
    tempC: 190,
    cookTimeMin: 18,
    protein: 'fish',
    side: 'овощи',
  },
  {
    title: 'Индейка с рисом басмати и овощами',
    category: 'lunch',
    servings: 1,
    items: [
      { name: 'Филе грудки индейки', qty: 250, unit: 'g' },
      { name: 'Рис басмати', qty: 90, unit: 'g' },
      { name: 'Болгарский перец', qty: 100, unit: 'g' },
      { name: 'Морковь', qty: 100, unit: 'g' },
      { name: 'Оливковое масло', qty: 10, unit: 'g' },
      { name: 'Сушёный чеснок', qty: null, unit: 'taste' },
      { name: 'Паприка', qty: null, unit: 'taste' },
      { name: 'Соль', qty: null, unit: 'taste' },
    ],
    steps: [
      'Рис промыть и отварить в подсоленной воде по инструкции на упаковке.',
      'Индейку нарезать кусочками, приправить солью, паприкой и сушёным чесноком.',
      'Обжарить индейку на сковороде с маслом 6–8 минут до готовности.',
      'Добавить нарезанные морковь и перец, тушить ещё 7 минут под крышкой.',
      'Подавать с рисом.',
    ],
    timeMin: 35,
    equipment: ['Сковорода', 'Кастрюля'],
    protein: 'turkey',
    side: 'рис',
  },
  {
    title: 'Курица с картофелем, авокадо и овощами',
    category: 'dinner',
    servings: 1,
    items: [
      { name: 'Куриное филе', qty: 300, unit: 'g' },
      { name: 'Картофель', qty: 400, unit: 'g' },
      { name: 'Авокадо', qty: 80, unit: 'g' },
      { name: 'Помидоры', qty: 150, unit: 'g' },
      { name: 'Огурцы', qty: 100, unit: 'g' },
      { name: 'Оливковое масло', qty: 15, unit: 'g' },
      { name: 'Соль', qty: null, unit: 'taste' },
      { name: 'Чёрный перец', qty: null, unit: 'taste' },
      { name: 'Паприка', qty: null, unit: 'taste' },
    ],
    steps: [
      'Картофель нарезать дольками, смешать с частью масла, солью и паприкой.',
      'Курицу нарезать крупными кусками, приправить солью, перцем и паприкой.',
      'Запекать картофель в духовке при 200 °C 15 минут, затем добавить курицу и запекать ещё 20 минут.',
      'Нарезать помидоры, огурцы и авокадо, заправить оставшимся маслом.',
      'Подавать курицу с картофелем и салатом.',
    ],
    timeMin: 45,
    equipment: ['Духовка'],
    tempC: 200,
    cookTimeMin: 35,
    protein: 'chicken',
    side: 'картофель',
  },
  {
    title: 'Творог с ягодами и мёдом',
    category: 'snack',
    servings: 1,
    items: [
      { name: 'Творог 5%', qty: 100, unit: 'g' },
      { name: 'Голубика', qty: 50, unit: 'g' },
      { name: 'Мёд', qty: 7, unit: 'g' },
    ],
    steps: ['Выложить творог в миску, добавить ягоды и полить мёдом.'],
    timeMin: 3,
    equipment: ['Без готовки'],
    protein: 'dairy',
    tags: ['быстро'],
  },
];

/** Сладкое до ~150 ккал на день: готовые продукты, порция = одна штука или навеска. */
const SWEETS: [title: string, name: string, qty: number, unit: Unit][] = [
  ['Milky Way, 1 батончик', 'Milky Way 26 г', 1, 'pcs'],
  ['Kinder Молочный ломтик, 1 шт', 'Kinder Молочный ломтик', 1, 'pcs'],
  ['Kinder Chocolate, 2 батончика', 'Kinder Chocolate', 2, 'pcs'],
  ['Kinder Bueno, 1 батончик', 'Kinder Bueno', 1, 'pcs'],
  ['Choco Pie, 1 шт', 'Choco Pie', 1, 'pcs'],
  ['Snickers Minis, 1 шт', 'Snickers Minis', 1, 'pcs'],
  ['Зефир, 1 шт', 'Зефир', 1, 'pcs'],
  ['Пастила, 30 г', 'Пастила', 30, 'g'],
  ['Мармелад, 30 г', 'Мармелад', 30, 'g'],
  ['Молочный шоколад, 20 г', 'Молочный шоколад', 20, 'g'],
  ['Горький шоколад, 20 г', 'Горький шоколад', 20, 'g'],
  ['Халва, 25 г', 'Халва подсолнечная', 25, 'g'],
  ['Ванильное мороженое, 60 г', 'Ванильное мороженое', 60, 'g'],
  ['Финики, 4 шт', 'Финики', 4, 'pcs'],
];

export const DESSERT_RECIPES: SeedRecipe[] = SWEETS.map(([title, name, qty, unit]) => ({
  title,
  category: 'dessert',
  servings: 1,
  items: [{ name, qty, unit }],
  steps: [],
  timeMin: 0,
  equipment: ['Без готовки'],
  tags: ['сладкое'],
}));

/** Статусы запасов по умолчанию: то, что обычно есть дома. */
export const SEED_PANTRY: [string, PantryStatus][] = [
  ['Кофе', 'have'],
  ['Чай', 'have'],
  ['Соль', 'have'],
  ['Чёрный перец', 'have'],
  ['Паприка', 'have'],
  ['Сушёный чеснок', 'have'],
  ['Ванилин', 'have'],
  ['Сахар', 'have'],
  ['Зира', 'have'],
  ['Оливковое масло', 'untracked'],
];

export type { Recipe };
