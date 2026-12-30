// estimar una comida con el agente del titular, para registrarla (cada plato, una comida con su nombre y sus
// ingredientes), para guardarla (goal: receta o alimentos) o para añadirla a la receta que edita: la
// estimación y su run de clase meal nacen juntos (sin runner
// confirmado o sin consentimiento de ia, ninguno). con foto, la foto se prepara (@platform/media) y se
// guarda antes que el run, que exige adjuntos (tras la espera se mira otra vez que todo siga en pie). la propuesta
// llega por propose_meal y el titular la confirma (se registra o se guarda como cualquier otra, con sus gramos, y sus
// alimentos nuevos pasan a ser propios) o la descarta (se cancela el run si sigue vivo). un run que cierra sin propuesta (cancelado, fallido, caducado en cola) deja la
// estimación caducada: se registra a mano
import { MEDIA_ERROR, MediaError, type MediaErrorCode, type PreparedImage } from '@platform/media';
import { V0_FEATURE } from '@platform/runner-protocol';
import { RUN_ACTIVE_STATUSES, RUN_STATUS } from '@platform/runner-host';
import {
  AGENT_ERRORS,
  AI_PROCESSING_CONSENT,
  BATCH_GOALS,
  ESTIMATED_ORIGIN,
  foodRef,
  INGREDIENTS_GOAL,
  MEAL_ESTIMATE_OPEN,
  MEAL_INPUT_MAX_CHARS,
  MEAL_LIBRARY_LIMITS,
  newFoodIndex,
  platesOf,
  type AgentError,
  type FoodRef,
  type MealEstimateConfirm,
  type MealEstimateGoal,
  type MealEstimateStatus,
  type MealEstimateView,
  type MealInputKind,
  type MealProposal,
  type MealSlot,
  type RecipeItemView,
} from '@jevi/contracts';
import { recordAudit } from '../../queries/audit.js';
import { consentInForce } from '../../queries/consents.js';
import {
  confirmMealEstimate,
  createMealEstimate,
  deleteMealEstimate,
  getMealEstimate,
  listMealEstimates,
  moveMealEstimate,
  setMealEstimateRun,
} from '../../queries/meal-estimates.js';
import { countUserFoods, createUserFood, DuplicateEanError } from '../../queries/user-foods.js';
import { logMeal, type MealLogContext, type MealLogError } from '../meals.js';
import { resolveIngredients, saveRecipe, type RecipeError } from '../recipes.js';
import type { MealEstimateRow } from '../../db/schema.js';
import { AGENT_KIND } from '../../constants.js';
import { agentHost, type AgentHost, type AgentRun } from './host.js';
import { mealPhotos, prepareMealPhoto } from './photos.js';
import { plainText } from './untrusted.js';

// las que la web enseña en el día: las confirmadas ya son comidas y las descartadas no cuentan
const VISIBLE: readonly MealEstimateStatus[] = ['estimating', 'proposed', 'expired'];
const DISCARDABLE: readonly MealEstimateStatus[] = [...MEAL_ESTIMATE_OPEN, 'expired'];
const CLOSED_RUN: ReadonlySet<string> = new Set([RUN_STATUS.failed, RUN_STATUS.canceled]);

export const mealEstimateView = (row: MealEstimateRow): MealEstimateView => ({
  id: row.id,
  localDate: row.localDate,
  slot: row.slot,
  goal: row.goal,
  input: row.input,
  text: row.inputText,
  status: row.status,
  createdAt: row.createdAt.getTime(),
  proposal: row.proposal,
  ai: row.proposal ? { model: row.aiModel, provider: row.aiProvider } : null,
});

/** el titular puede lanzar un agente ahora: host, consentimiento de ia y una máquina confirmada sin pausa */
export function agentReady(userId: number): { host: AgentHost } | { error: AgentError } {
  const host = agentHost();
  if (!host) return { error: AGENT_ERRORS.noRunner };
  if (!consentInForce(userId, AI_PROCESSING_CONSENT)) return { error: AGENT_ERRORS.aiConsent };
  if (!host.machines.list(userId).some((m) => m.confirmedAt !== null && !m.paused)) return { error: AGENT_ERRORS.noRunner };
  return { host };
}

/** lo que pide el titular: texto o dictado (con texto), o una foto (con nota opcional) */
export interface MealEstimateInput {
  localDate: string;
  slot: MealSlot;
  goal: MealEstimateGoal;
  input: MealInputKind;
  text: string | null;
  photo?: Uint8Array;
}

// el rechazo de prepareImage, por su código estable
const PHOTO_ERROR: Readonly<Record<MediaErrorCode, AgentError>> = {
  [MEDIA_ERROR.unsupportedType]: AGENT_ERRORS.photoType,
  [MEDIA_ERROR.typeNotAllowed]: AGENT_ERRORS.photoType,
  [MEDIA_ERROR.tooLarge]: AGENT_ERRORS.photoTooLarge,
  [MEDIA_ERROR.tooManyPixels]: AGENT_ERRORS.photoInvalid,
  [MEDIA_ERROR.malformed]: AGENT_ERRORS.photoInvalid,
};

function preparedPhoto(bytes: Uint8Array | undefined): PreparedImage | null | { error: AgentError } {
  if (!bytes) return null;
  try {
    return prepareMealPhoto(bytes);
  } catch (err) {
    if (err instanceof MediaError) return { error: PHOTO_ERROR[err.code] };
    throw err;
  }
}

export async function requestMealEstimate(userId: number, request: MealEstimateInput, now: number): Promise<MealEstimateView | { error: AgentError }> {
  const ready = agentReady(userId);
  if ('error' in ready) return ready;
  const photo = preparedPhoto(request.photo);
  if (photo && 'error' in photo) return photo;
  recordAudit(userId, 'ai.estimate');
  const estimate = createMealEstimate(userId, {
    localDate: request.localDate,
    slot: request.slot,
    goal: request.goal,
    input: request.input,
    inputText: request.text === null ? null : plainText(request.text, MEAL_INPUT_MAX_CHARS) || null,
  });
  try {
    if (photo) {
      await mealPhotos().save(userId, estimate.id, photo);
      // la espera pudo cruzarse con una retirada (de un consentimiento o del runner) o una purga: ni run ni estimación
      const after = agentReady(userId);
      const lost = 'error' in after ? after : getMealEstimate(userId, estimate.id) ? null : { error: AGENT_ERRORS.closed };
      if (lost) {
        deleteMealEstimate(userId, estimate.id);
        return lost;
      }
    }
    const run = ready.host.runs.create({
      userId,
      kind: 'meal',
      expiresAt: new Date(now + AGENT_KIND.meal.ttlMs),
      // con foto, solo una máquina que baja adjuntos
      ...(photo ? { requires: [V0_FEATURE.attachments] } : {}),
      // hevy_derived lo marca la primera tool que le da un dato de hevy (mcp/tools.ts)
      ext: { subjectKind: 'meal_estimate', subjectId: estimate.id },
    });
    setMealEstimateRun(userId, estimate.id, run.id);
    return mealEstimateView({ ...estimate, runId: run.id });
  } catch (err) {
    // la foto se va con la estimación (cascada); su blob, si llegó a escribirse, con el próximo barrido
    deleteMealEstimate(userId, estimate.id);
    throw err;
  }
}

/** las de un día o, sin él, las que añaden ingredientes a una receta */
export const listEstimates = (userId: number, localDate: string | null): MealEstimateView[] => listMealEstimates(userId, localDate, VISIBLE).map(mealEstimateView);

export type ConfirmError = 'not_found' | 'closed' | 'invalid' | 'duplicate_ean' | MealLogError | RecipeError;

// lanzado dentro de la transacción de confirmar: deshace los alimentos ya creados
class ConfirmRejected extends Error {
  constructor(readonly reason: ConfirmError) {
    super(reason);
  }
}
type Accepted<T> = Exclude<T, { error: ConfirmError } | null>;
const accept = <T extends object | null>(result: T): Accepted<T> => {
  if (!result) throw new ConfirmRejected('not_found');
  if ('error' in result) throw new ConfirmRejected(result.error as ConfirmError);
  return result as Accepted<T>;
};

const unique = (values: readonly number[]): boolean => new Set(values).size === values.length;

// los alimentos nuevos que hay que crear: los de las líneas que se quedan o, al guardar alimentos, los elegidos; null si
// lo confirmado no encaja con la propuesta
function foodsToCreate(goal: MealEstimateGoal, proposal: MealProposal, { items, foods, name, servings }: MealEstimateConfirm): number[] | null {
  const lines = items.map((item) => item.index);
  const reviewed = foods.map((food) => food.index);
  if (!unique(lines) || !unique(reviewed) || lines.some((index) => !proposal.items[index]) || reviewed.some((index) => !proposal.foods[index])) return null;
  if (goal === 'food') return lines.length || !reviewed.length ? null : reviewed;
  if (!lines.length) return null;
  if (goal === 'recipe' && (!name || !servings)) return null;
  if (BATCH_GOALS.includes(goal) && items.some((item) => item.grams < MEAL_LIBRARY_LIMITS.minGrams)) return null;
  const needed = [...new Set(lines.map((index) => newFoodIndex(proposal.items[index]!.ref)))].filter((index) => index !== null);
  return needed.every((index) => reviewed.includes(index)) ? needed : null;
}

/** registra o guarda lo que el titular se queda, con sus gramos y sus alimentos nuevos ya revisados, todo o nada;
 *  devuelve el día en que se pidió y, para la receta que edita, los ingredientes */
export function confirmMealEstimateItems(userId: number, id: number, body: MealEstimateConfirm, context: MealLogContext): { localDate: string; ingredients: RecipeItemView[] } | { error: ConfirmError } {
  const estimate = getMealEstimate(userId, id);
  if (!estimate) return { error: 'not_found' };
  const { proposal, goal, localDate, slot } = estimate;
  if (estimate.status !== 'proposed' || !proposal) return { error: 'closed' };
  const needed = foodsToCreate(goal, proposal, body);
  if (!needed) return { error: 'invalid' };
  if (needed.length && countUserFoods(userId) + needed.length > MEAL_LIBRARY_LIMITS.userFoods) return { error: 'library_full' };

  let ingredients: RecipeItemView[] = [];
  const write = (): number | null => {
    const created = new Map(
      needed.map((index) => {
        const { index: _, ...food } = body.foods.find((other) => other.index === index)!;
        return [index, foodRef('user', createUserFood(userId, food, proposal.foods[index]!.origin === ESTIMATED_ORIGIN).id)];
      }),
    );
    const items = body.items.map(({ index, grams }) => {
      const { ref, basis, plate = null } = proposal.items[index]!;
      const food = newFoodIndex(ref);
      return { ref: food === null ? (ref as FoodRef) : created.get(food)!, grams, basis: basis === 'portion' ? ('portion' as const) : ('grams' as const), plate };
    });
    // la estimación apunta a la primera comida
    if (goal === 'log') return platesOf(items).map((plate) => accept(logMeal(userId, { localDate, slot, name: plate.name, items: plate.items.map(({ plate: _, ...item }) => item) }, context)).id)[0]!;
    if (goal === INGREDIENTS_GOAL) {
      const resolved = resolveIngredients(userId, items.map(({ ref, grams }) => ({ ref, grams })), context.locale);
      if (!resolved) throw new ConfirmRejected('unknown_food');
      ingredients = resolved.map(({ foodRef: ref, ...item }) => ({ ref, ...item }));
    }
    if (goal === 'recipe') accept(saveRecipe(userId, null, { name: body.name!, servings: body.servings!, cookedWeightG: body.cookedWeightG, items: items.map(({ ref, grams }) => ({ ref, grams })) }, context.locale));
    return null;
  };
  try {
    return confirmMealEstimate(userId, id, write) ? { localDate, ingredients } : { error: 'closed' };
  } catch (err) {
    if (err instanceof ConfirmRejected) return { error: err.reason };
    if (err instanceof DuplicateEanError) return { error: 'duplicate_ean' };
    throw err;
  }
}

/** false si no existe o ya estaba cerrada; cancela su run si sigue vivo */
export function discardMealEstimate(userId: number, id: number): boolean {
  const estimate = getMealEstimate(userId, id);
  if (!estimate || !moveMealEstimate(userId, id, DISCARDABLE, 'discarded')) return false;
  const host = agentHost();
  const run = estimate.runId === null ? null : host?.runs.get(userId, estimate.runId);
  if (run && RUN_ACTIVE_STATUSES.includes(run.status)) host!.runs.cancel(userId, run.id);
  return true;
}

/** el run de una estimación cerró sin propuesta (EventSink.run): caduca si seguía estimando */
export function expireEstimateOfRun(run: AgentRun): void {
  if (run.kind !== 'meal' || run.subjectId === null || !CLOSED_RUN.has(run.status)) return;
  moveMealEstimate(run.userId, run.subjectId, ['estimating'], 'expired');
}
