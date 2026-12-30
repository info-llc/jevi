// recetas y el texto de una comida: lo que el titular reutiliza para registrar más rápido. una receta es un plato o una
// comida que repite (entonces, de una ración) y un alimento más (recipe:<id>) que se registra por raciones; sus
// nutrientes salen en código de la foto de cada ingrediente
import { GRAMS_PER_100, scaleNutrients, sumNutrients, type FoodHit, type FoodRef, type ItemSource, type MealSlot, type Nutrients } from './nutrition.js';

export const MEAL_LIBRARY_LIMITS = {
  nameChars: 120,
  recipeItems: 50,
  // por debajo, una ración o unos gramos minúsculos disparan el por 100 g (y un denormal lo vuelve infinito)
  minServings: 0.1,
  maxServings: 100,
  minGrams: 1,
  maxCookedWeightG: 50_000,
  // por titular
  recipes: 300,
  userFoods: 1_000,
} as const;

// códigos de error (cuerpo { error }) que la web distingue
export const MEAL_LIBRARY_ERRORS = {
  libraryFull: 'library_full',
  // más líneas de las que caben en una receta
  tooManyItems: 'too_many_items',
} as const;

// en crudo, tal como entra en la receta; otra receta entra como sus ingredientes. sin alimento detrás, sus nutrientes
// son los de la línea entera y puede no tener peso
export type RecipeItemInput = { ref: FoodRef; grams: number } | { name: string; grams: number | null; nutrients: Nutrients };

export interface RecipeInput {
  name: string;
  servings: number;
  // el peso final si se pesó (la cocción pierde o gana agua); sin él, la suma de los ingredientes
  cookedWeightG?: number | null;
  items: RecipeItemInput[];
}

// lo registrado ese día en ese momento, como receta de una ración
export interface RecipeFromDay {
  name: string;
  localDate: string;
  slot: MealSlot;
}

export interface RecipeItemView {
  ref: FoodRef | null;
  source: ItemSource;
  name: string;
  brand: string | null;
  grams: number | null;
  // de la línea entera
  nutrients: Nutrients;
}

export interface RecipeNutrition {
  totals: Nutrients;
  weightG: number;
  servingG: number;
  per100: Nutrients;
  perServing: Nutrients;
}

export interface Recipe extends RecipeNutrition {
  id: number;
  ref: FoodRef;
  name: string;
  servings: number;
  cookedWeightG: number | null;
  items: RecipeItemView[];
  // false: alguna línea no tiene peso y los gramos de la ración no son de verdad
  weighed: boolean;
  lastUsedAt: number | null;
  updatedAt: number;
}

export interface RecipesResponse {
  recipes: Recipe[];
}

type Weighable = Pick<RecipeItemView, 'grams' | 'nutrients'>;
// una línea sin peso (kcal tecleadas) cuenta con uno supuesto: el que la deja en una densidad posible
const UNWEIGHED_KCAL_PER_G = 2;
const UNWEIGHED_G_PER_MACRO_G = 2;
const lineWeight = ({ grams, nutrients: { kcal, protein, carbs, fat, fiber, alcohol } }: Weighable): number =>
  grams ?? Math.max(1, kcal / UNWEIGHED_KCAL_PER_G, UNWEIGHED_G_PER_MACRO_G * (protein + carbs + fat + (fiber ?? 0) + (alcohol ?? 0)));
export const isWeighed = (items: readonly Pick<RecipeItemView, 'grams'>[], cookedWeightG: number | null): boolean => cookedWeightG !== null || items.every((item) => item.grams !== null);

/** nutrientes de una receta: el total de sus líneas repartido por su peso (el cocinado si se pesó) y por ración */
export function recipeNutrition(items: readonly Weighable[], servings: number, cookedWeightG: number | null): RecipeNutrition {
  const totals = sumNutrients(items.map((item) => item.nutrients));
  const weightG = cookedWeightG ?? items.reduce((sum, item) => sum + lineWeight(item), 0);
  return {
    totals,
    weightG,
    servingG: weightG / servings,
    per100: scaleNutrients(totals, weightG > 0 ? GRAMS_PER_100 / weightG : 0),
    perServing: scaleNutrients(totals, 1 / servings),
  };
}

// tope del texto de una comida: la api rechaza uno más largo y la gramática no mira más allá
export const MEAL_TEXT_MAX_CHARS = 2000;

export interface MealTextRequest {
  text: string;
}

export interface MealTextOption {
  food: FoodHit;
  // null: no se sabe (sin cantidad con unidad ni ración que la dé); el titular la teclea
  grams: number | null;
  basis: 'grams' | 'portion';
}

export interface MealTextLine {
  // el trozo tal como se escribió y lo que nombra el alimento
  text: string;
  food: string;
  // la primera opción es la del nombre exacto (un alimento propio, una receta o un alias revisado) y trae sus gramos
  resolved: boolean;
  options: MealTextOption[];
}

export interface MealTextResponse {
  lines: MealTextLine[];
}
