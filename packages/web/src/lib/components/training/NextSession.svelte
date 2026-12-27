<script lang="ts">
  // la próxima sesión: la rutina que toca y, en cada ejercicio, el peso y las repeticiones recomendadas
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import type { NextSession, RoutineProposalView } from '@jevi/contracts';
  import { nextPrescription } from '$lib/advice';
  import { getLocale } from '$lib/i18n';
  import { m } from '$lib/paraglide/messages';
  import AdviceRow from './AdviceRow.svelte';
  import ApplyChanges from './ApplyChanges.svelte';

  // proposals: los cambios de esa rutina que se pueden escribir en hevy
  let { next, proposals = [], readonly = true }: { next: NextSession; proposals?: RoutineProposalView[]; readonly?: boolean } = $props();

  const DATE = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
</script>

<section class="card">
  <div class="card-head">
    <h2>{m.next_title()}</h2>
    <a href={next.url} target="_blank" rel="noopener noreferrer">Hevy<ExternalLink size={16} aria-hidden="true" /></a>
  </div>
  <p class="routine"><strong class="num">{next.title}</strong><span class="muted small">{next.lastDate ? m.next_last({ date: DATE.format(Date.parse(`${next.lastDate}T00:00:00Z`)) }) : m.next_program({ program: next.program ?? '' })}</span></p>
  <ul>
    {#each next.exercises as exercise (exercise.templateId)}
      <AdviceRow templateId={exercise.templateId} title={exercise.title} advice={exercise.advice} next={nextPrescription(exercise)} />
    {/each}
  </ul>
  {#if !readonly && proposals.length}<ApplyChanges {proposals} />{/if}
</section>

<style>
  .routine {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--sp-1) var(--sp-3);
  }
  .routine .num {
    font-size: 1.9rem;
  }
  ul {
    margin: 0;
    padding: 0;
  }
</style>
