// entreno: agrupar por mes y por semana, buscar ejercicios sin tildes, numerar solo las series efectivas y los puntos
// de la gráfica de un periodo
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ClassifiedSet, ExerciseAdvice, ExerciseListItem } from '@jevi/contracts';
import { byMonth, countTrends, e1rmPoints, exerciseFilters, filterExercises, numberSets, searchExercises, startedWithin } from './lib/training.ts';

const at = (iso: string) => ({ startTime: Date.parse(iso) });
const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const set = (over: Partial<ClassifiedSet>) => ({ type: 'normal', factor: 1, probableWarmup: false, ...over }) as ClassifiedSet;

test('por mes, en el orden en que vienen', () => {
  const groups = byMonth([at('2026-12-02T10:00Z'), at('2026-12-01T10:00Z'), at('2026-11-30T10:00Z')], (ms) => dateOf(ms).slice(0, 7));
  assert.deepEqual(groups.map((g) => [g.month, g.items.length]), [['2026-12', 2], ['2026-11', 1]]);
  assert.deepEqual(byMonth([], String), []);
});

test('de una semana, con sus dos extremos', () => {
  const list = ['2026-12-28', '2026-12-27', '2026-12-21', '2026-12-20'].map((d) => at(`${d}T10:00Z`));
  assert.deepEqual(startedWithin(list, '2026-12-21', '2026-12-27', dateOf).map((w) => dateOf(w.startTime)), ['2026-12-27', '2026-12-21']);
});

test('la búsqueda ignora tildes, mayúsculas y el orden de las palabras', () => {
  const list = [{ title: 'Elevación lateral' }, { title: 'Press de banca (Barra)' }];
  assert.deepEqual(searchExercises(list, 'LATERAL elevacion').map((e) => e.title), ['Elevación lateral']);
  assert.equal(searchExercises(list, '  ').length, 2);
  assert.equal(searchExercises(list, 'sentadilla').length, 0);
});

test('solo las series efectivas llevan número', () => {
  const sets = [set({ type: 'warmup', factor: 0 }), set({ probableWarmup: true, factor: 0 }), set({}), set({ type: 'failure' }), set({ type: 'dropset', factor: 0.5 }), set({})];
  assert.deepEqual(numberSets(sets).map(({ number, kind }) => [number, kind]), [[null, 'warmup'], [null, 'warmup'], [1, null], [2, 'failure'], [null, 'dropset'], [3, null]]);
});

test('los puntos salen en orden cronológico, sin las sesiones sin e1rm ni las de antes del periodo', () => {
  const sessions = [{ date: '2026-12-20', bestE1rmKg: 100 }, { date: '2026-12-10', bestE1rmKg: null }, { date: '2026-12-01', bestE1rmKg: 95 }, { date: '2025-01-01', bestE1rmKg: 80 }];
  assert.deepEqual(e1rmPoints(sessions, null).map((p) => p.value), [80, 95, 100]);
  assert.deepEqual(e1rmPoints(sessions, '2026-12-01').map((p) => p.value), [95, 100]);
});

test('la lista se filtra por lo que toca y por cómo va cada uno; sin ninguno, el filtro no sale', () => {
  const item = (action: string, trend: string | null) => ({ advice: { action, trend } }) as Pick<ExerciseListItem, 'advice'>;
  const list = [item('add_load', 'up'), item('add_load', null), item('add_reps', 'down'), { advice: null }];
  assert.deepEqual(exerciseFilters(list), [{ filter: 'all', count: 4 }, { filter: 'raise', count: 2 }, { filter: 'up', count: 1 }, { filter: 'down', count: 1 }]);
  assert.deepEqual(filterExercises(list, 'raise'), list.slice(0, 2));
  assert.deepEqual(countTrends(list.flatMap(({ advice }): ExerciseAdvice[] => (advice ? [advice] : []))), { up: 1, flat: 0, down: 1 });
});
