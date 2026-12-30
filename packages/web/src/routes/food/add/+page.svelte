<script lang="ts">
  // /food/add: un solo campo para buscar un alimento, teclear un código o escribir la comida entera, con el escáner y la
  // foto al lado y describírselo a la ia; debajo, las recetas y lo que se suele tomar en esa comida, a un toque con la cantidad de la
  // última vez. cada alta se queda aquí para seguir, con deshacer. las vistas son estados del historial: atrás vuelve
  import { untrack } from 'svelte';
  import { goto, pushState, replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import Camera from '@lucide/svelte/icons/camera';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Undo2 from '@lucide/svelte/icons/undo-2';
  import {
    GRAMS_PER_100,
    type DayLogResponse,
    type FoodDetail,
    type FoodRef,
    type FoodSearchHit,
    type LoggedAmount,
    type MealItemInput,
    type Recipe,
    type UserFoodInput,
  } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { getLocale } from '$lib/i18n';
  import { canEstimate } from '$lib/agent';
  import { api, apiErrorCode } from '$lib/api';
  import { lookupBarcode } from '$lib/barcode';
  import { barcodeIn, readsAsMeal, recentRecipes, type AddView } from '$lib/food-log';
  import { dayHref, foodErrorText, grams as gramsLabel, integer, kcal, servingsText, sourceText, today } from '$lib/nutrition';
  import { RECIPES_PATH } from '$lib/paths';
  import { PHOTO_ACCEPT } from '$lib/runner';
  import { fuelLine } from '$lib/today';
  import BarcodePanel from '$lib/components/food/BarcodePanel.svelte';
  import EstimateForm from '$lib/components/food/EstimateForm.svelte';
  import FoodPanel from '$lib/components/food/FoodPanel.svelte';
  import FoodRow from '$lib/components/food/FoodRow.svelte';
  import FoodSearch from '$lib/components/food/FoodSearch.svelte';
  import MealText from '$lib/components/food/MealText.svelte';
  import NewFood, { type FoodSeed } from '$lib/components/food/NewFood.svelte';
  import QuickAdd from '$lib/components/food/QuickAdd.svelte';
  import RecipeRows from '$lib/components/food/RecipeRows.svelte';
  import SlotPicker from '$lib/components/food/SlotPicker.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const ADDED_MS = 1500;
  const QUICK_RECIPES = 3;
  const SEPARATOR = ' · ';
  const dayFormat = new Intl.DateTimeFormat(getLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

  let slot = $state(untrack(() => data.slot));
  const recipes = $derived(recentRecipes(data.recipes));
  let query = $state('');
  let found = $state.raw<{ query: string; hits: FoodSearchHit[] } | null>(null);
  let detail = $state.raw<{ food: FoodDetail; last: LoggedAmount | null } | null>(null);
  let seed = $state.raw<FoodSeed>({ name: '', brand: '', ean: '' });
  let photo = $state.raw<File | null>(null);
  let notice = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  // lo registrado en esta visita, por altas (deshacer quita la última), y cómo queda el día
  let added = $state.raw<{ ids: number[]; kcal: number }[]>([]);
  let day = $state.raw<DayLogResponse | null>(null);
  let justAdded = $state<FoodRef | null>(null);

  const text = $derived(query.trim());
  const agent = $derived(data.agent?.available ? { ready: canEstimate(data.agent) } : null);
  // sin su dato (volver a una vista con «adelante»), la búsqueda
  const view = $derived<AddView | 'search'>(page.state.addView === 'food' && !detail ? 'search' : (page.state.addView ?? (data.goal && agent ? 'estimate' : 'search')));
  // lo que se ve es de la última búsqueda respondida: todo cambia a la vez
  const ean = $derived(barcodeIn(found?.query ?? ''));
  // las que no salen ya entre lo reciente; al buscar, van con los demás alimentos
  const quick = $derived(found && !found.query ? recipes.filter((recipe) => !found!.hits.some((hit) => hit.ref === recipe.ref)).slice(0, QUICK_RECIPES) : []);
  const left = $derived(day && data.date === today() ? fuelLine('kcal', day.totals, data.targets).left : null);
  const describe = (hit: FoodSearchHit): string =>
    hit.last
      ? [hit.last.servings ? servingsText(hit.last.servings) : gramsLabel(hit.last.grams), kcal((hit.per100.kcal * hit.last.grams) / GRAMS_PER_100), ...(hit.estimated ? [m.food_estimated()] : [])].join(SEPARATOR)
      : `${kcal(hit.per100.kcal)} ${m.food_per_100()}${SEPARATOR}${sourceText(hit)}`;

  let addedTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(addedTimer));

  function open(next: AddView) {
    error = null;
    if (next !== 'create') notice = null;
    (view === 'search' ? pushState : replaceState)('', { addView: next });
    scrollTo(0, 0);
  }

  function toSearch() {
    if (view !== 'search') history.back();
  }

  async function task(what: string, run: () => Promise<void>) {
    busy = true;
    error = null;
    try {
      await run();
    } catch (err) {
      error = foodErrorText(apiErrorCode(err));
      if (!error) {
        console.error(`[food] ${what} fallido:`, err);
        error = m.error_generic();
      }
    } finally {
      busy = false;
    }
  }

  // la api devuelve el día con lo recién registrado como su última comida
  function register(next: DayLogResponse) {
    const items = next.meals.at(-1)?.items ?? [];
    day = next;
    added = [...added, { ids: items.map((item) => item.id), kcal: items.reduce((sum, item) => sum + item.nutrients.kcal, 0) }];
    query = '';
    notice = null;
    toSearch();
  }

  const log = (items: MealItemInput[]) => task('registro', async () => register(await api.logMeal({ localDate: data.date, slot, items })));

  async function repeat(hit: FoodSearchHit, last: LoggedAmount) {
    await log([{ ref: hit.ref, grams: last.grams, basis: last.basis === 'portion' ? 'portion' : 'grams' }]);
    if (error) return;
    justAdded = hit.ref;
    clearTimeout(addedTimer);
    addedTimer = setTimeout(() => (justAdded = null), ADDED_MS);
  }

  const undo = () =>
    task('deshacer', async () => {
      await Promise.all(added.at(-1)?.ids.map((id) => api.removeItem(id)) ?? []);
      added = added.slice(0, -1);
      day = await api.day(data.date);
    });

  const show = (hit: FoodSearchHit) =>
    task('ficha', async () => {
      detail = { food: await api.food(hit.ref), last: hit.last };
      open('food');
    });

  const showRecipe = (recipe: Recipe) =>
    task('ficha', async () => {
      detail = { food: await api.food(recipe.ref), last: { grams: recipe.servingG, basis: 'portion', servings: 1 } };
      open('food');
    });

  function create(next: Partial<FoodSeed>) {
    seed = { name: '', brand: '', ean: '', ...next };
    open('create');
  }

  const lookup = (code: string) =>
    task('código de barras', async () => {
      notice = null;
      const result = await lookupBarcode(code);
      if ('food' in result) {
        detail = { food: result.food, last: null };
        open('food');
      } else if ('seed' in result) {
        notice = m.barcode_not_found();
        create(result.seed);
      } else {
        notice = result.notice;
        toSearch();
      }
    });

  const createFood = (food: UserFoodInput) =>
    task('alimento propio', async () => {
      const { ref } = await api.createUserFood(food);
      detail = { food: await api.food(ref), last: null };
      open('food');
    });

  function takePhoto(event: Event & { currentTarget: HTMLInputElement }) {
    photo = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = '';
    if (photo) open('estimate');
  }
</script>

<svelte:head><title>{m.food_add()} · {m.app_name()}</title></svelte:head>

<header>
  {#if view === 'search'}
    <a class="button secondary icon" href={dayHref(data.date)} aria-label={m.action_back()}><ChevronLeft size={22} aria-hidden="true" /></a>
  {:else}
    <button type="button" class="button secondary icon" aria-label={m.action_back()} onclick={toSearch}><ChevronLeft size={22} aria-hidden="true" /></button>
  {/if}
  <div>
    <h1>{m.food_add()}</h1>
    {#if data.date !== today()}<p class="muted">{dayFormat.format(Date.parse(`${data.date}T00:00:00Z`))}</p>{/if}
  </div>
</header>

<SlotPicker bind:slot />

{#if view === 'search'}
  <FoodSearch
    bind:query
    bind:found
    {slot}
    {busy}
    focus
    readAs={m.meal_text_read_as()}
    onLookup={lookup}
    onScan={() => open('scan')}
    onText={() => open('text')}
    onDescribe={agent?.ready ? () => open('estimate') : undefined}
  >
    {#snippet actions()}
      {#if agent?.ready}
        <label class="button secondary icon">
          <Camera size={22} aria-hidden="true" /><span class="visually-hidden">{m.estimate_from_photo()}</span>
          <input class="visually-hidden" type="file" accept={PHOTO_ACCEPT} capture="environment" onchange={takePhoto} />
        </label>
      {:else if agent}
        <button type="button" class="button secondary icon" aria-label={m.estimate_from_photo()} onclick={() => open('estimate')}><Camera size={22} aria-hidden="true" /></button>
      {/if}
    {/snippet}
  </FoodSearch>

  {#if quick.length || found?.hits.length}
    <div class="dashboard">
      {#if quick.length}
        <section class="card list">
          <div class="card-head">
            <h2>{m.recipes_title()}</h2>
            <button type="button" class="link" onclick={() => open('recipes')}>{m.recipes_all()}</button>
          </div>
          <RecipeRows recipes={quick} date={data.date} {slot} onLogged={register} onOpen={showRecipe} />
        </section>
      {/if}
      {#if found?.hits.length}
        <section class="card list" class:whole={!quick.length}>
          <h2>{found.query ? m.food_results() : m.food_recent()}</h2>
          <ul class:rows={!quick.length}>
            {#each found.hits as hit (hit.ref)}
              {@const last = hit.last}
              <FoodRow
                name={hit.name}
                brand={hit.brand}
                detail={describe(hit)}
                {busy}
                added={justAdded === hit.ref}
                onOpen={() => show(hit)}
                onAdd={last ? () => repeat(hit, last) : undefined}
              />
            {/each}
          </ul>
        </section>
      {/if}
    </div>
  {/if}
  {#if found?.query && !found.hits.length && !ean && !readsAsMeal(found.query)}
    <p class="muted">{m.food_no_results()}</p>
  {/if}

  <div class="others">
    <button type="button" class="button secondary" onclick={() => create({ name: text })}>{m.userfood_new()}</button>
    <button type="button" class="button secondary" onclick={() => open('quick')}>{m.manual_entry()}</button>
    <a class="button secondary" href={RECIPES_PATH}>{m.recipes_title()}</a>
  </div>
{:else if view === 'food' && detail}
  <section class="card">
    {#key detail}
      <FoodPanel food={detail.food} last={detail.last} {busy} submitLabel={m.action_add()} onSubmit={(grams, basis) => log([{ ref: detail!.food.ref, grams, basis }])} />
    {/key}
  </section>
{:else if view === 'text'}
  <MealText {text} {busy} run={task} title={m.meal_text_title()} onAdd={(lines) => log(lines.map(({ food, ...line }) => ({ ref: food.ref, ...line })))}>
    {#if agent?.ready}<button type="button" class="button secondary" onclick={() => open('estimate')}><Sparkles size={18} aria-hidden="true" />{m.estimate_title()}</button>{/if}
  </MealText>
{:else if view === 'estimate'}
  <EstimateForm date={data.date} {slot} goal={data.goal ?? 'log'} {text} bind:photo ready={!!agent?.ready} onRequested={() => goto(dayHref(data.date))} />
{:else if view === 'scan'}
  <BarcodePanel {busy} onLookup={lookup} />
{:else if view === 'recipes'}
  <section class="card list">
    <h2>{m.recipes_title()}</h2>
    <RecipeRows {recipes} date={data.date} {slot} onLogged={register} onOpen={showRecipe} />
  </section>
{:else if view === 'quick'}
  <QuickAdd name={text} {busy} onLog={(item) => log([item])} />
{:else if view === 'create'}
  <NewFood {seed} {busy} onCreate={createFood} />
{/if}

<div class="dock">
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if added.length && view === 'search'}<div class="tray" role="status">
    <p>
      <strong>{m.food_added({ kcal: integer(added.reduce((sum, entry) => sum + entry.kcal, 0)) })}</strong>
      {#if left !== null}<span class="muted small">{integer(Math.abs(left))} {left < 0 ? m.today_kcal_over() : m.today_kcal_left()}</span>{/if}
    </p>
    <button type="button" class="button secondary icon" disabled={busy} aria-label={m.action_undo()} onclick={undo}><Undo2 size={20} aria-hidden="true" /></button>
    <a class="button" href={dayHref(data.date)}>{m.action_done()}</a>
  </div>{/if}
</div>

<style>
  header {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
  }
  header p::first-letter {
    text-transform: uppercase;
  }
  .list {
    gap: var(--sp-2);
    padding-bottom: var(--sp-3);
  }
  ul {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .whole {
    grid-column: 1 / -1;
  }
  .others {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
  .tray {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  .tray p {
    display: grid;
    flex: 1;
    min-width: 0;
  }
  .tray .secondary {
    background: var(--surface);
  }
</style>
