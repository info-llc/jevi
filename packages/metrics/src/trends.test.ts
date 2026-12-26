// las tendencias por semana dicen lo mismo que el bundle de cada semana, no pasan del corte y dejan en null lo que falta
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, DEFAULT_GOAL, EMPTY_BODY_PROFILE } from '@jevi/contracts';
import { buildWeekBundle } from './bundles/week.js';
import { syntheticHistory } from './synthetic.js';
import { TRENDS_WEEKS, trendsFrom, weekTrends } from './trends.js';

const START = '2026-01-05';
const WEEKS = 16;
const LAST = addDays(START, (WEEKS - 1) * 7);
const history = syntheticHistory({ seed: 7, start: START, weeks: WEEKS, profile: { sex: 'male', birthYear: 1990, heightCm: 180 } });

test('cada semana dice lo mismo que su bundle', () => {
  const asOf = addDays(LAST, 6);
  const trends = weekTrends(history, asOf, LAST);
  assert.equal(trends.length, TRENDS_WEEKS);
  assert.equal(trends[0]!.weekStart, trendsFrom(LAST));
  trends.forEach((week) => {
    const { fields } = buildWeekBundle(history, { asOf, goal: DEFAULT_GOAL }, week.weekStart);
    assert.deepEqual(
      week,
      {
        weekStart: week.weekStart,
        // sin pesajes esa semana, un hueco: el bundle arrastra el último
        trendKg: fields.weight!.value.date >= week.weekStart ? fields.weight!.value.trendKg : null,
        tdeeKcal: fields.tdee!.value.kcal,
        meanKcal: fields.intake!.value.meanKcal,
        meanProtein: fields.intake!.value.meanProtein,
        workouts: fields.training!.value.workouts,
        workingSets: fields.training!.value.workingSets,
      },
      week.weekStart,
    );
  });
});

test('una semana en curso se corta hoy, y su gasto aún no existe', () => {
  const asOf = addDays(LAST, 1);
  const { fields } = buildWeekBundle(history, { asOf, goal: DEFAULT_GOAL }, LAST);
  const current = weekTrends(history, asOf, LAST).at(-1)!;
  assert.equal(current.workouts, fields.training!.value.workouts);
  assert.equal(current.meanKcal, fields.intake!.value.meanKcal);
  assert.equal(current.tdeeKcal, null);
});

test('sin datos, null o cero, nunca un valor arrastrado', () => {
  const empty = weekTrends({ profile: EMPTY_BODY_PROFILE, templates: [], repRanges: [], workouts: [], weights: [{ date: START, kg: 80, hevy_derived: false }], days: [] }, LAST, LAST);
  assert.ok(empty.every((week) => week.trendKg === null && week.tdeeKcal === null && week.meanKcal === null && week.meanProtein === null && week.workouts === 0 && week.workingSets === 0));
});
