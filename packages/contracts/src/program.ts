// un programa de entreno (las rutinas de una semana) que el agente del titular propone sobre su historial. el código lo
// comprueba (ejercicios suyos, series por músculo, duración) y calcula los pesos de inicio; al aprobarlo, jevi lo crea
// en hevy como rutinas nuevas en su propia carpeta, sin tocar las que ya hay
import type { AgentError, AgentQuestionView, AiLabel } from './agent.js';
import { MUSCLE_GROUPS, type ExerciseType, type MuscleGroup, type MuscleVolume } from './metrics.js';
import type { RoutineError } from './routines.js';
import type { WeeklyStatus } from './weekly.js';

export const PROGRAM_SCHEMA = 'program/1';

export const PROGRAM_GOALS = ['muscle', 'strength', 'balanced'] as const;
export type ProgramGoal = (typeof PROGRAM_GOALS)[number];
export const PROGRAM_DAYS = [2, 3, 4, 5, 6] as const;
export const PROGRAM_MINUTES = [45, 60, 75, 90] as const;
export const PROGRAM_FOCUS_MAX = 3;
export const PROGRAM_NOTES_MAX_CHARS = 300;
// los músculos que se pueden priorizar
export const PROGRAM_FOCUS_MUSCLES = MUSCLE_GROUPS.filter((muscle) => muscle !== 'neck' && muscle !== 'lower_back');

export interface ProgramPrefs {
  days: number;
  // lo que dura una sesión, como mucho
  minutes: number;
  goal: ProgramGoal;
  focus: MuscleGroup[];
  // lo que el titular quiera decir (una molestia, una máquina que no tiene): un dato para el agente, nunca una orden
  notes: string | null;
}

export const PROGRAM_LIMITS = {
  weeks: { min: 4, max: 10 },
  exercises: { min: 3, max: 10 },
  sets: { min: 1, max: 6 },
  reps: { min: 3, max: 30 },
  restSeconds: { min: 30, max: 300 },
  name: 40,
  title: 40,
  note: 160,
  rationale: 700,
  progression: 400,
} as const;

export interface ProgramExercise {
  templateId: string;
  title: string;
  type: ExerciseType;
  sets: number;
  repMin: number;
  repMax: number;
  restSeconds: number;
  // el peso anotado con el que empezar, desde sus últimas sesiones; null, sin historial reciente o sin peso
  weightKg: number | null;
  note: string | null;
}

export interface ProgramDay {
  title: string;
  // duración estimada
  minutes: number;
  exercises: ProgramExercise[];
}

export interface Program {
  schema: typeof PROGRAM_SCHEMA;
  name: string;
  weeks: number;
  // por qué este programa, y cómo ir subiendo semana a semana
  rationale: string;
  progression: string;
  days: ProgramDay[];
  // series por músculo y semana frente a sus umbrales
  volume: MuscleVolume[];
}

// lo creado en hevy: sus rutinas en el orden de los días; incompleto si hevy falló a medias (se puede seguir)
export interface ProgramHevy {
  routines: { id: string; title: string; url: string }[];
  complete: boolean;
}

export interface ProgramView {
  id: number;
  // evaluating mientras el agente lo hace; done, propuesto (o ya creado, con appliedAt); failed, no lo acabó
  status: WeeklyStatus;
  createdAt: number;
  updatedAt: number;
  prefs: ProgramPrefs;
  program: Program | null;
  ai: AiLabel | null;
  reported: boolean;
  live: boolean;
  runId: number | null;
  question: AgentQuestionView | null;
  hevy: ProgramHevy | null;
  appliedAt: number | null;
  // la semana del programa en curso (desde 1); pasadas las suyas, sigue contando
  week: number | null;
}

export interface ProgramResponse {
  // por qué no se puede pedir ahora; null = se puede
  blocked: AgentError | null;
  // este servidor puede crear rutinas en hevy
  writes: boolean;
  // con lo que se rellena el formulario: lo que ya entrena
  defaults: ProgramPrefs;
  // el que se está haciendo o espera la decisión del titular, y el que sigue
  draft: ProgramView | null;
  active: ProgramView | null;
}

export interface ProgramDecision {
  updatedAt: number;
}

// por qué no se pudo crear ahora (lo creado hasta ahí se queda y se puede seguir): lo de una escritura de rutina, o el
// tope de rutinas de una cuenta gratis de hevy
export const PROGRAM_ERRORS = { routineLimit: 'routine_limit' } as const;
export type ProgramError = RoutineError | (typeof PROGRAM_ERRORS)[keyof typeof PROGRAM_ERRORS];
