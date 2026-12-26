// la semana de la url con las tendencias hasta ella, el objetivo del servidor (antes, el que guardó este navegador se
// sube una vez) y el estado de la revisión con ia; sin el consentimiento de salud, todo null y la pantalla lo pide
import { api, ifConsented } from '$lib/api';
import { loadGoal, METRICS_DEPENDENCY, metricsApi, weekOf } from '$lib/metrics';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ url, depends }) => {
  depends(METRICS_DEPENDENCY);
  const week = weekOf(url);
  const goal = await ifConsented(loadGoal());
  const loaded = goal && (await ifConsented(Promise.all([metricsApi.week(week), metricsApi.trends(week), api.weekly(week)])));
  return { week, goal, fields: loaded?.[0].fields ?? null, trends: loaded?.[1].weeks ?? [], weekly: loaded?.[2] ?? null };
};
