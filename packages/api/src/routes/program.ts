// los programas de entreno (/api/program): el estado (el que espera decisión, el que sigue y con qué rellenar el
// formulario), pedir uno al agente del titular, crearlo en hevy o descartarlo en la versión vista, e informar de él.
// todo bajo el consentimiento de salud; pedirlo, además, bajo el de ia, con un runner y la puerta de ia de hevy abierta
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { PROGRAM_DAYS, PROGRAM_FOCUS_MAX, PROGRAM_FOCUS_MUSCLES, PROGRAM_GOALS, PROGRAM_MINUTES, PROGRAM_NOTES_MAX_CHARS, type ProgramResponse, type ProgramView } from '@jevi/contracts';
import { discardProgram, getProgram } from '../queries/program.js';
import { programStatus, reportProgram, requestProgram } from '../services/agent/program.js';
import { plainText } from '../services/agent/untrusted.js';
import { applyProgram } from '../services/programs.js';
import { AGENT_ERROR_STATUS, API_ERRORS, HTTP_STATUS, PROGRAM_ERROR_STATUS } from '../constants.js';
import { requireHealthConsent } from './guards.js';
import { idSchema } from './nutrition-schemas.js';
import { seenOf } from './weekly.js';
import type { AppEnv } from '../app-env.js';

const oneOf = (values: readonly number[]) => z.number().refine((value) => values.includes(value));
const requestSchema = z
  .object({
    days: oneOf(PROGRAM_DAYS),
    minutes: oneOf(PROGRAM_MINUTES),
    goal: z.enum(PROGRAM_GOALS),
    focus: z
      .array(z.string().refine((muscle) => (PROGRAM_FOCUS_MUSCLES as readonly string[]).includes(muscle)))
      .max(PROGRAM_FOCUS_MAX)
      .refine((focus) => new Set(focus).size === focus.length),
    notes: z.string().max(PROGRAM_NOTES_MAX_CHARS).nullable(),
  })
  .strict();

const invalid = (c: Context<AppEnv>) => c.json({ error: API_ERRORS.invalid }, HTTP_STATUS.badRequest);
const notFound = (c: Context<AppEnv>) => c.json({ error: API_ERRORS.notFound }, HTTP_STATUS.notFound);

const program = new Hono<AppEnv>();
program.use('*', requireHealthConsent);

program.get('/', (c) => c.json<ProgramResponse>(programStatus(c.get('user').id, Date.now())));

program.post('/', async (c) => {
  const body = requestSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return invalid(c);
  const notes = body.data.notes && plainText(body.data.notes, PROGRAM_NOTES_MAX_CHARS);
  const result = requestProgram(c.get('user').id, { ...body.data, focus: PROGRAM_FOCUS_MUSCLES.filter((muscle) => body.data.focus.includes(muscle)), notes: notes || null }, Date.now());
  return 'error' in result ? c.json({ error: result.error }, AGENT_ERROR_STATUS[result.error]) : c.json<ProgramView>(result, HTTP_STATUS.accepted);
});

program.post('/:id/apply', async (c) => {
  const seen = await seenOf(c);
  if (!seen) return invalid(c);
  const result = await applyProgram(c.get('user').id, seen);
  return 'error' in result ? c.json({ error: result.error }, PROGRAM_ERROR_STATUS[result.error]) : c.json<ProgramView>(result.program);
});

program.post('/:id/discard', async (c) => {
  const seen = await seenOf(c);
  if (!seen) return invalid(c);
  if (!getProgram(c.get('user').id, seen.id)) return notFound(c);
  return discardProgram(c.get('user').id, seen) ? c.body(null, HTTP_STATUS.noContent) : c.json({ error: API_ERRORS.closed }, HTTP_STATUS.conflict);
});

program.post('/:id/report', (c) => {
  const id = idSchema.safeParse(c.req.param('id'));
  if (!id.success) return invalid(c);
  return reportProgram(c.get('user').id, id.data) ? c.body(null, HTTP_STATUS.noContent) : notFound(c);
});

export default program;
