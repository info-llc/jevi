// la revisión semanal (j5): el agente del titular evalúa una semana iso cerrada sobre su week_bundle/1 (weekly_eval/2,
// con lint en código; las guardadas como /1 no llevan foco, área ni ejercicios) y puede proponer objetivos y, con la puerta de ia de hevy abierta, cambios de rutina; nada cambia
// hasta que el titular confirma. el objetivo y los objetivos propios viven en el servidor: la petición del lunes los usa
import type { AgentError, AgentQuestionView, AiLabel } from './agent.js';
import type { AnchorDimension, Goal } from './metrics.js';
import type { RoutineChange, RoutineProposalView } from './routines.js';

export const WEEKLY_EVAL_SCHEMA = 'weekly_eval/2';

// la petición fija de los lunes (opt-in) o el botón «revisa esta semana»
export const WEEKLY_TRIGGERS = ['scheduled', 'button'] as const;
export type WeeklyTrigger = (typeof WEEKLY_TRIGGERS)[number];

// evaluating hasta que submit_evaluation pasa el lint; failed = el run cerró sin ella (se puede volver a pedir)
export const WEEKLY_STATUSES = ['evaluating', 'done', 'failed'] as const;
export type WeeklyStatus = (typeof WEEKLY_STATUSES)[number];

// opt-ins de las peticiones fijas de un agente (plan §10: por evaluador): la revisión de los lunes y la de cada entreno
export const AGENT_OPT_IN_KINDS = ['weekly', 'workout'] as const;
export type AgentOptInKind = (typeof AGENT_OPT_IN_KINDS)[number];

// topes de lo que escribe el agente, tras limpiar el texto: caracteres por campo y elementos por lista
export const WEEKLY_EVAL_LIMITS = { focus: 160, summary: 900, text: 320, note: 280, metric: 160, reason: 200, findings: 8, recommendations: 6, lifts: 8, evidence: 8 } as const;

// de qué habla cada observación y cada recomendación
export const REVIEW_AREAS = ['training', 'nutrition', 'body', 'recovery'] as const;
export type ReviewArea = (typeof REVIEW_AREAS)[number];

// la puntuación del agente junto al ancla de código que movió (como mucho ±1 sin delta_reason)
export interface WeeklyScore {
  dimension: AnchorDimension;
  score: number;
  anchor: number;
  deltaReason: string | null;
}

// evidence: ids de campos del bundle que se envió
export interface WeeklyFinding {
  area?: ReviewArea;
  text: string;
  evidence: string[];
}

export interface WeeklyRecommendation {
  area?: ReviewArea;
  text: string;
  successMetric: string;
  evidence: string[];
}

// lo que el agente dice de un ejercicio del bundle; el nombre lo pone jevi
export interface ReviewLift {
  exercise: string;
  title: string;
  note: string;
}

// el cuerpo de una evaluación del agente sobre un bundle (weekly_eval/2, workout_eval/2), con el mismo lint
export interface EvaluationBody {
  // en una frase, lo que más ayudaría la próxima semana (o la próxima sesión)
  focus?: string;
  lifts?: ReviewLift[];
  summary: string;
  scores: WeeklyScore[];
  findings: WeeklyFinding[];
  recommendations: WeeklyRecommendation[];
}

export interface WeeklyEvaluation extends EvaluationBody {
  schema: typeof WEEKLY_EVAL_SCHEMA | 'weekly_eval/1';
}

// ---------- objetivos ----------
// los que fija el titular (a mano o al confirmar una propuesta): kcal, proteína y grasa; los hidratos, el resto
export interface TargetsDraft {
  kcal: number;
  proteinG: number;
  fatG: number;
}
export interface TargetsValues extends TargetsDraft {
  carbsG: number;
}

// lo que se acepta antes de las reglas (formularios, /api/metrics/targets y propose_targets)
export const TARGETS_LIMITS = { minKcal: 800, maxKcal: 6_000, maxGrams: 500 } as const;

// por qué no valen unos objetivos (plan §8): sin peso ni objetivos calculados con qué compararlos, bajo el suelo, más
// de ±150 kcal frente a los vigentes (solo una propuesta del agente), fuera de lo que el objetivo admite frente al tdee
// (el ritmo máximo solo hacia su lado), proteína fuera de 1,6–2,2 g/kg, grasa bajo su mínimo, hidratos negativos
export const TARGET_ISSUES = ['no_reference', 'kcal_floor', 'kcal_step', 'kcal_rate', 'protein_range', 'fat_min', 'carbs_negative'] as const;
export type TargetIssue = (typeof TARGET_ISSUES)[number];

export const TARGETS_SOURCES = ['manual', 'ai'] as const;
export type TargetsSource = (typeof TARGETS_SOURCES)[number];

export interface UserTargets extends TargetsValues {
  source: TargetsSource;
  setAt: number;
}

// null = nunca elegido (mantener; fijar objetivos propios lo guarda así); targets null = los calculados
export interface GoalResponse {
  goal: Goal | null;
  targets: UserTargets | null;
}

// { error: TARGETS_ERROR, issues } de /api/metrics/targets y de confirmar una propuesta de objetivos
export const TARGETS_ERROR = 'targets';
export interface TargetsErrorResponse {
  error: typeof TARGETS_ERROR;
  issues: TargetIssue[];
}

// ---------- propuestas ----------
export const WEEKLY_PROPOSAL_KINDS = ['targets', 'routine_change'] as const;
export type WeeklyProposalKind = (typeof WEEKLY_PROPOSAL_KINDS)[number];
export const WEEKLY_PROPOSAL_STATUSES = ['proposed', 'confirmed', 'dismissed'] as const;
export type WeeklyProposalStatus = (typeof WEEKLY_PROPOSAL_STATUSES)[number];

export interface TargetsProposal extends TargetsValues {
  reason: string;
}

// un ejercicio de una rutina de hevy: lo que cambiaría (null = igual). confirmarla la escribe en hevy (j6a) si la rutina
// sigue en baseUpdatedAt (su updated_at cuando la leyó el agente; null en las de antes de j6a: se tratan como cambiadas).
// sets solo está en las de antes de j6a: el número de series no se escribe
export interface RoutineChangeProposal {
  routineId: string;
  routineTitle: string | null;
  exerciseId: string;
  exerciseTitle: string | null;
  weightKg: number | null;
  repMin: number | null;
  repMax: number | null;
  restSeconds: number | null;
  sets?: number | null;
  baseUpdatedAt: number | null;
  reason: string;
}

// lo que un cambio de rutina puede fijar: el peso se mueve a lo sumo max(maxStepKg, maxStepRatio del actual) y solo
// si las series efectivas ya tienen peso; el rango resultante, entre minReps y maxReps; el descanso, entre sus topes
export const ROUTINE_CHANGE_LIMITS = { maxKg: 500, maxStepKg: 5, maxStepRatio: 0.1, minReps: 1, maxReps: 50, minRestSeconds: 0, maxRestSeconds: 600 } as const;

// updatedAt: la versión que se vio; confirmar o descartar la manda (WeeklyProposalDecision) y una más nueva es 409
export type WeeklyProposalView =
  | { id: number; kind: 'targets'; status: WeeklyProposalStatus; updatedAt: number; payload: TargetsProposal }
  // before: el ejercicio en la copia guardada de la rutina (lo que cambiaría); writeback: su escritura en hevy, desde que
  // se confirmó
  | { id: number; kind: 'routine_change'; status: WeeklyProposalStatus; updatedAt: number; payload: RoutineChangeProposal; before: RoutineChange | null; writeback: RoutineProposalView | null };

export interface WeeklyEvaluationView {
  id: number;
  weekStart: string;
  trigger: WeeklyTrigger;
  status: WeeklyStatus;
  createdAt: number;
  evaluation: WeeklyEvaluation | null;
  ai: AiLabel | null;
  reported: boolean;
  // su run sigue en marcha: aún pueden llegar propuestas (la pantalla sigue sondeando)
  live: boolean;
  // su run (el feed en vivo) y la pregunta que el agente espera que el titular conteste
  runId: number | null;
  question: AgentQuestionView | null;
  proposals: WeeklyProposalView[];
  // una hecha se puede repetir (la sustituye) mientras no se haya aceptado nada de ella
  redoable: boolean;
  // se hizo sin los entrenos y ahora sí llegarían
  missingTraining: boolean;
}

export interface WeeklyStatusResponse {
  // la petición fija de los lunes del titular
  standing: boolean;
  // este servidor programa los lunes (con HEVY_AI_APPROVAL on_demand, no: solo el botón)
  scheduled: boolean;
  // por qué no se puede pedir ahora (sin consentimiento de ia, sin runner); null = se puede
  blocked: AgentError | null;
  evaluation: WeeklyEvaluationView | null;
}

// ---------- la revisión fuera de su pantalla ----------
// la última hecha y reciente, para hoy y entreno
export interface LatestReview {
  weekStart: string;
  focus: string | null;
  recommendations: WeeklyRecommendation[];
}
export interface LatestReviewResponse {
  review: LatestReview | null;
}
// lo que las últimas revisiones (de una semana o de un entreno) dijeron de un ejercicio, de la más reciente a la más antigua
export interface LiftNote {
  source: { kind: 'weekly'; weekStart: string } | { kind: 'workout'; workoutId: string };
  createdAt: number;
  note: string;
}
export interface LiftNotesResponse {
  notes: LiftNote[];
}

export interface WeeklyRequest {
  weekStart: string;
  // repetir la que ya hay
  redo?: boolean;
}

export interface WeeklyStandingRequest {
  enabled: boolean;
}

export interface WeeklyProposalDecision {
  updatedAt: number;
}

export const WEEKLY_QUERY = { week: 'week', exercise: 'exercise' } as const;
