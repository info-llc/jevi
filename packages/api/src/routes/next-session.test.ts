// la próxima sesión (/api/metrics/next) contra la api entera y el hevy falso: la rutina en rotación que más lleva sin
// hacerse, con el consejo de cada ejercicio y lo que pide la rutina, o la que elige el titular; sin rutinas en uso, null; y el tipo con lastre de
// hevy, que suma el peso corporal
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { ExerciseHistory, NextSessionResponse } from '@jevi/contracts';
import app from '../app.js';
import { getDb } from '../db/connection.js';
import { hevyTemplate, hevyWorkout } from '../db/schema.js';
import { linkHevyAccount } from '../services/hevy/connect.js';
import { hevySyncIdle } from '../services/hevy/sync.js';
import { getHevyConnection, listHevyRoutines, saveHevyRoutines } from '../queries/hevy.js';
import { upsertManualWeight } from '../queries/weights.js';
import { makeRoutine, makeWorkout } from '../testing/fake-hevy.js';
import { testUser } from '../testing/hevy-env.js';
import { cookie, routineTestEnv } from '../testing/routine-env.js';

const env = routineTestEnv('jevi-next-session-');
after(env.cleanup);
const { fake, now, DAY } = env;
const sessionOf = async (token: string) => (await (await app.request('/api/metrics/next', { headers: cookie(token) })).json()) as NextSessionResponse;
const nextOf = async (token: string) => (await sessionOf(token)).next;
const pick = async (token: string, body: unknown) =>
  (await app.request('/api/metrics/next', { method: 'PUT', headers: { ...cookie(token), 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) })).status;

test('la rutina que más lleva sin hacerse, con el consejo de sus ejercicios o lo que ella pide', async () => {
  fake.addUser('h-next');
  fake.setRoutines('h-next', [
    makeRoutine('rt-a', [{ template: 'BENCH', weightKg: 100, repMin: 3, repMax: 5 }, { template: 'ROW', weightKg: 60, repMin: 8, repMax: 10, sets: 2 }], { title: 'Empuje' }),
    makeRoutine('rt-b', [{ template: 'SQUAT', weightKg: 100, repMin: 3, repMax: 5 }]),
  ]);
  const done = (id: string, daysAgo: number, routine: string | null, template: string) => fake.putWorkout('h-next', { ...makeWorkout(id, now - daysAgo * DAY, { templates: [template] }), routine_id: routine });
  done('n1', 12, 'rt-a', 'BENCH');
  done('n2', 10, 'rt-b', 'SQUAT');
  done('n3', 6, 'rt-a', 'BENCH');
  done('n4', 3, 'rt-b', 'SQUAT');
  done('n5', 1, null, 'CURL');
  const { userId, token } = testUser('next');
  assert.equal(await nextOf(token), null, 'sin hevy');
  assert.equal(await linkHevyAccount(userId, fake.code('h-next'), false), 'connected');
  await hevySyncIdle();
  const next = (await nextOf(token))!;
  assert.deepEqual([next.routineId, next.title, next.exercises.length], ['rt-a', 'Empuje', 2]);
  const [bench, row] = next.exercises;
  assert.deepEqual([bench!.advice?.action, bench!.advice?.toKg, bench!.repMin, bench!.repMax], ['add_load', 102.5, 3, 5]);
  assert.deepEqual([row!.advice, row!.weightKg, row!.sets, row!.repMin], [null, 60, 2, 8], 'sin historial, lo de la rutina');
  assert.equal((await app.request('/api/metrics/next', { headers: cookie(testUser('next-no-consent', { consent: false }).token) })).status, 403);
});

test('un ejercicio con lastre de hevy (bodyweight_weighted) cuenta el peso corporal', async () => {
  fake.addUser('h-dips');
  fake.putWorkout('h-dips', makeWorkout('d1', now - 4 * DAY, { templates: ['DIPS'] }));
  fake.putWorkout('h-dips', makeWorkout('d2', now - DAY, { templates: ['DIPS'] }));
  const { userId, token } = testUser('dips');
  assert.equal(await linkHevyAccount(userId, fake.code('h-dips'), false), 'connected');
  await hevySyncIdle();
  getDb().insert(hevyTemplate).values({ userId, id: 'DIPS', title: 'Dips', type: 'bodyweight_weighted', primaryMuscleGroup: 'triceps', secondaryMuscleGroups: ['chest'], syncedAt: new Date() }).onConflictDoUpdate({ target: [hevyTemplate.userId, hevyTemplate.id], set: { type: 'bodyweight_weighted' } }).run();
  upsertManualWeight(userId, new Date(now - 5 * DAY).toISOString().slice(0, 10), 80, null);
  const history = (await (await app.request('/api/metrics/exercise?id=DIPS', { headers: cookie(token) })).json()) as ExerciseHistory;
  assert.deepEqual([history.type, history.sessions[0]!.sets[0]!.weightKg, history.sessions[0]!.sets[0]!.loadKg], ['bodyweight_reps', 100, 180]);
});

test('los cambios de rutina salen solo de las que usa; quien no entrena desde rutinas, de todas', async () => {
  fake.addUser('h-used');
  const lift = [{ template: 'BENCH', weightKg: 100, repMin: 3, repMax: 5 }];
  fake.setRoutines('h-used', [makeRoutine('rt-used', lift), makeRoutine('rt-old', lift)]);
  [4, 1].forEach((daysAgo) => fake.putWorkout('h-used', { ...makeWorkout(`u${daysAgo}`, now - daysAgo * DAY, { templates: ['BENCH'] }), routine_id: 'rt-used' }));
  const { userId, token } = testUser('used');
  assert.equal(await linkHevyAccount(userId, fake.code('h-used'), false), 'connected');
  await hevySyncIdle();
  assert.deepEqual((await env.proposalsOf(token)).map((p) => p.routineId), ['rt-used']);
});

test('el titular elige la próxima: aguanta una sync y otros entrenos, y se acaba al hacerla o al volver a la automática', async () => {
  const lift = [{ template: 'BENCH', weightKg: 100, repMin: 3, repMax: 5 }];
  const done = (hevyUser: string, id: string, at: number, routine: string) => fake.putWorkout(hevyUser, { ...makeWorkout(id, at, { templates: ['BENCH'] }), routine_id: routine });
  fake.addUser('h-pick');
  fake.setRoutines('h-pick', [makeRoutine('rp-a', lift, { title: 'A' }), makeRoutine('rp-b', lift, { title: 'B' }), makeRoutine('rp-c', lift, { title: 'C' })]);
  [9, 5].forEach((daysAgo) => done('h-pick', `pa${daysAgo}`, now - daysAgo * DAY, 'rp-a'));
  [7, 3].forEach((daysAgo) => done('h-pick', `pb${daysAgo}`, now - daysAgo * DAY, 'rp-b'));
  done('h-pick', 'pc', now - 60 * DAY, 'rp-c');
  const { userId, token } = testUser('pick');
  assert.equal(await linkHevyAccount(userId, fake.code('h-pick'), false), 'connected');
  await hevySyncIdle();
  const auto = await sessionOf(token);
  assert.deepEqual([auto.next?.routineId, auto.next?.picked, auto.routines], ['rp-a', false, [{ id: 'rp-a', title: 'A' }, { id: 'rp-b', title: 'B' }, { id: 'rp-c', title: 'C' }]]);

  assert.equal(await pick(token, { routineId: 'rp-b' }), 204);
  assert.equal((await nextOf(token))?.routineId, 'rp-b');
  assert.equal(await pick(token, { routineId: null }), 204);
  assert.deepEqual((await sessionOf(token)).next, auto.next, 'de vuelta a la automática');
  assert.equal(await pick(token, { routineId: 'rp-b' }), 204);
  assert.equal(await pick(token, { routineId: 'rp-c' }), 204, 'la última elegida manda');
  const picked = await nextOf(token);
  assert.deepEqual([picked?.routineId, picked?.picked, picked?.lastDate], ['rp-c', true, new Date(now - 60 * DAY).toISOString().slice(0, 10)], 'con su última vez aunque sea antigua');
  assert.equal(await pick(token, { routineId: 'nope' }), 404);
  assert.equal(await pick(token, {}), 400);
  assert.equal(await pick(testUser('pick-other').token, { routineId: 'rp-c' }), 404, 'la rutina de otro');

  const connection = getHevyConnection(userId)!;
  const copies = listHevyRoutines(userId).map(({ id, title, updatedAt, payloadJson }) => ({ id, title: title!, updatedAt, payloadJson }));
  saveHevyRoutines(userId, connection.hevyUserId, { routines: copies, complete: true, syncedAt: new Date() });
  assert.equal((await nextOf(token))?.routineId, 'rp-c', 'la sync no la toca');

  const log = (id: string, routineId: string, from: number, to: number) =>
    getDb().insert(hevyWorkout).values({ userId, id, startTime: new Date(from), endTime: new Date(to), updatedAt: new Date(to), syncedAt: new Date(to), payloadJson: JSON.stringify({ id, routine_id: routineId, exercises: [] }) }).run();
  const at = Date.now();
  const MINUTE = 60_000;
  log('pick-other', 'rp-a', at - MINUTE, at + MINUTE);
  assert.equal((await nextOf(token))?.routineId, 'rp-c', 'otra rutina no la gasta');
  log('pick-done', 'rp-c', at - 30 * MINUTE, at + MINUTE);
  const following = await nextOf(token);
  assert.deepEqual([following?.routineId, following?.picked], ['rp-b', false], 'hecha, aunque ya estuviera en marcha al elegirla');
});

test('sin ninguna que toque también puede elegir', async () => {
  fake.addUser('h-idle');
  fake.setRoutines('h-idle', [makeRoutine('ri-a', [{ template: 'BENCH', weightKg: 100, repMin: 3, repMax: 5 }], { title: 'A' })]);
  const { userId, token } = testUser('idle');
  assert.equal(await linkHevyAccount(userId, fake.code('h-idle'), false), 'connected');
  await hevySyncIdle();
  assert.deepEqual(await sessionOf(token), { next: null, routines: [{ id: 'ri-a', title: 'A' }] });
  assert.equal(await pick(token, { routineId: 'ri-a' }), 204);
  const next = await nextOf(token);
  assert.deepEqual([next?.routineId, next?.picked, next?.lastDate, next?.program], ['ri-a', true, null, null]);
});
