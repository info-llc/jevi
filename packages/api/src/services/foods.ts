// búsqueda y ficha de alimentos con la precedencia del plan: los propios del titular y sus recetas, luego los
// nacionales (ciqual > usda, de foods.sqlite) y al final los productos de off que el titular ya registró (la caché de
// off es de todos y no se ofrece en una búsqueda de texto). un código de barras va a los propios con ese gtin y luego
// a off. sin consulta, lo último que registró
import { aliasKey, searchTerms, toFtsQuery } from '@jevi/foods/schema';
import {
  atwaterCheck,
  foodRef,
  GRAMS_PER_100,
  isWeighed,
  parseFoodRef,
  pickNutrients,
  recipeNutrition,
  scaleNutrients,
  type BarcodeResponse,
  type FoodDetail,
  type FoodHit,
  type FoodRef,
  type FoodSearchHit,
  type LoggedAmount,
  type Locale,
  type MealSlot,
  type UserFood,
} from '@jevi/contracts';
import { findReferenceFoodByAlias, getReferenceFood, searchReferenceFoods, type ReferenceFood } from '../queries/foods.js';
import { lastAmounts, listLastLoggedFoods, listRecentFoodsFor } from '../queries/meals.js';
import { getOffProduct, hasSeenOffProduct, markOffSeen } from '../queries/off.js';
import { findRecipeByKey, getRecipe, searchRecipes, type RecipeWithItems } from '../queries/recipes.js';
import { findUserFoodByEan, findUserFoodByKey, getUserFood, searchUserFoods } from '../queries/user-foods.js';
import { lookupOffProduct } from './off.js';
import type { MealItemRow, OffProductRow, UserFoodRow } from '../db/schema.js';
import { OFF_PENDING_RETRY_MS } from '../constants.js';

export const userFoodView = (row: UserFoodRow): UserFood => ({
  id: row.id,
  ref: foodRef('user', row.id),
  name: row.name,
  brand: row.brand,
  ean: row.ean,
  servingG: row.servingG,
  per100: pickNutrients(row),
  estimated: row.estimated,
});

const userHit = (row: UserFoodRow): FoodHit => ({ ref: foodRef('user', row.id), source: 'user', name: row.name, brand: row.brand, per100: pickNutrients(row), ...(row.estimated && { estimated: true }) });

// una receta como alimento: sus nutrientes por 100 g y su ración salen de la foto de sus ingredientes
function recipeFood({ recipe, items }: RecipeWithItems): { hit: FoodHit; servingG: number; weighed: boolean } {
  const { per100, servingG } = recipeNutrition(
    items.map((item) => ({ grams: item.grams, nutrients: pickNutrients(item) })),
    recipe.servings,
    recipe.cookedWeightG,
  );
  return { hit: { ref: foodRef('recipe', recipe.id), source: 'recipe', name: recipe.name, brand: null, per100 }, servingG, weighed: isWeighed(items, recipe.cookedWeightG) };
}

const referenceHit = (food: ReferenceFood, locale: Locale): FoodHit => ({
  ref: food.ref,
  source: food.source,
  name: (locale === 'es' && food.names.es) || food.names.en,
  brand: null,
  per100: food.per100,
});

// valor por 100 g de la última línea registrada (las líneas con gramos guardan su foto escalada)
const loggedHit = (item: MealItemRow): FoodHit => ({
  ref: item.foodRef as FoodRef,
  source: parseFoodRef(item.foodRef!)!.source,
  name: item.name,
  brand: item.brand,
  per100: scaleNutrients(pickNutrients(item), GRAMS_PER_100 / item.grams!),
});

// ficha de un producto de off cacheado con nutrición; null si no la trae
function offDetail(row: OffProductRow, locale: Locale): FoodDetail | null {
  const data = row.data;
  if (row.status !== 'found' || !data?.per100) return null;
  return {
    ref: foodRef('off', row.ean),
    source: 'off',
    name: data.names[locale] ?? data.name ?? row.ean,
    brand: data.brand,
    per100: data.per100,
    portions: [],
    servingG: data.servingG,
    atwater: atwaterCheck(data.per100),
    ean: row.ean,
  };
}

const detailOf = (hit: FoodHit, extra: Pick<FoodDetail, 'portions' | 'servingG' | 'ean'>): FoodDetail => ({ ...hit, ...extra, atwater: atwaterCheck(hit.per100) });

export function searchFoods(userId: number, query: string, locale: Locale, limit: number): FoodHit[] {
  const terms = searchTerms(query);
  const fts = toFtsQuery(query);
  if (!terms.length || !fts) return listLastLoggedFoods(userId, limit).map(loggedHit);
  const hits = [
    ...searchUserFoods(userId, terms, limit).map(userHit),
    ...searchRecipes(userId, terms, limit).map((recipe) => recipeFood(recipe).hit),
    ...searchReferenceFoods(fts, aliasKey(query), limit).map((food) => referenceHit(food, locale)),
    ...listLastLoggedFoods(userId, limit, { terms, source: 'off' }).map(loggedHit),
  ];
  return hits.filter((hit, i) => hits.findIndex((other) => other.ref === hit.ref) === i).slice(0, limit);
}

// una receta se repite por raciones, con la de hoy: las de la última vez o, sin registrar aún, una. null si ya no existe
function recipeHit(userId: number, ref: FoodRef, last: LoggedAmount | null): FoodSearchHit | null {
  const row = getRecipe(userId, Number(parseFoodRef(ref)!.id));
  if (!row) return null;
  const { hit, servingG } = recipeFood(row);
  const servings = last ? (last.servings ?? last.grams / servingG) : 1;
  return { ...hit, last: { grams: servings * servingG, basis: 'portion', servings } };
}

/** la búsqueda para registrar en una comida: cada alimento con lo que el titular registró de él la última vez; sin
 *  consulta, primero lo que suele tomar en ella, con los gramos de entonces */
export function searchFoodsToLog(userId: number, query: string, locale: Locale, limit: number, slot?: MealSlot): FoodSearchHit[] {
  if (slot && !searchTerms(query).length) {
    return listRecentFoodsFor(userId, slot, limit).flatMap((item) => {
      const last = { grams: item.grams!, basis: item.basis, servings: item.servings };
      return item.source === 'recipe' ? (recipeHit(userId, item.foodRef as FoodRef, last) ?? []) : { ...loggedHit(item), last };
    });
  }
  const hits = searchFoods(userId, query, locale, limit);
  const last = lastAmounts(userId, hits.map((hit) => hit.ref));
  return hits.flatMap((hit) => (hit.source === 'recipe' ? (recipeHit(userId, hit.ref, last.get(hit.ref) ?? null) ?? []) : { ...hit, last: last.get(hit.ref) ?? null }));
}

/** el alimento cuyo nombre es exactamente lo tecleado (en cualquier orden, sin acentos ni palabras vacías): uno
 *  propio, una receta o un alias revisado, por ese orden; null si no hay */
export function findExactFood(userId: number, text: string, locale: Locale): FoodHit | null {
  const key = aliasKey(text);
  if (!key) return null;
  const own = findUserFoodByKey(userId, key);
  if (own) return userHit(own);
  const recipe = findRecipeByKey(userId, key);
  if (recipe) return recipeFood(recipe).hit;
  const reference = findReferenceFoodByAlias(key);
  return reference && referenceHit(reference, locale);
}

/** ficha de cualquier alimento que el titular pueda registrar; null si no existe (o no es suyo) */
export function getFood(userId: number, ref: FoodRef, locale: Locale): FoodDetail | null {
  const parsed = parseFoodRef(ref);
  if (!parsed) return null;
  if (parsed.source === 'user') {
    const row = getUserFood(userId, Number(parsed.id));
    return row && detailOf(userHit(row), { portions: [], servingG: row.servingG, ean: row.ean });
  }
  if (parsed.source === 'recipe') {
    const row = getRecipe(userId, Number(parsed.id));
    if (!row) return null;
    const { hit, servingG, weighed } = recipeFood(row);
    return { ...detailOf(hit, { portions: [], servingG, ean: null }), ...(!weighed && { servingsOnly: true }) };
  }
  // un producto de off solo si el titular lo vio o lo registró: si no, igual que uno que no existe
  if (parsed.source === 'off') {
    const row = hasSeenOffProduct(userId, parsed.id) ? getOffProduct(parsed.id) : null;
    return row && offDetail(row, locale);
  }
  const food = getReferenceFood(ref);
  return (
    food &&
    detailOf(referenceHit(food, locale), {
      portions: food.portions.map((p) => ({ label: (locale === 'es' && p.labelEs) || p.labelEn, grams: p.grams })),
      servingG: null,
      ean: null,
    })
  );
}

/** quien busca un código: si puede seguir tras la espera de off (consentimientos, run vivo), si una pendiente se
 *  reintenta de fondo y qué hacer con el alimento encontrado (el agente lo apunta como visto) */
export interface BarcodeGate {
  // se mira de forma síncrona justo antes de escribir off_seen (y seen): una purga durante la espera gana
  allowed(): boolean;
  retry: boolean;
  seen?(ref: FoodRef): void;
}

/** `ean` ya normalizado (normalizeGtin); 'revoked' si el acceso cayó mientras off respondía */
export async function lookupBarcode(userId: number, ean: string, locale: Locale, gate: BarcodeGate): Promise<BarcodeResponse | 'rate_limited' | 'revoked'> {
  const own = findUserFoodByEan(userId, ean);
  if (own) {
    const food = detailOf(userHit(own), { portions: [], servingG: own.servingG, ean });
    gate.seen?.(food.ref);
    return { status: 'found', food };
  }
  const off = await lookupOffProduct(userId, ean, gate.retry);
  if (off === 'rate_limited') return off;
  if (!gate.allowed()) return 'revoked';
  if (off === 'pending') return { status: 'pending', ean, retryAfterMs: OFF_PENDING_RETRY_MS };
  if (off.data) markOffSeen(userId, ean);
  const food = offDetail(off, locale);
  if (food) {
    gate.seen?.(food.ref);
    return { status: 'found', food };
  }
  return { status: 'not_found', ean, name: off.data ? (off.data.names[locale] ?? off.data.name) : null, brand: off.data?.brand ?? null };
}
