<script lang="ts">
  // los cambios que el consejo de cada ejercicio propone para las rutinas de hevy, por rutina: lo que cambia y un botón
  import type { RoutineProposalView } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { routineChangeLines } from '$lib/routines';
  import ApplyChanges from './ApplyChanges.svelte';

  let { proposals, readonly }: { proposals: RoutineProposalView[]; readonly: boolean } = $props();

  // solo las rutinas con algo por aplicar, en el orden en que llegan
  const groups = $derived(
    [...new Set(proposals.filter((proposal) => proposal.status === 'proposed').map((proposal) => proposal.routineId))].map((id) => ({
      id,
      title: proposals.find((proposal) => proposal.routineId === id)?.routineTitle ?? id,
      open: proposals.filter((proposal) => proposal.routineId === id && proposal.status === 'proposed'),
    })),
  );
</script>

{#if groups.length}
  <section class="card">
    <h2>{m.routine_proposals_title()}</h2>
    {#each groups as group (group.id)}
      <article>
        <h3>{group.title}</h3>
        <ul>
          {#each group.open as proposal (proposal.id)}
            <li><strong>{proposal.exerciseTitle ?? proposal.exerciseId}</strong>{#each routineChangeLines(proposal.change, proposal.before) as line (line)}<span class="muted small">{line}</span>{/each}</li>
          {/each}
        </ul>
        {#if !readonly}<ApplyChanges proposals={group.open} />{/if}
      </article>
    {/each}
  </section>
{/if}

<style>
  article {
    display: grid;
    gap: var(--sp-3);
  }
  article + article {
    padding-top: var(--sp-4);
    border-top: 1px solid var(--rule);
  }
  h3 {
    font-size: 1.15rem;
    font-weight: 600;
  }
  ul {
    display: grid;
    gap: var(--sp-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
  }
</style>
