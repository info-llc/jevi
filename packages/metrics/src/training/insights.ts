// lo que las últimas 4 semanas dicen del plan entero: si toca una semana suave, qué músculos se quedan cortos o se
// pasan de volumen (frente a los umbrales de volume.ts) y cuáles concentran todas sus series en un día. son series
// fraccionarias por semana, de media: una semana suelta no decide
import { addDays, daysBetween, INSIGHT_KINDS, MUSCLE_GROUPS, type MuscleGroup, type TrainingInsight } from '@jevi/contracts';
import { mean, round } from '../stats.js';
import type { AdviceEvent } from './advice.js';
import type { Exposure } from './exposures.js';
import { setsOf } from './summary.js';
import { RP_LANDMARKS, tallyMuscles } from './volume.js';

export const INSIGHT_WEEKS = 4;
const DAYS_PER_WEEK = 7;
const MIN_WEEKS = 2;
// series de un músculo en un día a partir de las que conviene repartirlas, y los días por semana que ya las reparten
const CROWDED_SETS = 10;
const ONE_DAY_A_WEEK = 1.25;
// semanas que se miran atrás buscando una suave (con menos de esta parte de las series de media)
const HARD_WEEKS_LOOKBACK = 12;
const EASY_RATIO = 0.7;
const HARD_WEEKS = 4;
const MIN_LIFTS = 4;
const DOWN_SHARE = 0.4;
const USED_DAYS = 365;
// comparten umbrales (volume.ts): la espalda se queda corta entera, no por mitades
const BACK: readonly MuscleGroup[] = ['lats', 'upper_back'];
const SETS_DIGITS = 1;

const within = (exposures: readonly Exposure[], from: string, to: string) => exposures.filter((exposure) => exposure.date >= from && exposure.date <= to);

// semanas seguidas (de 7 días hasta hoy) sin una suave; una sin entrenar también descansa
function hardWeeks(exposures: readonly Exposure[], asOf: string): number {
  const sets = Array.from({ length: HARD_WEEKS_LOOKBACK }, (_, i) => setsOf(within(exposures, addDays(asOf, 1 - (i + 1) * DAYS_PER_WEEK), addDays(asOf, -i * DAYS_PER_WEEK))));
  const usual = mean(sets.filter((n) => n > 0)) ?? 0;
  const easy = sets.findIndex((n) => n < usual * EASY_RATIO);
  return easy < 0 ? HARD_WEEKS_LOOKBACK : easy;
}

// el ejercicio que más ha usado para ese músculo como principal
function favourite(exposures: readonly Exposure[], muscle: MuscleGroup): Exposure | null {
  const counts = new Map<string, { exposure: Exposure; n: number }>();
  exposures.filter((exposure) => exposure.template?.primary === muscle).forEach((exposure) => counts.set(exposure.templateId, { exposure, n: (counts.get(exposure.templateId)?.n ?? 0) + 1 }));
  return [...counts.values()].sort((a, b) => b.n - a.n)[0]?.exposure ?? null;
}

export type InsightEvent = TrainingInsight & { hevy_derived: boolean };

export function trainingInsights(exposures: readonly Exposure[], advice: readonly AdviceEvent[], asOf: string): InsightEvent[] {
  const first = exposures[0];
  const weeks = first ? Math.min(INSIGHT_WEEKS, Math.ceil((daysBetween(first.date, asOf) + 1) / DAYS_PER_WEEK)) : 0;
  const recent = within(exposures, addDays(asOf, 1 - weeks * DAYS_PER_WEEK), asOf);
  if (weeks < MIN_WEEKS || !recent.length) return [];

  const year = within(exposures, addDays(asOf, -USED_DAYS), asOf);
  const tally = tallyMuscles(recent);
  const known = tallyMuscles(year);
  const back = BACK.reduce((acc, muscle) => acc + (tally.get(muscle)?.sets ?? 0), 0) / weeks;
  const volume = MUSCLE_GROUPS.flatMap((muscle): TrainingInsight[] => {
    const sets = round((tally.get(muscle)?.sets ?? 0) / weeks, SETS_DIGITS);
    const { mev, mrv } = RP_LANDMARKS[muscle];
    if (sets > mrv) return [{ kind: 'volume_high', muscle, sets, limit: mrv }];
    // uno que nunca entrena es una decisión suya, no un olvido
    if (sets < mev && known.has(muscle) && !(BACK.includes(muscle) && back >= mev)) {
      const exercise = favourite(year, muscle);
      return [{ kind: 'volume_low', muscle, sets, target: mev, templateId: exercise?.templateId ?? null, title: exercise?.title ?? null }];
    }
    const days = new Set(recent.filter((exposure) => exposure.template?.primary === muscle && setsOf([exposure]) > 0).map((exposure) => exposure.date)).size;
    return sets >= CROWDED_SETS && days > 0 && days / weeks <= ONE_DAY_A_WEEK ? [{ kind: 'frequency', muscle, sets }] : [];
  });

  const rated = advice.filter((item) => item.trend !== null);
  const down = rated.filter((item) => item.trend === 'down').length;
  const up = rated.filter((item) => item.trend === 'up').length;
  const hard = hardWeeks(exposures, asOf);
  const easyWeek: TrainingInsight[] = hard >= HARD_WEEKS && rated.length >= MIN_LIFTS && down >= rated.length * DOWN_SHARE && down > up ? [{ kind: 'easy_week', weeks: hard, lifts: rated.length, down }] : [];
  // dentro de cada clase, primero lo más lejos de su umbral
  const gap = (item: TrainingInsight): number => (item.kind === 'volume_low' ? item.sets / item.target : item.kind === 'volume_high' ? item.limit / item.sets : 0);
  const hevy_derived = year.some((exposure) => exposure.hevy_derived);
  return [...easyWeek, ...volume].sort((a, b) => INSIGHT_KINDS.indexOf(a.kind) - INSIGHT_KINDS.indexOf(b.kind) || gap(a) - gap(b)).map((item) => ({ ...item, hevy_derived }));
}
