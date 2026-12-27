<script lang="ts">
  // un programa: por qué, cómo progresar, sus series por músculo y cada día con sus ejercicios (peso de inicio, series,
  // repeticiones y descanso); ya creado, en qué semana va y cada día enlaza su rutina de hevy
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import type { Snippet } from 'svelte';
  import type { Program, ProgramExercise, ProgramView } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { exerciseHref } from '$lib/paths';
  import { weightText } from '$lib/sets';
  import VolumeBars from '$lib/components/training/VolumeBars.svelte';

  let { view, program, children }: { view: ProgramView; program: Program; children: Snippet } = $props();

  const NO_WEIGHT_TYPE = 'reps_only';
  const load = (exercise: ProgramExercise) => weightText(exercise.weightKg, exercise.type) ?? (exercise.type === NO_WEIGHT_TYPE ? null : m.program_no_weight());
  const reps = ({ sets, repMin, repMax }: ProgramExercise) => m.advice_load_reps({ load: sets, reps: repMin === repMax ? String(repMin) : `${repMin}–${repMax}` });
</script>

<div class="dashboard">
  <div class="column">
    <section class="card">
      <div class="head">
        <h2 class="name num">{program.name}</h2>
        <span class="badge" class:neutral={view.week === null}>{view.week === null ? m.program_weeks({ weeks: program.weeks }) : m.program_week_of({ week: view.week, weeks: program.weeks })}</span>
      </div>
      <p>{program.rationale}</p>
      <div class="how">
        <h3>{m.program_progression()}</h3>
        <p>{program.progression}</p>
      </div>
      {@render children()}
    </section>
    <div class="volume"><VolumeBars volume={program.volume} /></div>
  </div>
  <div class="column">
    {#each program.days as day, i (i)}
      {@const routine = view.hevy?.routines[i]}
      <section class="card">
        <div class="card-head">
          <h2>{day.title}</h2>
          {#if routine}<a href={routine.url} target="_blank" rel="noopener noreferrer">Hevy<ExternalLink size={16} aria-hidden="true" /></a>{:else}<span class="muted small">{m.program_day_minutes({ minutes: day.minutes })}</span>{/if}
        </div>
        <ul>
          {#each day.exercises as exercise (exercise.templateId)}
            {@const weight = load(exercise)}
            <li>
              <span class="what">
                <a href={exerciseHref(exercise.templateId)}><strong>{exercise.title}</strong></a>
                {#if exercise.note}<span class="small">{exercise.note}</span>{/if}
                <span class="muted small">{m.program_rest({ seconds: exercise.restSeconds })}</span>
              </span>
              <span class="target">
                {#if weight}<span class={exercise.weightKg === null ? 'muted small' : 'num'}>{weight}</span>{/if}
                <span class={weight && exercise.weightKg !== null ? 'muted small' : 'num'}>{reps(exercise)}</span>
              </span>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
</div>

<style>
  /* en móvil, los días antes que las series por músculo */
  @media (max-width: 899px) {
    .column {
      display: contents;
    }
    .volume {
      order: 1;
    }
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-2) var(--sp-3);
  }
  .name {
    font-size: 1.9rem;
  }
  .how {
    display: grid;
    gap: var(--sp-1);
  }
  h3 {
    font-size: 1.15rem;
    font-weight: 600;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-3);
    padding-block: var(--sp-3);
  }
  li + li {
    border-top: 1px solid var(--rule);
  }
  li:first-child {
    padding-top: 0;
  }
  li:last-child {
    padding-bottom: 0;
  }
  .what,
  .target {
    display: grid;
  }
  .what {
    min-width: 0;
  }
  .what a {
    color: inherit;
    text-decoration: none;
  }
  .what a:hover {
    color: var(--accent);
  }
  .target {
    flex: none;
    justify-items: end;
    gap: 2px;
    white-space: nowrap;
  }
  .target .num {
    font-size: 1.35rem;
  }
</style>
