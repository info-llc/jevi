// los programas de entreno con el agente del titular: cada petición es un programa y su run de clase program, nacidos
// juntos (sin runner confirmado, sin los consentimientos, con la puerta de ia de hevy cerrada o pasado el cupo,
// ninguno); uno nuevo sustituye al que esperaba decisión. el agente elige ejercicios, series y repeticiones; las reglas
// (checkProgram, @jevi/metrics) y los pesos de inicio son de código. aprobado, lo crea en hevy services/programs.ts
import { RUN_STATUS } from '@platform/runner-host';
import {
  addDays,
  AGENT_ERRORS,
  DEFAULT_GOAL,
  HEALTH_DATA_CONSENT,
  PROGRAM_DAYS,
  PROGRAM_LIMITS,
  PROGRAM_MINUTES,
  PROGRAM_SCHEMA,
  weekStartOf,
  type AgentError,
  type Program,
  type ProgramPrefs,
  type ProgramResponse,
  type ProgramView,
} from '@jevi/contracts';
import { checkProgram, exerciseAdvice, programCatalog, type DraftDay, type ProgramIssue } from '@jevi/metrics';
import { countAuditSince, recordAudit } from '../../queries/audit.js';
import { consentInForce } from '../../queries/consents.js';
import { createProgram, getActiveProgram, getDraftProgram, getProgram, markProgramReported, moveProgram, setProgramRun } from '../../queries/program.js';
import { getUserGoal } from '../../queries/weekly.js';
import type { TrainingProgramRow } from '../../db/schema.js';
import { AGENT_KIND, PROGRAM } from '../../constants.js';
import { adviceHistory, goalOf, localDay, weekBundle } from '../metrics.js';
import { routineUrl, writesOn } from '../routines.js';
import { agentAccess } from './access.js';
import type { AgentHost, AgentRun } from './host.js';
import { agentReady } from './meal-estimates.js';
import { pendingQuestion, runWorking } from './runs.js';
import { citableData, lintableText, lintNumbers, type LintIssue } from './weekly-lint.js';

const CLOSED_RUN: ReadonlySet<string> = new Set([RUN_STATUS.failed, RUN_STATUS.canceled]);
const DAYS_PER_WEEK = 7;
const DEFAULTS_WEEKS = 4;
const DAY_MS = 86_400_000;
// los que hevy conoce del titular pero nunca hizo: unos cuantos, para que el agente pueda variar
const CATALOG_MAX = 160;

const nearest = (options: readonly number[], value: number): number => options.reduce((best, option) => (Math.abs(option - value) < Math.abs(best - value) ? option : best));

export function programView(row: TrainingProgramRow, now = Date.now()): ProgramView {
  const created = row.created?.routines ?? [];
  return {
    id: row.id,
    status: row.status,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
    prefs: row.prefs,
    program: row.status === 'done' ? row.program : null,
    ai: row.status === 'done' ? { model: row.aiModel, provider: row.aiProvider } : null,
    reported: row.reportedAt !== null,
    live: runWorking(row.userId, row.runId),
    runId: row.runId,
    question: pendingQuestion(row.userId, row.runId),
    hevy: row.created && { routines: created.map(({ id, title }) => ({ id, title, url: routineUrl(id) })), complete: row.appliedAt !== null },
    appliedAt: row.appliedAt?.getTime() ?? null,
    week: row.appliedAt && Math.floor((now - row.appliedAt.getTime()) / (DAYS_PER_WEEK * DAY_MS)) + 1,
  };
}

function programReady(userId: number): { host: AgentHost } | { error: AgentError } {
  const ready = agentReady(userId);
  if ('error' in ready) return ready;
  if (!consentInForce(userId, HEALTH_DATA_CONSENT)) return { error: AGENT_ERRORS.closed };
  return agentAccess(userId).hevy ? ready : { error: AGENT_ERRORS.hevyGate };
}

// lo que ya entrena: días por semana y minutos por sesión de las últimas semanas
function defaultPrefs(userId: number, now: number): ProgramPrefs {
  const { today, timeZone } = localDay(userId, now);
  const recent = adviceHistory(userId, timeZone, today).workouts.filter((workout) => workout.date > addDays(today, -DEFAULTS_WEEKS * DAYS_PER_WEEK));
  const minutes = recent.map((workout) => workout.durationMin).sort((a, b) => a - b)[recent.length >> 1];
  return {
    days: recent.length ? nearest(PROGRAM_DAYS, recent.length / DEFAULTS_WEEKS) : 3,
    minutes: minutes ? nearest(PROGRAM_MINUTES, minutes) : 60,
    goal: 'muscle',
    focus: [],
    notes: null,
  };
}

export function programStatus(userId: number, now: number): ProgramResponse {
  const ready = programReady(userId);
  const draft = getDraftProgram(userId);
  const active = getActiveProgram(userId);
  return {
    blocked: 'error' in ready ? ready.error : null,
    writes: writesOn(),
    defaults: draft?.prefs ?? active?.prefs ?? defaultPrefs(userId, now),
    draft: draft && programView(draft, now),
    active: active && programView(active, now),
  };
}

/** un programa nuevo con su run; si ya se está haciendo uno, ese (sin cupo) */
export function requestProgram(userId: number, prefs: ProgramPrefs, now: number): ProgramView | { error: AgentError } {
  const ready = programReady(userId);
  if ('error' in ready) return ready;
  const current = getDraftProgram(userId);
  if (current?.status === 'evaluating') return programView(current, now);
  if (countAuditSince(userId, 'ai.program', new Date(now - PROGRAM.quotaWindowMs)) >= PROGRAM.dailyQuota) return { error: AGENT_ERRORS.quota };
  // todo síncrono desde la comprobación hasta el audit: dos peticiones a la vez no pasan las dos el cupo
  const row = createProgram(userId, prefs);
  try {
    const run = ready.host.runs.create({ userId, kind: 'program', expiresAt: new Date(now + AGENT_KIND.program.ttlMs), ext: { subjectKind: 'program', subjectId: row.id, hevyDerived: true } });
    setProgramRun(userId, row.id, run.id);
    recordAudit(userId, 'ai.program');
    return programView(getProgram(userId, row.id)!, now);
  } catch (err) {
    moveProgram(userId, row.id, ['evaluating'], 'failed');
    throw err;
  }
}

/** lo que el agente necesita para hacerlo: lo que pide el titular, cómo entrena ahora y con qué ejercicios puede contar */
export function programBrief(userId: number, prefs: ProgramPrefs, now: number) {
  const { today, timeZone } = localDay(userId, now);
  const history = adviceHistory(userId, timeZone, today);
  const goal = goalOf(getUserGoal(userId)) ?? DEFAULT_GOAL;
  const { fields } = weekBundle(userId, timeZone, weekStartOf(today), goal, today);
  const recent = history.workouts.filter((workout) => workout.date > addDays(today, -DEFAULTS_WEEKS * DAYS_PER_WEEK));
  return {
    request: prefs,
    limits: { weeks: PROGRAM_LIMITS.weeks, exercisesPerDay: PROGRAM_LIMITS.exercises, sets: PROGRAM_LIMITS.sets, reps: PROGRAM_LIMITS.reps, restSeconds: PROGRAM_LIMITS.restSeconds },
    bodyGoal: goal,
    current: {
      workoutsPerWeek: Math.round((recent.length / DEFAULTS_WEEKS) * 10) / 10,
      recentWorkouts: recent.slice(-DAYS_PER_WEEK * 2).map((workout) => ({ date: workout.date, title: workout.title, minutes: workout.durationMin, exercises: workout.exercises.map((exercise) => exercise.title) })),
      insights: fields.insights.map((field) => field.value),
      volumeThisWeek: fields.volume.map((field) => field.value),
      advice: exerciseAdvice(history, today).map(({ hevy_derived: _hevy, ...advice }) => advice),
    },
    exercises: programCatalog(history, today).slice(0, CATALOG_MAX),
  };
}

export interface ProgramInput {
  name: string;
  weeks: number;
  rationale: string;
  progression: string;
  days: { title: string; exercises: { exercise: string; sets: number; rep_min: number; rep_max: number; rest_seconds: number; note?: string | undefined }[] }[];
}

/** el programa que envió el agente, comprobado y con sus pesos; o por qué no vale: sus textos (como en una evaluación,
 *  sin números que no estén en lo que recibió o en el propio programa) y sus reglas */
export function buildProgram(userId: number, row: TrainingProgramRow, input: ProgramInput, now: number): { program: Program; low: string[] } | { text: LintIssue[]; rules: ProgramIssue[] } {
  const citable = citableData({ sent: row.sent, days: input.days, weeks: input.weeks });
  const text: LintIssue[] = [];
  const clean = (path: string, raw: string, max: number): string => {
    const value = lintableText(raw, max);
    if (!value) text.push({ path, code: 'empty' });
    text.push(...lintNumbers(path, value, citable));
    return value;
  };
  const { name, title, note, rationale, progression } = PROGRAM_LIMITS;
  const days: DraftDay[] = input.days.map((day, i) => ({
    title: clean(`days[${i}].title`, day.title, title),
    exercises: day.exercises.map((exercise, j) => ({
      templateId: exercise.exercise,
      sets: exercise.sets,
      repMin: exercise.rep_min,
      repMax: exercise.rep_max,
      restSeconds: exercise.rest_seconds,
      note: exercise.note ? clean(`days[${i}].exercises[${j}].note`, exercise.note, note) : null,
    })),
  }));
  const texts = { name: clean('name', input.name, name), rationale: clean('rationale', input.rationale, rationale), progression: clean('progression', input.progression, progression) };
  const { today, timeZone } = localDay(userId, now);
  const checked = checkProgram(adviceHistory(userId, timeZone, today), today, row.prefs, days);
  if (text.length || checked.issues.length) return { text, rules: checked.issues };
  return { program: { schema: PROGRAM_SCHEMA, ...texts, weeks: input.weeks, days: checked.days, volume: checked.volume }, low: checked.low };
}

/** el run de un programa cerró sin él (EventSink.run): falla si seguía haciéndose con ese run */
export function failProgramOfRun(run: AgentRun): void {
  if (run.kind !== 'program' || run.subjectId === null || !CLOSED_RUN.has(run.status)) return;
  if (getProgram(run.userId, run.subjectId)?.runId === run.id) moveProgram(run.userId, run.subjectId, ['evaluating'], 'failed');
}

/** solo uno hecho, una vez; queda en el audit */
export function reportProgram(userId: number, id: number): boolean {
  if (!markProgramReported(userId, id)) return false;
  recordAudit(userId, 'ai.report');
  return true;
}
