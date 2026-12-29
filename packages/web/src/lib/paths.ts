// rutas de la spa y de la api que la web enlaza
import type { SetupView } from '$lib/setup';
import { RUNNER_PAGES, SETUP_PATH, SETUP_STEP_PARAM, type MealEstimateGoal, type MealSlot } from '@jevi/contracts';

export const HOME_PATH = '/';
export const FOOD_PATH = '/food';
export const RECIPES_PATH = '/food/recipes';
export const TRAINING_PATH = '/training';
export const WORKOUTS_PATH = '/training/workouts';
export const EXERCISES_PATH = '/training/exercises';
export const PROGRAM_PATH = '/training/program';
// un entreno o un ejercicio: su id de hevy va en la query, nunca en la ruta (el access log registra rutas)
const WORKOUT_PATH = '/training/workout';
const EXERCISE_PATH = '/training/exercise';
export const ID_PARAM = 'id';
export const workoutHref = (id: string): string => `${WORKOUT_PATH}?${ID_PARAM}=${encodeURIComponent(id)}`;
export const exerciseHref = (id: string): string => `${EXERCISE_PATH}?${ID_PARAM}=${encodeURIComponent(id)}`;
export const REVIEWS_PATH = '/reviews';
export const SETTINGS_PATH = '/settings';
export const GOALS_PATH = '/settings/goals';
export const SESSIONS_PATH = '/settings/sessions';
export const HEVY_SETTINGS_PATH = '/settings/hevy';
export const AGENT_SETTINGS_PATH = '/settings/agent';
// la configuración inicial, en su primer paso pendiente o en `step`
export { SETUP_PATH, SETUP_STEP_PARAM as STEP_PARAM };
export const setupHref = (step: SetupView): string => `${SETUP_PATH}?${SETUP_STEP_PARAM}=${step}`;
export const LOGIN_PATH = '/login';
// tras borrar la cuenta, login lo confirma
export const ACCOUNT_DELETED_PARAM = 'deleted';
export const PRIVACY_PATH = '/privacy';
export const TERMS_PATH = '/terms';
export const LICENCES_PATH = '/licences';
export const LEGAL_NOTICE_PATH = '/aviso-legal';
export const OIDC_LOGIN_PATH = '/api/auth/oidc/login';
// navegación completa (no de la spa): la api redirige a hevy y el callback vuelve a HEVY_SETTINGS_PATH
export const HEVY_START_PATH = '/api/hevy/oauth/start';
export const SW_PATH = '/sw.js';
// el alta de comida: ?date=, ?slot= y, para abrirla describiendo algo a la ia, ?goal=
const ADD_FOOD_PATH = '/food/add';
// día de /food (yyyy-mm-dd), hasta el que llega /training/workouts, y la dependencia que recarga el día y el peso tras un cambio
export const DATE_PARAM = 'date';
export const SLOT_PARAM = 'slot';
export const GOAL_PARAM = 'goal';
export const addFoodHref = (date: string, slot?: MealSlot, goal?: MealEstimateGoal): string =>
  `${ADD_FOOD_PATH}?${new URLSearchParams({ [DATE_PARAM]: date, ...(slot && { [SLOT_PARAM]: slot }), ...(goal && { [GOAL_PARAM]: goal }) })}`;
export const DAY_DEPENDENCY = 'jevi:day';
// el estado de los agentes (máquinas y avisos de vinculación) que carga el layout raíz
export const AGENT_DEPENDENCY = 'jevi:agent';

// el vínculo de un runner (oauth-as en la api): el detalle de una petición de /authorize y la decisión
export const OAUTH_REQUEST_PATH = '/oauth/authorize/requests';
export const OAUTH_DECISION_PATH = '/oauth/authorize/decision';

// visibles sin sesión y sin la barra de pestañas (las stores exigen privacidad accesible sin cuenta); la página del
// code del runner solo enseña lo que trae su url
export const PUBLIC_PATHS: ReadonlySet<string> = new Set([LOGIN_PATH, PRIVACY_PATH, TERMS_PATH, LEGAL_NOTICE_PATH, LICENCES_PATH, RUNNER_PAGES.code]);
// sin la barra de pestañas: las públicas y el consent de un runner (con sesión)
export const BARE_PATHS: ReadonlySet<string> = new Set([...PUBLIC_PATHS, RUNNER_PAGES.consent]);
