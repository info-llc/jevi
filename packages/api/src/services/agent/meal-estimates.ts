// estimar una comida con el agente del titular, para registrarla o para guardarla (goal: comida, receta o alimentos): la
// estimación y su run de clase meal nacen juntos (sin runner
// confirmado, sin consentimiento de ia o pasado el cupo, ninguno). con foto, la foto se prepara (@platform/media) y se
// guarda antes que el run, que exige adjuntos (tras la espera se mira otra vez que todo siga en pie). la propuesta
// llega por propose_meal y el titular la confirma (se registra o se guarda como cualquier otra, con sus gramos, y sus
// alimentos nuevos pasan a ser propios) o la descarta (se cancela el run si sigue vivo). un run que cierra sin propuesta (cancelado, fallido, caducado en cola) deja la
// estimación caducada: se registra a mano. el cupo cuenta las pedidas en el audit (ai.estimate), que ninguna purga
// borra
import { MEDIA_ERROR, MediaError, type MediaErrorCode, type PreparedImage } from '@platform/media';
import { V0_FEATURE } from '@platform/runner-protocol';
import { RUN_ACTIVE_STATUSES, RUN_STATUS } from '@platform/runner-host';
import {
  AGENT_ERRORS,
  AI_PROCESSING_CONSENT,
  ESTIMATED_ORIGIN,
  foodRef,
  MEAL_ESTIMATE_OPEN,
  MEAL_INPUT_MAX_CHARS,
  MEAL_LIBRARY_LIMITS,
  newFoodIndex,
  type AgentError,
  type FoodRef,
  type MealEstimateConfirm,
  type MealEstimateGoal,
  type MealEstimateStatus,
  type MealEstimateView,
  type MealInputKind,
  type MealProposal,
  type MealSlot,
} from '@jevi/contracts';
import { countAuditSince, recordAudit } from '../../queries/audit.js';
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
import { saveRecipe, type RecipeError } from '../recipes.js';
import { saveMeal, type SavedMealError } from '../saved-meals.js';
import type { MealEstimateRow } from '../../db/schema.js';
import { AGENT_KIND, MEAL_ESTIMATE_DAILY_QUOTA, MEAL_ESTIMATE_QUOTA_WINDOW_MS } from '../../constants.js';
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

/** agentReady y dentro del cupo: la ruta de la foto lo mira antes de leer el cuerpo, y requestMealEstimate otra vez */
export function mealEstimateAllowed(userId: number, now: number): { host: AgentHost } | { error: AgentError } {
  const ready = agentReady(userId);
  if ('error' in ready) return ready;
  return countAuditSince(userId, 'ai.estimate', new Date(now - MEAL_ESTIMATE_QUOTA_WINDOW_MS)) >= MEAL_ESTIMATE_DAILY_QUOTA ? { error: AGENT_ERRORS.quota } : ready;
}

export async function requestMealEstimate(userId: number, request: MealEstimateInput, now: number): Promise<MealEstimateView | { error: AgentError }> {
  const ready = mealEstimateAllowed(userId, now);
  if ('error' in ready) return ready;
  const photo = preparedPhoto(request.photo);
  if (photo && 'error' in photo) return photo;
  // en el mismo tramo síncrono que la comprobación: dos peticiones a la vez no pasan las dos el cupo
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

export const listDayEstimates = (userId: number, localDate: string): MealEstimateView[] => listMealEstimates(userId, localDate, VISIBLE).map(mealEstimateView);

export type ConfirmError = 'not_found' | 'closed' | 'invalid' | 'duplicate_ean' | MealLogError | RecipeError | SavedMealError;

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
  if (!lines.length || (goal !== 'log' && !name)) return null;
  if (goal === 'recipe' && (!servings || items.some((item) => item.grams < MEAL_LIBRARY_LIMITS.minGrams))) return null;
  const needed = [...new Set(lines.map((index) => newFoodIndex(proposal.items[index]!.ref)))].filter((index) => index !== null);
  return needed.every((index) => reviewed.includes(index)) ? needed : null;
}

/** registra o guarda lo que el titular se queda, con sus gramos y sus alimentos nuevos ya revisados, todo o nada;
 *  devuelve el día en que se pidió */
export function confirmMealEstimateItems(userId: number, id: number, body: MealEstimateConfirm, context: MealLogContext): { localDate: string } | { error: ConfirmError } {
  const estimate = getMealEstimate(userId, id);
  if (!estimate) return { error: 'not_found' };
  const { proposal, goal, localDate, slot } = estimate;
  if (estimate.status !== 'proposed' || !proposal) return { error: 'closed' };
  const needed = foodsToCreate(goal, proposal, body);
  if (!needed) return { error: 'invalid' };
  if (needed.length && countUserFoods(userId) + needed.length > MEAL_LIBRARY_LIMITS.userFoods) return { error: 'library_full' };

  const write = (): number | null => {
    const created = new Map(
      needed.map((index) => {
        const { index: _, ...food } = body.foods.find((other) => other.index === index)!;
        return [index, foodRef('user', createUserFood(userId, food, proposal.foods[index]!.origin === ESTIMATED_ORIGIN).id)];
      }),
    );
    const items = body.items.map(({ index, grams }) => {
      const { ref, basis } = proposal.items[index]!;
      const food = newFoodIndex(ref);
      return { ref: food === null ? (ref as FoodRef) : created.get(food)!, grams, basis: basis === 'portion' ? ('portion' as const) : ('grams' as const) };
    });
    if (goal === 'log') return accept(logMeal(userId, { localDate, slot, items }, context)).id;
    if (goal === 'meal') accept(saveMeal(userId, { name: body.name!, slot, items }, context.locale));
    if (goal === 'recipe') accept(saveRecipe(userId, null, { name: body.name!, servings: body.servings!, cookedWeightG: body.cookedWeightG, items: items.map(({ ref, grams }) => ({ ref, grams })) }, context.locale));
    return null;
  };
  try {
    return confirmMealEstimate(userId, id, write) ? { localDate } : { error: 'closed' };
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
