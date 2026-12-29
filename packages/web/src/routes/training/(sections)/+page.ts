// la semana de la url: sus métricas y sus entrenos, qué entrenos recientes tienen evaluación con ia las propuestas de
// cambio de rutina (si este servidor las puede escribir) y, en la semana en curso, la próxima sesión; sin consentimiento de salud, bundle null
import { addDays } from '@jevi/contracts';
import { api, ifConsented } from '$lib/api';
import { currentWeek, METRICS_DEPENDENCY, metricsApi, shiftWeek, weekOf } from '$lib/metrics';
import { dateOfStart, localMidnight } from '$lib/nutrition';
import { startedWithin } from '$lib/training';
import type { PageLoad } from './$types';

const WEEK_LAST_DAY = 6;

export const load: PageLoad = async ({ parent, url, depends }) => {
  depends(METRICS_DEPENDENCY);
  const { hevy, demo } = await parent();
  const week = weekOf(url);
  const empty = { bundle: null, workouts: [], proposals: [], next: null, routines: [], reviews: null, latest: null, week };
  if (!hevy?.connection && !demo) return empty;
  const loaded = await ifConsented(
    Promise.all([metricsApi.week(week), api.hevyWorkouts(String(localMidnight(shiftWeek(week, 1)))), api.routineProposals(), week === currentWeek() ? metricsApi.next() : null, api.workoutEvaluations(), week === currentWeek() ? api.latestReview() : null]),
  );
  if (!loaded) return empty;
  const [bundle, { workouts }, { writes, proposals }, session, reviews, latest] = loaded;
  return { bundle, workouts: startedWithin(workouts, week, addDays(week, WEEK_LAST_DAY), dateOfStart), proposals: writes ? proposals : [], next: session?.next ?? null, routines: session?.routines ?? [], reviews, latest: latest?.review ?? null, week };
};
