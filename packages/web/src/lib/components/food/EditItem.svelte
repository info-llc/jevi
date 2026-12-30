<script lang="ts">
  // corregir una línea registrada, en una hoja sobre el día: su cantidad (con las raciones del alimento, si sigue
  // existiendo), la comida en la que va, quitarla y, si es de una receta que sigue existiendo, cambiarla por sus
  // alimentos. una alta a mano no tiene gramos: solo se mueve o se quita
  import { untrack } from 'svelte';
  import { GRAMS_PER_100, scaleNutrients, type FoodDetail, type MealItemView, type MealSlot } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api } from '$lib/api';
  import { kcal } from '$lib/nutrition';
  import FoodPanel from './FoodPanel.svelte';
  import Sheet from './Sheet.svelte';
  import SlotPicker from './SlotPicker.svelte';

  let {
    item,
    slot: initial,
    food,
    onClose,
    onChanged,
  }: {
    item: MealItemView;
    slot: MealSlot;
    // el de hoy, para sus raciones; null si ya no existe
    food: FoodDetail | null;
    onClose: () => void;
    onChanged: () => void;
  } = $props();

  let sheet = $state<Sheet>();
  let slot = $state(untrack(() => initial));
  let busy = $state(false);

  // la foto de la línea manda: del alimento de hoy solo salen sus raciones
  const logged = $derived(
    item.grams && {
      name: item.name,
      brand: item.brand,
      source: item.source,
      per100: scaleNutrients(item.nutrients, GRAMS_PER_100 / item.grams),
      portions: food?.portions ?? [],
      servingG: food?.servingG ?? null,
      servingsOnly: food?.servingsOnly,
      atwater: null,
    },
  );

  function save(grams: number | null) {
    const change = { ...(grams !== null && grams !== item.grams && { grams }), ...(slot !== initial && { slot }) };
    if (Object.keys(change).length) void sheet?.run('cambio', () => api.updateItem(item.id, change));
    else sheet?.close();
  }
</script>

<Sheet bind:this={sheet} bind:busy label={m.item_edit({ name: item.name })} {onClose} {onChanged}>
  {#if logged}
    <FoodPanel food={logged} last={{ grams: item.grams!, basis: item.basis, servings: item.servings }} {busy} submitLabel={m.action_save()} onSubmit={save}><SlotPicker bind:slot /></FoodPanel>
  {:else}
    <div>
      <h2>{item.name}</h2>
      <p class="muted">{kcal(item.nutrients.kcal)}</p>
    </div>
    <SlotPicker bind:slot />
    <button type="button" class="button" disabled={busy} onclick={() => save(null)}>{m.action_save()}</button>
  {/if}
  {#if item.servings && food}<button type="button" class="link center" disabled={busy} onclick={() => sheet?.run('división', () => api.splitItem(item.id))}>{m.recipe_split()}</button>{/if}
  <button type="button" class="link center remove" disabled={busy} onclick={() => sheet?.run('borrado', () => api.removeItem(item.id))}>{m.action_remove()}</button>
</Sheet>
