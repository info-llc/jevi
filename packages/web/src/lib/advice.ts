// cómo se lee el consejo de un ejercicio (@jevi/metrics): el peso y las repeticiones de la próxima vez, y por qué
import type { AdviceReason, ExerciseAdvice, NextExercise, TrendDirection } from '@jevi/contracts';
import { m } from '$lib/paraglide/messages';
import { getLocale } from '$lib/i18n';
import { decimal } from '$lib/nutrition';
import { weightText } from '$lib/sets';

const CHANGE = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const changeOf = ({ fromKg, toKg }: ExerciseAdvice): { change: string } => ({ change: CHANGE.format(toKg - fromKg) });

const moreReps = ({ toKg }: ExerciseAdvice): string => (toKg ? m.advice_below_top() : m.advice_more_reps());

const REASONS: Record<AdviceReason, (advice: ExerciseAdvice) => string> = {
  ready: (advice) => m.advice_ready(changeOf(advice)),
  below_top: moreReps,
  // sin peso que subir solo quedan repeticiones
  step_too_big: (advice) => (advice.nextKg === null ? moreReps(advice) : m.advice_step_too_big({ kg: decimal(advice.nextKg) })),
  below_range: (advice) => m.advice_below_range(changeOf(advice)),
  regressed: (advice) => m.advice_regressed(changeOf(advice)),
  stalled: () => m.advice_stalled(),
};
export const adviceReason = (advice: ExerciseAdvice): string => REASONS[advice.reason](advice);

const range = (min: number, max: number): string => (min === max ? String(min) : `${min}–${max}`);
const repsText = (min: number, max: number): string => (min === max ? m.advice_reps({ reps: min }) : m.advice_reps_range({ min, max }));

export interface Prescription {
  // el peso (null, sin él) y las series por repeticiones
  load: string | null;
  reps: string | null;
}
export const prescription = (advice: ExerciseAdvice, sets = advice.sets): Prescription => ({
  load: weightText(advice.toKg, advice.type),
  reps: m.advice_load_reps({ load: sets, reps: range(advice.repMin, advice.repMax) }),
});
/** la del consejo con las series de la rutina o, sin consejo, lo que pide la rutina */
export const nextPrescription = ({ advice, sets, weightKg, repMin, repMax }: NextExercise): Prescription =>
  advice
    ? prescription(advice, sets || advice.sets)
    : { load: weightKg ? m.weight_value({ kg: decimal(weightKg) }) : null, reps: repMin === null || repMax === null ? null : m.advice_load_reps({ load: sets, reps: range(repMin, repMax) }) };

/** en una línea: 65 kg × 10–13, o las repeticiones si no lleva peso */
export const nextLine = ({ repMin, repMax, toKg, type }: ExerciseAdvice): string => {
  const load = weightText(toKg, type);
  return load ? m.advice_load_reps({ load, reps: range(repMin, repMax) }) : repsText(repMin, repMax);
};

export const TREND_LABELS: Record<TrendDirection, () => string> = { up: m.trend_up, flat: m.trend_flat, down: m.trend_down };
