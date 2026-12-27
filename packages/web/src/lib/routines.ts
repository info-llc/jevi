// cambios de rutina (j6a): una línea «antes → después» por lo que cambia (peso, rango con el valor de antes donde el
// cambio no lo fija, descanso), para la tarjeta de su escritura y la propuesta semanal sin confirmar
import { AGENT_ERRORS, NUTRITION_ERRORS, PROGRAM_ERRORS, ROUTINE_ERRORS, type RoutineChange } from '@jevi/contracts';
import { SvelteSet } from 'svelte/reactivity';
import { m } from '$lib/paraglide/messages';
import { decimal } from '$lib/nutrition';

// las rutinas con una aplicación en curso desde esta pestaña: las otras tarjetas de la misma esperan (el api responde
// closed a una segunda escritura sobre la misma rutina)
export const writingRoutines = new SvelteSet<string>();

// por qué no se pudo escribir en hevy (un cambio de rutina o un programa); en hevy no cambió nada más
export const ROUTINE_ERROR_TEXT: Readonly<Record<string, () => string>> = {
  [AGENT_ERRORS.closed]: m.weekly_closed,
  [NUTRITION_ERRORS.rateLimited]: m.rate_limited,
  [ROUTINE_ERRORS.hevyUnavailable]: m.routine_error_hevy_unavailable,
  [ROUTINE_ERRORS.hevyDisconnected]: m.routine_error_hevy_disconnected,
  [ROUTINE_ERRORS.hevyGate]: m.routine_error_hevy_gate,
  [ROUTINE_ERRORS.writeOff]: m.routine_error_hevy_write_off,
  [PROGRAM_ERRORS.routineLimit]: m.program_error_routine_limit,
};

const weight = (kg: number | null) => (kg === null ? m.routine_unknown() : m.weight_value({ kg: decimal(kg) }));
const reps = (c: RoutineChange) => (c.repMin === null && c.repMax === null ? m.routine_unknown() : m.training_rep_range({ min: c.repMin ?? c.repMax ?? 0, max: c.repMax ?? c.repMin ?? 0 }));
const rest = (seconds: number | null) => (seconds === null ? m.routine_unknown() : m.routine_rest_value({ seconds }));

export function routineChangeLines(change: RoutineChange, known: RoutineChange | null): string[] {
  const before = known ?? { weightKg: null, repMin: null, repMax: null, restSeconds: null };
  const after = { ...change, repMin: change.repMin ?? before.repMin, repMax: change.repMax ?? before.repMax };
  return [
    ...(change.weightKg === null ? [] : [m.routine_change({ label: m.routine_weight(), before: weight(before.weightKg), after: weight(change.weightKg) })]),
    ...(change.repMin === null && change.repMax === null ? [] : [m.routine_change({ label: m.routine_reps(), before: reps(before), after: reps(after) })]),
    ...(change.restSeconds === null ? [] : [m.routine_change({ label: m.routine_rest(), before: rest(before.restSeconds), after: rest(change.restSeconds) })]),
  ];
}
