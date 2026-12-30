<script lang="ts">
  // la comida del día en la que va
  import { MEAL_SLOTS, type MealSlot } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { SLOT_LABELS } from '$lib/nutrition';

  let { slot = $bindable() }: { slot: MealSlot } = $props();
</script>

<div class="chips" role="group" aria-label={m.food_add_to()}>
  {#each MEAL_SLOTS as value (value)}
    <button type="button" class="chip" aria-pressed={slot === value} onclick={() => (slot = value)}>{SLOT_LABELS[value]()}</button>
  {/each}
</div>
