// los ciclos de entreno por titular. uno activo como mucho (uq_training_cycle_active): seguir uno deja el anterior en
// la misma transacción
import { and, asc, count, eq, isNotNull } from 'drizzle-orm';
import type { CycleRequest } from '@jevi/contracts';
import { getDb } from '../db/connection.js';
import { trainingCycle, type TrainingCycleRow } from '../db/schema.js';

export const listCycles = (userId: number): TrainingCycleRow[] =>
  getDb().select().from(trainingCycle).where(eq(trainingCycle.userId, userId)).orderBy(asc(trainingCycle.createdAt), asc(trainingCycle.id)).all();

export const countCycles = (userId: number): number => getDb().select({ n: count() }).from(trainingCycle).where(eq(trainingCycle.userId, userId)).get()?.n ?? 0;

/** el que sigue el titular */
export const getActiveCycle = (userId: number): TrainingCycleRow | null =>
  getDb()
    .select()
    .from(trainingCycle)
    .where(and(eq(trainingCycle.userId, userId), isNotNull(trainingCycle.activeSince)))
    .get() ?? null;

const unfollow = (userId: number): void => {
  getDb()
    .update(trainingCycle)
    .set({ activeSince: null })
    .where(and(eq(trainingCycle.userId, userId), isNotNull(trainingCycle.activeSince)))
    .run();
};

/** uno nuevo, que pasa a ser el que sigue; `programId`, el programa del que salen sus rutinas */
export const createCycle = (userId: number, { name, routineIds }: CycleRequest, programId: number | null = null): void =>
  getDb().transaction((tx) => {
    const now = new Date();
    unfollow(userId);
    tx.insert(trainingCycle).values({ userId, name, routineIds, programId, activeSince: now, createdAt: now, updatedAt: now }).run();
  });

export const updateCycle = (userId: number, id: number, { name, routineIds }: CycleRequest): boolean =>
  getDb()
    .update(trainingCycle)
    .set({ name, routineIds, updatedAt: new Date() })
    .where(and(eq(trainingCycle.userId, userId), eq(trainingCycle.id, id)))
    .run().changes > 0;

export const deleteCycle = (userId: number, id: number): boolean =>
  getDb()
    .delete(trainingCycle)
    .where(and(eq(trainingCycle.userId, userId), eq(trainingCycle.id, id)))
    .run().changes > 0;

/** sigue `id` (null, ninguno); false si no es suyo, y entonces no cambia nada */
export const followCycle = (userId: number, id: number | null): boolean =>
  getDb().transaction((tx) => {
    const own = id === null ? null : tx.select({ id: trainingCycle.id }).from(trainingCycle).where(and(eq(trainingCycle.userId, userId), eq(trainingCycle.id, id))).get();
    if (own === undefined) return false;
    unfollow(userId);
    if (own)
      tx.update(trainingCycle)
        .set({ activeSince: new Date() })
        .where(and(eq(trainingCycle.userId, userId), eq(trainingCycle.id, own.id)))
        .run();
    return true;
  });
