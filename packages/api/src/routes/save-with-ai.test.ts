// guardar en la biblioteca lo que el agente propone (texto o foto): una receta (un plato o una comida que se repite) o unos alimentos, añadir
// ingredientes a una receta, y registrar por platos o con un alimento que no estaba en ninguna base. los nuevos pasan a ser propios al confirmar, marcados si los estimó la
// ia; un fallo al confirmar no deja nada a medias
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { FakeDaemon } from '@platform/runner-host/testing';
import { V0_RESULT_STATUS } from '@platform/runner-protocol';
import {
  MEAL_LIBRARY_LIMITS,
  type DayLogResponse,
  type FoodDetail,
  type MealEstimateConfirm,
  type MealEstimateConfirmed,
  type MealEstimateGoal,
  type MealEstimatesResponse,
  type MealEstimateView,
  type ProposedFood,
  type RecipesResponse,
  type UserFood,
  type UserFoodsResponse,
} from '@jevi/contracts';
import app from '../app.js';
import { createUserFood } from '../queries/user-foods.js';
import type { AgentExt } from '../services/agent/host.js';
import { AGENT_TOOL, SESSION_COOKIE } from '../constants.js';
import { agentTestEnv, callTool, claim, confirmedDaemon, grantAiConsent } from '../testing/agent-env.js';
import { testUser } from '../testing/hevy-env.js';
import { FIXTURE_FOODS } from '../testing/nutrition-env.js';

const env = agentTestEnv('jevi-save-ai-');
after(env.cleanup);
const { host } = env;

const DAY = '2026-12-10';
const EAN = '8480000160164';
const WRITE = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const cookie = (token: string) => ({ cookie: `${SESSION_COOKIE}=${token}` });
const read = async <T>(token: string, path: string) => (await (await app.request(path, { headers: cookie(token) })).json()) as T;
const send = (token: string, method: string, path: string, body: unknown) => app.request(path, { method, headers: { ...cookie(token), ...WRITE }, body: JSON.stringify(body) });

// 4·20 + 4·50 + 9·10 = 370 kcal
const GRANOLA = { name: 'Granola de la abuela', origin: 'estimated', per100: { kcal: 370, protein: 20, carbs: 50, fat: 10 } } as const;
const POWDER = { name: 'Proteína en polvo', brand: 'Acme', ean: EAN, serving_g: 30, origin: 'label', per100: { kcal: 390, protein: 80, carbs: 7, fat: 4.5, salt: 0.6 } } as const;
const grams = (est: number) => ({ est, low: est, high: est });
const chicken = (est: number) => ({ ref: FIXTURE_FOODS.chicken, grams: grams(est), basis: 'stated' });
const granola = (est: number) => ({ ref: 'new:0', grams: grams(est), basis: 'stated' });
const on = <T extends object>(plate: string, items: readonly T[]) => items.map((item) => ({ ...item, plate }));

type User = { userId: number; token: string; daemon: FakeDaemon<AgentExt> };
async function agentUser(sub: string): Promise<User> {
  const user = testUser(sub);
  grantAiConsent(user.userId);
  return { ...user, daemon: await confirmedDaemon(host, user.userId) };
}

// pide con `goal` y reclama el run, con un alimento ya visto por él
async function request(user: User, goal: MealEstimateGoal, seen: string = FIXTURE_FOODS.chicken) {
  const res = await send(user.token, 'POST', '/api/meal-estimates', { localDate: DAY, slot: 'breakfast', goal, input: 'text', text: 'mi desayuno de siempre' });
  assert.equal(res.status, 202);
  const { id } = (await res.json()) as MealEstimateView;
  const { run, token } = await claim(host, user.daemon);
  const see = (ref: string) => callTool(host, token, AGENT_TOOL.foodGet, { ref });
  await see(seen);
  const propose = (input: unknown) => callTool(host, token, AGENT_TOOL.proposeMeal, input);
  const finish = async () => {
    await user.daemon.result(run.id, { segment: run.segment, status: V0_RESULT_STATUS.done, result: 'ok', model: 'sonnet' });
    return (await read<MealEstimatesResponse>(user.token, `/api/meal-estimates?date=${DAY}`)).estimates.find((estimate) => estimate.id === id)!;
  };
  const confirm = (body: Partial<MealEstimateConfirm>) => send(user.token, 'POST', `/api/meal-estimates/${id}/confirm`, { items: [], ...body });
  return { id, run, see, propose, finish, confirm };
}

const reviewed = (food: ProposedFood, index = 0) => {
  const { origin: _, ...input } = food;
  return { index, ...input };
};
const foodsOf = async (user: User) => (await read<UserFoodsResponse>(user.token, '/api/foods/mine')).foods;
const dayOf = (user: User) => read<DayLogResponse>(user.token, `/api/days/${DAY}`);

test('guardar una comida que se repite, como receta de una ración: un alimento que no está en ninguna base pasa a propio, marcado, y el día no cambia', async () => {
  const user = await agentUser('save-meal');
  const { run, propose, finish, confirm } = await request(user, 'recipe');
  assert.ok(run.prompt.includes('a meal they repeat') && run.prompt.includes('new:0'));

  const rejected = async (input: unknown, issue: string) => {
    const result = await propose(input);
    assert.ok(!result.ok && result.text.includes(issue), `${issue}: ${result.ok ? 'aceptada' : result.text}`);
  };
  const meal = { name: 'Desayuno', servings: 1, foods: [GRANOLA], items: [chicken(100), granola(60)] };
  await rejected({ ...meal, name: undefined }, 'name: missing');
  await rejected({ ...meal, items: [] }, 'items: missing');
  await rejected({ ...meal, items: [chicken(100)] }, 'foods[0]: unused_food');
  await rejected({ ...meal, items: [{ ...granola(60), ref: 'new:4' }] }, 'items[0]: ungrounded');
  await rejected({ ...meal, foods: [{ ...GRANOLA, per100: { ...GRANOLA.per100, kcal: 200 } }] }, 'foods[0]: energy_mismatch');
  await rejected({ ...meal, foods: [{ ...GRANOLA, per100: { kcal: 700, protein: 60, carbs: 60, fat: 24 } }] }, 'foods[0]: implausible');
  await rejected({ ...meal, foods: [{ ...GRANOLA, ean: '123' }] }, 'foods[0]: invalid_ean');

  const proposed = await propose(meal);
  assert.ok(proposed.ok, 'text' in proposed ? proposed.text : '');
  assert.equal(proposed.data.totals.kcal, 121 + 222, 'en código, también con el alimento nuevo');
  const { proposal, goal } = await finish();
  assert.deepEqual([goal, proposal!.name, proposal!.items.map((item) => item.ref)], ['recipe', 'Desayuno', [FIXTURE_FOODS.chicken, 'new:0']]);

  const items = [{ index: 0, grams: 120 }, { index: 1, grams: 50 }];
  const foods = [reviewed(proposal!.foods[0]!)];
  assert.equal((await confirm({ items, foods, servings: 1 })).status, 400, 'sin nombre');
  assert.equal((await confirm({ items, name: 'Desayuno', servings: 1 })).status, 400, 'sin el alimento nuevo de una línea');
  const body = { items, foods, name: 'Mi desayuno', servings: 1 };
  assert.equal((await confirm(body)).status, 201);

  const [saved] = (await read<RecipesResponse>(user.token, '/api/recipes')).recipes;
  const [own] = await foodsOf(user);
  assert.deepEqual([own!.name, own!.estimated], [GRANOLA.name, true]);
  assert.deepEqual([saved!.name, saved!.servingG, saved!.items.map((item) => [item.ref, item.grams])], ['Mi desayuno', 170, [[FIXTURE_FOODS.chicken, 120], [own!.ref, 50]]]);
  assert.deepEqual((await dayOf(user)).meals, [], 'guardar no registra');
  assert.equal((await read<FoodDetail>(user.token, `/api/foods/item?ref=${own!.ref}`)).estimated, true);
  assert.equal((await confirm(body)).status, 409, 'ya cerrada');

  const again = await request(user, 'log');
  const repeated = await again.propose({ foods: [GRANOLA], items: on('Granola', [granola(60)]) });
  assert.ok(!repeated.ok && repeated.text.includes('foods[0]: existing_food'), 'la que ya tiene no se crea otra vez');

  const { id: _, ref: __, estimated: ___, ...input } = own!;
  const edited = (await (await send(user.token, 'PUT', `/api/foods/mine/${own!.id}`, input)).json()) as UserFood;
  assert.equal(edited.estimated, false, 'editado a mano deja de ser una estimación');
});

test('guardar una receta: gramos de la tanda entera, raciones del titular, y una receta dentro entra como sus ingredientes', async () => {
  const user = await agentUser('save-recipe');
  const first = await request(user, 'recipe');
  assert.ok(first.run.prompt.includes('for the whole batch'));
  const recipe = { name: 'Pollo al horno', items: [chicken(2600)], servings: 6 };
  const missing = await first.propose({ ...recipe, servings: undefined });
  assert.ok(!missing.ok && missing.text.includes('servings: missing'));
  const tiny = await first.propose({ ...recipe, cooked_weight_g: 1 });
  assert.ok(!tiny.ok && tiny.text.includes('cooked_weight_g: implausible'));
  const proposed = await first.propose(recipe);
  assert.ok(proposed.ok, 'más de MAX_ITEM_KCAL en un ingrediente vale: es la tanda');
  assert.deepEqual(proposed.data.warnings, [], 'ni se compara con una ración');
  await first.finish();
  assert.equal((await first.confirm({ items: [{ index: 0, grams: 2600 }], name: recipe.name })).status, 400, 'sin raciones');
  assert.equal((await first.confirm({ items: [{ index: 0, grams: 2600 }], name: recipe.name, servings: 8 })).status, 201);
  const [saved] = (await read<RecipesResponse>(user.token, '/api/recipes')).recipes;
  assert.deepEqual([saved!.name, saved!.servings, saved!.servingG], [recipe.name, 8, 325]);

  const second = await request(user, 'recipe', saved!.ref);
  await second.see(FIXTURE_FOODS.chicken);
  assert.ok((await second.propose({ name: 'Con arroz', servings: 1, items: [{ ...chicken(325), ref: saved!.ref }, chicken(100)] })).ok);
  await second.finish();
  assert.equal((await second.confirm({ items: [{ index: 0, grams: 325 }], name: 'Una ración', servings: 1 })).status, 201);
  const inner = (await read<RecipesResponse>(user.token, '/api/recipes')).recipes.find((other) => other.name === 'Una ración');
  assert.deepEqual(inner!.items.map((item) => [item.ref, item.grams]), [[FIXTURE_FOODS.chicken, 325]]);
});

test('guardar alimentos: los de una etiqueta entran como están escritos, con lo que el titular corrige', async () => {
  const user = await agentUser('save-food');
  const { run, propose, finish, confirm } = await request(user, 'food');
  assert.ok(run.prompt.includes('foods of their own') && !run.prompt.includes('4. Estimate the grams'));
  const none = await propose({ items: [chicken(100)] });
  assert.ok(!none.ok && none.text.includes('foods: missing'));
  const odd = await propose({ foods: [{ ...POWDER, per100: { ...POWDER.per100, kcal: 200 } }] });
  assert.ok(odd.ok && odd.data.foods[0].hint, 'una etiqueta que no cuadra avisa, no se rechaza');
  assert.ok((await propose({ foods: [POWDER, GRANOLA] })).ok);
  const { proposal } = await finish();
  assert.deepEqual([proposal!.items, proposal!.name], [[], null]);

  const [powder] = proposal!.foods;
  assert.equal((await confirm({ foods: [] })).status, 400);
  assert.equal((await confirm({ foods: [{ ...reviewed(powder!), servingG: 25 }] })).status, 201);
  assert.deepEqual(
    (await foodsOf(user)).map((food) => [food.name, food.brand, food.ean, food.servingG, food.per100.salt, food.estimated]),
    [[POWDER.name, POWDER.brand, EAN, 25, 0.6, false]],
    'solo el que se quedó, sin marca',
  );

  const again = await request(user, 'food');
  const repeated = await again.propose({ foods: [POWDER] });
  assert.ok(!repeated.ok && repeated.text.includes('foods[0]: existing_food'));
});

test('registrar con un alimento nuevo lo crea y lo registra; si algo falla, ni lo uno ni lo otro', async () => {
  const user = await agentUser('save-log');
  const { propose, finish, confirm } = await request(user, 'log');
  const second = { ...POWDER, name: 'Otra proteína' };
  assert.ok((await propose({ foods: [POWDER, second], items: on('Batido', [granola(30), { ...granola(30), ref: 'new:1' }]) })).ok);
  const foods = (await finish()).proposal!.foods.map(reviewed);
  const items = [{ index: 0, grams: 30 }, { index: 1, grams: 30 }];

  const duplicate = await confirm({ items, foods });
  assert.deepEqual([duplicate.status, await duplicate.json()], [409, { error: 'duplicate_ean' }]);
  assert.deepEqual([await foodsOf(user), (await dayOf(user)).meals], [[], []], 'el primero tampoco se queda');

  assert.equal((await confirm({ items, foods: [foods[0]!, { ...foods[1]!, ean: null }] })).status, 201, 'y la propuesta sigue abierta');
  const refs = (await foodsOf(user)).map((food) => food.ref).sort();
  assert.deepEqual((await dayOf(user)).meals.flatMap((meal) => meal.items.map((item) => item.ref)).sort(), refs);
  assert.equal(refs.length, 2);
});

test('lo registrado se agrupa en platos: cada uno, una comida con su nombre y sus ingredientes, y un alimento suelto sin él', async () => {
  const user = await agentUser('save-plates');
  const { run, see, propose, finish, confirm } = await request(user, 'log');
  await see(FIXTURE_FOODS.banana);
  assert.ok(run.prompt.includes('Give every item its plate'));
  const banana = (est: number) => ({ ...chicken(est), ref: FIXTURE_FOODS.banana });
  const loose = await propose({ items: [chicken(100)] });
  assert.ok(!loose.ok && loose.text.includes('items[0].plate: missing'));
  assert.ok((await propose({ items: [...on('Ensalada', [chicken(100), banana(50)]), ...on('Plátano', [banana(120)])] })).ok);
  assert.deepEqual((await finish()).proposal!.items.map((item) => item.plate), ['Ensalada', 'Ensalada', 'Plátano']);
  assert.equal((await confirm({ items: [{ index: 0, grams: 90 }, { index: 1, grams: 50 }, { index: 2, grams: 120 }] })).status, 201);

  const plates = async () => (await dayOf(user)).meals.map((meal) => [meal.slot, meal.name, meal.items.map((item) => item.grams)]);
  assert.deepEqual(await plates(), [['breakfast', 'Ensalada', [90, 50]], ['breakfast', null, [120]]]);

  const [salad, fruit] = (await dayOf(user)).meals;
  const [first, second] = salad!.items;
  const path = `/api/meals/${salad!.id}`;
  const other = testUser('save-plates-other');
  const items = [{ id: first!.id, grams: 180 }];
  assert.equal((await send(other.token, 'PUT', path, { slot: 'lunch', items })).status, 404);
  assert.equal((await send(other.token, 'DELETE', path, undefined)).status, 404);
  assert.equal((await send(user.token, 'PUT', path, { slot: 'lunch', items: [] })).status, 400, 'sin ingredientes se borra, no se vacía');
  assert.equal((await send(user.token, 'PUT', path, { slot: 'lunch', items: [...items, { id: fruit!.items[0]!.id }] })).status, 404, 'una línea de otra comida');
  assert.equal((await send(user.token, 'PUT', path, { slot: 'lunch', items: [{ id: second!.id }, { id: first!.id, grams: 5000 }] })).status, 422);
  assert.deepEqual(await plates(), [['breakfast', 'Ensalada', [90, 50]], ['breakfast', null, [120]]], 'nada a medias');

  const kcal = first!.nutrients.kcal;
  assert.equal((await send(user.token, 'PUT', path, { slot: 'lunch', items: [...items, { id: second!.id }] })).status, 204);
  assert.deepEqual(await plates(), [['lunch', 'Ensalada', [180, 50]], ['breakfast', null, [120]]]);
  assert.ok(Math.abs((await dayOf(user)).meals[0]!.items[0]!.nutrients.kcal - kcal * 2) < 1e-6);
  assert.equal((await send(user.token, 'PUT', path, { slot: 'lunch', items: [{ id: first!.id }] })).status, 204);
  assert.deepEqual((await plates())[0], ['lunch', 'Ensalada', [180]]);
  assert.equal((await send(user.token, 'DELETE', path, undefined)).status, 204);
  assert.deepEqual(await plates(), [['breakfast', null, [120]]]);
});

test('ingredientes para la receta que se edita: no salen en el día, y al confirmar vuelven resueltos sin guardar ninguna receta', async () => {
  const user = await agentUser('save-ingredients');
  const { id, run, propose, finish, confirm } = await request(user, 'ingredients');
  assert.ok(run.prompt.includes('ingredients to add to it') && !run.prompt.includes('such as cooking oil'));
  const pending = async () => (await read<MealEstimatesResponse>(user.token, '/api/meal-estimates?goal=ingredients')).estimates.map((estimate) => estimate.id);
  assert.deepEqual(await pending(), [id]);
  const proposed = await propose({ foods: [GRANOLA], items: [chicken(2600), granola(60)] });
  assert.ok(proposed.ok && !proposed.data.warnings.length, 'gramos de la tanda entera');
  assert.equal(await finish(), undefined, 'no es de ningún día');
  const { proposal } = (await read<MealEstimatesResponse>(user.token, '/api/meal-estimates?goal=ingredients')).estimates[0]!;
  assert.equal((await confirm({ items: [{ index: 0, grams: 0.5 }] })).status, 400);
  const res = await confirm({ items: [{ index: 0, grams: 2600 }, { index: 1, grams: 50 }], foods: [reviewed(proposal!.foods[0]!)] });
  assert.equal(res.status, 201);
  const { ingredients, meals } = (await res.json()) as MealEstimateConfirmed;
  const [own] = await foodsOf(user);
  assert.deepEqual([ingredients.map((item) => [item.ref, item.grams]), meals], [[[FIXTURE_FOODS.chicken, 2600], [own!.ref, 50]], []]);
  assert.equal(ingredients[1]!.nutrients.kcal, 185);
  assert.deepEqual([await pending(), (await read<RecipesResponse>(user.token, '/api/recipes')).recipes], [[], []]);
});

test('con la biblioteca llena no se crea ningún alimento', async () => {
  const user = await agentUser('save-full');
  const { propose, finish, confirm } = await request(user, 'food');
  assert.ok((await propose({ foods: [GRANOLA] })).ok);
  const food = (await finish()).proposal!.foods[0]!;
  Array.from({ length: MEAL_LIBRARY_LIMITS.userFoods }, (_, i) => createUserFood(user.userId, { name: `alimento ${i}`, per100: food.per100 }));
  const res = await confirm({ foods: [reviewed(food)] });
  assert.deepEqual([res.status, await res.json()], [409, { error: 'library_full' }]);
});
