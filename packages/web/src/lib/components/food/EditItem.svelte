<script lang="ts">
  // corregir una línea registrada, en una hoja sobre el día: su cantidad (con las raciones del alimento, si sigue
  // existiendo), la comida en la que va, quitarla y, si es de una receta que sigue existiendo, cambiarla por sus
  // alimentos. una alta a mano no tiene gramos: solo se mueve o se quita
  import { onMount, untrack } from 'svelte';
  import X from '@lucide/svelte/icons/x';
  import { GRAMS_PER_100, MAX_ITEM_KCAL, MEAL_SLOTS, NUTRITION_ERRORS, scaleNutrients, type FoodDetail, type MealItemView, type MealSlot } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api, apiErrorCode } from '$lib/api';
  import { kcal, SLOT_LABELS } from '$lib/nutrition';
  import FoodPanel from './FoodPanel.svelte';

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

  let dialog = $state<HTMLDialogElement>();
  let slot = $state(untrack(() => initial));
  let busy = $state(false);
  let error = $state<string | null>(null);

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

  onMount(() => dialog?.showModal());

  async function run(what: string, task: () => Promise<unknown>) {
    busy = true;
    error = null;
    try {
      await task();
      onChanged();
      dialog?.close();
    } catch (err) {
      if (apiErrorCode(err) === NUTRITION_ERRORS.tooMuchEnergy) error = m.food_too_much_energy({ max: MAX_ITEM_KCAL });
      else {
        console.error(`[food] ${what} fallido:`, err);
        error = m.error_generic();
      }
    } finally {
      busy = false;
    }
  }

  function save(grams: number | null) {
    const change = { ...(grams !== null && grams !== item.grams && { grams }), ...(slot !== initial && { slot }) };
    if (Object.keys(change).length) void run('cambio', () => api.updateItem(item.id, change));
    else dialog?.close();
  }
</script>

{#snippet meal()}
  <div class="chips" role="group" aria-label={m.food_add_to()}>
    {#each MEAL_SLOTS as value (value)}
      <button type="button" class="chip" aria-pressed={slot === value} onclick={() => (slot = value)}>{SLOT_LABELS[value]()}</button>
    {/each}
  </div>
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-label={m.item_edit({ name: item.name })} onclose={onClose} onclick={(event) => event.target === dialog && dialog?.close()}>
  <div class="sheet">
    <button type="button" class="button secondary icon close" aria-label={m.action_close()} onclick={() => dialog?.close()}><X size={20} aria-hidden="true" /></button>
    {#if logged}
      <FoodPanel food={logged} last={{ grams: item.grams!, basis: item.basis, servings: item.servings }} {busy} submitLabel={m.action_save()} onSubmit={save}>{@render meal()}</FoodPanel>
    {:else}
      <div>
        <h2>{item.name}</h2>
        <p class="muted">{kcal(item.nutrients.kcal)}</p>
      </div>
      {@render meal()}
      <button type="button" class="button" disabled={busy} onclick={() => save(null)}>{m.action_save()}</button>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if item.servings && food}<button type="button" class="link center" disabled={busy} onclick={() => run('división', () => api.splitItem(item.id))}>{m.recipe_split()}</button>{/if}
    <button type="button" class="link center remove" disabled={busy} onclick={() => run('borrado', () => api.removeItem(item.id))}>{m.action_remove()}</button>
  </div>
</dialog>

<style>
  dialog {
    width: min(100%, 520px);
    max-width: none;
    max-height: 92dvh;
    margin: auto auto 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    background: var(--surface);
    color: var(--text);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 60%);
  }
  .sheet {
    position: relative;
    display: grid;
    gap: var(--sp-4);
    padding: var(--sp-5) var(--sp-5) max(var(--sp-5), var(--safe-bottom));
  }
  .sheet :global(h2) {
    padding-inline-end: calc(var(--touch) + var(--sp-2));
  }
  .close {
    position: absolute;
    top: var(--sp-3);
    right: var(--sp-3);
    border-radius: 999px;
  }
  .center {
    justify-self: center;
  }
  .remove {
    color: var(--danger);
  }
  @media (min-width: 900px) {
    dialog {
      margin: auto;
      border-radius: var(--radius-lg);
    }
  }
</style>
