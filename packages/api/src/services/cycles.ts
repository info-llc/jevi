// los ciclos de entreno del titular: con qué rutinas se montan, cuál sigue y lo que cuelga de él (la próxima sesión y los
// cambios de rutina, en routines.ts) y lo que un agente recibe de él. los que crea un programa llegan por programs.ts
import { createLogger } from '@platform/observability';
import { CYCLE_LIMITS, DEFAULT_TIMEZONE, localDate, type CycleRequest, type CyclesResponse } from '@jevi/contracts';
import { ROTATION_DAYS } from '@jevi/metrics';
import { countCycles, createCycle, deleteCycle, followCycle, getActiveCycle, listCycles, updateCycle } from '../queries/cycles.js';
import { getHevyConnection, listHevyRoutines, pickHevyRoutine } from '../queries/hevy.js';
import { listRoutineUses } from '../queries/metrics.js';
import { getUser } from '../queries/users.js';
import type { LoopSent } from '../db/schema.js';
import { AGENT_TEXT_MAX, API_ERRORS } from '../constants.js';
import { oneLine } from './agent/untrusted.js';
import { codeOf, refreshCodeRoutineProposals, routineOptions, storedRoutine } from './routines.js';

const log = createLogger('hevy');
const DAY_MS = 86_400_000;

export type CycleError = typeof API_ERRORS.notFound | typeof API_ERRORS.libraryFull;
export type CycleResult = CyclesResponse | { error: CycleError };

export function cyclesView(userId: number): CyclesResponse {
  const routines = routineOptions(userId);
  const byId = new Map(routines.map((routine) => [routine.id, routine]));
  return {
    cycles: listCycles(userId).map((row) => ({ id: row.id, name: row.name, routines: row.routineIds.flatMap((id) => byId.get(id) ?? []), active: row.activeSince !== null })),
    routines,
  };
}

/** cambió lo que sigue: los cambios de rutina propuestos salen de lo nuevo. con `other` (otro ciclo o ninguno), además, la
 *  próxima sesión elegida a mano ya no vale. un fallo aquí no deshace el cambio: la próxima sync lo repite */
export function cycleChanged(userId: number, other: boolean): void {
  if (other) pickHevyRoutine(userId, null);
  const conn = getHevyConnection(userId);
  if (!conn) return;
  try {
    refreshCodeRoutineProposals(userId, conn.hevyUserId, getUser(userId)?.timezone ?? DEFAULT_TIMEZONE, Date.now());
  } catch (err) {
    log.warn(`propuestas de rutina sin regenerar tras cambiar de ciclo (titular ${userId}): ${codeOf(err)}`);
  }
}

/** crea uno (y lo sigue) o, con `id`, cambia ese */
export function saveCycle(userId: number, id: number | null, cycle: CycleRequest): CycleResult {
  if (!cycle.routineIds.every((routineId) => storedRoutine(userId, routineId))) return { error: API_ERRORS.notFound };
  if (id === null) {
    if (countCycles(userId) >= CYCLE_LIMITS.perUser) return { error: API_ERRORS.libraryFull };
    createCycle(userId, cycle);
  } else if (!updateCycle(userId, id, cycle)) return { error: API_ERRORS.notFound };
  if (id === null || getActiveCycle(userId)?.id === id) cycleChanged(userId, id === null);
  return cyclesView(userId);
}

export function removeCycle(userId: number, id: number): CycleResult {
  const active = getActiveCycle(userId)?.id === id;
  if (!deleteCycle(userId, id)) return { error: API_ERRORS.notFound };
  if (active) cycleChanged(userId, true);
  return cyclesView(userId);
}

export function chooseCycle(userId: number, id: number | null): CycleResult {
  if (!followCycle(userId, id)) return { error: API_ERRORS.notFound };
  cycleChanged(userId, true);
  return cyclesView(userId);
}

/** el ciclo que sigue, para una evaluación: sus rutinas en orden, desde cuándo y qué rutinas hizo las últimas semanas;
 *  todo de hevy (quien lo pide ya pasó la puerta) */
export function loopSent(userId: number, timeZone: string, now: number): LoopSent | null {
  const cycle = getActiveCycle(userId);
  if (!cycle?.activeSince) return null;
  const titles = new Map(listHevyRoutines(userId).map((row) => [row.id, oneLine(row.title, AGENT_TEXT_MAX.name) ?? '']));
  const routines = cycle.routineIds.filter((id) => titles.has(id)).map((id) => ({ id, title: titles.get(id)! }));
  if (!routines.length) return null;
  const sessions = listRoutineUses(userId, new Date(now - ROTATION_DAYS * DAY_MS))
    .flatMap(({ routineId, startTime }) => (startTime ? [{ at: startTime.getTime(), routine: titles.get(routineId) ?? null }] : []))
    .sort((a, b) => a.at - b.at)
    .map(({ at, routine }) => ({ date: localDate(at, timeZone), routine }));
  return { name: oneLine(cycle.name, AGENT_TEXT_MAX.name) ?? '', since: localDate(cycle.activeSince.getTime(), timeZone), routines, sessions };
}
