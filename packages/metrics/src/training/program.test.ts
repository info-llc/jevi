// las reglas de un programa propuesto (días, ejercicios, repetidos, tiempo, volumen, lo prioritario), sus pesos de
// inicio, el catálogo, y qué rutina del programa toca
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, EMPTY_BODY_PROFILE, type ExerciseType, type ProgramPrefs } from '@jevi/contracts';
import type { History, TemplateInput } from '../types.js';
import { nextInCycle } from './next.js';
import { checkProgram, programCatalog, type DraftDay, type DraftExercise } from './program.js';

const AS_OF = '2026-12-20';
const template = (id: string, primary: string, secondary: string[] = [], type: ExerciseType = 'weight_reps'): TemplateInput => ({ id, title: id.toUpperCase(), type, primary, secondary, hevy_derived: true });
const TEMPLATES = [template('bench', 'chest', ['triceps']), template('row', 'upper_back', ['biceps']), template('squat', 'quadriceps', ['glutes']), template('dips', 'triceps', ['chest'], 'bodyweight_reps'), template('ext', 'quadriceps'), template('plank', 'abdominals', [], 'duration'), template('nuevo', 'calves')];
const session = (id: string, daysAgo: number, kg: number, reps: number, rpe: number | null) => ({
  id: `syn-${id}-${daysAgo}`,
  title: 'W',
  date: addDays(AS_OF, -daysAgo),
  startMs: Date.parse(addDays(AS_OF, -daysAgo)),
  durationMin: 60,
  exercises: [{ templateId: id, title: id, sets: Array.from({ length: 3 }, () => ({ type: 'normal' as const, weightKg: kg, reps, rpe, durationS: null, distanceM: null })) }],
  hevy_derived: true,
});
const history: History = {
  profile: EMPTY_BODY_PROFILE,
  templates: TEMPLATES,
  repRanges: [],
  workouts: [session('bench', 9, 80, 8, 9), session('bench', 2, 80, 8, 9), session('squat', 200, 100, 5, 8), session('dips', 5, 10, 10, 9), session('ext', 4, 30, 24, 9)],
  weights: [{ date: '2026-01-01', kg: 80, hevy_derived: false }],
  days: [],
};
const PREFS: ProgramPrefs = { days: 2, minutes: 60, goal: 'muscle', focus: [], notes: null };
const ex = (templateId: string, over: Partial<DraftExercise> = {}): DraftExercise => ({ templateId, sets: 3, repMin: 8, repMax: 12, restSeconds: 90, note: null, ...over });
const day = (...exercises: DraftExercise[]): DraftDay => ({ title: 'D', exercises });
const GOOD = [day(ex('bench'), ex('row'), ex('squat')), day(ex('dips'), ex('row'), ex('ext'))];
const codes = (draft: DraftDay[], prefs = PREFS) => checkProgram(history, AS_OF, prefs, draft).issues.map((issue) => `${issue.path} ${issue.code}`);

test('un programa que cumple pasa, con su volumen, su duración y los músculos que se quedan cortos', () => {
  const checked = checkProgram(history, AS_OF, PREFS, GOOD);
  assert.deepEqual(checked.issues, []);
  assert.deepEqual(checked.volume.map((v) => [v.muscle, v.sets]).slice(0, 3), [['chest', 4.5], ['upper_back', 6], ['biceps', 3]]);
  assert.equal(checked.days[0]!.minutes, 25, '3 × (90 s + 3 × 135 s)');
  assert.ok(checked.low.includes('chest') && checked.low.includes('calves') && !checked.low.includes('quadriceps') === false);
});

test('cada regla, por su ruta', () => {
  assert.deepEqual(codes([GOOD[0]!]), ['days days']);
  assert.deepEqual(codes([GOOD[0]!, day(ex('bench'), ex('row'))]), ['days[1] exercises']);
  assert.deepEqual(codes([GOOD[0]!, day(ex('bench'), ex('row'), ex('otro'))]), ['days[1].exercises[2] unknown_exercise']);
  assert.deepEqual(codes([GOOD[0]!, day(ex('bench'), ex('row'), ex('plank'))]), ['days[1].exercises[2] unknown_exercise'], 'uno de tiempo no se programa');
  assert.deepEqual(codes([GOOD[0]!, day(ex('bench'), ex('row'), ex('bench'))]), ['days[1].exercises[2] repeated_exercise']);
  assert.deepEqual(codes([GOOD[0]!, day(ex('bench'), ex('row'), ex('ext', { repMin: 12, repMax: 8 }))]), ['days[1].exercises[2] reps']);
  assert.deepEqual(codes([GOOD[0]!, day(ex('bench', { sets: 6, restSeconds: 300 }), ex('row', { sets: 6, restSeconds: 300 }), ex('ext'))]), ['days[1] too_long']);
  assert.deepEqual(codes(GOOD, { ...PREFS, focus: ['chest'] }), ['volume.chest focus_low']);
  const heavy = day(ex('squat', { sets: 6, restSeconds: 30 }), ex('ext', { sets: 6, restSeconds: 30 }), ex('row'));
  assert.deepEqual(codes([heavy, heavy], { ...PREFS, minutes: 90 }), ['volume.quadriceps volume_over']);
});

test('el peso de inicio sale de la última sesión, hacia abajo; sin historial reciente, ninguno', () => {
  const start = (exercise: DraftExercise) => checkProgram(history, AS_OF, PREFS, [day(exercise)]).days[0]!.exercises[0]!.weightKg;
  assert.equal(start(ex('bench')), 72.5, 'más repeticiones que las 8 de siempre: menos peso');
  assert.equal(start(ex('bench', { repMin: 4, repMax: 6 })), 82.5, 'menos repeticiones: más');
  assert.equal(start(ex('squat')), null, 'hace más de medio año');
  assert.equal(start(ex('nuevo')), null);
  assert.equal(start(ex('dips', { repMin: 5, repMax: 7 })), 15, 'el lastre, con el peso corporal en la cuenta');
  assert.ok(start(ex('ext', { repMin: 10, repMax: 12 }))! <= 32.5, 'sus 24 cuentan los dos lados: no se le sube de golpe');
});

test('el catálogo: lo programable, primero lo que más hace, con lo último que levantó', () => {
  const catalog = programCatalog(history, AS_OF);
  assert.ok(!catalog.some((item) => item.templateId === 'plank'));
  assert.deepEqual([catalog[0]!.templateId, catalog[0]!.sessions, catalog[0]!.lastKg, catalog[0]!.lastReps, catalog[0]!.bothSides], ['bench', 2, 80, 8, false]);
  assert.equal(catalog.find((item) => item.templateId === 'ext')!.bothSides, true);
  assert.deepEqual([catalog.at(-1)!.sessions, catalog.find((item) => item.templateId === 'nuevo')!.lastDate], [0, null]);
});

test('en un ciclo toca la siguiente a la última hecha, también con una rutina repetida; sin nada reciente, la primera', () => {
  const use = (routineId: string, daysAgo: number) => ({ routineId, date: addDays(AS_OF, -daysAgo), startMs: -daysAgo });
  const next = (ids: string[], ...uses: [string, number][]) => nextInCycle(ids, uses.map(([id, daysAgo]) => use(id, daysAgo)), AS_OF);
  assert.equal(next(['a', 'b', 'c'], ['a', 3], ['b', 1]), 'c');
  assert.equal(next(['a', 'b', 'c'], ['c', 1]), 'a', 'y vuelta a empezar');
  assert.equal(next(['a', 'b', 'c'], ['a', 5], ['c', 3], ['otra', 1]), 'a', 'saltarse una sigue desde la hecha; las de fuera no cuentan');
  const twice = ['push1', 'pull1', 'legs', 'push2', 'pull2', 'legs'];
  assert.equal(next(twice, ['push1', 5], ['pull1', 4], ['legs', 3]), 'push2');
  assert.equal(next(twice, ['pull1', 9], ['legs', 8], ['push2', 7], ['pull2', 6], ['legs', 5]), 'push1');
  assert.equal(next(twice, ['push2', 3], ['legs', 1]), 'push1', 'sin pull2, las piernas son las de su vuelta');
  assert.equal(next(['a', 'b'], ['a', 40]), 'a');
  assert.equal(next([], ['a', 1]), null);
});
