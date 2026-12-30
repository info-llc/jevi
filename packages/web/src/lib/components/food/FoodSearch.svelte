<script lang="ts">
  // un solo campo para buscar un alimento, teclear un código o escribir varios con sus cantidades, con el escáner al
  // lado; debajo, lo que se puede hacer con lo tecleado. la última búsqueda gana y todo lo que se ve es de ella
  import { onMount, type Snippet } from 'svelte';
  import ScanBarcode from '@lucide/svelte/icons/scan-barcode';
  import Search from '@lucide/svelte/icons/search';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Utensils from '@lucide/svelte/icons/utensils';
  import { FOOD_QUERY_MAX_LENGTH, MEAL_TEXT_MAX_CHARS, type FoodSearchHit, type MealSlot } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api } from '$lib/api';
  import { barcodeIn, readsAsMeal } from '$lib/food-log';

  let {
    query = $bindable(),
    found = $bindable(),
    slot,
    busy,
    focus = false,
    readAs,
    onLookup,
    onScan,
    onText,
    onDescribe,
    actions,
  }: {
    query: string;
    found: { query: string; hits: FoodSearchHit[] } | null;
    // la comida que se registra: sin consulta, primero lo que se toma en ella
    slot?: MealSlot;
    busy: boolean;
    // con ratón o teclado, a escribir directamente; en un móvil el teclado taparía lo reciente
    focus?: boolean;
    readAs: string;
    onLookup: (code: string) => void;
    onScan: () => void;
    onText: () => void;
    // sin él, no hay ia a la que describírselo
    onDescribe?: () => void;
    actions?: Snippet;
  } = $props();

  const SEARCH_DEBOUNCE_MS = 200;

  let input = $state<HTMLInputElement>();
  const text = $derived(query.trim());
  const ean = $derived(barcodeIn(found?.query ?? ''));

  onMount(() => void (focus && matchMedia('(pointer: fine)').matches && input?.focus()));

  let searchSeq = 0;
  $effect(() => {
    const [q, meal] = [text.slice(0, FOOD_QUERY_MAX_LENGTH), slot];
    const seq = ++searchSeq;
    const timer = setTimeout(
      () =>
        api
          .searchFoods(q, meal)
          .then(({ results }) => {
            if (seq === searchSeq) found = { query: q, hits: results };
          })
          .catch((err: unknown) => console.error('[food] búsqueda fallida:', err)),
      q ? SEARCH_DEBOUNCE_MS : 0,
    );
    return () => {
      searchSeq++;
      clearTimeout(timer);
    };
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const code = barcodeIn(text);
    if (code) onLookup(code);
    else if (readsAsMeal(text)) onText();
    else input?.blur();
  }
</script>

<form role="search" onsubmit={submit}>
  <span class="field">
    <Search size={18} aria-hidden="true" />
    <input
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      maxlength={MEAL_TEXT_MAX_CHARS}
      placeholder={m.food_search_placeholder()}
      aria-label={m.food_search_label()}
      bind:this={input}
      bind:value={query}
    />
  </span>
  <button type="button" class="button secondary icon" aria-label={m.barcode_scan()} onclick={onScan}><ScanBarcode size={22} aria-hidden="true" /></button>
  {@render actions?.()}
</form>

{#if ean}
  <button type="button" class="suggestion" disabled={busy} onclick={() => onLookup(ean)}><ScanBarcode size={20} aria-hidden="true" /><span>{m.barcode_lookup_code({ ean })}</span></button>
{:else if found && readsAsMeal(found.query)}
  <button type="button" class="suggestion" onclick={onText}><Utensils size={20} aria-hidden="true" /><span><strong>{readAs}</strong><span class="muted small">{text}</span></span></button>
{/if}

{#if onDescribe && !ean}
  <button type="button" class="suggestion" onclick={onDescribe}><Sparkles size={20} aria-hidden="true" /><strong>{m.estimate_title()}</strong></button>
{/if}

<style>
  form {
    display: flex;
    gap: var(--sp-2);
  }
  .field {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  .field :global(svg) {
    position: absolute;
    inset-block: 0;
    inset-inline-start: var(--sp-3);
    margin-block: auto;
    color: var(--muted);
  }
  .field input {
    padding-inline-start: calc(var(--sp-3) * 2 + 18px);
    background: var(--surface);
  }
  .suggestion {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    padding: var(--sp-3) var(--sp-4);
    border: 1px solid var(--accent);
    border-radius: var(--radius-lg);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--text);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  .suggestion :global(svg) {
    flex: none;
    color: var(--accent);
  }
  .suggestion > span {
    display: grid;
    min-width: 0;
  }
  .suggestion span span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
