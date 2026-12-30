// estimar comidas con el agente del titular (/api/meal-estimates): las del día (estimando, propuestas, caducadas) o,
// con ?goal=ingredients, las de la receta que edita; pedir una por texto, dictado o foto para registrarla, guardarla
// (receta o alimentos) o añadirla a la receta, confirmar lo que se
// queda o descartarla. todo bajo el consentimiento de salud; pedir, además, bajo el de ia y con un runner confirmado. la foto
// llega en multipart con su propio tope de cuerpo, tras la sesión (el de 1 MiB de /api la exime), y antes de leerlo
// se miran lo barato (runner y consentimiento) y el tope de subidas del titular
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  AGENT_ERRORS,
  DEFAULT_LOCALE,
  DEFAULT_TIMEZONE,
  INGREDIENTS_GOAL,
  MAX_NEW_FOODS,
  MEAL_ESTIMATE_GOALS,
  MEAL_INPUT_MAX_CHARS,
  MEAL_PHOTO_FIELD,
  MEAL_SLOTS,
  MEAL_TEXT_INPUT_KINDS,
  type AgentError,
  type MealEstimateConfirmed,
  type MealEstimatesResponse,
  type MealEstimateView,
} from '@jevi/contracts';
import { dayLogView } from '../services/meals.js';
import { agentReady, confirmMealEstimateItems, discardMealEstimate, listEstimates, requestMealEstimate } from '../services/agent/meal-estimates.js';
import { WindowLimiter } from '../rate-limit.js';
import { gramsSchema, idSchema, libraryGrams, libraryName, localDateSchema, servingsSchema, userFoodSchema } from './nutrition-schemas.js';
import { AGENT_ERROR_STATUS, API_ERRORS, HTTP_STATUS, MAX_MEAL_ITEMS, MEAL_PHOTO } from '../constants.js';
import { requireHealthConsent } from './guards.js';
import type { AppEnv } from '../app-env.js';

// una pestaña de antes de guardar en la biblioteca no manda goal: registra
const goalSchema = z.enum(MEAL_ESTIMATE_GOALS).default('log');
const requestSchema = z
  .object({
    localDate: localDateSchema,
    slot: z.enum(MEAL_SLOTS),
    goal: goalSchema,
    input: z.enum(MEAL_TEXT_INPUT_KINDS),
    text: z.string().trim().min(1).max(MEAL_INPUT_MAX_CHARS),
  })
  .strict();
const photoFieldsSchema = z
  .object({
    localDate: localDateSchema,
    slot: z.enum(MEAL_SLOTS),
    goal: goalSchema,
    text: z.string().trim().max(MEAL_INPUT_MAX_CHARS).optional(),
  })
  .strict();
const indexSchema = (max: number) => z.number().int().min(0).max(max);
// qué hace falta según lo que se pidió lo mira el servicio contra la propuesta
const confirmSchema = z
  .object({
    items: z.array(z.object({ index: indexSchema(MAX_MEAL_ITEMS), grams: gramsSchema }).strict()).max(MAX_MEAL_ITEMS),
    foods: z
      .array(userFoodSchema.extend({ index: indexSchema(MAX_NEW_FOODS) }))
      .max(MAX_NEW_FOODS)
      .default([]),
    name: libraryName.optional(),
    servings: servingsSchema.optional(),
    cookedWeightG: libraryGrams.nullish(),
  })
  .strict();
const CONFIRM_ERRORS = {
  not_found: [API_ERRORS.notFound, HTTP_STATUS.notFound],
  closed: [API_ERRORS.closed, AGENT_ERROR_STATUS.closed],
  invalid: [API_ERRORS.invalid, HTTP_STATUS.badRequest],
  unknown_food: [API_ERRORS.unknownFood, HTTP_STATUS.unprocessable],
  too_much_energy: [API_ERRORS.tooMuchEnergy, HTTP_STATUS.unprocessable],
  too_many_items: [API_ERRORS.tooManyItems, HTTP_STATUS.unprocessable],
  library_full: [API_ERRORS.libraryFull, HTTP_STATUS.conflict],
  duplicate_ean: [API_ERRORS.duplicateEan, HTTP_STATUS.conflict],
} as const;

const invalid = (c: Context<AppEnv>) => c.json({ error: API_ERRORS.invalid }, HTTP_STATUS.badRequest);
const accepted = (c: Context<AppEnv>, result: MealEstimateView | { error: AgentError }) =>
  'error' in result ? c.json({ error: result.error }, AGENT_ERROR_STATUS[result.error]) : c.json<MealEstimateView>(result, HTTP_STATUS.accepted);
const photoTooLarge = (c: Context<AppEnv>) => c.json({ error: AGENT_ERRORS.photoTooLarge }, AGENT_ERROR_STATUS.photo_too_large);
const uploadLimiter = new WindowLimiter(MEAL_PHOTO.uploadLimit.max, MEAL_PHOTO.uploadLimit.windowMs);
const photoGate: MiddlewareHandler<AppEnv> = async (c, next) => {
  const userId = c.get('user').id;
  const ready = agentReady(userId);
  if ('error' in ready) return c.json({ error: ready.error }, AGENT_ERROR_STATUS[ready.error]);
  if (!uploadLimiter.take(String(userId))) return c.json({ error: AGENT_ERRORS.quota }, AGENT_ERROR_STATUS.quota);
  await next();
};

const estimates = new Hono<AppEnv>();
estimates.use('*', requireHealthConsent);

estimates.get('/', (c) => {
  const list = (date: string | null) => c.json<MealEstimatesResponse>({ estimates: listEstimates(c.get('user').id, date) });
  if (c.req.query('goal') === INGREDIENTS_GOAL) return list(null);
  const date = localDateSchema.safeParse(c.req.query('date'));
  return date.success ? list(date.data) : invalid(c);
});

estimates.post('/', async (c) => {
  const body = requestSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return invalid(c);
  return accepted(c, await requestMealEstimate(c.get('user').id, body.data, Date.now()));
});

estimates.post('/photo', photoGate, bodyLimit({ maxSize: MEAL_PHOTO.bodyBytes, onError: photoTooLarge }), async (c) => {
  const form = await c.req.parseBody().catch(() => null);
  const photo = form?.[MEAL_PHOTO_FIELD];
  const { [MEAL_PHOTO_FIELD]: _, ...rest } = form ?? {};
  const fields = photoFieldsSchema.safeParse(rest);
  if (!(photo instanceof File) || !fields.success) return invalid(c);
  const text = fields.data.text || null;
  const { localDate, slot, goal } = fields.data;
  const request = { localDate, slot, goal, input: 'photo' as const, text, photo: new Uint8Array(await photo.arrayBuffer()) };
  return accepted(c, await requestMealEstimate(c.get('user').id, request, Date.now()));
});

estimates.post('/:id/confirm', async (c) => {
  const id = idSchema.safeParse(c.req.param('id'));
  const body = confirmSchema.safeParse(await c.req.json().catch(() => null));
  if (!id.success || !body.success) return invalid(c);
  const user = c.get('user');
  const result = confirmMealEstimateItems(user.id, id.data, body.data, { locale: user.locale ?? DEFAULT_LOCALE, timeZone: user.timezone ?? DEFAULT_TIMEZONE, now: Date.now() });
  if ('error' in result) {
    const [error, code] = CONFIRM_ERRORS[result.error];
    return c.json({ error }, code);
  }
  return c.json<MealEstimateConfirmed>({ ...dayLogView(user.id, result.localDate), ingredients: result.ingredients }, HTTP_STATUS.created);
});

estimates.post('/:id/discard', (c) => {
  const id = idSchema.safeParse(c.req.param('id'));
  if (!id.success) return invalid(c);
  return discardMealEstimate(c.get('user').id, id.data) ? c.body(null, HTTP_STATUS.noContent) : c.json({ error: API_ERRORS.notFound }, HTTP_STATUS.notFound);
});

export default estimates;
