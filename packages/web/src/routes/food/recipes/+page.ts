// las recetas del titular y los ingredientes que la ia propone para la que se edita (DAY_DEPENDENCY los recarga); sin
// consentimiento de salud, null
import { api, ifConsented } from '$lib/api';
import { DAY_DEPENDENCY } from '$lib/paths';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
  depends(DAY_DEPENDENCY);
  const [saved, pending] = await Promise.all([ifConsented(api.recipes()), ifConsented(api.ingredientEstimates())]);
  return { recipes: saved?.recipes ?? null, estimates: pending?.estimates ?? [] };
};
