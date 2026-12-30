// el alta de comida en un día y una comida (?date= y ?slot=; por defecto hoy y la que toca a esta hora) con las recetas;
// con ?goal=, abierta para describir algo a la ia. en solo lectura o sin consentimiento de salud, al día: allí se pide
import { redirect } from '@sveltejs/kit';
import { isLocalDate, MEAL_SLOTS, type MealSlot } from '@jevi/contracts';
import { DESCRIBE_GOALS } from '$lib/agent';
import { api, ifConsented } from '$lib/api';
import { HTTP_TEMPORARY_REDIRECT } from '$lib/constants';
import { dayHref, defaultSlot, today } from '$lib/nutrition';
import { DATE_PARAM, GOAL_PARAM, SLOT_PARAM } from '$lib/paths';
import type { PageLoad } from './$types';

// un día pasado o futuro no sabe la hora: la comida del mediodía
const OTHER_DAY_SLOT: MealSlot = 'lunch';

export const load: PageLoad = async ({ url, parent }) => {
  const param = url.searchParams.get(DATE_PARAM) ?? '';
  const date = isLocalDate(param) ? param : today();
  const slot = MEAL_SLOTS.find((value) => value === url.searchParams.get(SLOT_PARAM)) ?? (date === today() ? defaultSlot() : OTHER_DAY_SLOT);
  const saved = (await parent()).readonly ? null : await ifConsented(api.recipes());
  if (!saved) redirect(HTTP_TEMPORARY_REDIRECT, dayHref(date));
  const goal = DESCRIBE_GOALS.find((value) => value === url.searchParams.get(GOAL_PARAM)) ?? null;
  return { date, slot, goal, recipes: saved.recipes };
};
