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

/** la que toca en un ciclo (sus rutinas en orden; una puede repetirse): lo hecho en ROTATION_DAYS se recorre desde el
 *  principio, cada una en su siguiente hueco, y toca la de después de la última; sin nada suyo, la primera */
export function nextInCycle(routineIds: readonly string[], uses: readonly RoutineUse[], asOf: string): string | null {
  const size = routineIds.length;
  const last = uses
    .filter((use) => routineIds.includes(use.routineId) && use.date >= addDays(asOf, -ROTATION_DAYS) && use.date <= asOf)
    .sort((a, b) => a.startMs - b.startMs)
    .reduce((at, use) => (at + 1 + routineIds.findIndex((_, step) => routineIds[(at + 1 + step) % size] === use.routineId)) % size, -1);
  return routineIds[(last + 1) % size] ?? null;
}
