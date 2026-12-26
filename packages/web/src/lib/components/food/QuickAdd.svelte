<script lang="ts">
  // alta a mano de lo comido: un nombre y los totales de la línea, no por 100 g
  import { untrack } from 'svelte';
  import type { MealItemInput } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { draftToNutrients, emptyDraft } from '$lib/nutrition';
  import NutrientFields from './NutrientFields.svelte';

  let { name: initial, busy, onLog }: { name: string; busy: boolean; onLog: (item: MealItemInput) => void } = $props();

  let name = $state(untrack(() => initial));
  let draft = $state(emptyDraft());

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const nutrients = draftToNutrients(draft);
    if (nutrients && name.trim()) onLog({ name: name.trim(), nutrients });
  }
</script>

<form class="card" onsubmit={submit}>
  <h2>{m.manual_entry()}</h2>
  <p class="muted">{m.manual_hint()}</p>
  <label><span>{m.field_name()}</span><input type="text" required bind:value={name} /></label>
  <NutrientFields bind:draft />
  <button class="button" type="submit" disabled={busy}>{m.action_add()}</button>
</form>

<style>
  label {
    display: grid;
    gap: var(--sp-1);
  }
</style>
