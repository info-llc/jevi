<script lang="ts">
  // recetas a un toque: el + registra una ración ese día, en el momento elegido o en el que toca a esta hora
  import type { DayLogResponse, MealSlot, Recipe } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api, apiErrorCode } from '$lib/api';
  import { defaultSlot, foodErrorText, kcal } from '$lib/nutrition';
  import FoodRow from './FoodRow.svelte';

  let { recipes, date, slot = null, onLogged, onOpen }: { recipes: Recipe[]; date: string; slot?: MealSlot | null; onLogged: (day: DayLogResponse) => void; onOpen?: (recipe: Recipe) => void } = $props();

  const SEPARATOR = ', ';

  let busy = $state(false);
  let error = $state<string | null>(null);

  async function add({ ref, servingG }: Recipe) {
    busy = true;
    error = null;
    try {
      onLogged(await api.logMeal({ localDate: date, slot: slot ?? defaultSlot(), items: [{ ref, grams: servingG, basis: 'portion' }] }));
    } catch (err) {
      error = foodErrorText(apiErrorCode(err));
      if (!error) {
        console.error('[food] receta fallida:', err);
        error = m.error_generic();
      }
    } finally {
      busy = false;
    }
  }
</script>

{#if recipes.length}
  <ul>
    {#each recipes as recipe (recipe.id)}
      <FoodRow
        name={recipe.name}
        detail="{kcal(recipe.perServing.kcal)} · {recipe.items.map((item) => item.name).join(SEPARATOR)}"
        {busy}
        onOpen={onOpen && (() => onOpen(recipe))}
        onAdd={() => add(recipe)}
      />
    {/each}
  </ul>
{:else}
  <p class="muted">{m.recipes_empty()}</p>
{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  ul {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
