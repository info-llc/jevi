<script lang="ts">
  // un alimento propio, por 100 g como en la etiqueta: desde cero, con el nombre buscado o con el código que off no tiene
  import { untrack } from 'svelte';
  import type { UserFoodInput } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { draftToNutrients, emptyDraft } from '$lib/nutrition';
  import FoodFields, { draftFood, type FoodDraft } from './FoodFields.svelte';

  export type FoodSeed = Pick<FoodDraft, 'name' | 'brand' | 'ean'>;

  let { seed, busy, onCreate }: { seed: FoodSeed; busy: boolean; onCreate: (food: UserFoodInput) => void } = $props();

  let draft = $state<FoodDraft>(untrack(() => ({ ...seed, serving: '', nutrients: emptyDraft() })));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const typed = draftToNutrients(draft.nutrients);
    const food = typed && draftFood(draft, typed);
    if (food) onCreate(food);
  }
</script>

<form class="card" onsubmit={submit}>
  <h2>{m.userfood_new()}</h2>
  <FoodFields bind:draft />
  <button class="button" type="submit" disabled={busy}>{m.action_save()}</button>
</form>
