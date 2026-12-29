// el lint de submit_evaluation sobre un bundle sintético de verdad: ids inventados, números que no están en lo enviado
// (a un 1 % o redondeados sí), anclas que faltan, se repiten o se mueven más de ±1 sin motivo, más de 3
// recomendaciones o una sin métrica; los ids y las fechas del bundle no cuentan como números, los enteros pequeños sin
// decimales tampoco; ni separadores de miles ni dígitos no ascii (lo de ancho completo pasa por nfkc, y se guarda así);
// el motivo de una propuesta, con lintNumbers; y ningún problema lleva el valor que lo causó
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANCHOR_DIMENSIONS, DEFAULT_GOAL, WEEKLY_EVAL_LIMITS, WEEKLY_EVAL_SCHEMA } from '@jevi/contracts';
import { buildWeekBundle, nutritionOnly, syntheticHistory } from '@jevi/metrics';
import { citableOf, lintEvaluation, lintNumbers, type EvaluationInput } from './weekly-lint.js';
import type { WeeklySent } from '../../db/schema.js';

const START = '2026-09-07';
const WEEKS = 10;
const WEEK = '2026-11-09';
const history = syntheticHistory({ seed: 7, start: START, weeks: WEEKS, profile: { sex: 'male', birthYear: 1988, heightCm: 180 } });
const bundle = buildWeekBundle(history, { asOf: '2026-11-20', goal: DEFAULT_GOAL }, WEEK);
const sent: WeeklySent = { bundle, goal: DEFAULT_GOAL, userTargets: null };
const { intake, weight, prs, training, workouts } = bundle.fields;

const valid = (): EvaluationInput => ({
  focus: 'Add a second leg day.',
  summary: `You logged ${intake!.value.completeDays} complete days at ${intake!.value.meanKcal} kcal on average; trend ${weight!.value.trendKg} kg.`,
  scores: bundle.fields.anchors.map((a) => ({ dimension: a.value.dimension, score: a.value.score })),
  findings: [{ area: 'nutrition', text: `Protein averaged ${Math.round(intake!.value.meanProtein!)} g.`, evidence: ['intake', 'anchor.protein'] }],
  recommendations: [
    { area: 'nutrition', text: 'Log every meal on 2 more days.', success_metric: `${WEEKLY_EVAL_LIMITS.recommendations} more complete days`, evidence: ['intake'] },
    { area: 'training', text: 'Spread the same sets over one more day.', success_metric: 'One more workout', evidence: ['training'] },
  ],
  training: `${workouts.length} workouts in ${training!.value.minutes} minutes: steady work all week.`,
});
const codes = (input: EvaluationInput) => {
  const result = lintEvaluation(input, sent, WEEKLY_EVAL_SCHEMA);
  return 'issues' in result ? result.issues : [];
};

test('el bundle sintético trae lo que el lint necesita', () => {
  assert.ok(intake?.value.meanKcal && weight && prs.length > 0 && workouts.length > 0 && bundle.fields.anchors.length > 0);
});

test('una evaluación que solo cita lo enviado pasa, limpia y con sus anclas', () => {
  const result = lintEvaluation({ ...valid(), summary: `  ${valid().summary}​  ` }, sent, WEEKLY_EVAL_SCHEMA);
  assert.ok('evaluation' in result, JSON.stringify('issues' in result && result.issues));
  assert.equal(result.evaluation.schema, 'weekly_eval/3');
  assert.ok(!result.evaluation.summary.includes('​'));
  assert.deepEqual(
    result.evaluation.scores.map((s) => [s.dimension, s.score - s.anchor, s.deltaReason]),
    bundle.fields.anchors.map((a) => [a.value.dimension, 0, null]),
  );
});

test('un id de evidencia que no es un campo del bundle se rechaza por su ruta', () => {
  const input = valid();
  input.findings[0]!.evidence = ['intake', 'sleep_quality'];
  assert.deepEqual(codes(input), [{ path: 'findings[0].evidence[1]', code: 'unknown_id' }]);
});

test('un número que no está en lo enviado se rechaza por su ordinal, sin su valor', () => {
  const invented = 12345;
  const input = { ...valid(), summary: `You ate ${invented} kcal over 3 days and ${intake!.value.meanKcal} on average.` };
  const issues = codes(input);
  assert.deepEqual(issues, [{ path: 'summary', code: 'number', nth: 1 }], 'el 3 es un entero pequeño; la media sí está');
  assert.ok(!JSON.stringify(issues).includes(String(invented)));
});

test('redondeado o a un 1 % vale; un 2 % fuera, no', () => {
  const kg = weight!.value.trendKg;
  const quote = (n: string) => codes({ ...valid(), summary: `Trend ${n} kg.` });
  assert.deepEqual(quote(kg.toFixed(0)), [], 'redondeado a entero');
  assert.deepEqual(quote((kg * 1.009).toFixed(2)), [], 'a menos de un 1 %');
  assert.deepEqual(quote(String(kg).replace('.', ',')), [], 'con coma decimal');
  // sobre el mayor del bundle: por encima no hay otro número con el que coincida
  assert.deepEqual(quote((Math.max(...citableOf(sent).numbers) * 1.02).toFixed(0)), [{ path: 'summary', code: 'number', nth: 1 }]);
});

test('los ids y las fechas del bundle no son números citados', () => {
  const pr = prs[0]!;
  const input = valid();
  input.findings.push({ area: 'training', text: `New best in ${pr.id} on ${pr.value.date} (${bundle.weekStart} to ${bundle.weekEnd}).`, evidence: [pr.id] });
  assert.deepEqual(codes(input), []);
});

test('las anclas: todas, una vez, y a más de ±1 solo con delta_reason', () => {
  const [first, second] = bundle.fields.anchors;
  const moved = first!.value.score <= 3 ? first!.value.score + 2 : first!.value.score - 2;
  const scores = valid().scores;
  assert.deepEqual(codes({ ...valid(), scores: scores.map((s, i) => (i === 0 ? { ...s, score: moved } : s)) }), [{ path: 'scores[0]', code: 'score_delta' }]);
  assert.deepEqual(codes({ ...valid(), scores: scores.map((s, i) => (i === 0 ? { ...s, score: moved, delta_reason: 'Two complete days were travel days.' } : s)) }), []);
  assert.deepEqual(codes({ ...valid(), scores: [...scores, scores[1]!] }), [{ path: `scores[${scores.length}]`, code: 'duplicate_score' }]);
  assert.deepEqual(codes({ ...valid(), scores: scores.slice(1) }), [{ path: `scores(${first!.value.dimension})`, code: 'missing_score' }]);
  const absent = ANCHOR_DIMENSIONS.find((d) => !bundle.fields.anchors.some((a) => a.value.dimension === d));
  if (absent) assert.deepEqual(codes({ ...valid(), scores: [...scores, { dimension: absent, score: 3 }] }), [{ path: `scores[${scores.length}]`, code: 'unknown_anchor' }]);
  assert.ok(second, 'hay más de un ancla');
});

test('las recomendaciones, hasta su tope, cada una con su métrica de éxito', () => {
  const rec = valid().recommendations[1]!;
  assert.deepEqual(codes({ ...valid(), recommendations: Array.from({ length: WEEKLY_EVAL_LIMITS.recommendations + 1 }, () => rec) }), [{ path: 'recommendations', code: 'too_many_recommendations' }]);
  assert.deepEqual(codes({ ...valid(), recommendations: [{ ...rec, success_metric: ' ​ ' }] }), [{ path: 'recommendations[0].success_metric', code: 'missing_metric' }]);
  assert.deepEqual(codes({ ...valid(), summary: '\u0007' }), [{ path: 'summary', code: 'empty' }]);
});

test('contra lo enviado, no contra el bundle entero: sin esos campos, sus ids y sus números ya no valen', () => {
  const empty: WeeklySent = { ...sent, bundle: { ...bundle, fields: { ...bundle.fields, intake: null, weight: null, weightSlope: null, tdee: null, targets: null, nextTargets: null, prs: [], exercises: [], volume: [], advice: [], insights: [] } } };
  const result = lintEvaluation(valid(), empty, WEEKLY_EVAL_SCHEMA);
  assert.ok('issues' in result && result.issues.some((issue) => issue.code === 'unknown_id') && result.issues.some((issue) => issue.code === 'number'));
});

// cada dígito ascii en su versión de ancho completo o matemática negrita (las dos que nfkc lleva a ascii)
const FULLWIDTH_ZERO = 0xff10;
const BOLD_ZERO = 0x1d7ce;
const shift = (n: number | string, zero: number) => String(n).replace(/\d/g, (d) => String.fromCodePoint(zero + Number(d)));

test('separadores de miles, decimales que fingen enteros y dígitos raros no se cuelan', () => {
  const kcal = intake!.value.meanKcal!;
  assert.ok(Number.isInteger(kcal) && kcal >= 1_000, 'una media de miles de kcal');
  const quote = (text: string) => codes({ ...valid(), summary: text });
  const separator = [{ path: 'summary', code: 'separator' }];
  assert.deepEqual(quote('You ate 1.000 kcal more.'), separator, 'el 1.000 español no es un 1');
  assert.deepEqual(quote('You ate 1,000 kcal more.'), separator);
  assert.deepEqual(quote('You ate 1 000 kcal more.'), separator);
  assert.deepEqual(quote(`You ate ${kcal.toLocaleString('en-US')} kcal.`), separator, 'ni con un número del bundle');
  assert.deepEqual(quote(`You ate ${shift(98765, FULLWIDTH_ZERO)} kcal.`), [{ path: 'summary', code: 'number', nth: 1 }]);
  assert.deepEqual(quote(`You ate ${shift(98765, BOLD_ZERO)} kcal.`), [{ path: 'summary', code: 'number', nth: 1 }]);
  assert.deepEqual(quote('You ate ١٢٣٤٥ kcal.'), [{ path: 'summary', code: 'digits' }], 'árabe: nfkc no lo lleva a ascii');
  const wide = lintEvaluation({ ...valid(), summary: `You ate ${shift(kcal, FULLWIDTH_ZERO)} kcal.` }, sent, WEEKLY_EVAL_SCHEMA);
  assert.ok('evaluation' in wide && wide.evaluation.summary === `You ate ${kcal} kcal.`, 'un número del bundle pasa, y se guarda en ascii');
  assert.deepEqual(quote(`You ate ${kcal} kcal.`), [], 'el número de verdad pasa');
});

test('lintNumbers: el motivo de una propuesta cita lo enviado o la propia propuesta', () => {
  const kcal = intake!.value.meanKcal!;
  const proposed = 2_250;
  const citable = citableOf(sent, { kcal: proposed });
  assert.deepEqual(lintNumbers('reason', `From ${kcal} to ${proposed} kcal.`, citable), []);
  assert.deepEqual(lintNumbers('reason', 'Down to 1987 kcal.', citable), [{ path: 'reason', code: 'number', nth: 1 }]);
  assert.deepEqual(lintNumbers('reason', 'Down to 2.250 kcal.', citable), [{ path: 'reason', code: 'separator' }]);
  const nothing = { numbers: [], literals: [], ids: new Set<string>() };
  assert.deepEqual(lintNumbers('reason', 'Eat 3 meals, not 3.0.', nothing), [{ path: 'reason', code: 'number', nth: 2 }], 'con decimales, no es un entero libre');
});

test('con entrenos en el bundle, al menos una recomendación de entreno; sin ellos, no hace falta', () => {
  const food = { ...valid(), recommendations: valid().recommendations.slice(0, 1) };
  assert.deepEqual(codes(food), [{ path: 'recommendations', code: 'missing_training' }]);
  const nutrition = nutritionOnly(bundle);
  const scores = nutrition.fields.anchors.map((a) => ({ dimension: a.value.dimension, score: a.value.score }));
  const result = lintEvaluation({ ...food, scores }, { ...sent, bundle: nutrition }, WEEKLY_EVAL_SCHEMA);
  assert.ok(!('issues' in result) || result.issues.every((issue) => issue.code !== 'missing_training' && issue.path !== 'training'));
});

test('lo que falta por registrar no es una observación ni una recomendación: solo con otro campo que traiga datos', () => {
  const outside = ({ date }: { date: string }) => date < WEEK || date > bundle.weekEnd;
  const bare = { ...history, days: history.days.filter(outside), workouts: history.workouts.filter(outside), weights: history.weights.filter(({ date }) => date < WEEK) };
  const empty = buildWeekBundle(bare, { asOf: '2026-11-20', goal: DEFAULT_GOAL }, WEEK);
  const { fields } = empty;
  assert.deepEqual([fields.intake!.value.completeDays, fields.training!.value.workouts, fields.weight!.value.date < WEEK, fields.advice.length > 0], [0, 0, true, true]);
  const advice = fields.advice[0]!.id;
  const rec = (area: 'nutrition' | 'training', evidence: string[]) => ({ area, text: 'Do it.', success_metric: 'Done', evidence });
  const lint = (evidence: string[], against = empty) => {
    const scores = against.fields.anchors.map((a) => ({ dimension: a.value.dimension, score: a.value.score }));
    const input: EvaluationInput = { focus: 'Go on.', summary: 'Nothing was logged.', scores, findings: [{ area: 'nutrition', text: 'A gap.', evidence }], recommendations: [rec('training', [advice]), rec('nutrition', evidence)], training: 'A steady week.' };
    const result = lintEvaluation(input, { ...sent, bundle: against }, WEEKLY_EVAL_SCHEMA);
    return 'issues' in result ? result.issues : [];
  };
  const rejected = [{ path: 'findings[0]', code: 'only_missing' }, { path: 'recommendations[1]', code: 'only_missing' }];
  [['intake'], ['weight'], ['tdee'], ['training'], ['deload'], ['anchor.logging'], ['anchor.training_volume'], ['intake', 'weight', 'anchor.logging']].forEach((evidence) => assert.deepEqual(lint(evidence), rejected, evidence.join()));
  assert.deepEqual(lint(['intake', advice]), [], 'con un campo que trae datos');
  assert.deepEqual(lint(['anchor.logging'], bundle), rejected, 'el ancla del registro, nunca sola');
  assert.deepEqual(lint(['intake'], bundle), [], 'con días completos');
});

test('quien habla es jevi: ningún texto la nombra como a otro', () => {
  const [finding] = valid().findings;
  const [rec, ...others] = valid().recommendations;
  const named = "jevi's own score is lower than mine.";
  const cases: [string, Partial<EvaluationInput>][] = [
    ['focus', { focus: named }],
    ['summary', { summary: named }],
    ['training', { training: 'Volume was fine, but JEVI says otherwise.' }],
    ['findings[0].text', { findings: [{ ...finding!, text: named }] }],
    ['recommendations[0].text', { recommendations: [{ ...rec!, text: named }, ...others] }],
    ['recommendations[0].success_metric', { recommendations: [{ ...rec!, success_metric: named }, ...others] }],
  ];
  cases.forEach(([path, change]) => assert.deepEqual(codes({ ...valid(), ...change }), [{ path, code: 'third_person' }]));
});

test('la semanal repasa sus entrenos en conjunto, con números de lo enviado; sin entrenos, nada', () => {
  const result = lintEvaluation(valid(), sent, WEEKLY_EVAL_SCHEMA);
  assert.equal('evaluation' in result && result.evaluation.training, valid().training);
  assert.deepEqual(codes({ ...valid(), training: undefined }), [{ path: 'training', code: 'missing_training' }]);
  assert.deepEqual(codes({ ...valid(), training: 'You moved 98765 kg.' }), [{ path: 'training', code: 'number', nth: 1 }]);
  const { recommendations, focus, summary } = valid();
  const rest: WeeklySent = { ...sent, bundle: { ...bundle, fields: { ...bundle.fields, training: null, workouts: [], advice: [], anchors: [] } } };
  const without = lintEvaluation({ focus, summary, scores: [], findings: [], recommendations: recommendations.slice(0, 1), training: 'x' }, rest, WEEKLY_EVAL_SCHEMA);
  assert.equal('evaluation' in without && without.evaluation.training, null);
});

test('lo que leyó de un ejercicio tras el bundle también se puede citar', () => {
  const input = { ...valid(), training: 'You did 98765 kg on 2025-02-03.' };
  assert.equal(codes(input).length > 0, true);
  const result = lintEvaluation(input, { ...sent, read: { 'exercise.x': [{ date: '2025-02-03', sets: [{ weightKg: 98765 }] }] } }, WEEKLY_EVAL_SCHEMA);
  assert.ok('evaluation' in result, JSON.stringify('issues' in result && result.issues));
});
