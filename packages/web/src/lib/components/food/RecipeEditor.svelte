<script lang="ts">
  // editor de una receta: nombre, raciones, peso cocinado opcional e ingredientes con sus gramos en crudo (una línea sin
  // alimento detrás se queda como está). se añaden buscando, por código de barras, escribiendo varios o describiéndoselos
  // a la ia, cuya propuesta se revisa aquí; otra receta entra como sus ingredientes. la vista previa por ración sale de recipeNutrition, el mismo cálculo que hace la api al guardarla
  import { untrack } from 'svelte';
  import { invalidate } from '$app/navigation';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import X from '@lucide/svelte/icons/x';
  import {
    GRAMS_PER_100,
    isWeighed,
    MEAL_LIBRARY_LIMITS,
    NUTRITION_ERRORS,
    parseFoodRef,
    recipeNutrition,
    scaleNutrients,
    type FoodHit,
    type FoodSearchHit,
    type FoodRef,
    type ItemSource,
    type MealEstimateView,
    type Nutrients,
    type Recipe,
    type RecipeInput,
    type RecipeItemView,
    type UserFoodInput,
  } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api, apiErrorCode } from '$lib/api';
  import { lookupBarcode } from '$lib/barcode';
  import { barcodeIn, readsAsMeal } from '$lib/food-log';
  import { DAY_DEPENDENCY } from '$lib/paths';
  import { defaultSlot, foodErrorText, grams as gramsLabel, integer, kcal, parseAmount, perServing, SOURCE_LABELS, sourceText, today } from '$lib/nutrition';
  import BarcodePanel from './BarcodePanel.svelte';
  import EstimateForm from './EstimateForm.svelte';
  import FoodRow from './FoodRow.svelte';
  import FoodSearch from './FoodSearch.svelte';
  import MealEstimates from './MealEstimates.svelte';
  import MealText from './MealText.svelte';
  import NewFood, { type FoodSeed } from './NewFood.svelte';

  let {
    recipe,
    estimates,
    ai,
    onSaved,
    onCancel,
  }: {
    recipe: Recipe | null;
    // los ingredientes que propone la ia, sin cerrar
    estimates: MealEstimateView[];
    ai: boolean;
    onSaved: (recipe: Recipe) => void;
    onCancel: () => void;
  } = $props();

  const FORM_ID = 'recipe-form';
  const RECIPE_SOURCE = 'recipe';
  const SEPARATOR = ' · ';

  interface Ingredient {
    key: number;
    // null: sin alimento detrás
    ref: FoodRef | null;
    name: string;
    source: ItemSource;
    per100: Nutrients;
    amount: string;
    // sus nutrientes, si no tiene peso
    whole: Nutrients | null;
  }

  const initial = untrack(() => recipe);
  let name = $state(initial?.name ?? '');
  let servings = $state(String(initial?.servings ?? 1));
  let cooked = $state(initial?.cookedWeightG ? String(initial.cookedWeightG) : '');
  // la foto de cada línea vuelve a por 100 g para recalcular al cambiar los gramos
  const ingredientOf = (item: RecipeItemView, key: number): Ingredient => ({
    key,
    ref: item.ref,
    name: item.name,
    source: item.source,
    per100: scaleNutrients(item.nutrients, GRAMS_PER_100 / (item.grams ?? GRAMS_PER_100)),
    amount: String(item.grams ?? ''),
    whole: item.grams === null ? item.nutrients : null,
  });
  let ingredients = $state<Ingredient[]>((initial?.items ?? []).map(ingredientOf));
  let nextKey = untrack(() => ingredients.length);
  let query = $state('');
  let found = $state.raw<{ query: string; hits: FoodSearchHit[] } | null>(null);
  // con qué se añade; null: buscando
  let panel = $state<'scan' | 'text' | 'describe' | 'create' | null>(null);
  let seed = $state.raw<FoodSeed>({ name: '', brand: '', ean: '' });
  let photo = $state.raw<File | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let notice = $state<string | null>(null);

  const hits = $derived(found?.query ? found.hits.filter((hit) => hit.ref !== recipe?.ref) : []);

  // los mínimos de la api: por debajo, la ración o los gramos no cuentan
  const atLeast = (raw: string, min: number): number | null => {
    const value = parseAmount(raw);
    return value !== null && value >= min ? value : null;
  };
  const lines = $derived(
    ingredients.map((item) => {
      const grams = item.whole ? null : atLeast(item.amount, MEAL_LIBRARY_LIMITS.minGrams);
      return { item, grams, valid: !!item.whole || grams !== null, nutrients: item.whole ?? scaleNutrients(item.per100, (grams ?? 0) / GRAMS_PER_100) };
    }),
  );
  const servingsValue = $derived(atLeast(servings, MEAL_LIBRARY_LIMITS.minServings));
  const nutrition = $derived(
    servingsValue && lines.length && lines.every((line) => line.valid)
      ? recipeNutrition(
          lines,
          servingsValue,
          atLeast(cooked, MEAL_LIBRARY_LIMITS.minGrams),
        )
      : null,
  );

  async function task(what: string, run: () => Promise<void>) {
    busy = true;
    error = null;
    notice = null;
    try {
      await run();
    } catch (err) {
      error = foodErrorText(apiErrorCode(err));
      if (!error) {
        console.error(`[recipes] ${what} fallido:`, err);
        error = m.error_generic();
      }
    } finally {
      busy = false;
    }
  }

  function append(items: readonly RecipeItemView[]) {
    ingredients.push(...items.map((item) => ingredientOf(item, nextKey++)));
    query = '';
    panel = null;
  }

  // otra receta entra como sus ingredientes, en la parte que toque
  async function itemsOf({ per100, ...food }: Pick<FoodHit, 'ref' | 'source' | 'name' | 'brand' | 'per100'>, grams: number): Promise<RecipeItemView[]> {
    const { ref, source, brand } = food;
    if (source !== RECIPE_SOURCE) return [{ ref, source, name: food.name, brand, grams, nutrients: scaleNutrients(per100, grams / GRAMS_PER_100) }];
    const inner = await api.recipe(Number(parseFoodRef(ref)!.id));
    return inner.items.map((item) => {
      const part = grams / inner.weightG;
      const own = item.grams && Math.max(MEAL_LIBRARY_LIMITS.minGrams, Math.round(item.grams * part));
      return { ...item, grams: own, nutrients: scaleNutrients(item.nutrients, item.grams && own ? own / item.grams : part) };
    });
  }

  const add = (hit: FoodSearchHit) => task('ingrediente', async () => append(await itemsOf(hit, hit.source === RECIPE_SOURCE && hit.last ? hit.last.grams : GRAMS_PER_100)));

  const lookup = (code: string) =>
    task('código de barras', async () => {
      const result = await lookupBarcode(code);
      if ('food' in result) append(await itemsOf(result.food, result.food.servingG ?? GRAMS_PER_100));
      else if ('seed' in result) {
        notice = m.barcode_not_found();
        create(result.seed);
      } else {
        notice = result.notice;
        panel = null;
      }
    });

  function create(next: Partial<FoodSeed>) {
    seed = { name: '', brand: '', ean: '', ...next };
    panel = 'create';
  }

  const createFood = (food: UserFoodInput) =>
    task('alimento propio', async () => {
      const created = await api.createUserFood(food);
      append(await itemsOf({ ...created, source: 'user' }, created.servingG ?? GRAMS_PER_100));
    });

  const remove = (index: number) => ingredients.splice(index, 1);

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!nutrition || !name.trim() || !servingsValue) return;
    const input: RecipeInput = {
      name: name.trim(),
      servings: servingsValue,
      cookedWeightG: atLeast(cooked, MEAL_LIBRARY_LIMITS.minGrams),
      items: lines.map(({ item, grams, nutrients }) => (item.ref && grams ? { ref: item.ref, grams } : { name: item.name, grams, nutrients })),
    };
    await task('guardado', async () => {
      try {
        onSaved(recipe ? await api.updateRecipe(recipe.id, input) : await api.createRecipe(input));
      } catch (err) {
        if (apiErrorCode(err) !== NUTRITION_ERRORS.tooMuchEnergy) throw err;
        error = m.recipe_implausible();
      }
    });
  }
</script>

<div class="dashboard">
  <form id={FORM_ID} class="card" onsubmit={save}>
    <h2>{recipe ? recipe.name : m.recipe_new()}</h2>
    <label><span>{m.field_name()}</span><input type="text" required maxlength={MEAL_LIBRARY_LIMITS.nameChars} bind:value={name} /></label>
    <div class="row">
      <label><span>{m.recipe_servings()}</span><input type="text" inputmode="decimal" required bind:value={servings} /></label>
      <label><span>{m.recipe_cooked_weight()}</span><input type="text" inputmode="decimal" bind:value={cooked} /></label>
    </div>

    <h3>{m.recipe_ingredients()}</h3>
    {#if ingredients.length}
      <ul>
        {#each ingredients as item, index (item.key)}
          <li>
            <span class="name">{item.name} <span class="badge neutral">{SOURCE_LABELS[item.source]()}</span></span>
            {#if !item.whole}
              <span class="grams"><input type="text" inputmode="decimal" autocomplete="off" aria-label={`${item.name}, ${m.recipe_ingredient_grams()}`} aria-invalid={!lines[index]?.valid} bind:value={item.amount} /><span class="muted" aria-hidden="true">g</span></span>
            {/if}
            <span class="num">{lines[index]?.valid ? integer(lines[index]!.nutrients.kcal) : ''}</span>
            <button type="button" class="button secondary icon" aria-label={m.item_remove({ name: item.name })} onclick={() => remove(index)}><X size={18} aria-hidden="true" /></button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{m.recipe_no_ingredients()}</p>
    {/if}
  </form>

  <div class="column">
    {#if panel}
      <button type="button" class="button secondary back" onclick={() => (panel = null)}><ChevronLeft size={20} aria-hidden="true" />{m.action_back()}</button>
      {#if panel === 'scan'}
        <BarcodePanel {busy} onLookup={lookup} />
      {:else if panel === 'text'}
        <MealText
          text={query}
          {busy}
          run={task}
          title={m.recipe_text_title()}
          onAdd={(read) => task('ingredientes', async () => append((await Promise.all(read.map(({ food, grams }) => itemsOf(food, grams)))).flat()))}
        />
      {:else if panel === 'describe'}
        <EstimateForm
          date={today()}
          slot={defaultSlot()}
          goal="ingredients"
          text={query}
          bind:photo
          ready={ai}
          onRequested={() => {
            query = '';
            panel = null;
            void invalidate(DAY_DEPENDENCY);
          }}
        />
      {:else}
        <NewFood {seed} {busy} onCreate={createFood} />
      {/if}
    {:else}
      <section class="card">
        <h2>{m.recipe_ingredient_add()}</h2>
        <FoodSearch
          bind:query
          bind:found
          {busy}
          readAs={m.recipe_text_read_as()}
          onLookup={lookup}
          onScan={() => (panel = 'scan')}
          onText={() => (panel = 'text')}
          onDescribe={ai ? () => (panel = 'describe') : undefined}
        />
        {#if hits.length}
          <ul class="results">
            {#each hits as hit (hit.ref)}
              <FoodRow name={hit.name} brand={hit.brand} detail={[`${kcal(hit.per100.kcal)} ${m.food_per_100()}`, sourceText(hit)].join(SEPARATOR)} {busy} onAdd={() => add(hit)} />
            {/each}
          </ul>
        {:else if found?.query && !barcodeIn(found.query) && !readsAsMeal(found.query)}
          <p class="muted">{m.food_no_results()}</p>
        {/if}
        <button type="button" class="link" onclick={() => create({ name: query.trim() })}>{m.userfood_new()}</button>
      </section>
      <MealEstimates {estimates} readonly={false} onSaved={append} />
    {/if}
  </div>
</div>

<div class="dock">
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="bar">
    <p>
      {#if nutrition}
        <strong>{perServing({ ...nutrition, weighed: isWeighed(lines, atLeast(cooked, MEAL_LIBRARY_LIMITS.minGrams)) })}</strong>
        <span class="muted small">{[`${m.macro_protein()} ${gramsLabel(nutrition.perServing.protein)}`, `${m.macro_carbs()} ${gramsLabel(nutrition.perServing.carbs)}`, `${m.macro_fat()} ${gramsLabel(nutrition.perServing.fat)}`].join(SEPARATOR)}</span>
      {/if}
    </p>
    <button type="button" class="button secondary icon" aria-label={m.action_cancel()} onclick={onCancel}><X size={20} aria-hidden="true" /></button>
    <button class="button" type="submit" form={FORM_ID} disabled={busy || !nutrition || !name.trim()}>{m.action_save()}</button>
  </div>
</div>

<style>
  label {
    display: grid;
    gap: var(--sp-1);
  }
  .row,
  .bar {
    display: flex;
    gap: var(--sp-2);
  }
  .row {
    flex-wrap: wrap;
    align-items: end;
  }
  .row label {
    flex: 1 1 10em;
  }
  h3 {
    margin: 0;
  }
  ul {
    display: grid;
    gap: var(--sp-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .results {
    gap: 0;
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
  .back,
  .link {
    justify-self: start;
  }
  .bar {
    align-items: center;
  }
  .bar p {
    display: grid;
    flex: 1;
    min-width: 0;
  }
</style>
