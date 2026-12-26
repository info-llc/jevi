// lo que calcula el alta de comida: si lo tecleado es una comida entera o un código de barras, la cantidad (gramos o
// raciones) con la que se abre un alimento y sus pasos, y el filtro de las comidas guardadas
import type { FoodPortion, LoggedAmount } from '@jevi/contracts';
import { matches } from './text.ts';

export type AddView = 'food' | 'text' | 'estimate' | 'scan' | 'saved' | 'quick' | 'create';

const SEPARATOR_RE = /[,;\n+]|\s(?:y|e|and|con|with)\s/iu;
const QUANTITY_RE = /^(?:\d+(?:[.,/]\d+)?\s*\p{L}|(?:una?|uno|dos|tres|cuatro|cinco|seis|medi[oa]|an?|one|two|three|four|five|six|half)\s+\p{L})/iu;
const LIST_RE = /[,;\n]/;

/** una cantidad con su alimento («200 g de arroz») o varios separados: se puede leer como comida, además de buscarlo */
export function readsAsMeal(text: string): boolean {
  const parts = text.split(SEPARATOR_RE).map((part) => part.trim()).filter(Boolean);
  return parts.some((part) => QUANTITY_RE.test(part)) || (parts.length > 1 && LIST_RE.test(text));
}

const BARCODE_RE = /^(?:\d{8}|\d{12,14})$/;
/** los dígitos de un ean o upc tecleado; null si no lo parece */
export function barcodeIn(text: string): string | null {
  const digits = text.replace(/\s/g, '');
  return BARCODE_RE.test(digits) ? digits : null;
}

// la ración elegida (null: gramos) y cuántas
export interface Measure {
  portion: FoodPortion | null;
  quantity: number;
}

const DEFAULT_GRAMS = 100;
const GRAM_STEP = 10;
const PORTION_STEP = 0.5;
const GRAM_DECIMALS = 10;
const RATIO_TOLERANCE = 0.01;

const toHalf = (ratio: number): number => Math.round(ratio / PORTION_STEP) * PORTION_STEP;

/** lo que se registró la última vez, en raciones si salió de una; sin nada, la ración del envase o 100 g */
export function openingMeasure(last: LoggedAmount | null, portions: readonly FoodPortion[], serving: FoodPortion | null): Measure {
  if (!last) return serving ? { portion: serving, quantity: 1 } : { portion: null, quantity: DEFAULT_GRAMS };
  const portion = last.basis === 'portion' ? portions.find(({ grams }) => toHalf(last.grams / grams) > 0 && Math.abs(last.grams / grams - toHalf(last.grams / grams)) < RATIO_TOLERANCE) : null;
  return portion ? { portion, quantity: toHalf(last.grams / portion.grams) } : { portion: null, quantity: last.grams };
}

export const gramsOf = (quantity: number, portion: FoodPortion | null): number => (portion ? Math.round(quantity * portion.grams * GRAM_DECIMALS) / GRAM_DECIMALS : quantity);

/** el paso siguiente (de 10 g o de media ración) hacia arriba o hacia abajo, sin llegar a cero */
export function stepped(quantity: number, portion: FoodPortion | null, direction: 1 | -1): number {
  const step = portion ? PORTION_STEP : GRAM_STEP;
  return direction > 0 ? (Math.floor(quantity / step) + 1) * step : Math.max(step, (Math.ceil(quantity / step) - 1) * step);
}

/** las comidas guardadas cuyo nombre contiene cada palabra */
export const savedMatching = <T extends { name: string }>(meals: readonly T[], search: string): T[] => meals.filter((meal) => matches(meal.name, search));
