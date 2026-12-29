// los ciclos de entreno (/api/cycles): los del titular, crear uno, cambiarlo, borrarlo y elegir cuál sigue. cada
// escritura devuelve cómo quedan. bajo el consentimiento de salud
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { CYCLE_LIMITS, type CycleRequest, type CyclesResponse } from '@jevi/contracts';
import { oneLine } from '../services/agent/untrusted.js';
import { chooseCycle, cyclesView, removeCycle, saveCycle, type CycleError, type CycleResult } from '../services/cycles.js';
import { API_ERRORS, HEVY_ID_MAX_CHARS, HTTP_STATUS } from '../constants.js';
import { requireHealthConsent } from './guards.js';
import { idSchema } from './nutrition-schemas.js';
import type { AppEnv } from '../app-env.js';

const cycleSchema = z
  .object({
    name: z.string().max(CYCLE_LIMITS.name).transform((name) => oneLine(name, CYCLE_LIMITS.name) ?? '').refine((name) => name !== ''),
    routineIds: z.array(z.string().min(1).max(HEVY_ID_MAX_CHARS)).min(1).max(CYCLE_LIMITS.routines),
  })
  .strict();
const activeSchema = z.object({ id: z.number().int().positive().nullable() }).strict();
const ERROR_STATUS = { [API_ERRORS.notFound]: HTTP_STATUS.notFound, [API_ERRORS.libraryFull]: HTTP_STATUS.conflict } as const satisfies Record<CycleError, number>;

const invalid = (c: Context<AppEnv>) => c.json({ error: API_ERRORS.invalid }, HTTP_STATUS.badRequest);
const answer = (c: Context<AppEnv>, result: CycleResult) => ('error' in result ? c.json({ error: result.error }, ERROR_STATUS[result.error]) : c.json<CyclesResponse>(result));
const cycleOf = async (c: Context<AppEnv>): Promise<CycleRequest | null> => cycleSchema.safeParse(await c.req.json().catch(() => null)).data ?? null;

const cycles = new Hono<AppEnv>();
cycles.use('*', requireHealthConsent);

cycles.get('/', (c) => c.json<CyclesResponse>(cyclesView(c.get('user').id)));

cycles.post('/', async (c) => {
  const cycle = await cycleOf(c);
  return cycle ? answer(c, saveCycle(c.get('user').id, null, cycle)) : invalid(c);
});

cycles.put('/active', async (c) => {
  const body = activeSchema.safeParse(await c.req.json().catch(() => null));
  return body.success ? answer(c, chooseCycle(c.get('user').id, body.data.id)) : invalid(c);
});

cycles.put('/:id', async (c) => {
  const id = idSchema.safeParse(c.req.param('id'));
  const cycle = await cycleOf(c);
  return id.success && cycle ? answer(c, saveCycle(c.get('user').id, id.data, cycle)) : invalid(c);
});

cycles.delete('/:id', (c) => {
  const id = idSchema.safeParse(c.req.param('id'));
  return id.success ? answer(c, removeCycle(c.get('user').id, id.data)) : invalid(c);
});

export default cycles;
