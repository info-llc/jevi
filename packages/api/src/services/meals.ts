// registro manual de comidas: cada línea con alimento se resuelve a su ficha y se guarda con la foto de sus
// nutrientes para esos gramos; una línea manual lleva los suyos. ninguna línea pasa de MAX_ITEM_KCAL ni lleva un
// nutriente que no sea finito (la ficha de una receta guardada antes de validarlo). el día suma solo lo confirmado y su estado sale de lo declarado o, sin declarar, de si hay algo registrado
import {
  GRAMS_PER_100,
  localDate,
  MANUAL_SOURCE,
  MAX_ITEM_KCAL,
  parseFoodRef,
  pickNutrients,
  scaleNutrients,
  sumNutrients,
  type DayLogResponse,
  type Locale,
  type MealCreateRequest,
  type MealItemInput,
  type MealItemView,
  type Nutrients,
} from '@jevi/contracts';
import { createMeal, getDayCompleteness, getMealItem, listDayMeals, replaceMealItem, type NewMealItem } from '../queries/meals.js';
import { touchRecipes } from '../queries/recipes.js';
import { getFood } from './foods.js';
import { recipeServings } from './recipes.js';
import type { MealItemRow } from '../db/schema.js';

const RECIPE_SOURCE = 'recipe';

export type MealLogError = 'unknown_food' | 'too_much_energy';
const finite = (nutrients: Nutrients): boolean => Object.values(nutrients).every((value) => value === null || Number.isFinite(value));
export type LogMealResult = { id: number } | { error: MealLogError };
export interface MealLogContext {
  locale: Locale;
  timeZone: string;
  now: number;
}

// el momento en que se comió solo se sabe si se registra el mismo día
export const eatenAtFor = (date: string, { timeZone, now }: Pick<MealLogContext, 'timeZone' | 'now'>): Date | null =>
  date === localDate(now, timeZone) ? new Date(now) : null;

/** las líneas resueltas a sus fichas (lo que se guardará), o por qué no valen */
export function resolveItems(userId: number, inputs: readonly MealItemInput[], locale: Locale): NewMealItem[] | { error: MealLogError } {
  const items = inputs.map((input): NewMealItem | null => {
    if (!('ref' in input)) return { foodRef: null, source: MANUAL_SOURCE, name: input.name, brand: null, grams: null, basis: 'manual', nutrients: input.nutrients };
    const food = getFood(userId, input.ref, locale);
    return food && { foodRef: food.ref, source: food.source, name: food.name, brand: food.brand, grams: input.grams, basis: input.basis, nutrients: scaleNutrients(food.per100, input.grams / GRAMS_PER_100), servings: food.source === RECIPE_SOURCE && food.servingG ? input.grams / food.servingG : null };
  });
  if (items.some((item) => item === null)) return { error: 'unknown_food' };
  const resolved = items as NewMealItem[];
  if (resolved.some((item) => !finite(item.nutrients) || item.nutrients.kcal > MAX_ITEM_KCAL)) return { error: 'too_much_energy' };
  return resolved;
}

// con `name`, un plato: sus líneas son los ingredientes
export function logMeal(userId: number, request: MealCreateRequest & { name?: string | null }, context: MealLogContext): LogMealResult {
  const items = resolveItems(userId, request.items, context.locale);
  if ('error' in items) return items;
  const id = createMeal(userId, { localDate: request.localDate, slot: request.slot, name: request.name ?? null, eatenAt: eatenAtFor(request.localDate, context) }, items);
  const recipes = items.flatMap((item) => (item.source === RECIPE_SOURCE ? [Number(parseFoodRef(item.foodRef!)!.id)] : []));
  touchRecipes(userId, recipes, new Date(context.now));
  return { id };
}

/** cambia una línea de receta por sus ingredientes, según las raciones que eran y la receta de hoy; false si la línea no
 *  es de una receta del titular que siga existiendo */
export function splitMealItem(userId: number, id: number): boolean {
  const item = getMealItem(userId, id);
  const parts = item?.servings ? recipeServings(userId, item.foodRef, item.servings) : null;
  return !!parts && replaceMealItem(userId, id, parts.map((part) => ({ ...part, basis: part.grams === null ? 'manual' : 'grams' })));
}

export const mealItemView = (item: MealItemRow): MealItemView => ({
  id: item.id,
  ref: item.foodRef && parseFoodRef(item.foodRef) ? (item.foodRef as MealItemView['ref']) : null,
  source: item.source,
  name: item.name,
  brand: item.brand,
  grams: item.grams,
  basis: item.basis,
  servings: item.servings,
  nutrients: pickNutrients(item),
});

export function dayLogView(userId: number, date: string): DayLogResponse {
  const meals = listDayMeals(userId, date).map((meal) => ({ ...meal, items: meal.items.map(mealItemView) }));
  const items = meals.flatMap((meal) => meal.items);
  return {
    date,
    status: getDayCompleteness(userId, date) ?? (items.length ? 'partial' : 'unlogged'),
    totals: sumNutrients(items.map((item) => item.nutrients)),
    meals,
  };
}
