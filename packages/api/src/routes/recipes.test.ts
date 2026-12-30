// recetas contra la api entera y un foods.sqlite de juguete: nutrientes por ración calculados de la foto de cada
// ingrediente, peso cocinado, la receta como alimento (ficha, búsqueda y registro por raciones), una comida que se repite
// (guardada de un día o de unas líneas), partir una ración en sus alimentos, reemplazo sin tocar lo registrado,
// ingredientes que no valen, tope por titular y aislamiento entre titulares
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { MEAL_LIBRARY_LIMITS, type DayLogResponse, type FoodDetail, type FoodSearchResponse, type Recipe, type RecipesResponse, type UserFood } from '@jevi/contracts';
import app from '../app.js';
import { createRecipe } from '../queries/recipes.js';
import { testUser } from '../testing/hevy-env.js';
import { FIXTURE_FOODS, nutritionTestEnv } from '../testing/nutrition-env.js';
import { MAX_MEAL_ITEMS, SESSION_COOKIE } from '../constants.js';

const { cleanup } = nutritionTestEnv('jevi-recipes-routes-');
after(cleanup);

const DAY = '2026-12-18';
const WRITE = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const cookie = (token: string) => ({ cookie: `${SESSION_COOKIE}=${token}` });
const get = (token: string, path: string) => app.request(path, { headers: cookie(token) });
const send = (token: string, method: string, path: string, body?: unknown) =>
  app.request(path, { method, headers: { ...cookie(token), ...WRITE }, body: body === undefined ? undefined : JSON.stringify(body) });
const close = (actual: number | null | undefined, expected: number) => assert.ok(actual != null && Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);

// pollo 121 kcal/100 g, plátano 90,5
const STEW = { name: 'Pollo con plátano', servings: 2, items: [{ ref: FIXTURE_FOODS.chicken, grams: 300 }, { ref: FIXTURE_FOODS.banana, grams: 100 }] };
const STEW_KCAL = 3 * 121 + 90.5;

test('una receta reparte la foto de sus ingredientes por ración y se registra como un alimento más', async () => {
  const { token } = testUser('recipes-owner');
  const res = await send(token, 'POST', '/api/recipes', STEW);
  assert.equal(res.status, 201);
  const recipe = (await res.json()) as Recipe;
  assert.equal(recipe.ref, `recipe:${recipe.id}`);
  assert.deepEqual(
    recipe.items.map((item) => [item.ref, item.source, item.grams]),
    [
      [FIXTURE_FOODS.chicken, 'ciqual', 300],
      [FIXTURE_FOODS.banana, 'ciqual', 100],
    ],
  );
  assert.equal(recipe.cookedWeightG, null);
  assert.equal(recipe.weightG, 400);
  assert.equal(recipe.servingG, 200);
  close(recipe.totals.kcal, STEW_KCAL);
  close(recipe.perServing.kcal, STEW_KCAL / 2);
  close(recipe.per100.kcal, STEW_KCAL / 4);
  close(recipe.totals.fiber, 2.7);

  assert.deepEqual(((await (await get(token, '/api/recipes')).json()) as RecipesResponse).recipes.map((r) => r.id), [recipe.id]);
  assert.deepEqual(await (await get(token, `/api/recipes/${recipe.id}`)).json(), recipe);

  const detail = (await (await get(token, `/api/foods/item?ref=${recipe.ref}`)).json()) as FoodDetail;
  assert.deepEqual([detail.source, detail.name, detail.servingG, detail.portions], ['recipe', STEW.name, 200, []]);
  const search = (await (await get(token, '/api/foods/search?q=pollo')).json()) as FoodSearchResponse;
  assert.equal(search.results[0]?.ref, recipe.ref, 'las recetas van antes que los alimentos de referencia');

  const logged = await send(token, 'POST', '/api/meals', { localDate: DAY, slot: 'dinner', items: [{ ref: recipe.ref, grams: recipe.servingG, basis: 'portion' }] });
  assert.equal(logged.status, 201);
  const item = ((await logged.json()) as DayLogResponse).meals[0]?.items[0];
  assert.deepEqual([item?.ref, item?.source, item?.name, item?.basis], [recipe.ref, 'recipe', STEW.name, 'portion']);
  close(item?.nutrients.kcal, STEW_KCAL / 2);
  assert.equal(item?.servings, 1);
  const again = (await (await get(token, '/api/foods/search?q=pollo&slot=lunch')).json()) as FoodSearchResponse;
  assert.deepEqual(again.results[0]?.last, { grams: 200, basis: 'portion', servings: 1 });
});

test('reemplazarla con su peso cocinado cambia la ración pero no lo ya registrado; borrarla tampoco', async () => {
  const { token } = testUser('recipes-replace');
  const recipe = (await (await send(token, 'POST', '/api/recipes', STEW)).json()) as Recipe;
  await send(token, 'POST', '/api/meals', { localDate: DAY, slot: 'lunch', items: [{ ref: recipe.ref, grams: 100, basis: 'grams' }] });

  const res = await send(token, 'PUT', `/api/recipes/${recipe.id}`, { ...STEW, servings: 4, cookedWeightG: 800, items: [{ ref: FIXTURE_FOODS.chicken, grams: 300 }] });
  assert.equal(res.status, 200);
  const replaced = (await res.json()) as Recipe;
  assert.deepEqual([replaced.id, replaced.items.length, replaced.weightG, replaced.servingG], [recipe.id, 1, 800, 200]);
  close(replaced.per100.kcal, (3 * 121) / 8);

  const before = (await (await get(token, `/api/days/${DAY}`)).json()) as DayLogResponse;
  close(before.totals.kcal, STEW_KCAL / 4);
  assert.equal((await send(token, 'DELETE', `/api/recipes/${recipe.id}`)).status, 204);
  assert.equal((await get(token, `/api/recipes/${recipe.id}`)).status, 404);
  assert.equal((await get(token, `/api/foods/item?ref=${recipe.ref}`)).status, 404);
  assert.deepEqual(await (await get(token, `/api/days/${DAY}`)).json(), before, 'lo registrado guarda su foto');
});

test('una receta dentro de otra entra como sus ingredientes; un alimento que no existe no entra, y se validan raciones y líneas', async () => {
  const { token } = testUser('recipes-invalid');
  const recipe = (await (await send(token, 'POST', '/api/recipes', STEW)).json()) as Recipe;
  const nested = (await (await send(token, 'POST', '/api/recipes', { ...STEW, name: 'Doble', items: [{ ref: recipe.ref, grams: 100 }] })).json()) as Recipe;
  assert.deepEqual(nested.items.map((item) => [item.ref, item.grams]), [[FIXTURE_FOODS.chicken, 75], [FIXTURE_FOODS.banana, 25]]);
  close(nested.totals.kcal, STEW_KCAL / 4);
  assert.equal((await send(token, 'POST', '/api/recipes', { ...STEW, items: [{ ref: 'ciqual:99999', grams: 100 }] })).status, 422);
  const tiny = [{ ...STEW, servings: 1e-305 }, { ...STEW, servings: 0.05 }, { ...STEW, cookedWeightG: 5e-324 }, { ...STEW, items: [{ ref: FIXTURE_FOODS.chicken, grams: 0.5 }] }];
  for (const body of [{ ...STEW, servings: 0 }, { ...STEW, items: [] }, { ...STEW, name: ' ' }, { ...STEW, cookedWeightG: -1 }, { ...STEW, extra: 1 }, ...tiny]) {
    assert.equal((await send(token, 'POST', '/api/recipes', body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await send(token, 'PUT', '/api/recipes/0', STEW)).status, 400);
});

test('un por 100 g imposible no se guarda, y una receta rota de antes no llega a lo registrado', async () => {
  const { userId, token } = testUser('recipes-finite');
  // 500 g de pollo en 1 g cocinado: más de 60 000 kcal por 100 g
  const dense = await send(token, 'POST', '/api/recipes', { ...STEW, cookedWeightG: 1, items: [{ ref: FIXTURE_FOODS.chicken, grams: 500 }] });
  assert.deepEqual([dense.status, await dense.json()], [422, { error: 'too_much_energy' }]);
  // guardada sin pasar por la validación: proteína sin energía y un peso denormal dan una proteína infinita
  const item = { foodRef: FIXTURE_FOODS.chicken, source: 'ciqual' as const, name: 'proteína', brand: null, grams: 10, nutrients: { kcal: 0, protein: 10, carbs: 0, fat: 0, fiber: null, sugars: null, satFat: null, salt: null, alcohol: null } };
  const broken = createRecipe(userId, { name: 'Rota', servings: 1, cookedWeightG: 5e-324 }, [item]);
  const logged = await send(token, 'POST', '/api/meals', { localDate: DAY, slot: 'lunch', items: [{ ref: `recipe:${broken}`, grams: 100, basis: 'grams' }] });
  assert.deepEqual([logged.status, await logged.json()], [422, { error: 'too_much_energy' }]);
  assert.deepEqual(((await (await get(token, `/api/days/${DAY}`)).json()) as DayLogResponse).meals, []);
});

test('el tope de recetas por titular devuelve library_full', async () => {
  const { userId, token } = testUser('recipes-full');
  const item = { foodRef: FIXTURE_FOODS.chicken, source: 'ciqual', name: 'Pollo', brand: null, grams: 100, nutrients: { kcal: 121, protein: 23, carbs: 0, fat: 3, fiber: null, sugars: null, satFat: null, salt: null, alcohol: null } } as const;
  Array.from({ length: MEAL_LIBRARY_LIMITS.recipes }, (_, i) => createRecipe(userId, { name: `Receta ${i}`, servings: 1, cookedWeightG: null }, [item]));
  const res = await send(token, 'POST', '/api/recipes', STEW);
  assert.deepEqual([res.status, await res.json()], [409, { error: 'library_full' }]);
});

test('las recetas de otro titular no se ven, no se tocan y no se registran', async () => {
  const owner = testUser('recipes-isolation-owner');
  const other = testUser('recipes-isolation-other');
  const recipe = (await (await send(owner.token, 'POST', '/api/recipes', STEW)).json()) as Recipe;
  assert.deepEqual(((await (await get(other.token, '/api/recipes')).json()) as RecipesResponse).recipes, []);
  assert.equal((await get(other.token, `/api/recipes/${recipe.id}`)).status, 404);
  assert.equal((await send(other.token, 'PUT', `/api/recipes/${recipe.id}`, STEW)).status, 404);
  assert.equal((await send(other.token, 'DELETE', `/api/recipes/${recipe.id}`)).status, 404);
  assert.equal((await get(other.token, `/api/foods/item?ref=${recipe.ref}`)).status, 404);
  const logged = await send(other.token, 'POST', '/api/meals', { localDate: DAY, slot: 'lunch', items: [{ ref: recipe.ref, grams: 100, basis: 'grams' }] });
  assert.equal(logged.status, 422);
  assert.equal((await send(other.token, 'POST', '/api/recipes', { ...STEW, items: [{ ref: recipe.ref, grams: 100 }] })).status, 422, 'tampoco como ingrediente');
  assert.ok(!((await (await get(other.token, '/api/foods/search?q=platano')).json()) as FoodSearchResponse).results.some((hit) => hit.source === 'recipe'));
  assert.equal((await get(owner.token, `/api/recipes/${recipe.id}`)).status, 200);
});

const nutrients = (kcal: number) => ({ kcal, protein: 0, carbs: 0, fat: 0, fiber: null, sugars: null, satFat: null, salt: null, alcohol: null });
const dayOf = async (token: string, day = DAY) => (await (await get(token, `/api/days/${day}`)).json()) as DayLogResponse;
const NEXT_DAY = '2026-12-19';

async function logBreakfast(token: string) {
  const food = (await (await send(token, 'POST', '/api/foods/mine', { name: 'Tostada con tomate', per100: nutrients(200), servingG: 80 })).json()) as UserFood;
  await send(token, 'POST', '/api/meals', { localDate: DAY, slot: 'breakfast', items: [{ ref: FIXTURE_FOODS.banana, grams: 120, basis: 'portion' }, { ref: food.ref, grams: 80, basis: 'portion' }] });
  await send(token, 'POST', '/api/meals', { localDate: DAY, slot: 'breakfast', items: [{ name: 'Café con leche', nutrients: nutrients(60) }] });
  return food;
}
const BREAKFAST_KCAL = 1.2 * 90.5 + 160 + 60;

test('lo registrado en un momento se guarda como receta de una ración, se repite en una línea y se parte en sus alimentos', async () => {
  const { token } = testUser('recipes-day');
  const food = await logBreakfast(token);
  const res = await send(token, 'POST', '/api/recipes', { name: 'Desayuno de siempre', localDate: DAY, slot: 'breakfast' });
  assert.equal(res.status, 201);
  const recipe = (await res.json()) as Recipe;
  assert.deepEqual([recipe.servings, recipe.weighed, recipe.lastUsedAt], [1, false, null]);
  assert.deepEqual(
    recipe.items.map((item) => [item.source, item.ref, item.grams]),
    [
      ['ciqual', FIXTURE_FOODS.banana, 120],
      ['user', food.ref, 80],
      ['manual', null, null],
    ],
  );
  close(recipe.totals.kcal, BREAKFAST_KCAL);
  assert.equal(((await (await get(token, `/api/foods/item?ref=${recipe.ref}`)).json()) as FoodDetail).servingsOnly, true, 'un café sin peso: solo raciones');

  // la foto no sigue al alimento editado
  await send(token, 'PUT', `/api/foods/mine/${food.id}`, { name: 'Tostada con tomate', per100: nutrients(400), servingG: 80 });
  await send(token, 'POST', '/api/meals', { localDate: NEXT_DAY, slot: 'snack', items: [{ ref: recipe.ref, grams: recipe.servingG, basis: 'portion' }] });
  const [line] = (await dayOf(token, NEXT_DAY)).meals[0]!.items;
  close(line!.servings, 1);
  close(line!.nutrients.kcal, BREAKFAST_KCAL);
  const [used] = ((await (await get(token, '/api/recipes')).json()) as RecipesResponse).recipes;
  assert.ok(used?.lastUsedAt, 'se apunta cuándo se usó');

  // media ración, corregida en el día, y partida
  await send(token, 'PATCH', `/api/meal-items/${line!.id}`, { grams: line!.grams! / 2 });
  close((await dayOf(token, NEXT_DAY)).meals[0]!.items[0]!.servings, 0.5);
  assert.equal((await send(testUser('recipes-day-other').token, 'POST', `/api/meal-items/${line!.id}/split`)).status, 404);
  assert.equal((await send(token, 'POST', `/api/meal-items/${line!.id}/split`)).status, 204);
  const split = await dayOf(token, NEXT_DAY);
  assert.deepEqual(
    split.meals.map((meal) => [meal.slot, meal.items.map((item) => [item.ref, item.grams, item.basis, item.servings])]),
    [['snack', [[FIXTURE_FOODS.banana, 60, 'grams', null], [food.ref, 40, 'grams', null], [null, null, 'manual', null]]]],
  );
  close(split.totals.kcal, BREAKFAST_KCAL / 2);
  assert.equal((await send(token, 'POST', `/api/meal-items/${split.meals[0]!.items[0]!.id}/split`)).status, 404, 'solo una receta se parte');
});

test('una receta registrada ese día entra en la nueva como sus ingredientes, y si ya no existe, como una línea', async () => {
  const { token } = testUser('recipes-day-nested');
  const stew = (await (await send(token, 'POST', '/api/recipes', STEW)).json()) as Recipe;
  await send(token, 'POST', '/api/meals', { localDate: DAY, slot: 'lunch', items: [{ ref: stew.ref, grams: stew.servingG, basis: 'portion' }] });
  const save = async (name: string) => (await (await send(token, 'POST', '/api/recipes', { name, localDate: DAY, slot: 'lunch' })).json()) as Recipe;
  assert.deepEqual((await save('Con receta')).items.map((item) => [item.ref, item.grams]), [[FIXTURE_FOODS.chicken, 150], [FIXTURE_FOODS.banana, 50]]);
  const [line] = (await dayOf(token)).meals[0]!.items;
  await send(token, 'DELETE', `/api/recipes/${stew.id}`);
  assert.equal((await send(token, 'POST', `/api/meal-items/${line!.id}/split`)).status, 404, 'sin su receta no se sabe en qué partirla');
  const orphan = await save('Sin receta');
  assert.deepEqual(orphan.items.map((item) => [item.ref, item.source, item.name, item.grams]), [[null, 'manual', STEW.name, 200]]);
  close(orphan.totals.kcal, STEW_KCAL / 2);
});

test('un momento vacío no se guarda, ni uno con más líneas de las que caben; el cuerpo se valida', async () => {
  const { token } = testUser('recipes-day-invalid');
  const save = (body: object) => send(token, 'POST', '/api/recipes', { name: 'X', localDate: DAY, slot: 'dinner', ...body });
  assert.equal((await save({})).status, 404);
  for (const body of [{ name: '' }, { localDate: '2026-02-30' }, { slot: 'brunch' }, { items: STEW.items }]) assert.equal((await save(body)).status, 400, JSON.stringify(body));
  const lines = (count: number) => Array.from({ length: count }, (_, i) => ({ name: `Línea ${i}`, nutrients: nutrients(10) }));
  for (const count of [MAX_MEAL_ITEMS, MEAL_LIBRARY_LIMITS.recipeItems - MAX_MEAL_ITEMS + 1]) await send(token, 'POST', '/api/meals', { localDate: DAY, slot: 'dinner', items: lines(count) });
  const res = await save({});
  assert.deepEqual([res.status, await res.json()], [422, { error: 'too_many_items' }]);
  assert.deepEqual(((await (await get(token, '/api/recipes')).json()) as RecipesResponse).recipes, []);
});

test('una línea sin alimento detrás se conserva al editar la receta', async () => {
  const { token } = testUser('recipes-manual');
  const items = [{ ref: FIXTURE_FOODS.banana, grams: 100 }, { name: 'Café', grams: null, nutrients: nutrients(60) }];
  const recipe = (await (await send(token, 'POST', '/api/recipes', { name: 'Merienda', servings: 1, items })).json()) as Recipe;
  const res = await send(token, 'PUT', `/api/recipes/${recipe.id}`, { name: 'Merienda', servings: 2, items });
  assert.equal(res.status, 200);
  const edited = (await res.json()) as Recipe;
  close(edited.perServing.kcal, (90.5 + 60) / 2);
  assert.deepEqual(edited.items.map((item) => item.source), ['ciqual', 'manual']);
});
