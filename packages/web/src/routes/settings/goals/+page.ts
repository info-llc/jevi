// el objetivo, los objetivos diarios (propios y calculados) y el perfil corporal; sin el consentimiento de salud, null
import { ifConsented } from '$lib/api';
import { currentWeek, loadGoal, METRICS_DEPENDENCY, metricsApi } from '$lib/metrics';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
  depends(METRICS_DEPENDENCY);
  const loaded = await ifConsented(Promise.all([loadGoal(), metricsApi.profile(), metricsApi.week(currentWeek())]));
  if (!loaded) return { goal: null, profile: null, computed: null, kg: null };
  const [goal, profile, { fields }] = loaded;
  return { goal, profile, computed: (fields.nextTargets ?? fields.targets)?.value ?? null, kg: fields.weight?.value.trendKg ?? null };
};
