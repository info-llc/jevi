// la propuesta de propose_meal, validada y calculada en código: cada línea es un alimento que el run vio por sus tools
// (agent_food_ref) y que el titular puede registrar, o uno nuevo que el agente describe por 100 g (new:<n>) porque no
// está en ninguna base; los nutrientes salen de esa ficha y los gramos estimados. un alimento nuevo dice de dónde sale
// (etiqueta, dicho o estimado) y uno estimado cuya energía no cuadre con sus macros se rechaza. un fallo devuelve
// problemas (el agente corrige y reintenta); lo dudoso, avisos que la propuesta conserva para la tarjeta. ni problemas ni
// avisos llevan valores, solo dónde y un código
import {
  atwaterCheck,
  BATCH_GOALS,
  ESTIMATED_ORIGIN,
  GRAMS_PER_100,
  MAX_ITEM_KCAL,
  MEAL_LIBRARY_LIMITS,
  MEAL_QUESTION_MAX_CHARS,
  newFoodIndex,
  normalizeGtin,
  recipeNutrition,
  scaleNutrients,
  sumNutrients,
  type FoodDetail,
  type FoodRef,
  type Locale,
  type MealEstimateGoal,
  type MealGramBasis,
  type MealGrams,
  type MealProposal,
  type MealProposalItem,
  type MealProposalWarning,
  type NewFoodOrigin,
  type Nutrients,
  type ProposedFood,
} from '@jevi/contracts';
import { aliasKey } from '@jevi/foods/schema';
import { listGroundedFoodRefs } from '../../queries/agent.js';
import { findUserFoodByEan, findUserFoodByKey } from '../../queries/user-foods.js';
import { getFood } from '../foods.js';
import { per100Schema } from '../../nutrient-schemas.js';
import { oneLine, plainText } from './untrusted.js';
import { FOOD_NAME_MAX_LENGTH, PROPOSAL_SANITY } from '../../constants.js';

export interface ProposedItem {
  ref: string;
  grams: MealGrams;
  basis: MealGramBasis;
  implicit?: boolean;
  plate?: string;
}

export interface DescribedFood {
  name: string;
  brand?: string;
  ean?: string;
  servingG?: number;
  origin: NewFoodOrigin;
  per100: Nutrients;
}

export interface ProposalInput {
  items: ProposedItem[];
  foods: DescribedFood[];
  name?: string;
  servings?: number;
  cookedWeightG?: number;
  question?: string;
}

export const PROPOSAL_ISSUES = [
  'ungrounded',
  'unknown_food',
  'too_much_energy',
  'too_little',
  'missing',
  'unused_food',
  'existing_food',
  'invalid_ean',
  'implausible',
  'energy_mismatch',
] as const;
export type ProposalIssueCode = (typeof PROPOSAL_ISSUES)[number];
export interface ProposalIssue {
  // items[0], foods[1], name…
  path: string;
  code: ProposalIssueCode;
}

export type ProposalResult = { proposal: MealProposal } | { issues: ProposalIssue[] };
type LineFood = Pick<FoodDetail, 'source' | 'name' | 'brand' | 'per100' | 'portions' | 'servingG'> & { ref: MealProposalItem['ref']; mismatch: boolean };
type Line = { issue: ProposalIssue } | { line: MealProposalItem; warnings: MealProposalWarning[] };

// la ración de referencia de un alimento: la mayor de sus raciones o la del envase
const referenceGrams = (food: LineFood): number | null => Math.max(0, ...food.portions.map((p) => p.grams), food.servingG ?? 0) || null;

// los gramos de una receta (o de lo que se le añade) son de la tanda entera: no se comparan con una ración
function itemWarnings(i: number, food: LineFood, grams: MealGrams, goal: MealEstimateGoal): MealProposalWarning[] {
  const reference = referenceGrams(food);
  const portions = !BATCH_GOALS.includes(goal);
  const high = portions && (reference ? grams.est > reference * PROPOSAL_SANITY.maxPortionMultiple : grams.est > PROPOSAL_SANITY.noPortionMaxG);
  const low = portions && reference !== null && grams.est < reference * PROPOSAL_SANITY.minPortionMultiple;
  return [
    ...(food.mismatch ? [{ item: i, code: 'atwater' as const }] : []),
    ...(high ? [{ item: i, code: 'portion_high' as const }] : []),
    ...(low ? [{ item: i, code: 'portion_low' as const }] : []),
    ...(grams.high > grams.low * PROPOSAL_SANITY.wideRangeRatio ? [{ item: i, code: 'wide_range' as const }] : []),
  ];
}

const proposedFood = (food: DescribedFood): ProposedFood => ({
  name: oneLine(food.name, FOOD_NAME_MAX_LENGTH) ?? '',
  brand: oneLine(food.brand, FOOD_NAME_MAX_LENGTH),
  ean: food.ean ? normalizeGtin(food.ean) : null,
  servingG: food.servingG ?? null,
  per100: food.per100,
  origin: food.origin,
});

/** la energía de un alimento nuevo no cuadra con sus macros: en una etiqueta o dicho por el titular es un aviso */
export const energyMismatch = (food: Pick<ProposedFood, 'per100'>): boolean => atwaterCheck(food.per100).warn;

// con el nombre exacto de uno propio, el agente usa ese (al guardar alimentos, el titular pidió uno nuevo)
function foodIssue(userId: number, goal: MealEstimateGoal, input: DescribedFood, food: ProposedFood): ProposalIssueCode | null {
  const { protein, carbs, fat, fiber, alcohol } = food.per100;
  if (!food.name) return 'missing';
  if (input.ean && !food.ean) return 'invalid_ean';
  if ((food.ean && findUserFoodByEan(userId, food.ean)) || (goal !== 'food' && findUserFoodByKey(userId, aliasKey(food.name)))) return 'existing_food';
  if (protein + carbs + fat + (fiber ?? 0) + (alcohol ?? 0) > PROPOSAL_SANITY.maxMacrosPer100) return 'implausible';
  return food.origin === ESTIMATED_ORIGIN && energyMismatch(food) ? 'energy_mismatch' : null;
}

// el alimento de una línea: el nuevo que describe la propuesta o la ficha de uno que el run vio
function lineFood(userId: number, ref: string, foods: readonly ProposedFood[], grounded: ReadonlySet<string>, locale: Locale): LineFood | ProposalIssueCode {
  const index = newFoodIndex(ref);
  if (index !== null) {
    const food = foods[index];
    return food ? { ...food, ref: ref as MealProposalItem['ref'], source: 'user', portions: [], mismatch: false } : 'ungrounded';
  }
  if (!grounded.has(ref)) return 'ungrounded';
  const food = getFood(userId, ref as FoodRef, locale);
  return food ? { ...food, mismatch: food.atwater.warn } : 'unknown_food';
}

// al registrar, cada línea va en un plato
const plateOf = (item: ProposedItem, goal: MealEstimateGoal): string | null => (goal === 'log' ? oneLine(item.plate, MEAL_LIBRARY_LIMITS.nameChars) : null);

function buildLine(i: number, item: ProposedItem, food: LineFood | ProposalIssueCode, goal: MealEstimateGoal): Line {
  const issue = (code: ProposalIssueCode): Line => ({ issue: { path: `items[${i}]`, code } });
  if (typeof food === 'string') return issue(food);
  const nutrients = scaleNutrients(food.per100, item.grams.est / GRAMS_PER_100);
  if (BATCH_GOALS.includes(goal)) {
    if (item.grams.est < MEAL_LIBRARY_LIMITS.minGrams) return issue('too_little');
  } else if (nutrients.kcal > MAX_ITEM_KCAL) return issue('too_much_energy');
  const { ref, source, name, brand } = food;
  return { line: { ref, source, name, brand, grams: item.grams, basis: item.basis, implicit: item.implicit ?? false, plate: plateOf(item, goal), nutrients }, warnings: itemWarnings(i, food, item.grams, goal) };
}

/** la propuesta de un run para su titular según lo que pidió (`goal`), o por qué no vale */
export function buildMealProposal(userId: number, runId: number, goal: MealEstimateGoal, input: ProposalInput, locale: Locale): ProposalResult {
  const foods = input.foods.map(proposedFood);
  // al guardar alimentos no hay líneas
  const items = goal === 'food' ? [] : input.items;
  const name = goal === 'recipe' ? oneLine(input.name, MEAL_LIBRARY_LIMITS.nameChars) : null;
  const servings = goal === 'recipe' ? (input.servings ?? null) : null;
  const cookedWeightG = goal === 'recipe' ? (input.cookedWeightG ?? null) : null;

  const grounded = listGroundedFoodRefs(userId, runId, items.map((item) => item.ref));
  const lines = items.map((item, i) => buildLine(i, item, lineFood(userId, item.ref, foods, grounded, locale), goal));
  const used = new Set(items.map((item) => newFoodIndex(item.ref)));
  const missing = [
    ...(goal === 'food' ? (foods.length ? [] : ['foods']) : items.length ? [] : ['items']),
    ...(goal === 'log' ? items.flatMap((item, i) => (plateOf(item, goal) ? [] : [`items[${i}].plate`])) : []),
    ...(goal === 'recipe' && !name ? ['name'] : []),
    ...(goal === 'recipe' && servings === null ? ['servings'] : []),
  ];
  const issues: ProposalIssue[] = [
    ...missing.map((path) => ({ path, code: 'missing' as const })),
    ...foods.flatMap((food, i) => {
      const code = foodIssue(userId, goal, input.foods[i]!, food) ?? (goal !== 'food' && !used.has(i) ? 'unused_food' : null);
      return code ? [{ path: `foods[${i}]`, code }] : [];
    }),
    ...lines.flatMap((entry) => ('issue' in entry ? [entry.issue] : [])),
  ];
  if (issues.length) return { issues };

  const ok = lines.flatMap((entry) => ('line' in entry ? [entry] : []));
  const kept = ok.map((entry) => entry.line);
  // el mismo límite que al guardarla: un peso cocinado minúsculo da un por 100 g imposible
  const weighed = kept.map(({ grams, nutrients }) => ({ grams: grams.est, nutrients }));
  if (servings !== null && !per100Schema.safeParse(recipeNutrition(weighed, servings, cookedWeightG).per100).success) return { issues: [{ path: 'cooked_weight_g', code: 'implausible' }] };
  const totals = sumNutrients(kept.map((line) => line.nutrients));
  const tooDense = !BATCH_GOALS.includes(goal) && totals.kcal > PROPOSAL_SANITY.mealKcalWarn;
  return {
    proposal: {
      items: kept,
      totals,
      question: plainText(input.question, MEAL_QUESTION_MAX_CHARS),
      warnings: [...ok.flatMap((entry) => entry.warnings), ...(tooDense ? [{ item: null, code: 'meal_energy_high' as const }] : [])],
      foods,
      name,
      servings,
      cookedWeightG,
    },
  };
}
