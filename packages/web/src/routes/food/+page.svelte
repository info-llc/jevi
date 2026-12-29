<script lang="ts">
  // /food: el día con navegación por fechas, lo que queda para los objetivos, las estimaciones de ia por revisar y sus
  // cuatro comidas, cada una con su + (abre el alta en ella), sus líneas (tocar una la corrige) y guardarla para
  // repetirla; el titular declara el día completo o parcial. sin consentimiento de salud, el que lo pide
  import { goto, invalidate } from '$app/navigation';
  import CalendarCheck from '@lucide/svelte/icons/calendar-check';
  import ChefHat from '@lucide/svelte/icons/chef-hat';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import {
    addDays,
    MEAL_LIBRARY_ERRORS,
    MEAL_LIBRARY_LIMITS,
    MEAL_SLOTS,
    sumNutrients,
    type DayCompleteness,
    type FoodDetail,
    type MealItemView,
    type MealSlot,
  } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api, apiErrorCode } from '$lib/api';
  import { getLocale } from '$lib/i18n';
  import { addFoodHref, DAY_DEPENDENCY, RECIPES_PATH, SETUP_PATH } from '$lib/paths';
  import { dayHref, grams as gramsLabel, integer, kcal, SLOT_LABELS, STATUS_LABELS, today } from '$lib/nutrition';
  import EditItem from '$lib/components/food/EditItem.svelte';
  import MealEstimates from '$lib/components/food/MealEstimates.svelte';
  import FuelSummary from '$lib/components/FuelSummary.svelte';
  import HealthConsent from '$lib/components/HealthConsent.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const SEPARATOR = ' · ';
  const dayFormat = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });

  let editing = $state.raw<{ item: MealItemView; slot: MealSlot; food: FoodDetail | null } | null>(null);
  let busy = $state(false);
  let failure = $state<string | null>(null);
  let saving = $state<{ slot: MealSlot; name: string } | null>(null);
  let saveNotice = $state<string | null>(null);

  const day = $derived(data.day);
  const isToday = $derived(day?.date === today());
  // en solo lectura, solo las que tienen algo
  const slots = $derived(
    MEAL_SLOTS.map((slot) => {
      const items = (day?.meals ?? []).filter((meal) => meal.slot === slot).flatMap((meal) => meal.items);
      return { slot, items, totals: sumNutrients(items.map((item) => item.nutrients)) };
    }).filter((group) => group.items.length || !data.readonly),
  );
  const macros = ({ protein, carbs, fat }: { protein: number; carbs: number; fat: number }): string =>
    [`${m.macro_protein()} ${gramsLabel(Math.round(protein))}`, `${m.macro_carbs()} ${gramsLabel(Math.round(carbs))}`, `${m.macro_fat()} ${gramsLabel(Math.round(fat))}`].join(SEPARATOR);
  const describe = (item: MealItemView): string => [item.grams === null ? m.source_manual() : gramsLabel(item.grams), item.brand].filter(Boolean).join(SEPARATOR);

  const show = (date: string) => goto(dayHref(date), { keepFocus: true, noScroll: true });

  // sus raciones llegan antes que la hoja; sin ellas (el alimento ya no existe), solo gramos
  async function edit(item: MealItemView, slot: MealSlot) {
    const food = item.ref && item.grams !== null ? await api.food(item.ref).catch(() => null) : null;
    editing = { item, slot, food };
  }

  async function setCompleteness(date: string, completeness: DayCompleteness) {
    busy = true;
    failure = null;
    try {
      await api.setCompleteness(date, completeness);
      await invalidate(DAY_DEPENDENCY);
    } catch (err) {
      console.error('[food] estado del día fallido:', err);
      failure = m.error_generic();
    } finally {
      busy = false;
    }
  }

  async function saveMeal(event: SubmitEvent) {
    event.preventDefault();
    const name = saving?.name.trim();
    if (!saving || !name || !day) return;
    busy = true;
    saveNotice = null;
    try {
      await api.saveMeal({ name, localDate: day.date, slot: saving.slot });
      saving = null;
      saveNotice = m.saved_meal_saved();
    } catch (err) {
      const code = apiErrorCode(err);
      if (code === MEAL_LIBRARY_ERRORS.libraryFull) saveNotice = m.library_full();
      else if (code === MEAL_LIBRARY_ERRORS.tooManyItems) saveNotice = m.saved_meal_too_many();
      else {
        console.error('[food] guardar comida fallido:', err);
        failure = m.error_generic();
      }
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.tab_food()} · {m.app_name()}</title></svelte:head>

<header>
  <h1>{m.tab_food()}</h1>
  {#if day}<a class="button secondary" href={RECIPES_PATH}><ChefHat size={18} aria-hidden="true" />{m.recipes_title()}</a>{/if}
</header>

{#if day}
  <nav aria-label={m.day_nav()}>
    <button type="button" class="button secondary icon" aria-label={m.day_prev()} onclick={() => show(addDays(day.date, -1))}><ChevronLeft size={22} aria-hidden="true" /></button>
    <strong>{dayFormat.format(Date.parse(`${day.date}T00:00:00Z`))}</strong>
    <button type="button" class="button secondary icon" disabled={isToday} aria-label={m.day_today()} onclick={() => show(today())}><CalendarCheck size={20} aria-hidden="true" /></button>
    <button type="button" class="button secondary icon" aria-label={m.day_next()} onclick={() => show(addDays(day.date, 1))}><ChevronRight size={22} aria-hidden="true" /></button>
  </nav>

  <div class="dashboard">
    <div class="column">
      <section class="card">
        <div class="card-head">
          <h2>{m.today_energy_title()}</h2>
          <span class="badge" class:neutral={day.status !== 'complete'}>{STATUS_LABELS[day.status]()}</span>
        </div>
        <FuelSummary totals={day.totals} targets={data.targets} />
        {#if !data.readonly}
          <div class="actions">
            {#if !data.targets}<a class="button secondary" href={SETUP_PATH}>{m.setup_finish()}</a>{/if}
            {#if day.status === 'complete'}
              <button type="button" class="button secondary" disabled={busy} onclick={() => setCompleteness(day.date, 'partial')}>{m.day_mark_partial()}</button>
            {:else if day.status === 'partial'}
              <button type="button" class="button secondary" disabled={busy} onclick={() => setCompleteness(day.date, 'complete')}>{m.day_mark_complete()}</button>
            {/if}
          </div>
        {/if}
      </section>
      {#if data.estimates?.length}<MealEstimates estimates={data.estimates} readonly={data.readonly} onSaved={(goal) => (saveNotice = goal === 'meal' ? m.saved_meal_saved() : m.estimate_saved())} />{/if}
    </div>

    <div class="column">
      {#each slots as group (group.slot)}
        <section class="card meal">
          <div class="card-head">
            <h2>{SLOT_LABELS[group.slot]()}</h2>
            {#if group.items.length}<p class="sum"><strong class="num">{integer(group.totals.kcal)}</strong> <span class="muted small">kcal</span></p>{/if}
            {#if !data.readonly}
              <a class="button secondary icon add" href={addFoodHref(day.date, group.slot)} aria-label={m.food_add_in({ meal: SLOT_LABELS[group.slot]() })}><Plus size={20} aria-hidden="true" /></a>
            {/if}
          </div>
          {#if group.items.length}
            <p class="muted small">{macros(group.totals)}</p>
            <ul>
              {#each group.items as item (item.id)}
                <li>
                  {#snippet line()}
                    <span class="what"><span>{item.name}</span><span class="muted small">{describe(item)}</span></span>
                    <span class="num">{integer(item.nutrients.kcal)}</span>
                  {/snippet}
                  {#if data.readonly}
                    <div class="line">{@render line()}</div>
                  {:else}
                    <button type="button" class="line" onclick={() => edit(item, group.slot)}>{@render line()}</button>
                  {/if}
                </li>
              {/each}
            </ul>
            {#if !data.readonly}
              {#if saving?.slot === group.slot}
                <form onsubmit={saveMeal}>
                  <input
                    type="text"
                    required
                    maxlength={MEAL_LIBRARY_LIMITS.nameChars}
                    aria-label={m.field_name()}
                    placeholder={m.saved_meal_name_placeholder()}
                    bind:value={saving.name}
                  />
                  <button class="button" type="submit" disabled={busy}>{m.action_save()}</button>
                  <button type="button" class="button secondary icon" aria-label={m.action_cancel()} onclick={() => (saving = null)}><X size={20} aria-hidden="true" /></button>
                </form>
              {:else}
                <button type="button" class="link save" onclick={() => (saving = { slot: group.slot, name: '' })}>{m.saved_meal_save()}</button>
              {/if}
            {/if}
          {/if}
        </section>
      {:else}
        <p class="muted">{m.day_empty()}</p>
      {/each}
    </div>
  </div>

  <div class="dock">
    {#if failure}<p class="error" role="alert">{failure}</p>{/if}
    {#if saveNotice}<p role="status">{saveNotice}</p>{/if}
  </div>

  {#if editing}
    {#key editing}
      <EditItem {...editing} onClose={() => (editing = null)} onChanged={() => void invalidate(DAY_DEPENDENCY)} />
    {/key}
  {/if}
{:else}
  <p>{m.health_consent_needed()}</p>
  <HealthConsent readonly={data.readonly} />
{/if}

<style>
  header,
  nav,
  .meal .card-head {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  header {
    justify-content: space-between;
  }
  nav strong {
    flex: 1;
    font-weight: 500;
    text-align: center;
  }
  nav strong::first-letter {
    text-transform: uppercase;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
  .actions > * {
    flex: 1 0 auto;
  }
  .meal {
    gap: var(--sp-2);
    padding-block: var(--sp-4);
  }
  .card-head h2 {
    flex: 1;
  }
  .sum {
    white-space: nowrap;
  }
  .sum .num {
    font-size: 1.5rem;
  }
  .add {
    border-radius: 999px;
    color: var(--accent);
  }
  ul {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    border-top: 1px solid var(--rule);
  }
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--sp-3);
    width: 100%;
    min-height: 56px;
    padding: var(--sp-2) 0;
    border: 0;
    background: none;
    color: var(--text);
    font: inherit;
    text-align: start;
  }
  button.line {
    cursor: pointer;
  }
  .line > .num {
    font-size: 1.25rem;
  }
  .what {
    display: grid;
    min-width: 0;
  }
  .what > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  form {
    display: flex;
    gap: var(--sp-2);
  }
  /* el mismo alto que el formulario que abre */
  .save {
    min-height: var(--touch);
  }
</style>
