<script lang="ts">
  // comidas guardadas: el + las registra ese día, en el momento elegido o en el suyo, con la foto de nutrientes de
  // cuando se guardaron. con onDeleted, también se borran
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { DayLogResponse, MealSlot, SavedMeal } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api } from '$lib/api';
  import { kcal } from '$lib/nutrition';
  import FoodRow from './FoodRow.svelte';

  let {
    meals,
    date,
    slot = null,
    onLogged,
    onDeleted,
  }: { meals: SavedMeal[]; date: string; slot?: MealSlot | null; onLogged: (day: DayLogResponse) => void; onDeleted?: (meal: SavedMeal) => void } = $props();

  const SEPARATOR = ', ';

  let busy = $state(false);
  let failed = $state(false);

  async function run(what: string, task: () => Promise<void>) {
    busy = true;
    failed = false;
    try {
      await task();
    } catch (err) {
      console.error(`[food] ${what} fallido:`, err);
      failed = true;
    } finally {
      busy = false;
    }
  }

  const add = (meal: SavedMeal) => run('comida guardada', async () => onLogged(await api.logSavedMeal(meal.id, { localDate: date, slot: slot ?? meal.slot })));

  function remove(meal: SavedMeal) {
    if (!confirm(m.saved_meal_delete_confirm({ name: meal.name }))) return;
    void run('borrado de comida guardada', async () => {
      await api.deleteSavedMeal(meal.id);
      onDeleted?.(meal);
    });
  }
</script>

{#if meals.length}
  <ul>
    {#each meals as meal (meal.id)}
      <FoodRow name={meal.name} detail="{kcal(meal.totals.kcal)} · {meal.items.map((item) => item.name).join(SEPARATOR)}" {busy} onAdd={() => add(meal)}>
        {#snippet action()}
          {#if onDeleted}
            <button type="button" class="button secondary icon" disabled={busy} aria-label={m.saved_meal_delete({ name: meal.name })} onclick={() => remove(meal)}><Trash2 size={18} aria-hidden="true" /></button>
          {/if}
        {/snippet}
      </FoodRow>
    {/each}
  </ul>
{:else}
  <p class="muted">{m.saved_meals_empty()}</p>
{/if}
{#if failed}<p class="error" role="alert">{m.error_generic()}</p>{/if}

<style>
  ul {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
