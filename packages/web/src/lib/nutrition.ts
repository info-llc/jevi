// utilidades de la ui de comida y peso: el día local del navegador, la comida por defecto según la hora, etiquetas
// de comidas, estados y orígenes, y formato de números en el idioma del titular
import { localDate, MAX_ITEM_KCAL, MEAL_LIBRARY_ERRORS, NUTRITION_ERRORS, type DayStatus, type FoodHit, type FoodSource, type ItemSource, type MealSlot, type Nutrients, type Recipe, type WeightSource } from '@jevi/contracts';
import { m } from '$lib/paraglide/messages';
import { getLocale } from '$lib/i18n';
import { DATE_PARAM, FOOD_PATH } from '$lib/paths';

// hasta esa hora (exclusiva) toca esa comida; después de la cena, entre horas
const SLOT_UNTIL_HOUR: readonly [number, MealSlot][] = [
  [11, 'breakfast'],
  [13, 'snack'],
  [17, 'lunch'],
  [20, 'snack'],
  [24, 'dinner'],
];
const KCAL_DIGITS = 0;
const GRAM_DIGITS = 1;
const SERVING_DIGITS = 2;

export const browserTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const today = (): string => localDate(Date.now(), browserTimeZone());
/** el día local de un instante, y el instante en que empieza un día local */
export const dateOfStart = (ms: number): string => localDate(ms, browserTimeZone());
export const localMidnight = (date: string): number => new Date(`${date}T00:00`).getTime();

/** la página de un día */
export const dayHref = (date: string): string => (date === today() ? FOOD_PATH : `${FOOD_PATH}?${DATE_PARAM}=${date}`);

export const defaultSlot = (hour = new Date().getHours()): MealSlot => SLOT_UNTIL_HOUR.find(([until]) => hour < until)?.[1] ?? 'snack';

export const SLOT_LABELS: Record<MealSlot, () => string> = {
  breakfast: m.slot_breakfast,
  lunch: m.slot_lunch,
  dinner: m.slot_dinner,
  snack: m.slot_snack,
};

export const STATUS_LABELS: Record<DayStatus, () => string> = {
  unlogged: m.day_status_unlogged,
  partial: m.day_status_partial,
  complete: m.day_status_complete,
};

export const SOURCE_LABELS: Record<ItemSource | FoodSource, () => string> = {
  user: m.source_user,
  recipe: m.source_recipe,
  ciqual: m.source_ciqual,
  usda: m.source_usda,
  off: m.source_off,
  manual: m.source_manual,
};

/** de dónde sale un alimento, con la marca de uno propio que estimó la ia */
export const sourceText = ({ source, estimated }: { source: ItemSource; estimated?: FoodHit['estimated'] }): string =>
  estimated ? `${SOURCE_LABELS[source]()} · ${m.food_estimated()}` : SOURCE_LABELS[source]();

const FOOD_ERROR_TEXT: Readonly<Record<string, () => string>> = {
  [NUTRITION_ERRORS.tooMuchEnergy]: () => m.food_too_much_energy({ max: MAX_ITEM_KCAL }),
  [NUTRITION_ERRORS.unknownFood]: m.food_unknown,
  [NUTRITION_ERRORS.duplicateEan]: m.userfood_duplicate,
  [NUTRITION_ERRORS.rateLimited]: m.rate_limited,
  [MEAL_LIBRARY_ERRORS.libraryFull]: m.library_full,
  [MEAL_LIBRARY_ERRORS.tooManyItems]: m.recipe_too_many,
};
/** lo que trae una ración, con su peso si se sabe */
export const perServing = ({ weighed, servingG, perServing: { kcal: energy } }: Pick<Recipe, 'weighed' | 'servingG' | 'perServing'>): string =>
  weighed ? `${m.recipe_per_serving({ grams: grams(servingG) })}: ${kcal(energy)}` : m.estimate_per_serving({ kcal: kcal(energy) });

/** el texto de un código de error de la api de comida; null si no es de los suyos */
export const foodErrorText = (code: string | null | undefined): string | null => (code && FOOD_ERROR_TEXT[code]?.()) || null;

export const WEIGHT_SOURCE_LABELS: Record<WeightSource, () => string> = {
  manual: m.weight_source_manual,
  hevy: m.weight_source_hevy,
  healthkit: m.weight_source_healthkit,
  health_connect: m.weight_source_health_connect,
};

const formatter = (digits: number) => new Intl.NumberFormat(getLocale(), { maximumFractionDigits: digits });
export const kcal = (value: number): string => m.kcal_value({ kcal: formatter(KCAL_DIGITS).format(value) });
export const grams = (value: number | null): string => m.grams_value({ grams: formatter(GRAM_DIGITS).format(value ?? 0) });
export const servingsText = (servings: number): string => (servings === 1 ? m.recipe_one_serving() : m.recipe_some_servings({ servings: formatter(SERVING_DIGITS).format(servings) }));
export const integer = (value: number): string => formatter(KCAL_DIGITS).format(value);
export const decimal = (value: number): string => formatter(GRAM_DIGITS).format(value);

// número de un input (acepta coma decimal); null si vacío o no numérico
export function parseAmount(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const value = typeof raw === 'number' ? raw : Number(raw.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

// nutrientes tal como se teclean (texto: admite coma decimal)
export interface NutrientDraft {
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string;
}

export const emptyDraft = (): NutrientDraft => ({ kcal: '', protein: '', carbs: '', fat: '', fiber: '' });

const draftText = (value: number | null): string => (value === null ? '' : String(Math.round(value * 100) / 100));
export const nutrientsToDraft = (nutrients: Nutrients): NutrientDraft => ({
  kcal: draftText(nutrients.kcal),
  protein: draftText(nutrients.protein),
  carbs: draftText(nutrients.carbs),
  fat: draftText(nutrients.fat),
  fiber: draftText(nutrients.fiber),
});

/** los nutrientes con lo tecleado encima: lo que el formulario no enseña (azúcares, sal…) se queda; null si algo no vale */
export function withDraft(nutrients: Nutrients, draft: NutrientDraft): Nutrients | null {
  const edited = draftToNutrients(draft);
  return edited && { ...nutrients, kcal: edited.kcal, protein: edited.protein, carbs: edited.carbs, fat: edited.fat, fiber: edited.fiber };
}

// kcal y macros obligatorios y no negativos, fibra opcional; null si algo no vale
export function draftToNutrients(draft: NutrientDraft): Nutrients | null {
  const [kcalValue, protein, carbs, fat] = [draft.kcal, draft.protein, draft.carbs, draft.fat].map(parseAmount);
  const fiber = parseAmount(draft.fiber);
  if ([kcalValue, protein, carbs, fat].some((value) => value === null || value < 0) || (fiber !== null && fiber < 0)) return null;
  return { kcal: kcalValue!, protein: protein!, carbs: carbs!, fat: fat!, fiber, sugars: null, satFat: null, salt: null, alcohol: null };
}
