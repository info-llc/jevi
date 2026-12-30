// recetas: un plato o una comida que se repite, con los ingredientes de la tanda entera. cada uno se resuelve a su ficha y
// se guarda con la foto de sus nutrientes para esos gramos, como una línea de comida; una receta dentro de otra entra
// como sus ingredientes, y una línea sin alimento detrás, con los nutrientes que trae. la receta se registra luego por
// /api/meals como un alimento más (recipe:<id>), con sus nutrientes por 100 g y su ración calculados en código
// (recipeNutrition), y esa línea se puede partir en sus ingredientes; un por 100 g que no pasaría por un alimento propio
// (un peso cocinado minúsculo) no se guarda
import {
  foodRef,
  GRAMS_PER_100,
  isWeighed,
  MANUAL_SOURCE,
  MEAL_LIBRARY_LIMITS,
  parseFoodRef,
  pickNutrients,
  recipeNutrition,
  scaleNutrients,
  type FoodRef,
  type Locale,
  type Recipe,
  type RecipeFromDay,
  type RecipeInput,
  type RecipeItemInput,
  type RecipeItemView,
} from '@jevi/contracts';
import { listDayMeals } from '../queries/meals.js';
import { countRecipes, createRecipe, getRecipe, updateRecipe, type NewRecipe, type NewRecipeItem, type RecipeWithItems } from '../queries/recipes.js';
import { getFood } from './foods.js';
import { per100Schema } from '../nutrient-schemas.js';
import type { MealItemRow, RecipeItemRow } from '../db/schema.js';

export type RecipeError = 'unknown_food' | 'library_full' | 'too_much_energy' | 'too_many_items';
const RECIPE_SOURCE = 'recipe';
const ONE_SERVING = 1;

export function recipeView({ recipe, items }: RecipeWithItems): Recipe {
  const views = items.map(
    (item): RecipeItemView => ({ ref: item.foodRef as FoodRef | null, source: item.source, name: item.name, brand: item.brand, grams: item.grams, nutrients: pickNutrients(item) }),
  );
  return {
    id: recipe.id,
    ref: foodRef(RECIPE_SOURCE, recipe.id),
    name: recipe.name,
    servings: recipe.servings,
    cookedWeightG: recipe.cookedWeightG,
    items: views,
    weighed: isWeighed(views, recipe.cookedWeightG),
    lastUsedAt: recipe.lastUsedAt?.getTime() ?? null,
    updatedAt: recipe.updatedAt.getTime(),
    ...recipeNutrition(views, recipe.servings, recipe.cookedWeightG),
  };
}

const itemOf = (item: RecipeItemRow | MealItemRow, factor = 1): NewRecipeItem => ({
  foodRef: item.foodRef as FoodRef | null,
  source: item.source,
  name: item.name,
  brand: item.brand,
  grams: item.grams === null ? null : item.grams * factor,
  nutrients: scaleNutrients(pickNutrients(item), factor),
});

const recipeRow = (userId: number, ref: string | null): RecipeWithItems | null => {
  const parsed = ref === null ? null : parseFoodRef(ref);
  return parsed?.source === RECIPE_SOURCE ? getRecipe(userId, Number(parsed.id)) : null;
};
const servingsOf = ({ recipe, items }: RecipeWithItems, servings: number): NewRecipeItem[] => items.map((item) => itemOf(item, servings / recipe.servings));

/** los ingredientes de esas raciones de la receta tal como es hoy; null si `ref` no es una receta del titular */
export function recipeServings(userId: number, ref: string | null, servings: number): NewRecipeItem[] | null {
  const row = recipeRow(userId, ref);
  return row && servingsOf(row, servings);
}

function resolveItem(userId: number, input: RecipeItemInput, locale: Locale): NewRecipeItem[] | null {
  if (!('ref' in input)) return [{ foodRef: null, source: MANUAL_SOURCE, name: input.name, brand: null, grams: input.grams, nutrients: input.nutrients }];
  const nested = recipeRow(userId, input.ref);
  if (nested) return servingsOf(nested, input.grams / recipeView(nested).servingG);
  const food = getFood(userId, input.ref, locale);
  return food && [{ foodRef: food.ref, source: food.source, name: food.name, brand: food.brand, grams: input.grams, nutrients: scaleNutrients(food.per100, input.grams / GRAMS_PER_100) }];
}

// crea (id null) o reemplaza; null si `id` no es del titular
function store(userId: number, id: number | null, recipe: NewRecipe, items: readonly NewRecipeItem[]): Recipe | { error: RecipeError } | null {
  if (items.length > MEAL_LIBRARY_LIMITS.recipeItems) return { error: 'too_many_items' };
  if (!per100Schema.safeParse(recipeNutrition(items, recipe.servings, recipe.cookedWeightG).per100).success) return { error: 'too_much_energy' };
  const saved = id === null ? createRecipe(userId, recipe, items) : updateRecipe(userId, id, recipe, items) && id;
  const row = saved ? getRecipe(userId, saved) : null;
  return row && recipeView(row);
}

/** crea (id null) o reemplaza una receta; null si `id` no es suya */
export function saveRecipe(userId: number, id: number | null, input: RecipeInput, locale: Locale): Recipe | { error: RecipeError } | null {
  if (id === null && countRecipes(userId) >= MEAL_LIBRARY_LIMITS.recipes) return { error: 'library_full' };
  const items = input.items.map((item) => resolveItem(userId, item, locale));
  if (items.some((item) => item === null)) return { error: 'unknown_food' };
  return store(userId, id, { name: input.name, servings: input.servings, cookedWeightG: input.cookedWeightG ?? null }, items.flatMap((item) => item ?? []));
}

/** lo registrado ese día en ese momento, con su foto, como receta de una ración; null si no hay nada */
export function saveDayRecipe(userId: number, { name, localDate, slot }: RecipeFromDay): Recipe | { error: RecipeError } | null {
  const logged = listDayMeals(userId, localDate)
    .filter((meal) => meal.slot === slot)
    .flatMap((meal) => meal.items);
  if (!logged.length) return null;
  if (countRecipes(userId) >= MEAL_LIBRARY_LIMITS.recipes) return { error: 'library_full' };
  // una receta que ya no existe se queda como una línea con lo que sumaba
  const items = logged.flatMap((item): NewRecipeItem[] => {
    if (item.source !== RECIPE_SOURCE) return [itemOf(item)];
    return (item.servings !== null && recipeServings(userId, item.foodRef, item.servings)) || [{ ...itemOf(item), foodRef: null, source: MANUAL_SOURCE }];
  });
  return store(userId, null, { name, servings: ONE_SERVING, cookedWeightG: null }, items);
}
