// lo que la configuración inicial ya tiene: el objetivo, el perfil, si hay algún peso y los objetivos que salen de
// todo eso; sin el consentimiento de salud, null (es el primer paso). en solo lectura no hay nada que configurar
import { redirect } from '@sveltejs/kit';
import { api, ifConsented } from '$lib/api';
import { HTTP_TEMPORARY_REDIRECT } from '$lib/constants';
import { currentWeek, loadGoal, METRICS_DEPENDENCY, metricsApi } from '$lib/metrics';
import { HOME_PATH } from '$lib/paths';
import { fuelTargets } from '$lib/today';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends, parent }) => {
  depends(METRICS_DEPENDENCY);
  if ((await parent()).readonly) redirect(HTTP_TEMPORARY_REDIRECT, HOME_PATH);
  const loaded = await ifConsented(Promise.all([loadGoal(), metricsApi.profile(), api.weights(), metricsApi.week(currentWeek())]));
  if (!loaded) return { goal: null, profile: null, kg: null, targets: null };
  const [{ goal, targets }, profile, { entries }, { fields }] = loaded;
  return { goal, profile, kg: entries.at(-1)?.kg ?? null, targets: fuelTargets(targets, (fields.targets ?? fields.nextTargets)?.value ?? null) };
};
