// la próxima sesión (/api/metrics/next) contra la api entera y el hevy falso: la rutina en rotación que más lleva sin
// hacerse, con el consejo de cada ejercicio y lo que pide la rutina; sin rutinas en uso, null; y el tipo con lastre de
// hevy, que suma el peso corporal
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { ExerciseHistory, NextSessionResponse } from '@jevi/contracts';
import app from '../app.js';
import { getDb } from '../db/connection.js';
import { hevyTemplate } from '../db/schema.js';
import { linkHevyAccount } from '../services/hevy/connect.js';
import { hevySyncIdle } from '../services/hevy/sync.js';
import { upsertManualWeight } from '../queries/weights.js';
import { makeRoutine, makeWorkout } from '../testing/fake-hevy.js';
import { testUser } from '../testing/hevy-env.js';
import { cookie, routineTestEnv } from '../testing/routine-env.js';

const env = routineTestEnv('jevi-next-session-');
after(env.cleanup);
const { fake, now, DAY } = env;
const nextOf = async (token: string) => ((await (await app.request('/api/metrics/next', { headers: cookie(token) })).json()) as NextSessionResponse).next;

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
