<script lang="ts">
  // los ejercicios que ya piden más peso, para quien no sigue rutinas de hevy (con ellas, la próxima sesión)
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import type { ExerciseAdvice } from '@jevi/contracts';
  import { prescription } from '$lib/advice';
  import { m } from '$lib/paraglide/messages';
  import { EXERCISES_PATH } from '$lib/paths';
  import AdviceRow from '$lib/components/training/AdviceRow.svelte';

  let { ready }: { ready: ExerciseAdvice[] } = $props();

  const SHOWN = 5;
  const hidden = $derived(Math.max(0, ready.length - SHOWN));
</script>

<section class="card">
  <div class="card-head">
    <h2>{m.today_next_title()}</h2>
    {#if hidden}<a href={EXERCISES_PATH}>{m.today_next_more({ count: hidden })}<ChevronRight size={18} aria-hidden="true" /></a>{/if}
  </div>
  {#if ready.length}
    <ul>
      {#each ready.slice(0, SHOWN) as advice (advice.templateId)}<AdviceRow templateId={advice.templateId} title={advice.title} {advice} next={prescription(advice)} />{/each}
    </ul>
  {:else}
    <p class="muted">{m.today_next_empty()}</p>
  {/if}
</section>

<style>
  ul {
    margin: 0;
    padding: 0;
  }
</style>
