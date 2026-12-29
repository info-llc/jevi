// métricas deterministas (@jevi/metrics) y los bundles que leen la web y los agentes (j5). cada campo de un bundle
// lleva su hevy_derived: nutritionOnly() quita los que lo tienen antes de que nada de hevy llegue a una ia
import type { BmrSex } from './index.js';
import type { DayStatus } from './nutrition.js';

// grupos musculares de hevy que cuentan series (cardio, full_body y other no tienen umbrales de volumen)
export const MUSCLE_GROUPS = [
  'chest',
  'lats',
  'upper_back',
  'traps',
  'lower_back',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'abdominals',
  'quadriceps',
  'hamstrings',
  'glutes',
  'calves',
  'abductors',
  'adductors',
  'neck',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

// tipos de serie y de ejercicio tal como los da hevy (uno desconocido cuenta como normal / sin carga)
export const SET_TYPES = ['normal', 'warmup', 'dropset', 'failure'] as const;
export type SetType = (typeof SET_TYPES)[number];
export const EXERCISE_TYPES = [
  'weight_reps',
  'reps_only',
  'bodyweight_reps',
  'bodyweight_assisted_reps',
  'duration',
  'weight_duration',
  'distance_duration',
  'short_distance_weight',
] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

// zonas de volumen semanal frente a los umbrales rp: < mv, < mev, ≤ mav alto, ≤ mrv, > mrv
export const VOLUME_ZONES = ['under', 'maintenance', 'productive', 'high', 'over'] as const;
export type VolumeZone = (typeof VOLUME_ZONES)[number];

export const E1RM_METHODS = ['rts', 'epley'] as const;
export type E1rmMethod = (typeof E1RM_METHODS)[number];

// held: salto de más del 15 % aún sin confirmar; rejected: no se confirmó a tiempo (probable error de registro)
export const PR_STATUSES = ['confirmed', 'held', 'rejected'] as const;
export type PrStatus = (typeof PR_STATUSES)[number];

export const TDEE_STATUSES = ['warming', 'ok', 'paused'] as const;
export type TdeeStatus = (typeof TDEE_STATUSES)[number];
// paused: más de 3 de 7 días sin registrar, ningún día completo o pesos insuficientes para la pendiente
export const TDEE_PAUSE_REASONS = ['unlogged', 'no_complete_days', 'weights'] as const;
export type TdeePauseReason = (typeof TDEE_PAUSE_REASONS)[number];
export const TDEE_PRIOR_SOURCES = ['mifflin', 'observation'] as const;
export type TdeePriorSource = (typeof TDEE_PRIOR_SOURCES)[number];

// objetivo de peso: ritmo en % del peso por semana, con tope (corte ≤ 1 %, volumen ≤ 0,5 %)
export const GOAL_KINDS = ['cut', 'maintain', 'bulk'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
export const GOAL_RATES: Readonly<Record<GoalKind, { default: number; max: number }>> = {
  cut: { default: 0.5, max: 1 },
  maintain: { default: 0, max: 0 },
  bulk: { default: 0.25, max: 0.5 },
};
export interface Goal {
  kind: GoalKind;
  ratePctPerWeek: number;
}

// anclas de código (1–5) que el evaluador puede mover como mucho ±1 sin delta_reason
export const ANCHOR_DIMENSIONS = ['logging', 'energy', 'protein', 'weight_rate', 'training_volume', 'progression', 'performance', 'effort'] as const;
export type AnchorDimension = (typeof ANCHOR_DIMENSIONS)[number];
export const ANCHOR_SCORE = { min: 1, max: 5 } as const;

export const BUNDLE_SCHEMAS = { week: 'week_bundle/1', workout: 'workout_bundle/1', day: 'day_bundle/1' } as const;
export type BundleSchema = (typeof BUNDLE_SCHEMAS)[keyof typeof BUNDLE_SCHEMAS];

// un campo de bundle: id estable (la evidencia que cita un evaluador) y si sale de algo de hevy
export interface Field<T> {
  id: string;
  hevy_derived: boolean;
  value: T;
}

// `basis`: ids de los campos de los que sale la puntuación (su hevy_derived es el de cualquiera de ellos)
export interface Anchor {
  dimension: AnchorDimension;
  score: number;
  basis: string[];
}

// ---------- valores ----------
// un día sin registrar no tiene cantidades (null), nunca cero
export interface DayIntake {
  date: string;
  status: DayStatus;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

// las medias salen solo de los días completos: un día sin registrar nunca cuenta como cero
export interface IntakeWeek {
  days: DayIntake[];
  completeDays: number;
  partialDays: number;
  unloggedDays: number;
  meanKcal: number | null;
  meanProtein: number | null;
}

// ewma con el tiempo (α 0,1 por día) hasta el último peso de la fecha
export interface WeightTrend {
  date: string;
  kg: number;
  trendKg: number;
}

// theil–sen sobre los pesos de los últimos 14 días
export interface WeightSlope {
  kgPerWeek: number;
  pctPerWeek: number;
  points: number;
}

export interface TdeeWeek {
  weekStart: string;
  status: TdeeStatus;
  reason: TdeePauseReason | null;
  kcal: number | null;
  sd: number | null;
  observedKcal: number | null;
  completeDays: number;
  unloggedDays: number;
}

// kalman semanal; low/high, la banda de ±1,96 σ
export interface Tdee {
  status: TdeeStatus;
  reason: TdeePauseReason | null;
  kcal: number | null;
  sd: number | null;
  low: number | null;
  high: number | null;
  prior: number | null;
  priorSource: TdeePriorSource | null;
  weeks: TdeeWeek[];
}

export interface MacroTargets {
  goal: GoalKind;
  ratePctPerWeek: number;
  tdeeKcal: number;
  weightKg: number;
  kcal: number;
  floorKcal: number;
  // el suelo subió las kcal / el tope de ±150 kcal frente a la semana anterior las frenó
  floored: boolean;
  stepCapped: boolean;
  proteinG: number;
  proteinMinG: number;
  proteinMaxG: number;
  fatG: number;
  carbsG: number;
}

export interface VolumeLandmarks {
  mv: number;
  mev: number;
  mavLow: number;
  mavHigh: number;
  mrv: number;
}

export interface MuscleVolume {
  muscle: MuscleGroup;
  sets: number;
  zone: VolumeZone;
  landmarks: VolumeLandmarks;
}

export interface E1rmPoint {
  date: string;
  e1rmKg: number;
}

// tendencia theil–sen del e1rm (kg/semana) en la ventana de sesiones hasta la semana
export interface ExerciseSummary {
  templateId: string;
  title: string;
  type: ExerciseType;
  sessions: number;
  bestE1rmKg: number | null;
  method: E1rmMethod | null;
  trendKgPerWeek: number | null;
  points: E1rmPoint[];
}

export interface PersonalRecord {
  templateId: string;
  title: string;
  date: string;
  e1rmKg: number;
  previousKg: number | null;
  jumpPct: number | null;
  status: PrStatus;
  // cuándo se confirmó o se rechazó (null mientras está retenido)
  resolvedOn: string | null;
}

// qué hacer la próxima vez en un ejercicio (@jevi/metrics, training/advice.ts): subir de peso, más repeticiones con el
// mismo, bajar o cambiar de rango tras un estancamiento
export const ADVICE_ACTIONS = ['add_load', 'add_reps', 'reduce_load', 'new_range'] as const;
export type AdviceAction = (typeof ADVICE_ACTIONS)[number];
// ready: arriba del rango y el siguiente peso cabe; below_top: aún quedan repeticiones; step_too_big: arriba, pero el
// siguiente peso es un salto grande; below_range: no llega al mínimo; regressed: rinde menos que hace unas semanas;
// stalled: sin mejorar en 4 semanas
export const ADVICE_REASONS = ['ready', 'below_top', 'step_too_big', 'below_range', 'regressed', 'stalled'] as const;
export type AdviceReason = (typeof ADVICE_REASONS)[number];
export const TREND_DIRECTIONS = ['up', 'flat', 'down'] as const;
export type TrendDirection = (typeof TREND_DIRECTIONS)[number];

export interface ExerciseAdvice {
  templateId: string;
  title: string;
  type: ExerciseType;
  action: AdviceAction;
  reason: AdviceReason;
  // series efectivas de la última sesión
  sets: number;
  // peso anotado (lastre o asistencia en los de peso corporal): el de la última sesión y el recomendado
  fromKg: number;
  toKg: number;
  // repeticiones a las que apuntar con toKg
  repMin: number;
  repMax: number;
  // con add_reps, el peso que viene después
  nextKg: number | null;
  // cuánto cambió lo que puede levantar en 4 semanas (%); null sin sesiones bastantes
  trend: TrendDirection | null;
  changePct: number | null;
  lastDate: string;
}

// lo que se ve en las últimas 4 semanas más allá de un ejercicio (@jevi/metrics, training/insights.ts); sets, series por
// semana de media
export type TrainingInsight =
  // menos ejercicios subiendo que bajando tras semanas seguidas sin una suave
  | { kind: 'easy_week'; weeks: number; lifts: number; down: number }
  // un músculo por debajo de lo que lo hace crecer, con el ejercicio que ya usa para él
  | { kind: 'volume_low'; muscle: MuscleGroup; sets: number; target: number; templateId: string | null; title: string | null }
  | { kind: 'volume_high'; muscle: MuscleGroup; sets: number; limit: number }
  // muchas series de un músculo juntas en un solo día
  | { kind: 'frequency'; muscle: MuscleGroup; sets: number };
export const INSIGHT_KINDS = ['easy_week', 'volume_high', 'frequency', 'volume_low'] as const satisfies readonly TrainingInsight['kind'][];

export interface TrainingWeek {
  workouts: number;
  workingSets: number;
  minutes: number;
  // media de las 4 semanas anteriores (null sin historial): adherencia
  baselineWorkouts: number | null;
}

export interface Deload {
  deload: boolean;
  sets: number;
  baselineSets: number | null;
  ratio: number | null;
}

export interface DataQuality {
  workingSets: number;
  probableWarmups: number;
  setsMissingRpe: number;
  setsMissingLoad: number;
  heldPrs: number;
  rejectedPrs: number;
}

export interface ClassifiedSet {
  index: number;
  type: SetType;
  // peso en el volumen: calentamiento 0, normal y fallo 1, dropset 0,5 (un calentamiento probable, 0)
  factor: number;
  probableWarmup: boolean;
  // el peso anotado (lastre o asistencia en los de peso corporal) y la carga que mueve
  weightKg: number | null;
  loadKg: number | null;
  reps: number | null;
  rpe: number | null;
  durationS: number | null;
  distanceM: number | null;
  e1rmKg: number | null;
  method: E1rmMethod | null;
}

export interface WorkoutExercise {
  templateId: string;
  title: string;
  type: ExerciseType;
  sets: ClassifiedSet[];
  bestE1rmKg: number | null;
  previousE1rmKg: number | null;
  deltaPct: number | null;
}

export interface WorkoutInfo {
  id: string;
  title: string;
  date: string;
  durationMin: number;
  exercises: number;
  workingSets: number;
}

export interface MuscleSets {
  muscle: MuscleGroup;
  sets: number;
}

export interface DayWeight {
  date: string;
  kg: number;
}

export interface MacroAmounts {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

// ---------- bundles ----------
// fuera de `fields` solo hay metadatos sin datos (esquema, versión, fechas, hash): todo dato va en un Field
interface BundleMeta<S extends BundleSchema> {
  schema: S;
  metricsVersion: string;
  asOf: string;
  // algún campo sale de hevy (la fila metric_bundle y la puerta de ia lo leen)
  hevy_derived: boolean;
  // sha256 del json canónico del bundle sin este campo
  hash: string;
}

export interface WeekFields {
  intake: Field<IntakeWeek> | null;
  weight: Field<WeightTrend> | null;
  weightSlope: Field<WeightSlope> | null;
  tdee: Field<Tdee> | null;
  targets: Field<MacroTargets> | null;
  nextTargets: Field<MacroTargets> | null;
  training: Field<TrainingWeek> | null;
  // los entrenos de la semana, por orden
  workouts: Field<WorkoutInfo>[];
  volume: Field<MuscleVolume>[];
  exercises: Field<ExerciseSummary>[];
  prs: Field<PersonalRecord>[];
  advice: Field<ExerciseAdvice>[];
  insights: Field<TrainingInsight>[];
  deload: Field<Deload> | null;
  quality: Field<DataQuality> | null;
  anchors: Field<Anchor>[];
}

export interface WeekBundle extends BundleMeta<typeof BUNDLE_SCHEMAS.week> {
  weekStart: string;
  weekEnd: string;
  fields: WeekFields;
}

export interface WorkoutFields {
  workout: Field<WorkoutInfo> | null;
  exercises: Field<WorkoutExercise>[];
  volume: Field<MuscleSets>[];
  prs: Field<PersonalRecord>[];
  // para la próxima vez, visto al acabar el entreno
  advice: Field<ExerciseAdvice>[];
  anchors: Field<Anchor>[];
}

export interface WorkoutBundle extends BundleMeta<typeof BUNDLE_SCHEMAS.workout> {
  fields: WorkoutFields;
}

export interface DayFields {
  intake: Field<DayIntake> | null;
  weight: Field<DayWeight> | null;
  trend: Field<WeightTrend> | null;
  targets: Field<MacroTargets> | null;
  remaining: Field<MacroAmounts> | null;
  workouts: Field<WorkoutInfo>[];
  anchors: Field<Anchor>[];
}

export interface DayBundle extends BundleMeta<typeof BUNDLE_SCHEMAS.day> {
  date: string;
  fields: DayFields;
}

export type MetricBundle = WeekBundle | WorkoutBundle | DayBundle;

// ---------- ejercicios (solo para la web: ningún agente los lee) ----------
export interface ExerciseListItem {
  templateId: string;
  title: string;
  sessions: number;
  lastDate: string;
  bestE1rmKg: number | null;
  // el mejor e1rm de las últimas sesiones que lo tienen, en orden cronológico
  recentE1rmKg: number[];
  // solo los que están en uso
  advice: ExerciseAdvice | null;
}

export interface ExerciseListResponse {
  exercises: ExerciseListItem[];
}

export interface ExerciseSession {
  workoutId: string;
  workoutTitle: string;
  date: string;
  bestE1rmKg: number | null;
  sets: ClassifiedSet[];
}

// sesiones y récords, del más reciente al más antiguo
export interface ExerciseHistory {
  templateId: string;
  title: string;
  type: ExerciseType;
  bestE1rmKg: number | null;
  records: PersonalRecord[];
  // null: hace más de 4 semanas que no se hace, o sin series con peso o repeticiones
  advice: ExerciseAdvice | null;
  sessions: ExerciseSession[];
}

// ---------- próxima sesión (solo para la web) ----------
// la rutina que eligió el titular o la que toca (en el ciclo que sigue o en rotación), con lo que hacer en cada ejercicio; sin consejo, lo que pide
// la rutina
export interface NextExercise {
  templateId: string;
  title: string;
  sets: number;
  weightKg: number | null;
  repMin: number | null;
  repMax: number | null;
  advice: ExerciseAdvice | null;
}
export interface NextSession {
  routineId: string;
  title: string;
  // la eligió el titular
  picked: boolean;
  // null: aún no la ha hecho
  lastDate: string | null;
  // el ciclo del que sale, si sigue uno
  cycle: string | null;
  url: string;
  exercises: NextExercise[];
}
export interface RoutineOption {
  id: string;
  title: string;
}
export interface NextSessionResponse {
  next: NextSession | null;
  // las que puede elegir
  routines: RoutineOption[];
}
/** PUT /api/metrics/next; null vuelve a la que toca */
export interface NextSessionRequest {
  routineId: string | null;
}

// ---------- tendencias por semana (solo para la web: ningún agente las lee) ----------
// null: esa semana no tiene pesos, no está cerrada (su gasto) o no tiene días completos (sus medias)
export interface WeekTrend {
  weekStart: string;
  trendKg: number | null;
  tdeeKcal: number | null;
  meanKcal: number | null;
  meanProtein: number | null;
  workouts: number;
  workingSets: number;
}

// de la más antigua a la pedida
export interface TrendsResponse {
  weeks: WeekTrend[];
}

// ---------- perfil para el bmr (mifflin–st jeor) ----------
export interface BodyProfile {
  sex: BmrSex | null;
  birthYear: number | null;
  heightCm: number | null;
}
export const BODY_PROFILE_LIMITS = { minHeightCm: 100, maxHeightCm: 250, minBirthYear: 1900, minAgeYears: 13 } as const;
export const EMPTY_BODY_PROFILE: BodyProfile = { sex: null, birthYear: null, heightCm: null };

// ---------- /api/metrics ----------
// el objetivo vive en el servidor (/api/metrics/goal); goal y rate (% del peso por semana) en la query lo sustituyen
// en esa petición
export const DEFAULT_GOAL: Goal = { kind: 'maintain', ratePctPerWeek: GOAL_RATES.maintain.default };
export const METRICS_QUERY = { goal: 'goal', rate: 'rate', start: 'start', date: 'date', id: 'id' } as const;
