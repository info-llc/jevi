// la próxima sesión: la que eligió el titular o, sin elegir, de las rutinas en rotación (hechas al menos dos veces en las últimas 4 semanas o, si no hay
// ninguna, las que se hicieron), la que lleva más tiempo sin tocar
import { addDays } from '@jevi/contracts';

export const ROTATION_DAYS = 28;
const ROTATION_MIN_USES = 2;

export interface RoutineUse {
  routineId: string;
  date: string;
  startMs: number;
}

const DAY_MS = 86_400_000;

/** si lo elegido sigue en pie: hasta que un entreno de esa rutina acabe después de elegirla (también el que ya estaba en
 *  marcha) o pasen ROTATION_DAYS */
export const pickStands = (pick: { routineId: string; atMs: number }, uses: readonly { routineId: string; endMs: number }[], nowMs: number): boolean =>
  nowMs - pick.atMs < ROTATION_DAYS * DAY_MS && !uses.some((use) => use.routineId === pick.routineId && use.endMs >= pick.atMs);

export function nextRoutine(uses: readonly RoutineUse[], asOf: string): RoutineUse | null {
  const recent = uses.filter((use) => use.date >= addDays(asOf, -ROTATION_DAYS) && use.date <= asOf);
  const byRoutine = new Map<string, RoutineUse[]>();
  recent.forEach((use) => byRoutine.set(use.routineId, [...(byRoutine.get(use.routineId) ?? []), use]));
  const groups = [...byRoutine.values()];
  const rotation = groups.filter((group) => group.length >= ROTATION_MIN_USES);
  return (
    (rotation.length ? rotation : groups)
      .map((group) => group.reduce((latest, use) => (use.startMs > latest.startMs ? use : latest)))
      .sort((a, b) => a.startMs - b.startMs)[0] ?? null
  );
}

// un programa recién creado manda aunque aún no se haya empezado; después, mientras se siga
const PROGRAM_GRACE_DAYS = 10;

/** la rutina que sigue en un programa (en el orden de sus días): la de después de la última hecha, o la primera; null si
 *  el titular lo dejó (ninguna suya en ROTATION_DAYS y ya pasó el margen para empezar) */
export function nextInProgram(routineIds: readonly string[], uses: readonly RoutineUse[], appliedOn: string, asOf: string): string | null {
  const last = uses
    .filter((use) => routineIds.includes(use.routineId) && use.date >= addDays(asOf, -ROTATION_DAYS) && use.date <= asOf)
    .reduce<RoutineUse | null>((latest, use) => (latest && latest.startMs >= use.startMs ? latest : use), null);
  if (last) return routineIds[(routineIds.indexOf(last.routineId) + 1) % routineIds.length] ?? null;
  return asOf <= addDays(appliedOn, PROGRAM_GRACE_DAYS) ? (routineIds[0] ?? null) : null;
}
