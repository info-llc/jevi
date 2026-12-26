// el alta de comida en un día y una comida (?date= y ?slot=; por defecto hoy y la que toca a esta hora) con las comidas
// guardadas. en solo lectura o sin consentimiento de salud, al día: allí se pide
import { redirect } from '@sveltejs/kit';
import { isLocalDate, MEAL_SLOTS, type MealSlot } from '@jevi/contracts';
import { api, ifConsented } from '$lib/api';
import { HTTP_TEMPORARY_REDIRECT } from '$lib/constants';
import { dayHref, defaultSlot, today } from '$lib/nutrition';
import { DATE_PARAM, SLOT_PARAM } from '$lib/paths';
import type { PageLoad } from './$types';

// un día pasado o futuro no sabe la hora: la comida del mediodía
const OTHER_DAY_SLOT: MealSlot = 'lunch';

export const load: PageLoad = async ({ url, parent }) => {
  const param = url.searchParams.get(DATE_PARAM) ?? '';
  const date = isLocalDate(param) ? param : today();
  const slot = MEAL_SLOTS.find((value) => value === url.searchParams.get(SLOT_PARAM)) ?? (date === today() ? defaultSlot() : OTHER_DAY_SLOT);
  const saved = (await parent()).readonly ? null : await ifConsented(api.savedMeals());
  if (!saved) redirect(HTTP_TEMPORARY_REDIRECT, dayHref(date));
  return { date, slot, savedMeals: saved.meals };
};
