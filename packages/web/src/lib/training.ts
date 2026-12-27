// lo que calculan las pantallas de entreno a partir de la api: entrenos por mes o de una semana, la búsqueda de
// ejercicios, el número de cada serie y los puntos de la gráfica de un periodo
import type { ClassifiedSet, ExerciseAdvice, ExerciseListItem, ExerciseSession, TrendDirection } from '@jevi/contracts';
import { matches } from './text.ts';

interface Started {
  startTime: number;
}

export interface MonthGroup<T> {
  month: string;
  items: T[];
}

/** los entrenos (ya en orden) partidos por mes, con el nombre que les da `monthOf` */
export function byMonth<T extends Started>(workouts: readonly T[], monthOf: (ms: number) => string): MonthGroup<T>[] {
  const groups: MonthGroup<T>[] = [];
  workouts.forEach((workout) => {
    const month = monthOf(workout.startTime);
    const last = groups.at(-1);
    if (last?.month === month) last.items.push(workout);
    else groups.push({ month, items: [workout] });
  });
  return groups;
}

/** los que empiezan entre dos fechas locales, incluidas */
export const startedWithin = <T extends Started>(workouts: readonly T[], from: string, to: string, dateOf: (ms: number) => string): T[] =>
  workouts.filter((workout) => {
    const date = dateOf(workout.startTime);
    return date >= from && date <= to;
  });

/** los ejercicios cuyo nombre contiene cada palabra buscada, sin mirar mayúsculas ni tildes */
export const searchExercises = <T extends Pick<ExerciseListItem, 'title'>>(exercises: readonly T[], search: string): T[] => exercises.filter(({ title }) => matches(title, search));

// la lista de ejercicios se filtra por lo que toca o por cómo van; solo los filtros con algún ejercicio
export type ExerciseFilter = 'all' | 'raise' | TrendDirection;
const FILTERS: Record<ExerciseFilter, (exercise: Pick<ExerciseListItem, 'advice'>) => boolean> = {
  all: () => true,
  raise: ({ advice }) => advice?.action === 'add_load',
  up: ({ advice }) => advice?.trend === 'up',
  flat: ({ advice }) => advice?.trend === 'flat',
  down: ({ advice }) => advice?.trend === 'down',
};
export const filterExercises = <T extends Pick<ExerciseListItem, 'advice'>>(exercises: readonly T[], filter: ExerciseFilter): T[] => exercises.filter(FILTERS[filter]);
export const exerciseFilters = (exercises: readonly Pick<ExerciseListItem, 'advice'>[]): { filter: ExerciseFilter; count: number }[] =>
  (Object.keys(FILTERS) as ExerciseFilter[]).map((filter) => ({ filter, count: filterExercises(exercises, filter).length })).filter(({ count }) => count > 0);

/** cuántos ejercicios suben, siguen igual o bajan */
export const countTrends = (advice: readonly Pick<ExerciseAdvice, 'trend'>[]): Record<TrendDirection, number> => {
  const count = (trend: TrendDirection) => advice.filter((item) => item.trend === trend).length;
  return { up: count('up'), flat: count('flat'), down: count('down') };
};

export type SetKind = 'warmup' | 'dropset' | 'failure';
export interface NumberedSet {
  set: ClassifiedSet;
  // las efectivas cuentan 1, 2, 3…; un calentamiento o una descendente, no
  number: number | null;
  kind: SetKind | null;
}

const kindOf = (set: ClassifiedSet): SetKind | null => (set.probableWarmup ? 'warmup' : set.type === 'normal' ? null : set.type);

export function numberSets(sets: readonly ClassifiedSet[]): NumberedSet[] {
  let count = 0;
  return sets.map((set) => ({ set, kind: kindOf(set), number: set.factor === 1 ? ++count : null }));
}

/** el mejor e1rm de cada sesión desde `from` (todas sin él), en orden cronológico; las sesiones vienen al revés */
export const e1rmPoints = (sessions: readonly Pick<ExerciseSession, 'date' | 'bestE1rmKg'>[], from: string | null): { date: string; value: number }[] =>
  sessions.flatMap(({ date, bestE1rmKg }) => (bestE1rmKg === null || (from && date < from) ? [] : [{ date, value: bestE1rmKg }])).reverse();
