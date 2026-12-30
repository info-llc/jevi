<script lang="ts">
  // la cantidad de un alimento, para registrarlo o corregirlo: gramos o raciones (las de la fuente y la del envase o la
  // receta) con sus pasos, lo que suma, el aviso atwater-ue si la energía declarada no cuadra con los macros y la
  // atribución de off
  import { untrack, type Snippet } from 'svelte';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import { GRAMS_PER_100, scaleNutrients, type FoodDetail, type FoodPortion, type ItemSource, type LoggedAmount } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { gramsOf, openingMeasure, stepped } from '$lib/food-log';
  import { decimal, grams as gramsLabel, integer, parseAmount, sourceText } from '$lib/nutrition';

  let {
    food,
    last,
    busy,
    submitLabel,
    onSubmit,
    children,
  }: {
    // sin aviso atwater-ue al corregir lo ya registrado
    food: Omit<FoodDetail, 'ref' | 'ean' | 'source' | 'atwater'> & { source: ItemSource; atwater: FoodDetail['atwater'] | null };
    // la cantidad con la que se abre
    last: LoggedAmount | null;
    busy: boolean;
    submitLabel: string;
    onSubmit: (grams: number, basis: 'grams' | 'portion') => void;
    children?: Snippet;
  } = $props();

  const SEPARATOR = ' · ';
  const MACROS = [
    { key: 'protein', label: m.macro_protein },
    { key: 'carbs', label: m.macro_carbs },
    { key: 'fat', label: m.macro_fat },
  ] as const;

  const serving = $derived(food.servingG ? { label: m.food_serving(), grams: food.servingG } : null);
  const portions = $derived([...(serving ? [serving] : []), ...food.portions]);
  // la ficha se monta de nuevo con cada alimento
  const opening = untrack(() => openingMeasure(last, portions, serving, food.servingsOnly));
  let portion = $state.raw(opening.portion);
  let quantity = $state(String(opening.quantity));

  const amount = $derived(parseAmount(quantity));
  const grams = $derived(amount && amount > 0 ? gramsOf(amount, portion) : null);
  const total = $derived(scaleNutrients(food.per100, (grams ?? 0) / GRAMS_PER_100));

  // la ración recupera cuántas eran si lo registrado sale justo; si no, una
  function pick(next: FoodPortion | null) {
    const measure = next && last && openingMeasure({ ...last, basis: 'portion' }, [next], null);
    quantity = next ? String(measure?.portion ? measure.quantity : 1) : String(Math.round(grams ?? GRAMS_PER_100));
    portion = next;
  }

  const step = (direction: 1 | -1) => (quantity = String(stepped(amount ?? 0, portion, direction)));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (grams) onSubmit(grams, portion ? 'portion' : 'grams');
  }
</script>

<form onsubmit={submit}>
  <header>
    <h2>{food.name}</h2>
    <p class="muted small">{[food.brand, sourceText(food)].filter(Boolean).join(SEPARATOR)}</p>
  </header>

  <div class="total">
    <p><strong class="num big">{integer(total.kcal)}</strong> <span class="muted">kcal</span></p>
    <dl>
      {#each MACROS as macro (macro.key)}
        <div class={macro.key}>
          <dt class="muted small">{macro.label()}</dt>
          <dd class="num">{gramsLabel(total[macro.key])}</dd>
        </div>
      {/each}
    </dl>
  </div>

  <div class="quantity">
    <div class="stepper">
      <button type="button" class="button secondary icon" aria-label={m.food_less()} onclick={() => step(-1)}><Minus size={20} aria-hidden="true" /></button>
      <input class="num" type="text" inputmode="decimal" autocomplete="off" required aria-label={portion ? m.food_portions_count() : m.food_amount()} bind:value={quantity} />
      <button type="button" class="button secondary icon" aria-label={m.food_more()} onclick={() => step(1)}><Plus size={20} aria-hidden="true" /></button>
    </div>
    <p class="muted small" aria-live="polite">{portion ? `× ${portion.label}${food.servingsOnly ? '' : ` = ${gramsLabel(grams ?? 0)}`}` : m.food_grams()}</p>
  </div>

  {#if portions.length && !food.servingsOnly}
    <div class="chips">
      <button type="button" class="chip" aria-pressed={!portion} onclick={() => pick(null)}>{m.food_grams()}</button>
      {#each portions as option (option.label)}
        <button type="button" class="chip" aria-pressed={portion?.label === option.label} onclick={() => pick(option)}>{option.label}{SEPARATOR}{gramsLabel(option.grams)}</button>
      {/each}
    </div>
  {/if}

  {@render children?.()}

  <button class="button" type="submit" disabled={busy || !grams}>{submitLabel}</button>

  {#if food.atwater?.warn}
    <p class="notice small" role="status">{m.food_atwater_warning({ declared: decimal(food.per100.kcal), expected: decimal(food.atwater.expectedKcal) })}</p>
  {/if}
  {#if food.source === 'off'}<p class="muted small">{m.off_attribution()}</p>{/if}
</form>

<style>
  form {
    display: grid;
    gap: var(--sp-4);
  }
  .total {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--sp-3) var(--sp-5);
  }
  dl {
    display: flex;
    gap: var(--sp-4);
  }
  dt::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-inline-end: var(--sp-1);
    border-radius: 50%;
    background: var(--hue);
  }
  dd {
    font-size: 1.25rem;
  }
  .protein {
    --hue: var(--protein);
  }
  .carbs {
    --hue: var(--carbs);
  }
  .fat {
    --hue: var(--fat);
  }
  .quantity {
    display: grid;
    gap: var(--sp-1);
    text-align: center;
  }
  .stepper {
    display: flex;
    gap: var(--sp-2);
  }
  .stepper .button {
    width: 56px;
    min-height: 56px;
  }
  .stepper input {
    flex: 1;
    font-size: 1.75rem;
    text-align: center;
  }
</style>
