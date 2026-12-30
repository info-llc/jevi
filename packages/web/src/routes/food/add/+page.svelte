<script lang="ts">
  // /food/add: un solo campo para buscar un alimento, teclear un código o escribir la comida entera, con el escáner y la
  // foto al lado y describírselo a la ia; debajo, las recetas y lo que se suele tomar en esa comida, a un toque con la cantidad de la
  // última vez. cada alta se queda aquí para seguir, con deshacer. las vistas son estados del historial: atrás vuelve
  import { onMount, untrack } from 'svelte';
  import { goto, pushState, replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import Camera from '@lucide/svelte/icons/camera';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ScanBarcode from '@lucide/svelte/icons/scan-barcode';
  import Search from '@lucide/svelte/icons/search';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Undo2 from '@lucide/svelte/icons/undo-2';
  import Utensils from '@lucide/svelte/icons/utensils';
  import {
    FOOD_QUERY_MAX_LENGTH,
    GRAMS_PER_100,
    MEAL_SLOTS,
    MEAL_TEXT_MAX_CHARS,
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
  import { api, apiErrorCode, ApiError } from '$lib/api';
  import { HTTP_BAD_REQUEST, HTTP_TOO_MANY_REQUESTS } from '$lib/constants';
  import { barcodeIn, readsAsMeal, recentRecipes, type AddView } from '$lib/food-log';
  import { dayHref, foodErrorText, grams as gramsLabel, integer, kcal, servingsText, SLOT_LABELS, sourceText, today } from '$lib/nutrition';
  import { RECIPES_PATH } from '$lib/paths';
  import { PHOTO_ACCEPT } from '$lib/runner';
  import { fuelLine } from '$lib/today';
  import BarcodeScanner from '$lib/components/food/BarcodeScanner.svelte';
  import EstimateForm from '$lib/components/food/EstimateForm.svelte';
  import FoodPanel from '$lib/components/food/FoodPanel.svelte';
  import FoodRow from '$lib/components/food/FoodRow.svelte';
  import MealText from '$lib/components/food/MealText.svelte';
  import NewFood, { type FoodSeed } from '$lib/components/food/NewFood.svelte';
  import QuickAdd from '$lib/components/food/QuickAdd.svelte';
  import RecipeRows from '$lib/components/food/RecipeRows.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const SEARCH_DEBOUNCE_MS = 200;
  const ADDED_MS = 1500;
  const QUICK_RECIPES = 3;
  const SEPARATOR = ' · ';
  const dayFormat = new Intl.DateTimeFormat(getLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

  let slot = $state(untrack(() => data.slot));
  let recipes = $state.raw(untrack(() => recentRecipes(data.recipes)));
  let query = $state('');
  let found = $state.raw<{ query: string; hits: FoodSearchHit[] } | null>(null);
  let input = $state<HTMLInputElement>();
  let detail = $state.raw<{ food: FoodDetail; last: LoggedAmount | null } | null>(null);
  let seed = $state.raw<FoodSeed>({ name: '', brand: '', ean: '' });
  let photo = $state.raw<File | null>(null);
  let typedEan = $state('');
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

  // con ratón o teclado, a escribir directamente; en un móvil el teclado taparía lo reciente
  onMount(() => void (matchMedia('(pointer: fine)').matches && input?.focus()));

  // la última búsqueda gana: una respuesta lenta de una consulta anterior no pisa la actual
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
    return () => clearTimeout(timer);
  });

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

  const saveItems = (name: string, items: MealItemInput[]) =>
    task('receta', async () => {
      recipes = [await api.createRecipe({ name, servings: 1, items: items.map((item) => ('ref' in item ? { ref: item.ref, grams: item.grams } : { ...item, grams: null })) }), ...recipes];
      query = '';
      notice = m.recipe_saved();
      toSearch();
    });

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
      try {
        const result = await api.barcode(code.trim());
        if (result.status === 'found') {
          detail = { food: result.food, last: null };
          open('food');
        } else if (result.status === 'pending') {
          notice = m.barcode_pending();
          toSearch();
        } else {
          notice = m.barcode_not_found();
          create({ name: result.name ?? '', brand: result.brand ?? '', ean: result.ean });
        }
      } catch (err) {
        if (!(err instanceof ApiError) || (err.status !== HTTP_BAD_REQUEST && err.status !== HTTP_TOO_MANY_REQUESTS)) throw err;
        notice = err.status === HTTP_BAD_REQUEST ? m.barcode_invalid() : m.barcode_rate_limited();
        toSearch();
      }
    });

  const createFood = (food: UserFoodInput) =>
    task('alimento propio', async () => {
      const { ref } = await api.createUserFood(food);
      detail = { food: await api.food(ref), last: null };
      open('food');
    });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const code = barcodeIn(text);
    if (code) void lookup(code);
    else if (readsAsMeal(text)) open('text');
    else input?.blur();
  }

  function submitTyped(event: SubmitEvent) {
    event.preventDefault();
    if (typedEan.trim()) void lookup(typedEan);
  }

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

<div class="chips" role="group" aria-label={m.food_add_to()}>
  {#each MEAL_SLOTS as value (value)}
    <button type="button" class="chip" aria-pressed={slot === value} onclick={() => (slot = value)}>{SLOT_LABELS[value]()}</button>
  {/each}
</div>

{#if view === 'search'}
  <form class="search" role="search" onsubmit={submit}>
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
    <button type="button" class="button secondary icon" aria-label={m.barcode_scan()} onclick={() => open('scan')}><ScanBarcode size={22} aria-hidden="true" /></button>
    {#if agent?.ready}
      <label class="button secondary icon">
        <Camera size={22} aria-hidden="true" /><span class="visually-hidden">{m.estimate_from_photo()}</span>
        <input class="visually-hidden" type="file" accept={PHOTO_ACCEPT} capture="environment" onchange={takePhoto} />
      </label>
    {:else if agent}
      <button type="button" class="button secondary icon" aria-label={m.estimate_from_photo()} onclick={() => open('estimate')}><Camera size={22} aria-hidden="true" /></button>
    {/if}
  </form>

  {#if ean}
    <button type="button" class="suggestion" disabled={busy} onclick={() => lookup(ean)}><ScanBarcode size={20} aria-hidden="true" /><span>{m.barcode_lookup_code({ ean })}</span></button>
  {:else if found && readsAsMeal(found.query)}
    <button type="button" class="suggestion" onclick={() => open('text')}><Utensils size={20} aria-hidden="true" /><span><strong>{m.meal_text_read_as()}</strong><span class="muted small">{text}</span></span></button>
  {/if}

  {#if agent?.ready && !ean}
    <button type="button" class="suggestion" onclick={() => open('estimate')}><Sparkles size={20} aria-hidden="true" /><strong>{m.estimate_title()}</strong></button>
  {/if}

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
  <MealText {text} {busy} run={task} onLog={log} onSave={saveItems}>
    {#if agent?.ready}<button type="button" class="button secondary" onclick={() => open('estimate')}><Sparkles size={18} aria-hidden="true" />{m.estimate_title()}</button>{/if}
  </MealText>
{:else if view === 'estimate'}
  <EstimateForm date={data.date} {slot} goal={data.goal ?? 'log'} {text} bind:photo ready={!!agent?.ready} onRequested={() => goto(dayHref(data.date))} />
{:else if view === 'scan'}
  <section class="card">
    <h2>{m.barcode_scan()}</h2>
    <BarcodeScanner onDetect={lookup} />
    <form class="typed" onsubmit={submitTyped}>
      <input type="text" inputmode="numeric" autocomplete="off" placeholder={m.barcode_typed()} aria-label={m.barcode_typed()} bind:value={typedEan} />
      <button class="button secondary" type="submit" disabled={busy}>{m.barcode_lookup()}</button>
    </form>
  </section>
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
  .search,
  .typed {
    display: flex;
    gap: var(--sp-2);
  }
  .typed .button {
    white-space: nowrap;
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
  .search .field input {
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
