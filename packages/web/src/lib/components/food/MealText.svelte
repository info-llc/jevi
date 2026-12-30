<script lang="ts">
  // varios alimentos en una frase («200 g de arroz, 2 huevos y un yogur»): la api la parte sin ia en líneas con sus
  // candidatas y gramos; cada línea se corrige (alimento, gramos o quitarla) y nada se añade (al día o a una receta) hasta
  // confirmar
  import { onMount, untrack, type Snippet } from 'svelte';
  import X from '@lucide/svelte/icons/x';
  import { GRAMS_PER_100, MEAL_TEXT_MAX_CHARS, type FoodHit, type MealTextLine, type MealTextOption } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api } from '$lib/api';
  import { integer, kcal, parseAmount, SOURCE_LABELS } from '$lib/nutrition';

  export interface ReadFood {
    food: FoodHit;
    grams: number;
    basis: MealTextOption['basis'];
  }

  let {
    text: initial,
    busy,
    run,
    title,
    onAdd,
    children,
  }: {
    // lo tecleado en la búsqueda: se lee al abrir
    text: string;
    busy: boolean;
    run: (what: string, task: () => Promise<void>) => Promise<void>;
    title: string;
    onAdd: (lines: ReadFood[]) => void;
    children?: Snippet;
  } = $props();

  interface Draft {
    key: number;
    line: MealTextLine;
    pick: number | null;
    amount: string;
  }

  let text = $state(untrack(() => initial));
  let read = $state<string | null>(null);
  let drafts = $state<Draft[] | null>(null);

  const optionOf = (draft: Draft): MealTextOption | null => (draft.pick === null ? null : (draft.line.options[draft.pick] ?? null));
  const gramsOf = (draft: Draft): number | null => {
    const value = parseAmount(draft.amount);
    return value && value > 0 ? value : null;
  };
  const lineKcal = (draft: Draft): number | null => {
    const [option, grams] = [optionOf(draft), gramsOf(draft)];
    return option && grams ? (option.food.per100.kcal * grams) / GRAMS_PER_100 : null;
  };
  const ready = $derived(!!drafts?.length && drafts.every((draft) => optionOf(draft) && gramsOf(draft)));
  const total = $derived((drafts ?? []).reduce((sum, draft) => sum + (lineKcal(draft) ?? 0), 0));

  const amountOf = (option: MealTextOption | null) => (option?.grams ? String(option.grams) : '');

  const parse = () =>
    run('texto de la comida', async () => {
      const { lines } = await api.parseMealText(text);
      read = text;
      drafts = lines.map((line, key) => {
        const pick = line.resolved ? 0 : null;
        return { key, line, pick, amount: amountOf(pick === null ? null : (line.options[pick] ?? null)) };
      });
    });
  onMount(() => void (text.trim() && parse()));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (text.trim()) void parse();
  }

  function choose(draft: Draft) {
    draft.amount = amountOf(optionOf(draft));
  }

  const remove = (draft: Draft) => (drafts = drafts?.filter((other) => other.key !== draft.key) ?? null);

  const items = (): ReadFood[] =>
    (drafts ?? []).map((draft): ReadFood => {
      const option = optionOf(draft)!;
      const grams = gramsOf(draft)!;
      return { food: option.food, grams, basis: grams === option.grams ? option.basis : 'grams' };
    });
</script>

<section class="card">
  <h2>{title}</h2>
  <form onsubmit={submit}>
    <textarea rows="2" maxlength={MEAL_TEXT_MAX_CHARS} aria-label={title} bind:value={text}></textarea>
    <button class="button secondary" type="submit" disabled={busy || !text.trim() || text === read}>{m.meal_text_read()}</button>
  </form>

  {#if drafts?.length}
    <ul>
      {#each drafts as draft (draft.key)}
        {@const energy = lineKcal(draft)}
        <li>
          <div class="line">
            <strong>{draft.line.text}</strong>
            {#if energy !== null}<span class="num">{kcal(energy)}</span>{/if}
            <button type="button" class="button secondary icon" aria-label={m.item_remove({ name: draft.line.text })} onclick={() => remove(draft)}><X size={18} aria-hidden="true" /></button>
          </div>
          {#if draft.line.options.length}
            <div class="fields">
              <select aria-label={m.meal_text_pick()} aria-invalid={draft.pick === null} bind:value={draft.pick} onchange={() => choose(draft)}>
                <option value={null} disabled>{m.meal_text_pick()}</option>
                {#each draft.line.options as option, i (option.food.ref)}
                  <option value={i}>{option.food.name}{option.food.brand ? ` · ${option.food.brand}` : ''} ({SOURCE_LABELS[option.food.source]()})</option>
                {/each}
              </select>
              <span class="grams"><input type="text" inputmode="decimal" autocomplete="off" aria-label={m.food_amount()} aria-invalid={draft.pick !== null && !gramsOf(draft)} bind:value={draft.amount} /><span class="muted" aria-hidden="true">g</span></span>
            </div>
          {:else}
            <p class="muted small">{m.meal_text_no_match()}</p>
          {/if}
        </li>
      {/each}
    </ul>
    <button type="button" class="button" disabled={busy || !ready} onclick={() => onAdd(items())}>{m.meal_text_log()} · {integer(total)} kcal</button>
  {:else if drafts}
    <p class="muted">{m.meal_text_empty()}</p>
  {/if}
  {@render children?.()}
</section>

<style>
  form,
  ul,
  li {
    display: grid;
    gap: var(--sp-2);
  }
  ul {
    gap: var(--sp-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li + li {
    padding-top: var(--sp-4);
    border-top: 1px solid var(--rule);
  }
  .line,
  .fields,
  .grams {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  .line strong {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .line .num {
    font-size: 1.25rem;
    white-space: nowrap;
  }
  .fields select {
    flex: 1;
  }
  .grams {
    flex: 0 0 6.5rem;
  }
  .fields [aria-invalid='true'] {
    border-color: var(--danger);
  }
</style>
