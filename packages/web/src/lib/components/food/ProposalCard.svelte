<script lang="ts">
  // la propuesta del agente para revisar: los platos con sus ingredientes, gramos editables por línea (la energía se recalcula), quitar líneas, los
  // alimentos nuevos con su nutrición y de dónde sale, avisos, la pregunta del agente y la etiqueta de ia. al guardar,
  // además, el nombre y las raciones. confirmar manda lo que queda; en solo lectura se ve sin tocarla
  import { untrack } from 'svelte';
  import {
    atwaterCheck,
    ESTIMATED_ORIGIN,
    GRAMS_PER_100,
    MEAL_LIBRARY_LIMITS,
    newFoodIndex,
    platesOf,
    type MealEstimateConfirm,
    type MealEstimateView,
    type MealProposal,
    type MealProposalItem,
  } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { aiLabel, BASIS_LABELS, GOAL_TEXT, ORIGIN_LABELS, WARNING_LABELS } from '$lib/agent';
  import { decimal, grams as gramsLabel, kcal, parseAmount } from '$lib/nutrition';
  import FoodFields, { draftFood, foodDraft } from './FoodFields.svelte';

  let {
    estimate,
    proposal,
    busy,
    readonly = false,
    onConfirm,
  }: { estimate: MealEstimateView; proposal: MealProposal; busy: boolean; readonly?: boolean; onConfirm: (body: MealEstimateConfirm) => void } = $props();

  const ITEM_SEPARATOR = ': ';
  const SEPARATOR = ' · ';

  const goal = $derived(estimate.goal);
  let lines = $state(untrack(() => proposal.items.map((item) => ({ grams: String(item.grams.est), keep: true }))));
  let foods = $state(untrack(() => proposal.foods.map((food) => ({ keep: true, draft: foodDraft(food) }))));
  let name = $state(untrack(() => proposal.name ?? ''));
  let servings = $state(untrack(() => String(proposal.servings ?? '')));
  let cooked = $state(untrack(() => String(proposal.cookedWeightG ?? '')));

  const reviewed = $derived(foods.map(({ draft }, index) => draftFood(draft, proposal.foods[index]!.per100)));
  const newFood = (item: MealProposalItem): number | null => newFoodIndex(item.ref);
  const plates = $derived(platesOf(proposal.items.map(({ plate }, index) => ({ plate, index }))));
  const itemName = (item: MealProposalItem): string => foods[newFood(item) ?? -1]?.draft.name || item.name;

  const lineKcal = (index: number): number => {
    const item = proposal.items[index]!;
    const at = newFood(item);
    const per100 = at === null ? (item.nutrients.kcal * GRAMS_PER_100) / item.grams.est : (reviewed[at]?.per100.kcal ?? 0);
    return (per100 * (parseAmount(lines[index]!.grams) ?? 0)) / GRAMS_PER_100;
  };
  const kept = $derived(
    lines.flatMap((line, index) => {
      const value = parseAmount(line.grams);
      return line.keep && value && value > 0 ? [{ index, grams: value }] : [];
    }),
  );
  const total = $derived(kept.reduce((sum, line) => sum + lineKcal(line.index), 0));

  // los alimentos que se crean: los de las líneas que quedan o, al guardar alimentos, los elegidos
  const creating = $derived(
    goal === 'food'
      ? foods.flatMap((food, index) => (food.keep ? [index] : []))
      : [...new Set(kept.map((line) => newFood(proposal.items[line.index]!)))].filter((index) => index !== null),
  );
  const servingsValue = $derived(parseAmount(servings));
  const ready = $derived(
    (goal === 'food' ? creating.length > 0 : kept.length > 0) &&
      creating.every((index) => reviewed[index]) &&
      (goal !== 'recipe' || (!!name.trim() && servingsValue !== null && servingsValue >= MEAL_LIBRARY_LIMITS.minServings)),
  );
  // una etiqueta cuya energía no cuadra con sus macros (una estimada ya viene comprobada)
  const mismatched = $derived(proposal.foods.filter((food) => food.origin !== ESTIMATED_ORIGIN && atwaterCheck(food.per100).warn));

  function confirm(event: SubmitEvent) {
    event.preventDefault();
    if (!ready) return;
    onConfirm({
      items: kept,
      foods: creating.map((index) => ({ index, ...reviewed[index]! })),
      ...(goal === 'recipe' && { name: name.trim(), servings: servingsValue!, cookedWeightG: parseAmount(cooked) || null }),
    });
  }
</script>

{#snippet line(i: number)}
  {@const item = proposal.items[i]!}
  {@const at = newFood(item)}
  <li>
    <div class="row">
      <label class="check">
        <input type="checkbox" bind:checked={lines[i]!.keep} />
        <span>
          {itemName(item)}{#if item.brand}<span class="muted"> · {item.brand}</span>{/if}
          {#if at !== null}<span class="badge neutral">{ORIGIN_LABELS[proposal.foods[at]!.origin]()}</span>{/if}
          {#if item.implicit}<span class="badge neutral">{m.estimate_implicit()}</span>{/if}
        </span>
      </label>
      <span class="num">{kcal(lineKcal(i))}</span>
    </div>
    <div class="row">
      <input class="grams" type="text" inputmode="decimal" aria-label={m.food_amount()} bind:value={lines[i]!.grams} disabled={!lines[i]!.keep} />
      <span class="muted small">{['g', BASIS_LABELS[item.basis](), ...(item.grams.low < item.grams.high ? [`${decimal(item.grams.low)}–${gramsLabel(item.grams.high)}`] : [])].join(SEPARATOR)}</span>
    </div>
    {#if at !== null}
      <details>
        <summary class="small">{m.estimate_food_details()}</summary>
        <div class="fields"><FoodFields bind:draft={foods[at]!.draft} /></div>
      </details>
    {/if}
  </li>
{/snippet}

<!-- lo valida ready: un campo obligatorio en unos datos plegados frenaría el envío sin decirlo -->
<form novalidate onsubmit={confirm}>
  <fieldset disabled={readonly}>
    {#if goal === 'recipe'}
      <label class="field"><span>{m.field_name()}</span><input type="text" required maxlength={MEAL_LIBRARY_LIMITS.nameChars} bind:value={name} /></label>
      <div class="row">
        <label class="field"><span>{m.recipe_servings()}</span><input type="text" inputmode="decimal" required bind:value={servings} /></label>
        <label class="field"><span>{m.recipe_cooked_weight()}</span><input type="text" inputmode="decimal" bind:value={cooked} /></label>
      </div>
    {/if}

    {#if goal === 'food'}
      <ul class="items">
        {#each proposal.foods as food, i (i)}
          <li>
            <div class="row">
              {#if proposal.foods.length > 1}<label class="check"><input type="checkbox" bind:checked={foods[i]!.keep} /> <strong>{foods[i]!.draft.name || food.name}</strong></label>{/if}
              <span class="badge neutral">{ORIGIN_LABELS[food.origin]()}</span>
            </div>
            <FoodFields bind:draft={foods[i]!.draft} />
          </li>
        {/each}
      </ul>
    {:else}
      <ul class="items">
        {#each plates as plate (plate.items[0]!.index)}
          {#if plate.name}
            <li>
              <div class="row plate"><h3>{plate.name}</h3><span class="num">{kcal(plate.items.reduce((sum, { index }) => sum + (lines[index]!.keep ? lineKcal(index) : 0), 0))}</span></div>
              <ul class="items ingredients">{#each plate.items as { index } (index)}{@render line(index)}{/each}</ul>
            </li>
          {:else}
            {#each plate.items as { index } (index)}{@render line(index)}{/each}
          {/if}
        {/each}
      </ul>
    {/if}
  </fieldset>

  {#each proposal.warnings as warning, w (w)}
    <p class="notice small">{warning.item === null ? '' : `${proposal.items[warning.item]?.name}${ITEM_SEPARATOR}`}{WARNING_LABELS[warning.code]()}</p>
  {/each}
  {#each mismatched as food, f (f)}
    <p class="notice small">{`${food.name}${ITEM_SEPARATOR}`}{m.estimate_warning_atwater()}</p>
  {/each}
  {#if proposal.question}<p>{m.estimate_question({ question: proposal.question })}</p>{/if}
  {#if goal === 'recipe'}
    <p><strong>{m.estimate_per_serving({ kcal: kcal(servingsValue ? total / servingsValue : 0) })}</strong></p>
  {:else if goal !== 'food'}
    <p><strong>{m.estimate_total({ kcal: kcal(total) })}</strong></p>
  {/if}
  {#if estimate.ai}<p class="muted small">{aiLabel(estimate.ai)}</p>{/if}
  {#if !readonly}<button class="button" type="submit" disabled={busy || !ready}>{GOAL_TEXT[goal].confirm()}</button>{/if}
</form>

<style>
  form,
  fieldset,
  .fields {
    display: grid;
    gap: var(--sp-3);
  }
  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .field {
    display: grid;
    flex: 1;
    gap: var(--sp-1);
  }
  .items {
    display: grid;
    gap: var(--sp-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .items li {
    display: grid;
    gap: var(--sp-2);
    min-width: 0;
  }
  .items li + li {
    padding-top: var(--sp-3);
    border-top: 1px solid var(--rule);
  }
  .plate h3 {
    flex: 1;
    min-width: 0;
    margin: 0;
  }
  .ingredients {
    padding-inline-start: var(--sp-4);
  }
  .row,
  .check {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
  }
  .row:has(> .field) {
    align-items: end;
  }
  .check {
    flex: 1;
    min-width: 0;
  }
  .row > .num {
    font-size: 1.25rem;
    white-space: nowrap;
  }
  .grams {
    flex: 0 0 5.5em;
    width: auto;
  }
  summary {
    min-height: var(--touch);
    align-content: center;
    color: var(--accent);
    cursor: pointer;
  }
</style>
