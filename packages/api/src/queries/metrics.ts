// lecturas del titular para el motor de métricas: entrenos vivos de hevy con su payload, plantillas, rutinas (sus
// rangos de repeticiones), ingesta confirmada por día y la completitud declarada. cada fila lleva su hevy_derived
import { and, asc, count, desc, eq, gte, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { CONFIRMED_MEAL } from '@jevi/contracts';
import { getDb } from '../db/connection.js';
import { dayLog, hevyRoutine, hevyTemplate, hevyWorkout, meal, mealItem } from '../db/schema.js';

// entrenos que empiezan desde `since`, sin lápidas
export const listMetricsWorkouts = (userId: number, since: Date) =>
  getDb()
    .select({ id: hevyWorkout.id, title: hevyWorkout.title, startTime: hevyWorkout.startTime, endTime: hevyWorkout.endTime, payloadJson: hevyWorkout.payloadJson, hevyDerived: hevyWorkout.hevyDerived })
    .from(hevyWorkout)
    .where(and(eq(hevyWorkout.userId, userId), isNull(hevyWorkout.deletedAt), isNotNull(hevyWorkout.payloadJson), gte(hevyWorkout.startTime, since)))
    .orderBy(asc(hevyWorkout.startTime), asc(hevyWorkout.id))
    .all();

// con qué rutina se hizo cada entreno desde `since` (los que salieron de una)
export const listRoutineUses = (userId: number, since: Date) =>
  getDb()
    .select({ routineId: sql<string>`json_extract(${hevyWorkout.payloadJson}, '$.routine_id')`, startTime: hevyWorkout.startTime, endTime: hevyWorkout.endTime })
    .from(hevyWorkout)
    .where(and(eq(hevyWorkout.userId, userId), isNull(hevyWorkout.deletedAt), gte(hevyWorkout.startTime, since), sql`json_valid(${hevyWorkout.payloadJson})`, sql`json_extract(${hevyWorkout.payloadJson}, '$.routine_id') is not null`))
    .all();

/** cuándo se hizo una rutina por última vez, de todo el historial */
export const lastRoutineUse = (userId: number, routineId: string): Date | null =>
  getDb()
    .select({ startTime: hevyWorkout.startTime })
    .from(hevyWorkout)
    .where(and(eq(hevyWorkout.userId, userId), isNull(hevyWorkout.deletedAt), sql`json_valid(${hevyWorkout.payloadJson})`, sql`json_extract(${hevyWorkout.payloadJson}, '$.routine_id') = ${routineId}`))
    .orderBy(desc(hevyWorkout.startTime))
    .limit(1)
    .get()?.startTime ?? null;

export const listMetricsTemplates = (userId: number) =>
  getDb()
    .select({
      id: hevyTemplate.id,
      title: hevyTemplate.title,
      type: hevyTemplate.type,
      primary: hevyTemplate.primaryMuscleGroup,
      secondary: hevyTemplate.secondaryMuscleGroups,
      hevyDerived: hevyTemplate.hevyDerived,
    })
    .from(hevyTemplate)
    .where(eq(hevyTemplate.userId, userId))
    .all();

// la más reciente primero: su rango gana si dos rutinas tienen el mismo ejercicio
export const listMetricsRoutines = (userId: number) =>
  getDb()
    .select({ id: hevyRoutine.id, payloadJson: hevyRoutine.payloadJson, hevyDerived: hevyRoutine.hevyDerived })
    .from(hevyRoutine)
    .where(eq(hevyRoutine.userId, userId))
    .orderBy(sql`${hevyRoutine.updatedAt} desc nulls last`, asc(hevyRoutine.id))
    .all();

// suma de las líneas de comidas confirmadas por día
export const listDayIntakes = (userId: number, from: string, to: string) =>
  getDb()
    .select({
      date: meal.localDate,
      kcal: sql<number>`total(${mealItem.kcal})`,
      protein: sql<number>`total(${mealItem.protein})`,
      carbs: sql<number>`total(${mealItem.carbs})`,
      fat: sql<number>`total(${mealItem.fat})`,
      items: count(mealItem.id),
    })
    .from(meal)
    .innerJoin(mealItem, eq(mealItem.mealId, meal.id))
    .where(and(eq(meal.userId, userId), eq(mealItem.userId, userId), eq(meal.status, CONFIRMED_MEAL), gte(meal.localDate, from), lte(meal.localDate, to)))
    .groupBy(meal.localDate)
    .all();

export const listDayLogs = (userId: number, from: string, to: string) =>
  getDb()
    .select({ date: dayLog.localDate, completeness: dayLog.completeness })
    .from(dayLog)
    .where(and(eq(dayLog.userId, userId), gte(dayLog.localDate, from), lte(dayLog.localDate, to)))
    .all();
