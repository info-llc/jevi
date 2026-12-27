<script lang="ts">
  // el botón que escribe en hevy, de una vez, los cambios propuestos para una rutina; al acabar dice cómo quedó
  import { invalidate } from '$app/navigation';
  import type { RoutineProposalView } from '@jevi/contracts';
  import { api, apiErrorCode } from '$lib/api';
  import { m } from '$lib/paraglide/messages';
  import { METRICS_DEPENDENCY } from '$lib/metrics';
  import { ROUTINE_ERROR_TEXT, writingRoutines } from '$lib/routines';

  // todas de la misma rutina
  let { proposals }: { proposals: RoutineProposalView[] } = $props();

  const open = $derived(proposals.filter((proposal) => proposal.status === 'proposed'));
  const routineId = $derived(proposals[0]?.routineId ?? '');
  const applied = $derived(!open.length && proposals.some((proposal) => proposal.status === 'applied'));
  let error = $state<string | null>(null);

  async function apply() {
    const writing = routineId;
    error = null;
    writingRoutines.add(writing);
    try {
      const result = await api.applyRoutineProposals(open.map(({ id, updatedAt }) => ({ id, updatedAt })));
      if (result.proposals.some((proposal) => proposal.status !== 'applied')) error = m.routine_status_failed();
    } catch (err) {
      console.error('[routines] aplicación fallida:', err);
      error = ROUTINE_ERROR_TEXT[apiErrorCode(err) ?? '']?.() ?? m.error_generic();
    } finally {
      await invalidate(METRICS_DEPENDENCY);
      writingRoutines.delete(writing);
    }
  }
</script>

{#if open.length}
  <button type="button" class="button" disabled={writingRoutines.has(routineId)} onclick={apply}>{m.routine_changes_apply()}</button>
{:else if applied}
  <span class="badge">{m.routine_changes_done()}</span>
{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  .badge {
    justify-self: start;
  }
</style>
