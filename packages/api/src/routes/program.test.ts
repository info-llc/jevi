// un programa de entreno de punta a punta, contra el host de runners y el hevy falsos: pedirlo, lo que recibe el agente,
// las reglas y los textos que se rechazan, verlo, crearlo en hevy en su carpeta sin tocar lo que ya hay, seguir tras un
// fallo a medias sin duplicar nada, y que la próxima sesión lo siga; el cupo, la puerta, el tope de una cuenta gratis,
// descartar, y las purgas
import assert from 'node:assert/strict';
import { after, afterEach, mock, test } from 'node:test';
import { V0_RESULT_STATUS } from '@platform/runner-protocol';
import type { NextSessionResponse, ProgramPrefs, ProgramResponse, ProgramView } from '@jevi/contracts';
import app from '../app.js';
import { getDb } from '../db/connection.js';
import { hevyTemplate } from '../db/schema.js';
import { recordAudit } from '../queries/audit.js';
import { getProgram } from '../queries/program.js';
import { callTool, claim, confirmedDaemon, grantAiConsent, installFakeAgentHost, toolNames } from '../testing/agent-env.js';
import { cookie, routineTestEnv, WRITE } from '../testing/routine-env.js';
import { testUser } from '../testing/hevy-env.js';
import { checkHevySpecDrift } from '../services/hevy/spec-drift.js';
import { AGENT_KIND, AGENT_TOOL, HEVY_ROUTINE_PUT_BUDGET, HEVY_ROUTINE_WRITE, PROGRAM } from '../constants.js';

const env = routineTestEnv('jevi-program-');
const { fake, progressing } = env;
const agent = installFakeAgentHost();
const { host } = agent;
process.env.HEVY_AI_APPROVAL = 'standing';
after(() => {
  delete process.env.HEVY_AI_APPROVAL;
  agent.restore();
  env.cleanup();
});
afterEach(() => {
  process.env.HEVY_AI_APPROVAL = 'standing';
  process.env.HEVY_ROUTINE_WRITE = HEVY_ROUTINE_WRITE.on;
  fake.state.routineLimit = null;
});

const PREFS: ProgramPrefs = { days: 2, minutes: 60, goal: 'muscle', focus: ['chest'], notes: 'me molesta el hombro' };
const send = (token: string, method: string, path: string, body?: unknown) => app.request(path, { method, headers: { ...cookie(token), ...WRITE }, body: body === undefined ? undefined : JSON.stringify(body) });
const statusOf = async (token: string) => (await (await app.request('/api/program', { headers: cookie(token) })).json()) as ProgramResponse;
const request = (token: string, prefs: unknown = PREFS) => send(token, 'POST', '/api/program', prefs);
const exercise = (id: string, over = {}) => ({ exercise: id, sets: 3, rep_min: 3, rep_max: 6, rest_seconds: 120, ...over });
const DRAFT = {
  name: 'Base',
  weeks: 6,
  rationale: 'Mantiene el press y la sentadilla, que ya progresan.',
  progression: 'Sube el peso al llegar a 6 repeticiones en las 3 series.',
  days: [
    { title: 'Día 1', exercises: [exercise('BENCH', { note: 'Codos cerca.' }), exercise('SQUAT'), exercise('ROW')] },
    { title: 'Día 2', exercises: [exercise('PRESS'), exercise('SQUAT'), exercise('CURL')] },
  ],
};

// titular con hevy sincronizado, ia y una máquina; `proposed` pide el programa y el agente lo entrega
async function athlete(sub: string) {
  const user = await progressing(sub);
  grantAiConsent(user.userId);
  // ejercicios que hevy le conoce y aún no ha hecho
  getDb().insert(hevyTemplate).values(['ROW', 'PRESS', 'CURL'].map((id) => ({ userId: user.userId, id, title: id.toLowerCase(), type: 'weight_reps', primaryMuscleGroup: 'chest', secondaryMuscleGroups: [], syncedAt: new Date() }))).onConflictDoNothing().run();
  return { ...user, daemon: await confirmedDaemon(host, user.userId) };
}
async function proposed(sub: string) {
  const user = await athlete(sub);
  assert.equal((await request(user.token)).status, 202);
  const { run, token } = await claim(host, user.daemon);
  assert.ok((await callTool(host, token, AGENT_TOOL.getProgramBrief)).ok);
  const accepted = await callTool(host, token, AGENT_TOOL.submitProgram, DRAFT);
  assert.ok(accepted.ok, !accepted.ok ? accepted.text : '');
  await user.daemon.result(run.id, { segment: run.segment, status: V0_RESULT_STATUS.done, result: 'ok', model: 'claude-opus-5-6' });
  return { ...user, draft: (await statusOf(user.token)).draft! };
}
const apply = (token: string, view: ProgramView) => send(token, 'POST', `/api/program/${view.id}/apply`, { updatedAt: view.updatedAt });

test('de punta a punta: lo que recibe el agente, lo que se le rechaza y lo que ve el titular', async () => {
  const user = await athlete('prog-e2e');
  const before = await statusOf(user.token);
  assert.deepEqual([before.blocked, before.writes, before.draft, before.active, before.defaults.days], [null, true, null, null, 2]);
  const view = (await (await request(user.token)).json()) as ProgramView;
  assert.deepEqual([view.status, view.prefs, view.program, view.live], ['evaluating', PREFS, null, true]);
  assert.equal(((await (await request(user.token)).json()) as ProgramView).id, view.id, 'mientras se hace, el mismo');

  const { run, token } = await claim(host, user.daemon);
  assert.deepEqual([run.policy.toolset.platformTools, toolNames(host, token)], [AGENT_KIND.program.tools, AGENT_KIND.program.tools]);
  assert.ok(run.prompt.includes('program/1') && !run.prompt.includes('hombro'), 'sus notas no van en el prompt');
  const early = await callTool(host, token, AGENT_TOOL.submitProgram, DRAFT);
  assert.ok(!early.ok && early.text.includes(AGENT_TOOL.getProgramBrief));
  const brief = await callTool(host, token, AGENT_TOOL.getProgramBrief);
  assert.ok(brief.ok && brief.data.request.notes === PREFS.notes && brief.data.exercises.some((e: { templateId: string; sessions: number }) => e.templateId === 'BENCH' && e.sessions === 2));
  assert.ok((await callTool(host, token, AGENT_TOOL.getExerciseHistory, { exercise: 'BENCH' })).ok);
  assert.deepEqual(Object.keys(getProgram(user.userId, view.id)!.sent!.read!), ['exercise.BENCH']);

  const wrong = await callTool(host, token, AGENT_TOOL.submitProgram, { ...DRAFT, rationale: 'Ganarás 98765 kg.', days: [DRAFT.days[0], { title: 'Día 2', exercises: [exercise('OTRO'), exercise('SQUAT'), exercise('SQUAT')] }] });
  assert.ok(!wrong.ok && ['rationale number #1: number', 'days[1].exercises[0]: unknown_exercise', 'days[1].exercises[2]: repeated_exercise', `${PROGRAM.maxAttempts - 1} attempts left`].every((text) => wrong.text.includes(text)), !wrong.ok ? wrong.text : '');
  assert.ok(!wrong.ok && !wrong.text.includes('98765'));
  const accepted = await callTool(host, token, AGENT_TOOL.submitProgram, DRAFT);
  assert.ok(accepted.ok && accepted.data.status === 'accepted' && accepted.data.minutes.length === 2);
  await user.daemon.result(run.id, { segment: run.segment, status: V0_RESULT_STATUS.done, result: 'ok', model: 'claude-opus-5-6' });

  const { draft } = await statusOf(user.token);
  assert.deepEqual([draft!.status, draft!.live, draft!.hevy, draft!.ai?.model], ['done', false, null, 'claude-opus-5-6']);
  const [bench] = draft!.program!.days[0]!.exercises;
  assert.deepEqual([bench!.title, bench!.note, typeof bench!.weightKg], ['bench', 'Codos cerca.', 'number']);
  assert.equal(draft!.program!.days[1]!.exercises[0]!.weightKg, null, 'sin historial, sin peso');
  assert.deepEqual([fake.state.routinePosts, fake.state.folders], [[], []], 'nada se crea sin aprobarlo');
  assert.equal((await send(testUser('prog-e2e-other').token, 'POST', `/api/program/${view.id}/apply`, { updatedAt: draft!.updatedAt })).status, 404);
});

test('aprobarlo crea una rutina por día en su carpeta, deja las demás como estaban y la próxima sesión lo sigue', async () => {
  const user = await proposed('prog-apply');
  const kept = structuredClone(fake.routine(user.hevyUser, user.routineId));
  assert.equal((await send(user.token, 'POST', `/api/program/${user.draft.id}/apply`, { updatedAt: user.draft.updatedAt - 1 })).status, 409, 'otra versión que la vista');
  const posts = fake.state.routinePosts.length;
  const res = await apply(user.token, user.draft);
  assert.equal(res.status, 200);
  const view = (await res.json()) as ProgramView;
  assert.deepEqual([view.hevy?.complete, view.hevy?.routines.map((r) => r.title), view.week], [true, ['Día 1', 'Día 2'], 1]);
  assert.equal(fake.state.folders.at(-1), 'jevi · Base');
  const sent = fake.state.routinePosts.slice(posts) as { routine: { folder_id: number; notes: string; exercises: { notes?: string; rest_seconds: number; sets: unknown[] }[] } }[];
  assert.equal(sent.length, 2);
  assert.equal(sent[0]!.routine.folder_id, fake.state.folders.length);
  assert.deepEqual([sent[0]!.routine.exercises[0]!.notes, sent[0]!.routine.exercises[0]!.sets.length], ['Codos cerca.', 3]);
  assert.deepEqual(sent[1]!.routine.exercises[0]!.sets[0], { type: 'normal', weight_kg: null, reps: null, rep_range: { start: 3, end: 6 } });
  assert.deepEqual(fake.routine(user.hevyUser, user.routineId), kept);

  const applied = await statusOf(user.token);
  assert.deepEqual([applied.draft, applied.active?.id], [null, view.id]);
  assert.equal((await apply(user.token, view)).status, 409, 'una vez');
  const { next } = (await (await app.request('/api/metrics/next', { headers: cookie(user.token) })).json()) as NextSessionResponse;
  assert.deepEqual([next?.title, next?.program, next?.lastDate], ['Día 1', 'Base', null]);
});

test('un fallo a medias deja lo creado y repetir sigue por donde iba, sin duplicar la que hevy creó sin avisar', async () => {
  const user = await proposed('prog-resume');
  const count = () => fake.state.routinePosts.length;
  const start = count();
  const folders = fake.state.folders.length;
  fake.state.routinePostFailure = 1;
  assert.equal((await apply(user.token, user.draft)).status, 503);
  const half = (await statusOf(user.token)).draft!;
  assert.deepEqual([half.hevy?.complete, half.hevy?.routines.length, count() - start], [false, 1, 2], 'la segunda se creó, pero la respuesta se perdió');
  const done = await apply(user.token, half);
  assert.equal(done.status, 200);
  assert.deepEqual([((await done.json()) as ProgramView).hevy?.routines.length, count() - start, fake.state.folders.length - folders], [2, 2, 1]);
});

test('la spec de hevy cambiada cierra crear un programa como cierra cambiar una rutina, y cada titular tiene su tope de rutinas', async () => {
  const user = await proposed('prog-gates');
  const posts = fake.state.routinePosts.length;
  fake.state.spec = '{"openapi":"3.0.0","paths":{}}';
  assert.equal(await checkHevySpecDrift(), 'routine_put');
  assert.deepEqual(await (await apply(user.token, user.draft)).json(), { error: 'hevy_unavailable' });
  mock.method(globalThis, 'fetch', async () => new Response(null, { status: 304 }), { times: 1 });
  assert.equal(await checkHevySpecDrift(), 'unchanged');
  fake.state.routineLimit = 0;
  for (let i = 0; i < HEVY_ROUTINE_PUT_BUDGET.perUser.max / DRAFT.days.length; i++) assert.deepEqual(await (await apply(user.token, (await statusOf(user.token)).draft!)).json(), { error: 'routine_limit' });
  assert.deepEqual(await (await apply(user.token, (await statusOf(user.token)).draft!)).json(), { error: 'rate_limited' });
  assert.equal(fake.state.routinePosts.length, posts, 'en hevy no se creó nada');
});

test('una cuenta gratis de hevy llena, la escritura apagada y descartar', async () => {
  const user = await proposed('prog-limit');
  fake.state.routineLimit = 0;
  const limited = await apply(user.token, user.draft);
  assert.deepEqual([limited.status, await limited.json()], [409, { error: 'routine_limit' }]);
  process.env.HEVY_ROUTINE_WRITE = HEVY_ROUTINE_WRITE.off;
  const draft = (await statusOf(user.token)).draft!;
  assert.deepEqual(await (await apply(user.token, draft)).json(), { error: 'hevy_write_off' });
  assert.equal((await send(user.token, 'POST', `/api/program/${draft.id}/discard`, { updatedAt: draft.updatedAt })).status, 204);
  assert.equal((await statusOf(user.token)).draft, null);
  assert.equal((await apply(user.token, draft)).status, 409, 'descartado, ya no se crea');
});

test('pedirlo: solo valores que valen, con cupo, un ordenador y la puerta de hevy; las purgas lo borran', async () => {
  const user = await athlete('prog-request');
  for (const bad of [{ ...PREFS, days: 7 }, { ...PREFS, minutes: 50 }, { ...PREFS, focus: ['chest', 'chest'] }, { ...PREFS, focus: ['alma'] }, { ...PREFS, notes: 'x'.repeat(301) }]) assert.equal((await request(user.token, bad)).status, 400);
  Array.from({ length: PROGRAM.dailyQuota }, () => recordAudit(user.userId, 'ai.program'));
  assert.deepEqual(await (await request(user.token)).json(), { error: 'quota' });
  process.env.HEVY_AI_APPROVAL = 'none';
  assert.deepEqual([(await statusOf(user.token)).blocked, (await request(user.token)).status], ['hevy_gate', 403]);
  process.env.HEVY_AI_APPROVAL = 'standing';

  const purged = await proposed('prog-purge');
  assert.equal((await send(purged.token, 'POST', '/api/consents/withdraw', { kind: 'ai_processing' })).status, 204);
  assert.equal(getProgram(purged.userId, purged.draft.id), null);
});
