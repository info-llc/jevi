<script lang="ts">
  // un alimento propio, por 100 g como en la etiqueta: desde cero, con el nombre buscado o con el código que off no tiene
  import { untrack } from 'svelte';
  import type { UserFoodInput } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { draftToNutrients, emptyDraft, parseAmount } from '$lib/nutrition';
  import NutrientFields from './NutrientFields.svelte';

  export interface FoodSeed {
    name: string;
    brand: string;
    ean: string;
  }

  let { seed, busy, onCreate }: { seed: FoodSeed; busy: boolean; onCreate: (food: UserFoodInput) => void } = $props();

  let fields = $state(untrack(() => ({ ...seed, serving: '' })));
  let draft = $state(emptyDraft());

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const per100 = draftToNutrients(draft);
    if (!per100 || !fields.name.trim()) return;
    onCreate({ name: fields.name.trim(), brand: fields.brand.trim() || null, ean: fields.ean.trim() || null, servingG: parseAmount(fields.serving), per100 });
  }
</script>

<form class="card" onsubmit={submit}>
  <h2>{m.userfood_new()}</h2>
  <label><span>{m.field_name()}</span><input type="text" required bind:value={fields.name} /></label>
  <label><span>{m.userfood_brand()}</span><input type="text" bind:value={fields.brand} /></label>
  <label><span>{m.barcode_typed()}</span><input type="text" inputmode="numeric" bind:value={fields.ean} /></label>
  <label><span>{m.userfood_serving()}</span><input type="text" inputmode="decimal" bind:value={fields.serving} /></label>
  <p class="muted">{m.userfood_per100()}</p>
  <NutrientFields bind:draft />
  <button class="button" type="submit" disabled={busy}>{m.action_save()}</button>
</form>

<style>
  label {
    display: grid;
    gap: var(--sp-1);
  }
</style>
