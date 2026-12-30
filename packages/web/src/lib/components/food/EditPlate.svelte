<script lang="ts">
  // corregir un plato registrado, en una hoja sobre el día: los gramos de cada ingrediente, quitar alguno, la comida en la
  // que va o quitarlo entero. un ingrediente sin gramos, o una receta por raciones, se queda como está o se quita
  import { untrack } from 'svelte';
  import X from '@lucide/svelte/icons/x';
  import type { DayMeal, MealItemView } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api } from '$lib/api';
  import { integer, kcal, parseAmount, servingsText } from '$lib/nutrition';
  import Sheet from './Sheet.svelte';
  import SlotPicker from './SlotPicker.svelte';

  let { plate, onClose, onChanged }: { plate: DayMeal; onClose: () => void; onChanged: () => void } = $props();

  interface Line {
    item: MealItemView;
    amount: string;
  }

  // lo que se enseña redondeado solo cuenta si se cambia
  const shown = ({ grams }: MealItemView): string => (grams === null ? '' : String(Math.round(grams * 10) / 10));
  const weighed = ({ grams, servings }: MealItemView): boolean => grams !== null && !servings;

  let sheet = $state<Sheet>();
  let busy = $state(false);
  let slot = $state(untrack(() => plate.slot));
  let lines = $state<Line[]>(untrack(() => plate.items.map((item) => ({ item, amount: shown(item) }))));

  const changed = ({ item, amount }: Line): boolean => weighed(item) && amount !== shown(item);
  const gramsOf = (line: Line): number | null => (changed(line) ? parseAmount(line.amount) : line.item.grams);
  const valid = (line: Line): boolean => !changed(line) || (gramsOf(line) ?? 0) > 0;
  const lineKcal = (line: Line): number => (changed(line) ? (line.item.nutrients.kcal * (gramsOf(line) ?? 0)) / line.item.grams! : line.item.nutrients.kcal);

  function save() {
    const items = lines.map((line) => ({ id: line.item.id, ...(changed(line) && { grams: gramsOf(line)! }) }));
    if (slot === plate.slot && lines.length === plate.items.length && !lines.some(changed)) sheet?.close();
    else void sheet?.run('cambio del plato', () => api.updatePlate(plate.id, { slot, items }));
  }
</script>

<Sheet bind:this={sheet} bind:busy label={m.item_edit({ name: plate.name ?? '' })} {onClose} {onChanged}>
  <div>
    <h2>{plate.name}</h2>
    <p class="muted">{kcal(lines.reduce((sum, line) => sum + lineKcal(line), 0))}</p>
  </div>
  <ul>
    {#each lines as line, index (line.item.id)}
      <li>
        <span class="name">{line.item.name}{#if line.item.brand}<span class="muted">{` · ${line.item.brand}`}</span>{/if}</span>
        {#if weighed(line.item)}
          <span class="grams"><input type="text" inputmode="decimal" autocomplete="off" aria-label={`${line.item.name}, ${m.food_amount()}`} aria-invalid={!valid(line)} bind:value={line.amount} /><span class="muted" aria-hidden="true">g</span></span>
        {:else if line.item.servings}
          <span class="muted small">{servingsText(line.item.servings)}</span>
        {/if}
        <span class="num">{integer(lineKcal(line))}</span>
        <button type="button" class="button secondary icon" disabled={busy || lines.length === 1} aria-label={m.item_remove({ name: line.item.name })} onclick={() => lines.splice(index, 1)}><X size={18} aria-hidden="true" /></button>
      </li>
    {/each}
  </ul>
  <SlotPicker bind:slot />
  <button type="button" class="button" disabled={busy || !lines.every(valid)} onclick={save}>{m.action_save()}</button>
  <button type="button" class="link center remove" disabled={busy} onclick={() => sheet?.run('borrado del plato', () => api.removeMeal(plate.id))}>{m.action_remove()}</button>
</Sheet>

<style>
  ul {
    display: grid;
    gap: var(--sp-2);
    max-height: 50dvh;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }
  li,
  .grams {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .grams {
    flex: 0 0 6rem;
  }
  .grams [aria-invalid='true'] {
    border-color: var(--danger);
  }
  .num {
    min-width: 2.5em;
    font-size: 1.25rem;
    text-align: end;
  }
</style>
