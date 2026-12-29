// la evaluación de un entreno (j6b): el agente del titular interpreta su workout_bundle/1 (workout_eval/3, con el mismo
// lint que la semanal) tras sincronizarse un entreno nuevo (petición fija, una por entreno) o con el botón. todo
// sale de hevy: solo con la puerta de ia de hevy abierta
import type { AgentError, AgentQuestionView, AiLabel } from './agent.js';
import type { EvaluationBody, WeeklyStatus, WeeklyTrigger } from './weekly.js';

export const WORKOUT_EVAL_SCHEMA = 'workout_eval/3';

export interface WorkoutEvaluation extends EvaluationBody {
  schema: typeof WORKOUT_EVAL_SCHEMA | 'workout_eval/1' | 'workout_eval/2';
}

// trigger y status son los de la semanal: petición fija o botón; evaluating, done o failed
export interface WorkoutEvaluationView {
  id: number;
  workoutId: string;
  trigger: WeeklyTrigger;
  status: WeeklyStatus;
  createdAt: number;
  evaluation: WorkoutEvaluation | null;
  ai: AiLabel | null;
  reported: boolean;
  live: boolean;
  runId: number | null;
  question: AgentQuestionView | null;
  // una hecha se puede repetir (la sustituye)
  redoable: boolean;
}

export const WORKOUT_EVALUATIONS_QUERY = { workout: 'workout' } as const;
export const WORKOUT_FEEDBACK_QUERY = { workout: 'workout' } as const;

export const WORKOUT_RATING = { min: 1, max: 5 } as const;
export const WORKOUT_NOTE_MAX_CHARS = 500;

// lo que el titular opina de un entreno suyo: lo leen las revisiones; sin nada, las dos null
export interface WorkoutFeedback {
  rating: number | null;
  note: string | null;
}

// el id de hevy va en el cuerpo, nunca en la ruta
export interface WorkoutFeedbackRequest extends WorkoutFeedback {
  workoutId: string;
}

export interface WorkoutEvaluationsResponse {
  // la petición fija tras cada entreno nuevo
  standing: boolean;
  // este servidor la programa (con HEVY_AI_APPROVAL on_demand, no: solo el botón)
  scheduled: boolean;
  // por qué no se puede pedir ahora (consentimiento, runner, la puerta de hevy); null = se puede
  blocked: AgentError | null;
  // las de los entrenos recientes, o la del pedido (WORKOUT_EVALUATIONS_QUERY.workout)
  evaluations: WorkoutEvaluationView[];
}

export interface WorkoutEvaluationRequest {
  workoutId: string;
  // repetir la que ya hay
  redo?: boolean;
}
