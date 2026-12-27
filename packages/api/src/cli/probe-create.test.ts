// probe-routine --create contra el hevy falso: con un solo enlace activo crea la rutina marcada, la relee y la deja lista
// para --put; si el GET no enseña las notas, la deriva lo dice; un 403 (el tope de una cuenta gratis) no crea nada
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createProbeRoutine, probeRoutine } from '../services/routines.js';
import { routineTestEnv } from '../testing/routine-env.js';
import { HEVY_PROBE_TITLE_MARK } from '../constants.js';
import { routineProbeLines } from './routine-probe-lines.js';

const { fake, cleanup, progressing } = routineTestEnv('jevi-probe-create-');
after(cleanup);

test('crea la rutina de prueba, la relee y --put la reescribe', async () => {
  const user = await progressing('probe-create');
  const probe = await createProbeRoutine();
  assert.ok(probe.result === 'created', probe.result);
  const live = fake.routine(user.hevyUser, probe.id)!;
  assert.ok(live.title!.includes(HEVY_PROBE_TITLE_MARK));
  assert.deepEqual([probe.before.notes, probe.drift, probe.before.exercises.map((e) => e.sets)], [false, ['routine.notes'], [4]]);
  assert.match(routineProbeLines(probe).join('\n'), new RegExp(`id: ${probe.id}`));
  assert.equal((await probeRoutine(probe.id, { put: true })).result, 'written');

  fake.state.showsNotes = true;
  const noted = await createProbeRoutine();
  assert.ok(noted.result === 'created' && noted.before.notes && !noted.drift.length);

  fake.state.routineLimit = 0;
  const posts = fake.state.routinePosts.length;
  assert.equal((await createProbeRoutine()).result, 'unavailable');
  assert.equal(fake.state.routinePosts.length, posts);
});
