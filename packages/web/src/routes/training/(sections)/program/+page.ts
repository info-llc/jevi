// los ciclos y el programa de entreno: el que se está haciendo o espera decisión, el que sigue y con qué rellenar el formulario; sin
// consentimiento de salud o sin hevy, status null
import { api, ifConsented } from '$lib/api';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ parent }) => {
  const { hevy, demo } = await parent();
  if (!hevy?.connection && !demo) return { status: null, cycles: null };
  const [status, cycles] = (await ifConsented(Promise.all([api.program(), api.cycles()]))) ?? [null, null];
  return { status, cycles };
};
