// los ciclos de entreno: rutinas de hevy en el orden en que el titular las hace, y cuál de ellos sigue
import type { RoutineOption } from './metrics.js';

export const CYCLE_LIMITS = { name: 40, routines: 14, perUser: 20 } as const;

export interface CycleView {
  id: number;
  name: string;
  // en orden; una puede repetirse, y las que ya no están en hevy no salen
  routines: RoutineOption[];
  active: boolean;
}

export interface CyclesResponse {
  cycles: CycleView[];
  // con las que se puede montar uno
  routines: RoutineOption[];
}

export interface CycleRequest {
  name: string;
  routineIds: string[];
}

/** PUT /api/cycles/active; null, ninguno: la próxima sesión sale de la rotación */
export interface ActiveCycleRequest {
  id: number | null;
}
