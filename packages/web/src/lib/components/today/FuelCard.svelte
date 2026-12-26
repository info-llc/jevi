<script lang="ts">
  // la energía y los macros de hoy contra los objetivos, registrar comida y, sin objetivos, el enlace para fijarlos
  import Plus from '@lucide/svelte/icons/plus';
  import type { DayLogResponse } from '@jevi/contracts';
  import FuelSummary from '$lib/components/FuelSummary.svelte';
  import { m } from '$lib/paraglide/messages';
  import { STATUS_LABELS } from '$lib/nutrition';
  import { addFoodHref, REVIEWS_PATH } from '$lib/paths';
  import type { FuelTargets } from '$lib/today';

  let { day, targets, readonly }: { day: DayLogResponse; targets: FuelTargets | null; readonly: boolean } = $props();
</script>

<section class="card">
  <div class="card-head">
    <h2>{m.today_energy_title()}</h2>
    <span class="badge" class:neutral={day.status !== 'complete'}>{STATUS_LABELS[day.status]()}</span>
  </div>

  <FuelSummary totals={day.totals} {targets} />
  {#if !readonly}
    <div class="actions">
      <a class="button" href={addFoodHref(day.date)}><Plus size={20} aria-hidden="true" />{m.today_log_food()}</a>
      {#if !targets}<a class="button secondary" href={REVIEWS_PATH}>{m.today_set_goal()}</a>{/if}
    </div>
  {/if}
</section>

<style>
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
  .actions .button {
    flex: 1 0 auto;
  }
</style>
