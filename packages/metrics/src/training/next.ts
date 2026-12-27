// la próxima sesión: de las rutinas en rotación (hechas al menos dos veces en las últimas 4 semanas o, si no hay
// ninguna, las que se hicieron), la que lleva más tiempo sin tocar
import { addDays } from '@jevi/contracts';

export const ROTATION_DAYS = 28;
const ROTATION_MIN_USES = 2;

export interface RoutineUse {
  routineId: string;
  date: string;
  startMs: number;
}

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
