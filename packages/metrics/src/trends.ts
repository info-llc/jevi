// las últimas semanas del titular para las gráficas de revisiones (solo para la web: no es un bundle, ningún agente lo
// lee): por semana, la tendencia de peso, el gasto, la media de los días completos y el entreno. las mismas fórmulas y
// el mismo redondeo que el bundle de cada una
import { addDays, type WeekTrend } from '@jevi/contracts';
import { DIGITS, roundOrNull } from './bundles/context.js';
import { intakeOf } from './bundles/week.js';
import { tdeeWeeks } from './body/tdee.js';
import { trendAt, weightTrend } from './body/weight.js';
import { round } from './stats.js';
import { exposuresOf } from './training/exposures.js';
import { trainingWeek } from './training/summary.js';
import type { History } from './types.js';

export const TRENDS_WEEKS = 12;
const DAYS_PER_WEEK = 7;

/** el lunes de la primera de las semanas que acaban en la de `weekStart` */
export const trendsFrom = (weekStart: string): string => addDays(weekStart, (1 - TRENDS_WEEKS) * DAYS_PER_WEEK);

/** las TRENDS_WEEKS semanas hasta la de `weekStart`, vista hoy si está en curso; null, lo que esa semana no tiene */
export function weekTrends(history: History, asOf: string, weekStart: string): WeekTrend[] {
  const weekEnd = addDays(weekStart, DAYS_PER_WEEK - 1);
  const cutoff = asOf < weekEnd ? asOf : weekEnd;
  const from = trendsFrom(weekStart);
  const weights = history.weights.filter((weight) => weight.date <= cutoff);
  const trend = weightTrend(weights);
  const tdee = new Map(tdeeWeeks(history.days, weights, history.profile, cutoff).weeks.map((week) => [week.weekStart, week.kcal]));
  const workouts = history.workouts.filter((workout) => workout.date >= from && workout.date <= cutoff);
  const exposures = exposuresOf({ ...history, workouts }, cutoff);
  return Array.from({ length: TRENDS_WEEKS }, (_, i) => {
    const start = addDays(from, i * DAYS_PER_WEEK);
    const last = addDays(start, DAYS_PER_WEEK - 1);
    const end = last < cutoff ? last : cutoff;
    const during = <T extends { date: string }>(items: readonly T[]) => items.filter((item) => item.date >= start && item.date <= end);
    const intake = intakeOf(history, start, end);
    const point = trendAt(trend, end);
    const training = trainingWeek(during(workouts), during(exposures), []);
    return {
      weekStart: start,
      trendKg: point && point.date >= start ? round(point.trendKg, DIGITS.kg) : null,
      tdeeKcal: roundOrNull(tdee.get(start), DIGITS.kcal),
      meanKcal: intake.meanKcal,
      meanProtein: intake.meanProtein,
      workouts: training.workouts,
      workingSets: round(training.workingSets, DIGITS.sets),
    };
  });
}
