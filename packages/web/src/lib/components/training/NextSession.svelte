<script lang="ts">
  // la próxima sesión: la rutina que toca o la que elige el titular (su título es el selector) y, en cada ejercicio, el
  // peso y las repeticiones recomendadas
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import type { NextSession, RoutineOption, RoutineProposalView } from '@jevi/contracts';
  import { invalidate } from '$app/navigation';
  import { nextPrescription } from '$lib/advice';
  import { getLocale } from '$lib/i18n';
  import { METRICS_DEPENDENCY, metricsApi } from '$lib/metrics';
  import { m } from '$lib/paraglide/messages';
  import AdviceRow from './AdviceRow.svelte';
  import ApplyChanges from './ApplyChanges.svelte';

  // next null: no toca ninguna, pero puede elegirla. proposals: los cambios de esa rutina que se pueden escribir en hevy
  let { next, routines = [], proposals = [], readonly = true }: { next: NextSession | null; routines?: RoutineOption[]; proposals?: RoutineProposalView[]; readonly?: boolean } = $props();

  const DATE = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const AUTO = '';
  const title = $derived(next?.title ?? m.next_choose());
  const last = $derived(next?.lastDate ? m.next_last({ date: DATE.format(Date.parse(`${next.lastDate}T00:00:00Z`)) }) : null);
  const detail = $derived(next?.cycle ? (last ? `${next.cycle} · ${last}` : m.next_program({ program: next.cycle })) : last);
  let select = $state<HTMLSelectElement>();
  let saving = $state(false);
  let error = $state<string | null>(null);

  async function pick(routineId: string) {
    saving = true;
    error = null;
    try {
      await metricsApi.pickNext(routineId === AUTO ? null : routineId);
      await invalidate(METRICS_DEPENDENCY);
    } catch (err) {
      console.error('[training] la próxima sesión no se pudo elegir:', err);
      error = m.error_generic();
    } finally {
      saving = false;
      // si falló, o la automática es la misma, el selector vuelve a la que se ve
      if (select) select.value = next?.routineId ?? AUTO;
    }
  }
</script>

<section class="card">
  <div class="card-head">
    <h2>{m.next_title()}</h2>
    {#if next}<a href={next.url} target="_blank" rel="noopener noreferrer">Hevy<ExternalLink size={16} aria-hidden="true" /></a>{/if}
  </div>
  <div class="routine">
    {#if readonly}
      <strong class="num">{title}</strong>
    {:else}
      <span class="pick" class:saving>
        <strong class="num" aria-hidden="true">{title}</strong><ChevronDown size={20} aria-hidden="true" />
        <select bind:this={select} aria-label={m.next_title()} disabled={saving} value={next?.routineId ?? AUTO} onchange={(event) => pick(event.currentTarget.value)}>
          {#if !next}<option value={AUTO} disabled>{m.next_choose()}</option>{:else if next.picked}<option value={AUTO}>{m.next_auto()}</option>{/if}
          {#each routines as routine (routine.id)}<option value={routine.id}>{routine.title}</option>{/each}
        </select>
      </span>
    {/if}
    {#if detail}<span class="muted small">{detail}</span>{/if}
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if next}
    <ul>
      {#each next.exercises as exercise (exercise.templateId)}
        <AdviceRow templateId={exercise.templateId} title={exercise.title} advice={exercise.advice} next={nextPrescription(exercise)} />
      {/each}
    </ul>
  {/if}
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
  .pick {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: var(--sp-2);
    min-width: 0;
    border-radius: var(--radius);
  }
  .pick :global(svg) {
    flex: none;
    color: var(--muted);
  }
  .pick:has(select:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .saving {
    opacity: 0.6;
  }
  /* el selector nativo, invisible sobre el título: así un nombre largo parte en líneas */
  select {
    position: absolute;
    inset: 0;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }
  ul {
    margin: 0;
    padding: 0;
  }
</style>
