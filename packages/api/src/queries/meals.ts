// registro de comidas por titular: comidas y sus líneas (con la foto de nutrientes), la completitud declarada de cada
// día y lo último registrado (recientes y productos de off ya usados, para la búsqueda)
import { and, asc, desc, eq, gt, inArray, isNotNull, max, notInArray, sql } from 'drizzle-orm';
import { CONFIRMED_MEAL, MAX_ITEM_KCAL, pickNutrients, scaleNutrients, type DayCompleteness, type FoodRef, type ItemSource, type LoggedAmount, type MealItemBasis, type MealItemPatch, type MealSlot, type Nutrients, type PlateUpdate } from '@jevi/contracts';
import { getDb } from '../db/connection.js';
import { dayLog, meal, mealItem, type MealItemRow } from '../db/schema.js';

export interface NewMealItem {
  foodRef: FoodRef | null;
  source: ItemSource;
  name: string;
  brand: string | null;
  grams: number | null;
  basis: MealItemBasis;
  // de una receta: cuántas raciones
  servings?: number | null;
  nutrients: Nutrients;
}

export interface NewMeal {
  localDate: string;
  slot: MealSlot;
  // el de un plato
  name?: string | null;
  eatenAt: Date | null;
}

export const createMeal = (userId: number, newMeal: NewMeal, items: readonly NewMealItem[]): number =>
  getDb().transaction((tx) => {
    const { id } = tx
      .insert(meal)
      .values({ userId, ...newMeal, status: CONFIRMED_MEAL, createdAt: new Date() })
      .returning({ id: meal.id })
      .get();
    tx.insert(mealItem)
      .values(items.map(({ nutrients, ...item }) => ({ userId, mealId: id, ...item, ...nutrients })))
      .run();
    return id;
  });

export interface DayMealRow {
  id: number;
  slot: MealSlot;
  name: string | null;
  items: MealItemRow[];
}

// comidas confirmadas del día con sus líneas, en el orden en que se registraron
export function listDayMeals(userId: number, localDate: string): DayMealRow[] {
  const rows = getDb()
    .select({ meal: { id: meal.id, slot: meal.slot, name: meal.name }, item: mealItem })
    .from(meal)
    .innerJoin(mealItem, eq(mealItem.mealId, meal.id))
    .where(and(eq(meal.userId, userId), eq(mealItem.userId, userId), eq(meal.localDate, localDate), eq(meal.status, CONFIRMED_MEAL)))
    .orderBy(asc(meal.id), asc(mealItem.id))
    .all();
  const meals = new Map<number, DayMealRow>();
  rows.forEach(({ meal: m, item }) => {
    const entry = meals.get(m.id) ?? { ...m, items: [] };
    entry.items.push(item);
    meals.set(m.id, entry);
  });
  return [...meals.values()];
}

export const getDayCompleteness = (userId: number, localDate: string): DayCompleteness | null =>
  getDb()
    .select({ completeness: dayLog.completeness })
    .from(dayLog)
    .where(and(eq(dayLog.userId, userId), eq(dayLog.localDate, localDate)))
    .get()?.completeness ?? null;

export const setDayCompleteness = (userId: number, localDate: string, completeness: DayCompleteness): void => {
  const updatedAt = new Date();
  getDb()
    .insert(dayLog)
    .values({ userId, localDate, completeness, updatedAt })
    .onConflictDoUpdate({ target: [dayLog.userId, dayLog.localDate], set: { completeness, updatedAt } })
    .run();
};

// la línea escalada pasaría de MAX_ITEM_KCAL, como al registrarla
export class TooMuchEnergyError extends Error {}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

// la comida que se queda sin líneas se borra
function dropEmptyMeal(userId: number, mealId: number, tx: Tx): void {
  const left = tx
    .select({ id: mealItem.id })
    .from(mealItem)
    .where(and(eq(mealItem.userId, userId), eq(mealItem.mealId, mealId)))
    .get();
  if (!left) tx.delete(meal).where(and(eq(meal.userId, userId), eq(meal.id, mealId))).run();
}

// los nutrientes de la línea escalan con los gramos (la foto no se recalcula desde el alimento, que pudo cambiar).
function scaledTo(item: MealItemRow, grams: number): (Nutrients & Pick<MealItemRow, 'grams' | 'servings'>) | null {
  if (!item.grams) return null;
  const nutrients = scaleNutrients(pickNutrients(item), grams / item.grams);
  if (nutrients.kcal > MAX_ITEM_KCAL) throw new TooMuchEnergyError();
  return { grams, servings: item.servings === null ? null : (item.servings * grams) / item.grams, ...nutrients };
}

// corrige los gramos de una línea y la pasa a otra comida del mismo día (a una propia, con su hora). null si no es del
// titular o se piden gramos de una que no tiene (las manuales)
export const updateMealItem = (userId: number, id: number, { grams, slot }: MealItemPatch): MealItemRow | null =>
  getDb().transaction((tx) => {
    const found = tx
      .select({ item: mealItem, meal })
      .from(mealItem)
      .innerJoin(meal, eq(meal.id, mealItem.mealId))
      .where(and(eq(mealItem.userId, userId), eq(meal.userId, userId), eq(mealItem.id, id)))
      .get();
    const scaled = found && grams !== undefined ? scaledTo(found.item, grams) : {};
    if (!found || !scaled) return null;
    const { localDate, eatenAt, status, createdAt } = found.meal;
    const moved = slot && slot !== found.meal.slot ? tx.insert(meal).values({ userId, localDate, slot, eatenAt, status, createdAt }).returning({ mealId: meal.id }).get() : {};
    const item = tx
      .update(mealItem)
      .set({ mealId: found.item.mealId, ...scaled, ...moved })
      .where(and(eq(mealItem.userId, userId), eq(mealItem.id, id)))
      .returning()
      .get();
    dropEmptyMeal(userId, found.item.mealId, tx);
    return item;
  });

// corrige un plato: su comida y sus ingredientes (los que no estén en `items` se borran). false si no es del titular, si
// alguna línea no es suya o si se piden gramos de una que no tiene
export const updatePlate = (userId: number, id: number, { slot, items }: PlateUpdate): boolean =>
  getDb().transaction((tx) => {
    const lines = tx
      .select({ item: mealItem })
      .from(mealItem)
      .innerJoin(meal, eq(meal.id, mealItem.mealId))
      .where(and(eq(mealItem.userId, userId), eq(meal.userId, userId), eq(meal.id, id)))
      .all();
    const rows = new Map(lines.map(({ item }) => [item.id, item]));
    const changes = items.map((change) => {
      const row = rows.get(change.id);
      return row && { id: row.id, scaled: change.grams === undefined || change.grams === row.grams ? {} : scaledTo(row, change.grams) };
    });
    if (!changes.length || changes.some((change) => !change?.scaled)) return false;
    changes.forEach((change) => {
      if (Object.keys(change!.scaled!).length)
        tx.update(mealItem)
          .set(change!.scaled!)
          .where(and(eq(mealItem.userId, userId), eq(mealItem.id, change!.id)))
          .run();
    });
    tx.delete(mealItem)
      .where(and(eq(mealItem.userId, userId), eq(mealItem.mealId, id), notInArray(mealItem.id, items.map((item) => item.id))))
      .run();
    tx.update(meal).set({ slot }).where(and(eq(meal.userId, userId), eq(meal.id, id))).run();
    return true;
  });

// borra una comida con sus líneas
export const deleteMeal = (userId: number, id: number): boolean =>
  getDb().delete(meal).where(and(eq(meal.userId, userId), eq(meal.id, id))).run().changes > 0;

export const getMealItem = (userId: number, id: number): MealItemRow | null =>
  getDb().select().from(mealItem).where(and(eq(mealItem.userId, userId), eq(mealItem.id, id))).get() ?? null;

// cambia la línea por otras en la misma comida; false si no es del titular
export const replaceMealItem = (userId: number, id: number, items: readonly NewMealItem[]): boolean =>
  getDb().transaction((tx) => {
    const removed = tx
      .delete(mealItem)
      .where(and(eq(mealItem.userId, userId), eq(mealItem.id, id)))
      .returning({ mealId: mealItem.mealId })
      .get();
    if (!removed) return false;
    tx.insert(mealItem)
      .values(items.map(({ nutrients, ...item }) => ({ userId, mealId: removed.mealId, ...item, ...nutrients })))
      .run();
    return true;
  });

// borra la línea y, si era la última, su comida
export const deleteMealItem = (userId: number, id: number): boolean =>
  getDb().transaction((tx) => {
    const removed = tx
      .delete(mealItem)
      .where(and(eq(mealItem.userId, userId), eq(mealItem.id, id)))
      .returning({ mealId: mealItem.mealId })
      .get();
    if (!removed) return false;
    dropEmptyMeal(userId, removed.mealId, tx);
    return true;
  });

export interface RecentMealItem {
  localDate: string;
  slot: MealSlot;
  item: MealItemRow;
}

// las últimas líneas con alimento de comidas confirmadas, de la más reciente a la más antigua
export const listRecentMealItems = (userId: number, limit: number): RecentMealItem[] =>
  getDb()
    .select({ localDate: meal.localDate, slot: meal.slot, item: mealItem })
    .from(mealItem)
    .innerJoin(meal, eq(meal.id, mealItem.mealId))
    .where(and(eq(mealItem.userId, userId), eq(meal.userId, userId), eq(meal.status, CONFIRMED_MEAL), isNotNull(mealItem.foodRef)))
    .orderBy(desc(mealItem.id))
    .limit(limit)
    .all();

// la última línea registrada de cada alimento distinto (con gramos: de ella sale su valor por 100 g). `terms`
// (plegados) filtra por nombre o marca; `source` por origen
export function listLastLoggedFoods(userId: number, limit: number, { terms = [], source }: { terms?: readonly string[]; source?: ItemSource } = {}): MealItemRow[] {
  const latest = getDb()
    .select({ id: max(mealItem.id) })
    .from(mealItem)
    .where(
      and(
        eq(mealItem.userId, userId),
        isNotNull(mealItem.foodRef),
        gt(mealItem.grams, 0),
        source ? eq(mealItem.source, source) : undefined,
        ...terms.map((term) => sql`unaccent(${mealItem.name} || ' ' || coalesce(${mealItem.brand}, '')) like ${`%${term}%`}`),
      ),
    )
    .groupBy(mealItem.foodRef);
  return getDb()
    .select()
    .from(mealItem)
    .where(and(eq(mealItem.userId, userId), inArray(mealItem.id, latest)))
    .orderBy(desc(mealItem.id))
    .limit(limit)
    .all();
}

// lo último registrado de cada alimento, primero los que el titular toma en esa comida (y de esos, la última vez en ella)
export function listRecentFoodsFor(userId: number, slot: MealSlot, limit: number): MealItemRow[] {
  const inSlot = sql<number | null>`max(case when ${meal.slot} = ${slot} then ${mealItem.id} end)`;
  const latest = sql<number>`coalesce(${inSlot}, ${max(mealItem.id)})`;
  const ids = getDb()
    .select({ id: latest })
    .from(mealItem)
    .innerJoin(meal, eq(meal.id, mealItem.mealId))
    .where(and(eq(mealItem.userId, userId), eq(meal.userId, userId), isNotNull(mealItem.foodRef), gt(mealItem.grams, 0)))
    .groupBy(mealItem.foodRef)
    .orderBy(sql`${inSlot} is null`, desc(latest))
    .limit(limit)
    .all()
    .map(({ id }) => id);
  const items = getDb()
    .select()
    .from(mealItem)
    .where(and(eq(mealItem.userId, userId), inArray(mealItem.id, ids)))
    .all();
  const byId = new Map(items.map((item) => [item.id, item]));
  return ids.map((id) => byId.get(id)!);
}

/** cuánto registró el titular la última vez de cada uno de esos alimentos */
export function lastAmounts(userId: number, refs: readonly FoodRef[]): Map<string, LoggedAmount> {
  if (!refs.length) return new Map();
  const latest = getDb()
    .select({ id: max(mealItem.id) })
    .from(mealItem)
    .where(and(eq(mealItem.userId, userId), inArray(mealItem.foodRef, [...refs]), gt(mealItem.grams, 0)))
    .groupBy(mealItem.foodRef);
  const rows = getDb()
    .select({ ref: mealItem.foodRef, grams: mealItem.grams, basis: mealItem.basis, servings: mealItem.servings })
    .from(mealItem)
    .where(and(eq(mealItem.userId, userId), inArray(mealItem.id, latest)))
    .all();
  return new Map(rows.map(({ ref, grams, basis, servings }) => [ref!, { grams: grams!, basis, servings }]));
}
