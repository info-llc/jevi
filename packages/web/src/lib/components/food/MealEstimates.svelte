<script lang="ts">
  // las estimaciones de ia de un día sin cerrar: la que espera a su ordenador (el día se recarga solo mientras), la
  // propuesta para revisar y registrar, y la que caducó. nada cuenta hasta registrarla. en solo lectura (el escaparate)
  // solo se ven
  import { invalidate } from '$app/navigation';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import type { AgentError, MealEstimateView } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api, apiErrorCode } from '$lib/api';
  import { AGENT_ERROR_TEXT, AGENT_POLL_MS } from '$lib/agent';
  import { SLOT_LABELS } from '$lib/nutrition';
  import { DAY_DEPENDENCY } from '$lib/paths';
  import ProposalCard from './ProposalCard.svelte';

  let { estimates, readonly }: { estimates: MealEstimateView[]; readonly: boolean } = $props();

  const SEPARATOR = ' · ';

  let busy = $state(false);
  let error = $state<string | null>(null);

  const waiting = $derived(estimates.some((estimate) => estimate.status === 'estimating'));
  $effect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void invalidate(DAY_DEPENDENCY), AGENT_POLL_MS);
    return () => clearInterval(timer);
  });

  async function run(what: string, task: () => Promise<unknown>) {
    busy = true;
    error = null;
    try {
      await task();
      await invalidate(DAY_DEPENDENCY);
    } catch (err) {
      console.error(`[estimate] ${what} fallido:`, err);
      error = AGENT_ERROR_TEXT[apiErrorCode(err) as AgentError]?.() ?? m.error_generic();
    } finally {
      busy = false;
    }
  }
</script>

{#each estimates as estimate (estimate.id)}
  <article class="card">
    <div class="card-head">
      <h2><Sparkles size={18} aria-hidden="true" />{SLOT_LABELS[estimate.slot]()}</h2>
      {#if !readonly}
        <button type="button" class="link" disabled={busy} onclick={() => run('descarte', () => api.discardMealEstimate(estimate.id))}>{m.estimate_discard()}</button>
      {/if}
    </div>
    {#if estimate.input === 'photo' || estimate.text}
      <p class="muted small">{#if estimate.input === 'photo'}{m.estimate_photo_label()}{/if}{#if estimate.text}{estimate.input === 'photo' ? SEPARATOR : ''}<q>{estimate.text}</q>{/if}</p>
    {/if}
    {#if estimate.status === 'estimating'}
      <p role="status">{m.estimate_waiting()}</p>
    {:else if estimate.status === 'expired'}
      <p class="notice">{estimate.proposal ? m.estimate_stale() : m.estimate_expired()}</p>
    {:else if estimate.proposal}
      <ProposalCard {estimate} proposal={estimate.proposal} {busy} {readonly} onConfirm={(body) => run('confirmación', () => api.confirmMealEstimate(estimate.id, body))} />
    {/if}
  </article>
{/each}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  h2 {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  h2 :global(svg) {
    color: var(--accent);
  }
</style>
