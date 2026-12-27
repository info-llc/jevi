// un ejercicio por su id de la query, con toda su historia y lo que dijeron de él las últimas revisiones
import { error } from '@sveltejs/kit';
import { api, orNotFound } from '$lib/api';
import { HTTP_NOT_FOUND } from '$lib/constants';
import { metricsApi } from '$lib/metrics';
import { ID_PARAM } from '$lib/paths';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ url }) => {
  const id = url.searchParams.get(ID_PARAM);
  if (!id) error(HTTP_NOT_FOUND);
  const [exercise, { notes }] = await orNotFound(Promise.all([metricsApi.exercise(id), api.liftNotes(id)]));
  return { exercise, notes };
};
