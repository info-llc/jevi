// cliente tipado de la api de jevi sobre el transporte compartido de @platform/ui
import { error } from '@sveltejs/kit';
import { ApiError, createHttp } from '@platform/ui/http';
import { CONSENT_ERROR, DEMO_PATHS, FOOD_SEARCH_QUERY, HEVY_WORKOUTS_QUERY, INGREDIENTS_GOAL, MEAL_PHOTO_FIELD, WEEKLY_QUERY, WORKOUT_EVALUATIONS_QUERY, WORKOUT_FEEDBACK_QUERY, type MealPhotoEstimateFields } from '@jevi/contracts';
import { HTTP_NOT_FOUND } from '$lib/constants';
import { OAUTH_DECISION_PATH, OAUTH_REQUEST_PATH } from '$lib/paths';
import type { RunnerConsentDetail, RunnerDecision } from '$lib/runner';
import type {
  AccountDeleteRequest,
  AccountDeleteStatus,
  AgentRunFeed,
  AgentStatusResponse,
  BarcodeResponse,
  ConsentRequest,
  ConsentTextKind,
  ConsentTextResponse,
  ConsentWithdrawRequest,
  CycleRequest,
  CyclesResponse,
  DemoStatusResponse,
  DayCompleteness,
  DayLogResponse,
  FoodDetail,
  FoodRef,
  FoodSearchResponse,
  HevyStatusResponse,
  HevyWorkoutsResponse,
  Locale,
  MealCreateRequest,
  MealEstimateConfirm,
  MealEstimateConfirmed,
  MealEstimateRequest,
  MealEstimatesResponse,
  MealEstimateView,
  MealItemPatch,
  MealItemView,
  MealSlot,
  MealTextResponse,
  MeResponse,
  PrefsPatch,
  PlateUpdate,
  Recipe,
  RecipeInput,
  RecipesResponse,
  RoutineProposalDecision,
  RoutineProposalsResponse,
  RoutineProposalView,
  SessionsResponse,
  SimulatedBackend,
  UserFood,
  UserFoodInput,
  GoalResponse,
  ProgramDecision,
  ProgramPrefs,
  ProgramResponse,
  ProgramView,
  LatestReviewResponse,
  WeeklyEvaluationView,
  WeeklyProposalDecision,
  WeeklyStatusResponse,
  WeightRequest,
  WeightsResponse,
  WorkoutEvaluationsResponse,
  WorkoutEvaluationView,
  WorkoutFeedback,
  WorkoutFeedbackRequest,
} from '@jevi/contracts';

export { ApiError };

// vacía en web (mismo origen); el dominio público en los builds nativos
export const API_BASE: string = import.meta.env.VITE_API_BASE ?? '';
const { get, post, put, patch, del } = createHttp({ base: API_BASE });
const query = (params: Record<string, string>) => new URLSearchParams(params).toString();
const EXPORT_FILE_RE = /filename="([^"]+)"/;
const EXPORT_FILE_FALLBACK = 'jevi-export.json';

export const api = {
  me: () => get<MeResponse>('/api/me'),
  updatePrefs: (prefs: PrefsPatch) => patch<MeResponse>('/api/me', prefs),
  sessions: () => get<SessionsResponse>('/api/sessions'),
  logoutOtherSessions: () => post<{ deleted: number }>('/api/sessions/logout-others'),
  logout: () => post<void>('/api/auth/logout'),
  demo: () => get<DemoStatusResponse>(DEMO_PATHS.status),
  startDemo: () => post<void>(DEMO_PATHS.session),
  consentText: (kind: ConsentTextKind, locale: Locale) => get<ConsentTextResponse>(`/api/consents/text?${query({ kind, locale })}`),
  grantConsent: (consent: ConsentRequest) => post<void>('/api/consents', consent),
  exportAccount,
  // si borrar pide antes el step-up (un login reciente en mier id)
  deleteStatus: () => get<AccountDeleteStatus>('/api/account/delete'),
  deleteAccount: (request: AccountDeleteRequest) => post<void>('/api/account/delete', request),
  withdrawConsent: (request: ConsentWithdrawRequest) => post<void>('/api/consents/withdraw', request),
  hevy: () => get<HevyStatusResponse>('/api/hevy'),
  // los más recientes, o los anteriores al cursor
  hevyWorkouts: (before?: string) => get<HevyWorkoutsResponse>(`/api/hevy/workouts${before ? `?${new URLSearchParams({ [HEVY_WORKOUTS_QUERY.before]: before })}` : ''}`),
  hevyWorkout: (id: string) => get<HevyWorkoutsResponse>(`/api/hevy/workouts?${new URLSearchParams({ [HEVY_WORKOUTS_QUERY.id]: id })}`),
  disconnectHevy: () => post<void>('/api/hevy/disconnect'),
  // lo que identifica un alimento va en la query: el access log de la api registra el path
  // con `slot`, la búsqueda para registrar en esa comida
  searchFoods: (q: string, slot?: MealSlot) => get<FoodSearchResponse>(`/api/foods/search?${query({ [FOOD_SEARCH_QUERY.q]: q, ...(slot && { [FOOD_SEARCH_QUERY.slot]: slot }) })}`),
  food: (ref: FoodRef) => get<FoodDetail>(`/api/foods/item?${query({ ref })}`),
  barcode: (ean: string) => get<BarcodeResponse>(`/api/foods/barcode?${query({ ean })}`),
  createUserFood: (food: UserFoodInput) => post<UserFood>('/api/foods/mine', food),
  day: (date: string) => get<DayLogResponse>(`/api/days/${date}`),
  setCompleteness: (date: string, completeness: DayCompleteness) => put<DayLogResponse>(`/api/days/${date}/completeness`, { completeness }),
  logMeal: (meal: MealCreateRequest) => post<DayLogResponse>('/api/meals', meal),
  // el texto va en el cuerpo: ni en la url ni en un log
  parseMealText: (text: string) => post<MealTextResponse>('/api/meals/parse', { text }),
  recipe: (id: number) => get<Recipe>(`/api/recipes/${id}`),
  recipes: () => get<RecipesResponse>('/api/recipes'),
  createRecipe: (recipe: RecipeInput) => post<Recipe>('/api/recipes', recipe),
  updateRecipe: (id: number, recipe: RecipeInput) => put<Recipe>(`/api/recipes/${id}`, recipe),
  deleteRecipe: (id: number) => del<void>(`/api/recipes/${id}`),
  // un plato entero: su comida y sus ingredientes
  updatePlate: (id: number, plate: PlateUpdate) => put<void>(`/api/meals/${id}`, plate),
  removeMeal: (id: number) => del<void>(`/api/meals/${id}`),
  updateItem: (id: number, change: MealItemPatch) => patch<MealItemView>(`/api/meal-items/${id}`, change),
  // una línea de receta, por sus ingredientes
  splitItem: (id: number) => post<void>(`/api/meal-items/${id}/split`),
  removeItem: (id: number) => del<void>(`/api/meal-items/${id}`),
  weights: () => get<WeightsResponse>('/api/weights'),
  setWeight: (date: string, weight: WeightRequest) => put<void>(`/api/weights/${date}`, weight),
  removeWeight: (date: string) => del<void>(`/api/weights/${date}`),
  agent: () => get<AgentStatusResponse>('/api/agent'),
  confirmMachine: (id: number) => post<AgentStatusResponse>(`/api/agent/machines/${id}/confirm`),
  unpairMachine: (id: number) => del<AgentStatusResponse>(`/api/agent/machines/${id}`),
  dismissPairingNotice: (id: number) => post<AgentStatusResponse>(`/api/agent/notices/${id}/dismiss`),
  pingAgent: () => post<AgentStatusResponse>('/api/agent/ping'),
  simulatePairing: (backend: SimulatedBackend) => post<AgentStatusResponse>('/api/agent/simulate', { backend }),
  mealEstimates: (date: string) => get<MealEstimatesResponse>(`/api/meal-estimates?${query({ date })}`),
  // las que añaden ingredientes a la receta que se edita
  ingredientEstimates: () => get<MealEstimatesResponse>(`/api/meal-estimates?${query({ goal: INGREDIENTS_GOAL })}`),
  requestMealEstimate: (request: MealEstimateRequest) => post<MealEstimateView>('/api/meal-estimates', request),
  confirmMealEstimate: (id: number, body: MealEstimateConfirm) => post<MealEstimateConfirmed>(`/api/meal-estimates/${id}/confirm`, body),
  discardMealEstimate: (id: number) => post<void>(`/api/meal-estimates/${id}/discard`),
  requestMealPhotoEstimate,
  latestReview: () => get<LatestReviewResponse>('/api/weekly/latest'),
  weekly: (week: string) => get<WeeklyStatusResponse>(`/api/weekly?${query({ [WEEKLY_QUERY.week]: week })}`),
  requestWeekly: (weekStart: string, redo = false) => post<WeeklyEvaluationView>('/api/weekly', { weekStart, ...(redo && { redo }) }),
  setWeeklyStanding: (enabled: boolean) => put<void>('/api/weekly/standing', { enabled }),
  reportWeekly: (id: number) => post<void>(`/api/weekly/${id}/report`),
  // la versión vista: si cambió (el agente la sustituyó), 409
  confirmWeeklyProposal: (id: number, decision: WeeklyProposalDecision) => post<GoalResponse>(`/api/weekly/proposals/${id}/confirm`, decision),
  dismissWeeklyProposal: (id: number, decision: WeeklyProposalDecision) => post<GoalResponse>(`/api/weekly/proposals/${id}/dismiss`, decision),
  // las de los entrenos recientes, o la de uno
  workoutEvaluations: (workoutId?: string) =>
    get<WorkoutEvaluationsResponse>(`/api/workouts/evaluations${workoutId ? `?${new URLSearchParams({ [WORKOUT_EVALUATIONS_QUERY.workout]: workoutId })}` : ''}`),
  // el id de hevy va en el cuerpo, nunca en la ruta
  requestWorkoutEvaluation: (workoutId: string, redo = false) => post<WorkoutEvaluationView>('/api/workouts/evaluations', { workoutId, ...(redo && { redo }) }),
  workoutFeedback: (workoutId: string) => get<WorkoutFeedback>(`/api/workouts/feedback?${new URLSearchParams({ [WORKOUT_FEEDBACK_QUERY.workout]: workoutId })}`),
  setWorkoutFeedback: (request: WorkoutFeedbackRequest) => put<WorkoutFeedback>('/api/workouts/feedback', request),
  setWorkoutStanding: (enabled: boolean) => put<void>('/api/workouts/standing', { enabled }),
  reportWorkoutEvaluation: (id: number) => post<void>(`/api/workouts/evaluations/${id}/report`),
  answerAgentQuestion: (id: number, answer: string) => post<void>(`/api/agent/questions/${id}/answer`, { answer }),
  // informar de una pregunta cancela su run
  reportAgentQuestion: (id: number) => post<void>(`/api/agent/questions/${id}/report`),
  agentRunFeed: (runId: number) => get<AgentRunFeed>(`/api/agent/runs/${runId}/feed`),
  program: () => get<ProgramResponse>('/api/program'),
  requestProgram: (prefs: ProgramPrefs) => post<ProgramView>('/api/program', prefs),
  applyProgram: (id: number, decision: ProgramDecision) => post<ProgramView>(`/api/program/${id}/apply`, decision),
  discardProgram: (id: number, decision: ProgramDecision) => post<void>(`/api/program/${id}/discard`, decision),
  reportProgram: (id: number) => post<void>(`/api/program/${id}/report`, {}),
  // cada escritura devuelve cómo quedan; crear uno lo sigue
  cycles: () => get<CyclesResponse>('/api/cycles'),
  createCycle: (cycle: CycleRequest) => post<CyclesResponse>('/api/cycles', cycle),
  updateCycle: (id: number, cycle: CycleRequest) => put<CyclesResponse>(`/api/cycles/${id}`, cycle),
  deleteCycle: (id: number) => del<CyclesResponse>(`/api/cycles/${id}`),
  followCycle: (id: number | null) => put<CyclesResponse>('/api/cycles/active', { id }),
  routineProposals: () => get<RoutineProposalsResponse>('/api/routines/proposals'),
  // aplicar la escribe en hevy; la versión vista: si cambió, 409
  applyRoutineProposals: (proposals: { id: number; updatedAt: number }[]) => post<RoutineProposalsResponse>('/api/routines/proposals/apply', { proposals }),
  applyRoutineProposal: (id: number, decision: RoutineProposalDecision) => post<RoutineProposalView>(`/api/routines/proposals/${id}/apply`, decision),
  dismissRoutineProposal: (id: number, decision: RoutineProposalDecision) => post<RoutineProposalView>(`/api/routines/proposals/${id}/dismiss`, decision),
  runnerRequest: (id: string) => get<RunnerConsentDetail>(`${OAUTH_REQUEST_PATH}/${encodeURIComponent(id)}`),
  runnerDecision: (decision: RunnerDecision) => post<{ redirectTo: string }>(OAUTH_DECISION_PATH, decision),
};

// multipart (el transporte compartido solo manda json): los campos y la foto ya re-codificada
async function requestMealPhotoEstimate(fields: MealPhotoEstimateFields, photo: Blob): Promise<MealEstimateView> {
  const form = new FormData();
  Object.entries(fields)
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .forEach(([name, value]) => form.set(name, value));
  form.set(MEAL_PHOTO_FIELD, photo);
  const res = await fetch(`${API_BASE}/api/meal-estimates/photo`, { method: 'POST', credentials: 'include', body: form });
  if (!res.ok) throw new ApiError(await res.text(), res.status);
  return (await res.json()) as MealEstimateView;
}

// la exportación entera (export/1) como descarga, con el nombre que manda la api
async function exportAccount(): Promise<void> {
  const res = await fetch(`${API_BASE}/api/account/export`, { credentials: 'include' });
  if (!res.ok) throw new ApiError(await res.text(), res.status);
  const url = URL.createObjectURL(await res.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: EXPORT_FILE_RE.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? EXPORT_FILE_FALLBACK });
  link.click();
  // tras el clic: la descarga ya tiene el blob
  setTimeout(() => URL.revokeObjectURL(url));
}

// el cuerpo json de una respuesta fallida de la api; null si no lo hay (red caída, cuerpo no json)
export function apiErrorBody(err: unknown): { error?: string; [key: string]: unknown } | null {
  if (!(err instanceof ApiError)) return null;
  try {
    return JSON.parse(err.message) as { error?: string };
  } catch {
    return null;
  }
}

// su código { error }
export const apiErrorCode = (err: unknown): string | null => apiErrorBody(err)?.error ?? null;

/** un 404 de la api es la página de no encontrado */
export const orNotFound = <T>(request: Promise<T>): Promise<T> =>
  request.catch((err: unknown) => {
    if (err instanceof ApiError && err.status === HTTP_NOT_FOUND) error(HTTP_NOT_FOUND);
    throw err;
  });

// sin el consentimiento de salud, comida y peso responden 403 { error: 'consent' }: null, y la pantalla lo pide
export const ifConsented = <T>(request: Promise<T>): Promise<T | null> =>
  request.catch((err: unknown) => {
    if (apiErrorCode(err) === CONSENT_ERROR) return null;
    throw err;
  });
