import type { Unit } from './types';
import { parseUnit } from './units';

export interface ParsedItem {
  name: string;
  qty: number | null;
  unit: Unit;
  raw: string;
}

export interface ParsedRecipe {
  title: string;
  servings: number | null;
  items: ParsedItem[];
  steps: string[];
}

function num(s: string): number | null {
  const t = s.replace(/\s/g, '').replace(',', '.');
  if (/^\d+\/\d+$/.test(t)) {
    const [a, b] = t.split('/').map(Number);
    return b ? a / b : null;
  }
  if (t === '½') return 0.5;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Разбирает строку ингредиента: «Куриное филе — 300 г», «Яйца 2 шт», «Соль по вкусу»,
 * «- 1,5 кг картофеля». Неразобранное количество → qty: null, проверит человек.
 */
export function parseItemLine(line: string): ParsedItem | null {
  const raw = line.trim();
  const s = raw.replace(/^\d+[.)]\s+/, '').replace(/^[-–—•*☐]\s*/, '').trim();
  if (!s) return null;

  if (/по вкусу\s*$/i.test(s)) {
    return { name: clean(s.replace(/[-–—:]?\s*по вкусу\s*$/i, '')), qty: null, unit: 'taste', raw };
  }

  // Ищем пары «число + единица», берём последнюю распознанную:
  // в «Молоко 3,2% — 200 мл» количество — 200 мл, а не 3,2.
  const re = /(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|½)\s*([а-яё]+\.?(?:\s?[а-яё]+\.?)?)?/gi;
  let best: { start: number; end: number; qty: number; unit: Unit } | null = null;
  for (const m of s.matchAll(re)) {
    const qty = num(m[1]);
    if (qty == null || m.index == null) continue;
    const words = m[2] ?? '';
    let unit: Unit | null = null;
    let len = m[1].length;
    if (words) {
      const gap = m[0].length - m[1].length - words.length;
      const full = parseUnit(words);
      const first = words.split(/\s/)[0];
      const one = parseUnit(first);
      if (full) {
        unit = full;
        len = m[0].length;
      } else if (one) {
        unit = one;
        len = m[1].length + gap + first.length;
      }
    }
    const end = m.index + len;
    const atEdge = end === s.length || m.index === 0;
    if (unit) best = { start: m.index, end, qty, unit };
    else if (!best && atEdge && !/^[%°]/.test(s.slice(end).trim())) best = { start: m.index, end, qty, unit: 'pcs' };
  }
  if (best) {
    const name = clean(`${s.slice(0, best.start)} ${s.slice(best.end)}`.replace(/\s[-–—:]\s/g, ' '));
    if (name) return { name, qty: best.qty, unit: best.unit, raw };
  }
  const name = clean(s);
  return name ? { name, qty: null, unit: 'taste', raw } : null;
}

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/^[-–—:,\s]+|[-–—:,\s]+$/g, '').trim();
}

/** Разбирает рецепт, вставленный текстом: название, «Ингредиенты:», «Приготовление:». */
export function parseRecipeText(text: string): ParsedRecipe {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let title = '';
  let servings: number | null = null;
  const items: ParsedItem[] = [];
  const steps: string[] = [];
  let mode: 'head' | 'items' | 'steps' = 'head';

  for (const line of lines) {
    if (!line) continue;
    const low = line.toLowerCase();
    const serv = low.match(/(\d+)\s*(порц|персон)/);
    if (/^ингредиенты|^состав|^продукты/.test(low)) {
      mode = 'items';
      if (serv) servings = Number(serv[1]);
      continue;
    }
    if (/^(приготовление|способ приготовления|как готовить|шаги)/.test(low)) {
      mode = 'steps';
      continue;
    }
    if (serv && mode === 'head') {
      servings = Number(serv[1]);
      continue;
    }
    if (mode === 'head') {
      if (!title) title = line.replace(/^#+\s*/, '');
      continue;
    }
    if (mode === 'items') {
      const it = parseItemLine(line);
      if (it) items.push(it);
    } else {
      steps.push(line.replace(/^(\d+[.)]|шаг\s*\d+[.:)]?)\s*/i, ''));
    }
  }
  return { title, servings, items, steps };
}
