// los ciclos de entreno contra la api entera y el hevy falso: montarlos, cuál sigue, y lo que cuelga de él (la próxima
// sesión y los cambios de rutina); los límites, lo de otro titular y una rutina que desaparece de hevy
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { CYCLE_LIMITS, type CyclesResponse, type NextSessionResponse } from '@jevi/contracts';
import app from '../app.js';
import { getHevyConnection, listHevyRoutines, saveHevyRoutines } from '../queries/hevy.js';
import { linkHevyAccount } from '../services/hevy/connect.js';
import { hevySyncIdle } from '../services/hevy/sync.js';
import { loopSent } from '../services/cycles.js';
import { makeRoutine, makeWorkout } from '../testing/fake-hevy.js';
import { testUser } from '../testing/hevy-env.js';
import { cookie, routineTestEnv, WRITE } from '../testing/routine-env.js';

const env = routineTestEnv('jevi-cycles-');
after(env.cleanup);
const { fake, now, DAY } = env;

const send = (token: string, method: string, path: string, body?: unknown) => app.request(path, { method, headers: { ...cookie(token), ...WRITE }, body: body === undefined ? undefined : JSON.stringify(body) });
const change = async (token: string, method: string, path: string, body?: unknown) => {
  const res = await send(token, method, path, body);
  assert.equal(res.status, 200, `${method} ${path}`);
  return ((await res.json()) as CyclesResponse).cycles;
};
const nextOf = async (token: string) => ((await (await app.request('/api/metrics/next', { headers: cookie(token) })).json()) as NextSessionResponse).next;
const proposed = async (token: string) => [...new Set((await env.proposalsOf(token)).filter((p) => p.status === 'proposed').map((p) => p.routineId))].sort();

// cinco rutinas; hechas hace poco, push1, pull1 y legs (en ese orden), todas con banca al tope de su rango
async function lifter(sub: string) {
  const hevyUser = `h-${sub}`;
  const ids = ['push1', 'pull1', 'legs', 'push2', 'pull2'];
  fake.addUser(hevyUser);
  fake.setRoutines(hevyUser, ids.map((id) => makeRoutine(id, [{ template: 'BENCH', weightKg: 100, repMin: 3, repMax: 5 }], { title: id })));
  [[9, 'push1'], [6, 'push1'], [4, 'pull1'], [2, 'legs']].forEach(([daysAgo, routine]) =>
    fake.putWorkout(hevyUser, { ...makeWorkout(`${sub}-${daysAgo}`, now - Number(daysAgo) * DAY, { templates: ['BENCH'] }), routine_id: String(routine) }),
  );
  const user = testUser(sub);
  assert.equal(await linkHevyAccount(user.userId, fake.code(hevyUser), false), 'connected');
  await hevySyncIdle();
  return user;
}

test('el ciclo que sigue decide la próxima sesión y qué rutinas piden cambios; cambiar de ciclo lo cambia todo', async () => {
  const { userId, token } = await lifter('cycle');
  assert.deepEqual([(await nextOf(token))?.cycle, await proposed(token)], [null, ['legs', 'pull1', 'push1']], 'sin ciclo, las que usa');

  const [first] = await change(token, 'POST', '/api/cycles', { name: '  PPL  x2 ', routineIds: ['push1', 'pull1', 'legs', 'push2', 'pull2', 'legs'] });
  assert.deepEqual([first!.name, first!.active, first!.routines.map((r) => r.title)], ['PPL x2', true, ['push1', 'pull1', 'legs', 'push2', 'pull2', 'legs']]);
  const next = await nextOf(token);
  assert.deepEqual([next?.routineId, next?.cycle, next?.lastDate, next?.picked], ['push2', 'PPL x2', null, false], 'tras las primeras piernas');
  assert.deepEqual(await proposed(token), ['legs', 'pull1', 'pull2', 'push1', 'push2']);

  // la elegida a mano manda, y cambiar de ciclo la suelta
  assert.equal((await send(token, 'PUT', '/api/metrics/next', { routineId: 'pull2' })).status, 204);
  assert.deepEqual([(await nextOf(token))?.routineId, (await nextOf(token))?.cycle], ['pull2', null]);
  const both = await change(token, 'POST', '/api/cycles', { name: 'Corto', routineIds: ['legs', 'push2'] });
  assert.deepEqual(both.map((cycle) => cycle.active), [false, true], 'solo uno activo');
  assert.deepEqual([(await nextOf(token))?.routineId, await proposed(token)], ['push2', ['legs', 'push2']]);

  const sent = loopSent(userId, 'UTC', now)!;
  assert.deepEqual([sent.name, sent.routines.map((r) => r.title), sent.sessions.map((s) => s.routine)], ['Corto', ['legs', 'push2'], ['push1', 'push1', 'pull1', 'legs']]);

  await change(token, 'PUT', `/api/cycles/${both[1]!.id}`, { name: 'Corto', routineIds: ['legs', 'pull1'] });
  assert.deepEqual([(await nextOf(token))?.routineId, await proposed(token)], ['pull1', ['legs', 'pull1']]);
  await change(token, 'PUT', '/api/cycles/active', { id: first!.id });
  assert.equal((await nextOf(token))?.cycle, 'PPL x2');
  assert.deepEqual((await change(token, 'PUT', '/api/cycles/active', { id: null })).map((cycle) => cycle.active), [false, false]);
  assert.deepEqual([(await nextOf(token))?.cycle, await proposed(token), loopSent(userId, 'UTC', now)], [null, ['legs', 'pull1', 'push1'], null]);
  await change(token, 'PUT', '/api/cycles/active', { id: first!.id });
  assert.deepEqual((await change(token, 'DELETE', `/api/cycles/${first!.id}`)).map((cycle) => cycle.name), ['Corto']);
  assert.equal((await nextOf(token))?.cycle, null, 'borrado el que seguía, la automática');
});

test('una rutina borrada en hevy deja el ciclo con las demás; sin ninguna, manda la rotación', async () => {
  const { userId, token } = await lifter('cycle-gone');
  await change(token, 'POST', '/api/cycles', { name: 'C', routineIds: ['legs', 'push2', 'pull2'] });
  const keep = (ids: string[]) =>
    saveHevyRoutines(userId, getHevyConnection(userId)!.hevyUserId, {
      routines: listHevyRoutines(userId).filter((row) => ids.includes(row.id)).map(({ id, title, updatedAt, payloadJson }) => ({ id, title: title!, updatedAt, payloadJson })),
      complete: true,
      syncedAt: new Date(),
    });
  keep(['push1', 'legs', 'pull2']);
  assert.equal((await nextOf(token))?.routineId, 'pull2');
  keep(['push1']);
  assert.deepEqual([(await nextOf(token))?.routineId, (await nextOf(token))?.cycle], ['push1', null]);
});

test('lo que no vale no cambia nada: cuerpo, rutina desconocida, ciclo de otro y el tope', async () => {
  const { token } = await lifter('cycle-bad');
  const other = testUser('cycle-other');
  const [mine] = await change(token, 'POST', '/api/cycles', { name: 'Mío', routineIds: ['legs'] });
  const status = async (who: string, method: string, path: string, body?: unknown) => (await send(who, method, path, body)).status;
  for (const body of [{ name: ' ', routineIds: ['legs'] }, { name: 'x'.repeat(CYCLE_LIMITS.name + 1), routineIds: ['legs'] }, { name: 'x', routineIds: [] }, { name: 'x', routineIds: Array(CYCLE_LIMITS.routines + 1).fill('legs') }, {}])
    assert.equal(await status(token, 'POST', '/api/cycles', body), 400, JSON.stringify(body).slice(0, 60));
  assert.equal(await status(token, 'POST', '/api/cycles', { name: 'x', routineIds: ['nope'] }), 404);
  assert.equal(await status(token, 'PUT', '/api/cycles/active', { id: 999_999 }), 404);
  assert.equal(await status(other.token, 'PUT', '/api/cycles/active', { id: mine!.id }), 404);
  assert.equal(await status(other.token, 'DELETE', `/api/cycles/${mine!.id}`), 404);
  assert.equal(await status(other.token, 'PUT', `/api/cycles/${mine!.id}`, { name: 'x', routineIds: ['legs'] }), 404);
  for (let i = 1; i < CYCLE_LIMITS.perUser; i += 1) await change(token, 'POST', '/api/cycles', { name: `C${i}`, routineIds: ['legs'] });
  const full = await send(token, 'POST', '/api/cycles', { name: 'uno más', routineIds: ['legs'] });
  assert.deepEqual([full.status, await full.json()], [409, { error: 'library_full' }]);
  const { cycles } = (await (await app.request('/api/cycles', { headers: cookie(token) })).json()) as CyclesResponse;
  assert.equal(cycles.filter((cycle) => cycle.active).length, 1);
});
