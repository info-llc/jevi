// lo que calcula la pantalla de hoy a partir de la api: los objetivos que valen hoy, lo que falta para cada uno y los
// días de la semana con entreno
import type { ExerciseAdvice, MacroTargets, Nutrients, UserTargets } from '@jevi/contracts';

export type FuelKey = 'kcal' | 'protein' | 'carbs' | 'fat';
export type FuelTargets = Record<FuelKey, number>;

export interface FuelLine {
  eaten: number;
  target: number | null;
  // lo que falta (negativo si se pasó); null sin objetivo
  left: number | null;
}

/** los propios mandan sobre los calculados; null sin ninguno */
export function fuelTargets(own: UserTargets | null, computed: MacroTargets | null): FuelTargets | null {
  const targets = own ?? computed;
  return targets && { kcal: targets.kcal, protein: targets.proteinG, carbs: targets.carbsG, fat: targets.fatG };
}

export const fuelLine = (key: FuelKey, totals: Nutrients, targets: FuelTargets | null): FuelLine => ({
  eaten: totals[key],
  target: targets?.[key] ?? null,
  left: targets ? targets[key] - totals[key] : null,
});

export interface WeekDay {
  date: string;
  trained: boolean;
  today: boolean;
  future: boolean;
}

/** los siete días de `dates` (lunes a domingo) con los que tienen algún entreno */
export function trainedWeek(dates: readonly string[], workoutDates: readonly string[], today: string): WeekDay[] {
  const trained = new Set(workoutDates);
  return dates.map((date) => ({ date, trained: trained.has(date), today: date === today, future: date > today }));
}

/** los ejercicios que ya piden más peso */
export const readyToRaise = (advice: readonly ExerciseAdvice[]): ExerciseAdvice[] => advice.filter((item) => item.action === 'add_load');
