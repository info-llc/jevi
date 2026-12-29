// qué hacer la próxima vez: cada motivo con un caso a mano, el rango deducido, los saltos de peso, los tipos de peso
// corporal y las rutinas; lo que las últimas semanas dicen del plan, y la próxima rutina
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, EMPTY_BODY_PROFILE, type ExerciseType } from '@jevi/contracts';
import type { History, RepRangeInput, SetInput, TemplateInput } from '../types.js';
import { adviseExercise, exerciseAdvice, routineAdvice, usualRange, weightStep } from './advice.js';
import { byTemplate, exposuresOf } from './exposures.js';
import { trainingInsights } from './insights.js';
import { nextRoutine, pickStands, ROTATION_DAYS } from './next.js';

const AS_OF = '2026-12-20';
const RANGE: RepRangeInput = { templateId: 'syn-t', min: 8, max: 12, hevy_derived: false };
type Session = readonly (readonly [number | null, number, number | null])[];
const sets = (session: Session): SetInput[] => session.map(([weightKg, reps, rpe]) => ({ type: 'normal', weightKg, reps, rpe, durationS: null, distanceM: null }));
const three = (kg: number | null, reps: number, rpe: number | null): Session => [[kg, reps, rpe], [kg, reps, rpe], [kg, reps, rpe]];

interface Setup {
  type?: ExerciseType;
  primary?: string;
  secondary?: string[];
  every?: number;
  id?: string;
}

// las sesiones acaban la víspera de AS_OF, cada `every` días
function historyOf(sessions: readonly Session[], { type = 'weight_reps', primary = 'chest', secondary = ['triceps'], every = 4, id = 'syn-t' }: Setup = {}): History {
  const template: TemplateInput = { id, title: 'T', type, primary, secondary, hevy_derived: false };
  return {
    profile: EMPTY_BODY_PROFILE,
    templates: [template],
    repRanges: [],
    workouts: sessions.map((session, i) => {
      const date = addDays(AS_OF, -1 - (sessions.length - 1 - i) * every);
      return { id: `syn-${id}-${i}`, title: 'W', date, startMs: Date.parse(date), durationMin: 60, exercises: [{ templateId: id, title: 'T', sets: sets(session) }], hevy_derived: false };
    }),
    weights: [{ date: '2026-01-01', kg: 80, hevy_derived: false }],
    days: [],
  };
}
const advise = (sessions: readonly Session[], range: RepRangeInput | null = RANGE, setup: Setup = {}) => adviseExercise(byTemplate(exposuresOf(historyOf(sessions, setup), AS_OF)).get('syn-t') ?? [], range ?? undefined, AS_OF);
const brief = (advice: ReturnType<typeof advise>) => advice && [advice.reason, advice.toKg, advice.repMin, advice.repMax];

test('sube cuando llega arriba del rango y el siguiente peso cabe en él', () => {
  assert.deepEqual(brief(advise([three(80, 12, 9), three(80, 12, 9)])), ['ready', 82.5, 8, 12]);
  assert.deepEqual(brief(advise([three(80, 12, null), three(80, 12, null)])), ['ready', 82.5, 8, 12], 'sin rpe se supone una repetición en reserva');
  assert.equal(advise([three(80, 12, 10), three(80, 12, 10)])?.reason, 'below_top', 'al fallo no hay margen');
});

test('sin llegar arriba, una repetición más con el mismo peso', () => {
  const advice = advise([three(80, 9, 9), three(80, 9, 9)])!;
  assert.deepEqual([...brief(advice)!, advice.nextKg], ['below_top', 80, 10, 12, 82.5]);
});

test('lo que se pide es siempre más de lo que ya hizo, también arriba del rango y al fallo', () => {
  assert.deepEqual(brief(advise([three(80, 11, 10), three(80, 12, 10)])), ['below_top', 80, 13, 13]);
});

test('si el siguiente peso es un salto grande, antes más repeticiones', () => {
  const dumbbells = [three(10, 12, 9), three(15, 9, 9), three(10, 12, 9), three(15, 8, 9), three(10, 12, 9)];
  const advice = advise(dumbbells)!;
  assert.deepEqual([advice.action, advice.reason, advice.toKg, advice.nextKg], ['add_reps', 'step_too_big', 10, 15]);
  assert.ok(advice.repMin > RANGE.max && advice.repMin <= RANGE.max + 3);
});

test('baja si no llega al mínimo, o si cae a tope y sin remontar', () => {
  assert.deepEqual(brief(advise([three(80, 7, 10), three(80, 6, 10)])), ['below_range', 75, 8, 12]);
  const falling = [three(80, 11, 9), three(80, 11, 9), three(80, 10, 9.5), three(80, 10, 10), three(80, 9, 10), three(80, 8, 10), three(80, 8, 10)];
  assert.deepEqual([advise(falling, RANGE, { every: 6 })?.reason, advise(falling, RANGE, { every: 6 })?.trend], ['regressed', 'down']);
  assert.notEqual(advise([three(80, 12, 9), three(70, 12, 8)])?.action, 'reduce_load', 'un día suave no es una caída');
});

test('estancado cuatro semanas: otro rango, con el peso que le toca', () => {
  const flat = Array.from({ length: 9 }, () => three(80, 10, 9.5));
  const lighter = advise(flat, { ...RANGE, min: 8, max: 11 }, { every: 6 })!;
  assert.deepEqual([lighter.action, lighter.repMin, lighter.repMax, lighter.toKg < 80, lighter.trend], ['new_range', 12, 15, true, 'flat']);
  const high = Array.from({ length: 9 }, () => three(80, 12, 9.5));
  const heavier = advise(high, { ...RANGE, min: 10, max: 13 }, { every: 6 })!;
  assert.deepEqual([heavier.action, heavier.repMin, heavier.repMax, heavier.toKg > 80], ['new_range', 6, 8, true], 'compuesto');
  assert.equal(advise(high, { ...RANGE, min: 10, max: 13 }, { every: 6, secondary: [] })?.repMax, 20, 'aislamiento');
});

test('fuera de uso, con una sola sesión o sin repeticiones no hay consejo', () => {
  assert.equal(advise([three(80, 12, 9)]), null);
  assert.equal(adviseExercise(byTemplate(exposuresOf(historyOf([three(80, 12, 9), three(80, 12, 9)]), AS_OF)).get('syn-t')!, RANGE, addDays(AS_OF, 40)), null);
  assert.equal(advise([[], []]), null);
});

test('peso corporal: el lastre sube, la asistencia baja y sin carga solo hay repeticiones', () => {
  assert.equal(advise([three(10, 12, 9), three(10, 12, 9)], RANGE, { type: 'bodyweight_reps' })?.toKg, 12.5);
  assert.deepEqual(brief(advise([three(20, 12, 9), three(20, 12, 9)], RANGE, { type: 'bodyweight_assisted_reps' })), ['ready', 17.5, 8, 12]);
  const reps = advise([three(null, 12, 9), three(null, 12, 9)], RANGE, { type: 'reps_only' })!;
  assert.deepEqual([reps.action, reps.repMin, reps.nextKg], ['add_reps', 13, null]);
});

test('un salto brusco (otra máquina) empieza de cero: ni tendencia ni caída', () => {
  const advice = advise([three(140, 12, 8), three(140, 12, 8), three(140, 12, 8), three(100, 12, 9), three(100, 12, 9)])!;
  assert.deepEqual([advice.trend, advice.action, advice.toKg], [null, 'add_load', 102.5]);
});

test('una errata suelta no borra la tendencia', () => {
  const lifts = [80, 80, 82.5, 82.5, 140, 85, 85, 87.5];
  const advice = advise(lifts.map((kg) => three(kg, 8, 8.5)), RANGE, { every: 6 })!;
  assert.deepEqual([advice.trend, advice.fromKg], ['up', 87.5]);
});

test('el rango sale de las repeticiones habituales y el salto, de los pesos usados', () => {
  assert.deepEqual([usualRange([13, 13, 12]), usualRange([5, 6, 7, 8]), usualRange([1]), usualRange([])], [{ min: 10, max: 13 }, { min: 5, max: 7 }, { min: 1, max: 1 }, { min: 1, max: 1 }]);
  assert.deepEqual([weightStep([50, 55, 60, 65, 66]), weightStep([80]), weightStep([10, 40])], [5, 2.5, 2.5]);
  assert.deepEqual(brief(advise([three(60, 13, 9), three(65, 12, 9), three(60, 13, 9), three(65, 12, 9), three(60, 13, 9)], null)), ['ready', 65, 10, 13]);
});

test('por rutina: cada una con su rango o sin él, y las dos sesiones en que se apoya', () => {
  const history = historyOf([three(80, 12, 9), three(80, 12, 9)]);
  const found = routineAdvice(history, AS_OF, [
    { templateId: 'syn-t', range: null, routine: 'a' },
    { templateId: 'syn-t', range: { ...RANGE, min: 12, max: 15 }, routine: 'b' },
    { templateId: 'syn-nunca', range: null, routine: 'a' },
  ]);
  assert.deepEqual(
    found.map((f) => [f.target.routine, f.advice.action, f.workoutId, f.sessions.length]),
    [
      ['a', 'add_load', 'syn-syn-t-1', 2],
      ['b', 'add_reps', 'syn-syn-t-1', 2],
    ],
  );
  assert.deepEqual(found[0]!.sessions[0], { date: '2026-12-15', sets: Array.from({ length: 3 }, () => ({ weightKg: 80, reps: 12, rpe: 9 })) });
});

test('el plan: poco volumen con el ejercicio de siempre, demasiado, y todo en un día', () => {
  const insightsOf = (sessions: readonly Session[], setup: Setup) => {
    const history = historyOf(sessions, setup);
    return trainingInsights(exposuresOf(history, AS_OF), exerciseAdvice(history, AS_OF), AS_OF);
  };
  const many = (n: number): Session => Array.from({ length: n }, () => [80, 10, 9] as const);
  const weekly = (n: number) => Array.from({ length: 4 }, () => many(n));
  assert.deepEqual(insightsOf(weekly(3), { every: 7, secondary: [] }), [{ kind: 'volume_low', muscle: 'chest', sets: 3, target: 6, templateId: 'syn-t', title: 'T', hevy_derived: false }]);
  assert.deepEqual(insightsOf(weekly(25), { every: 7, secondary: [] }).map((i) => i.kind), ['volume_high']);
  assert.deepEqual(insightsOf(weekly(12), { every: 7, secondary: [] }), [{ kind: 'frequency', muscle: 'chest', sets: 12, hevy_derived: false }]);
  assert.deepEqual(insightsOf(weekly(8), { every: 7, secondary: [] }), []);
  assert.deepEqual(insightsOf([many(3)], {}), [], 'con menos de dos semanas no se dice nada');
});

test('la próxima rutina es la de la rotación que más lleva sin hacerse', () => {
  const use = (routineId: string, daysAgo: number) => ({ routineId, date: addDays(AS_OF, -daysAgo), startMs: -daysAgo });
  const uses = [use('a', 12), use('a', 5), use('b', 10), use('b', 3), use('c', 8), use('c', 1), use('suelta', 20), use('vieja', 60), use('vieja', 70)];
  assert.equal(nextRoutine(uses, AS_OF)?.routineId, 'a');
  assert.equal(nextRoutine([use('x', 9), use('y', 2)], AS_OF)?.routineId, 'x', 'sin rotación, lo hecho');
  assert.equal(nextRoutine([use('vieja', 60)], AS_OF), null);
});

test('la rutina elegida sigue en pie hasta que se hace o caduca', () => {
  const DAY_MS = 86_400_000;
  const pick = { routineId: 'a', atMs: 10 * DAY_MS };
  const now = pick.atMs + DAY_MS;
  assert.equal(pickStands(pick, [{ routineId: 'a', endMs: pick.atMs - 1 }, { routineId: 'b', endMs: now }], now), true);
  assert.equal(pickStands(pick, [{ routineId: 'a', endMs: pick.atMs + 1 }], now), false);
  assert.equal(pickStands(pick, [], pick.atMs + ROTATION_DAYS * DAY_MS), false);
});
