// los objetivos del día para las pantallas de comida: los propios o, sin ellos, los calculados de la semana. se cargan
// al entrar, no con cada cambio del día
import { ifConsented } from '$lib/api';
import { currentWeek, METRICS_DEPENDENCY, metricsApi } from '$lib/metrics';
import { fuelTargets } from '$lib/today';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ depends }) => {
  depends(METRICS_DEPENDENCY);
  const own = (await ifConsented(metricsApi.goal()))?.targets ?? null;
  const fields = own ? null : (await ifConsented(metricsApi.week(currentWeek())))?.fields;
  return { targets: fuelTargets(own, (fields?.targets ?? fields?.nextTargets)?.value ?? null) };
};
