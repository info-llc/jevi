<script lang="ts">
  // /training/exercises: cada ejercicio hecho alguna vez, del último entrenado al más antiguo, con lo que
  // toca la próxima vez, su mejor 1rm estimado, la línea de sus últimas sesiones y cómo va
  import { getLocale } from '$lib/i18n';
  import { m } from '$lib/paraglide/messages';
  import { decimal, today } from '$lib/nutrition';
  import { exerciseHref } from '$lib/paths';
  import { nextLine, TREND_LABELS } from '$lib/advice';
  import { exerciseFilters, filterExercises, searchExercises, type ExerciseFilter } from '$lib/training';
  import HealthConsent from '$lib/components/HealthConsent.svelte';
  import Sparkline from '$lib/components/metrics/Sparkline.svelte';
  import Trend from '$lib/components/training/Trend.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const YEAR_CHARS = 4;
  const DAY = new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const MONTH = new Intl.DateTimeFormat(getLocale(), { month: 'short', year: 'numeric', timeZone: 'UTC' });
  // el día si es de este año; si no, el mes con su año
  const lastOf = (date: string) => (date.slice(0, YEAR_CHARS) === today().slice(0, YEAR_CHARS) ? DAY : MONTH).format(Date.parse(`${date}T00:00:00Z`));
  let search = $state('');
  let filter = $state<ExerciseFilter>('all');
  const FILTER_LABELS: Record<ExerciseFilter, () => string> = { all: m.exercises_all, raise: m.exercises_raise, ...TREND_LABELS };
  const matching = $derived(searchExercises(data.exercises ?? [], search));
  const filters = $derived(exerciseFilters(matching));
  // el elegido, o todos si la búsqueda lo deja sin ejercicios
  const active = $derived(filters.some((option) => option.filter === filter) ? filter : 'all');
  const found = $derived(filterExercises(matching, active));
</script>

<svelte:head><title>{m.training_tab_exercises()} · {m.app_name()}</title></svelte:head>

{#if !data.exercises}
  <p>{m.health_consent_needed()}</p>
  <HealthConsent readonly={data.readonly} />
{:else if data.exercises.length === 0}
  <p class="muted">{m.exercises_empty()}</p>
{:else}
  <div class="find">
    <input type="search" placeholder={m.exercises_search()} aria-label={m.exercises_search()} autocomplete="off" bind:value={search} />
    {#if filters.length > 1}
      <div class="chips" role="group" aria-label={m.exercises_filter()}>
        {#each filters as option (option.filter)}<button type="button" class="chip" aria-pressed={option.filter === active} onclick={() => (filter = option.filter)}>{FILTER_LABELS[option.filter]()} <span class="count">{option.count}</span></button>{/each}
      </div>
    {/if}
  </div>
  {#if found.length}
    <ul class="card">
      {#each found as exercise (exercise.templateId)}
        <li>
          <a href={exerciseHref(exercise.templateId)}>
            <span class="what">
              <strong>{exercise.title}</strong>
              <span class="muted small">{exercise.advice ? m.exercises_next({ next: nextLine(exercise.advice) }) : `${m.exercise_sessions({ count: exercise.sessions })} · ${lastOf(exercise.lastDate)}`}</span>
            </span>
            <span class="line"><Sparkline values={exercise.recentE1rmKg} label={exercise.title} /></span>
            <span class="best">
              {#if exercise.bestE1rmKg !== null}<span class="num">{m.weight_value({ kg: decimal(exercise.bestE1rmKg) })}</span>{/if}
              {#if exercise.advice?.trend}<Trend trend={exercise.advice.trend} changePct={exercise.advice.changePct} />{/if}
            </span>
          </a>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">{m.exercises_none()}</p>
  {/if}
{/if}

<style>
  .find {
    display: grid;
    align-items: center;
    gap: var(--sp-4);
  }
  /* cada fila ya trae su aire arriba y abajo */
  ul {
    gap: 0;
    margin: 0;
    padding-block: calc(var(--sp-5) - var(--sp-3));
    list-style: none;
  }
  li + li {
    border-top: 1px solid var(--rule);
  }
  a {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 72px 5rem;
    align-items: center;
    gap: var(--sp-3);
    padding-block: var(--sp-3);
    color: inherit;
    text-decoration: none;
  }
  a:hover strong {
    color: var(--accent);
  }
  .what {
    display: grid;
  }
  .line :global(svg) {
    display: block;
    width: 100%;
    height: auto;
  }
  .best {
    display: grid;
    justify-items: end;
  }
  .num {
    font-size: 1.35rem;
    white-space: nowrap;
  }
  .count {
    opacity: 0.7;
  }
  @media (min-width: 900px) {
    .find {
      grid-template-columns: 1fr 1fr;
    }
  }
  /* dos columnas que caen donde las de la semana: el hueco entre ellas es el de dos tarjetas y sus márgenes */
  @media (min-width: 1100px) {
    ul {
      grid-template-columns: 1fr 1fr;
      column-gap: calc(var(--sp-4) + 2 * var(--sp-5));
    }
    li:nth-child(2) {
      border-top: 0;
    }
  }
</style>
