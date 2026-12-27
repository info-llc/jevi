// las propuestas de cambio de rutina (/api/routines, j6a): las que salen del consejo de cada ejercicio, y aplicar
// o descartar una en la versión vista (también las de una revisión semanal confirmada, para reintentar). aplicar la
// escribe en hevy (services/routines.ts). todo bajo el consentimiento de salud
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { RoutineProposalsResponse, RoutineProposalView } from '@jevi/contracts';
import { applyRoutineProposal, applyRoutineProposals, dismissRoutineProposal, listCodeRoutineProposals, writesOn, type RoutineApplyResult } from '../services/routines.js';
import { API_ERRORS, HTTP_STATUS, ROUTINE_ERROR_STATUS, ROUTINE_PROPOSALS } from '../constants.js';
import { requireHealthConsent } from './guards.js';
import { seenOf } from './weekly.js';
import type { AppEnv } from '../app-env.js';

const invalid = (c: Context<AppEnv>) => c.json({ error: API_ERRORS.invalid }, HTTP_STATUS.badRequest);
const decided = (c: Context<AppEnv>, result: RoutineApplyResult) =>
  'error' in result ? c.json({ error: result.error }, ROUTINE_ERROR_STATUS[result.error]) : c.json<RoutineProposalView>(result.proposal);

const applySchema = z.object({ proposals: z.array(z.object({ id: z.number().int().positive(), updatedAt: z.number().int().nonnegative() }).strict()).min(1).max(ROUTINE_PROPOSALS.maxAtOnce) }).strict();

const routines = new Hono<AppEnv>();
routines.use('*', requireHealthConsent);

routines.get('/proposals', (c) => c.json<RoutineProposalsResponse>({ writes: writesOn(), proposals: listCodeRoutineProposals(c.get('user').id, Date.now()) }));

// varias sobre la misma rutina, en una sola escritura
routines.post('/proposals/apply', async (c) => {
  const body = applySchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return invalid(c);
  const result = await applyRoutineProposals(c.get('user').id, body.data.proposals);
  return 'error' in result ? c.json({ error: result.error }, ROUTINE_ERROR_STATUS[result.error]) : c.json<RoutineProposalsResponse>({ writes: true, proposals: result.proposals });
});

routines.post('/proposals/:id/apply', async (c) => {
  const seen = await seenOf(c);
  return seen ? decided(c, await applyRoutineProposal(c.get('user').id, seen)) : invalid(c);
});

routines.post('/proposals/:id/dismiss', async (c) => {
  const seen = await seenOf(c);
  return seen ? decided(c, dismissRoutineProposal(c.get('user').id, seen)) : invalid(c);
});

export default routines;
