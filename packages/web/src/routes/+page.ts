// hoy: la ingesta del día y sus objetivos, la semana de entreno y la próxima sesión (con hevy conectado o en el escaparate), los pesos (el
// que cuenta cada día) y las comidas guardadas; sin consentimiento de salud, a la configuración inicial (en solo lectura, day null)
import { redirect } from '@sveltejs/kit';
import { api, ifConsented } from '$lib/api';
import { currentWeek, METRICS_DEPENDENCY, metricsApi } from '$lib/metrics';
import { HTTP_TEMPORARY_REDIRECT } from '$lib/constants';
import { DAY_DEPENDENCY, SETUP_PATH } from '$lib/paths';
import { today } from '$lib/nutrition';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends, parent }) => {
  depends(DAY_DEPENDENCY, METRICS_DEPENDENCY);
  const { hevy, demo, readonly } = await parent();
  const trains = !!hevy?.connection || demo;
  const loaded = await ifConsented(
    Promise.all([api.day(today()), api.weights(), api.savedMeals(), metricsApi.week(currentWeek()), metricsApi.goal(), trains ? api.hevyWorkouts() : null, trains ? metricsApi.next() : null, api.latestReview(), trains ? api.routineProposals() : null]),
  );
  if (!loaded && !readonly) redirect(HTTP_TEMPORARY_REDIRECT, SETUP_PATH);
  if (!loaded) return { day: null, weights: [], savedMeals: [], week: null, goal: null, workouts: null, next: null, routines: [], review: null, proposals: [] };
  const [day, weights, savedMeals, week, goal, workouts, session, { review }, changes] = loaded;
  return { day, weights: weights.entries, savedMeals: savedMeals.meals, week, goal, workouts: workouts?.workouts ?? null, next: session?.next ?? null, routines: session?.routines ?? [], review, proposals: changes?.writes ? changes.proposals.filter((proposal) => proposal.routineId === session?.next?.routineId) : [] };
};
