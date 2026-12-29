// los programas de entreno por titular: el que se está haciendo o espera su decisión, el que sigue, lo que se le envió
// al agente y lo que devolvió, y lo creado en hevy según se crea. las transiciones son condicionales, como en las
// evaluaciones, y updatedAt crece en cada una (es la versión que aprueba o descarta el titular)
import { and, desc, eq, getTableColumns, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Program, ProgramPrefs, WeeklyStatus } from '@jevi/contracts';
import { getDb } from '../db/connection.js';
import { trainingCycle, trainingProgram, type ProgramCreated, type ProgramSent, type TrainingProgramRow } from '../db/schema.js';
import { createCycle } from './cycles.js';
import { assertLinked } from './hevy.js';
import type { SeenProposal } from './weekly.js';

const bumped = () => sql`max(${trainingProgram.updatedAt} + 1, ${Date.now()})`;
const undecided = and(isNull(trainingProgram.appliedAt), isNull(trainingProgram.discardedAt));

// uno nuevo sustituye al que esperaba una decisión (queda descartado)
export const createProgram = (userId: number, prefs: ProgramPrefs): TrainingProgramRow =>
  getDb().transaction((tx) => {
    const now = new Date();
    tx.update(trainingProgram).set({ discardedAt: now, updatedAt: bumped() }).where(and(eq(trainingProgram.userId, userId), undecided)).run();
    return tx.insert(trainingProgram).values({ userId, prefs, createdAt: now, updatedAt: now }).returning().get();
  });

export const getProgram = (userId: number, id: number): TrainingProgramRow | null =>
  getDb()
    .select()
    .from(trainingProgram)
    .where(and(eq(trainingProgram.userId, userId), eq(trainingProgram.id, id)))
    .get() ?? null;

/** el que se está haciendo o espera la decisión del titular */
export const getDraftProgram = (userId: number): TrainingProgramRow | null =>
  getDb()
    .select()
    .from(trainingProgram)
    .where(and(eq(trainingProgram.userId, userId), undecided))
    .orderBy(desc(trainingProgram.createdAt), desc(trainingProgram.id))
    .limit(1)
    .get() ?? null;

/** el del ciclo que sigue el titular; null si no sigue ninguno o lo montó él */
export const getActiveProgram = (userId: number): TrainingProgramRow | null =>
  getDb()
    .select(getTableColumns(trainingProgram))
    .from(trainingProgram)
    .innerJoin(trainingCycle, eq(trainingCycle.programId, trainingProgram.id))
    .where(and(eq(trainingProgram.userId, userId), eq(trainingCycle.userId, userId), isNotNull(trainingCycle.activeSince)))
    .get() ?? null;

const update = (userId: number, id: number, set: Partial<Omit<typeof trainingProgram.$inferInsert, 'updatedAt'>>, statuses?: readonly WeeklyStatus[]): boolean =>
  getDb()
    .update(trainingProgram)
    .set({ ...set, updatedAt: bumped() })
    .where(and(eq(trainingProgram.userId, userId), eq(trainingProgram.id, id), undecided, statuses ? inArray(trainingProgram.status, [...statuses]) : undefined))
    .run().changes > 0;

export const setProgramRun = (userId: number, id: number, runId: number): void => {
  update(userId, id, { runId });
};
export const saveProgramSent = (userId: number, id: number, sent: ProgramSent): void => {
  update(userId, id, { sent });
};
export const setProgramModel = (userId: number, id: number, model: string): void => {
  update(userId, id, { aiModel: model });
};
export const markProgramRequeued = (userId: number, id: number): void => {
  update(userId, id, { requeued: true });
};
// pasa a `to` solo desde uno de `from`
export const moveProgram = (userId: number, id: number, from: readonly WeeklyStatus[], to: WeeklyStatus): boolean => update(userId, id, { status: to }, from);

// un envío que no pasó las reglas; devuelve los intentos gastados
export const recordProgramAttempt = (userId: number, id: number): number =>
  getDb()
    .update(trainingProgram)
    .set({ attempts: sql`${trainingProgram.attempts} + 1` })
    .where(and(eq(trainingProgram.userId, userId), eq(trainingProgram.id, id)))
    .returning({ attempts: trainingProgram.attempts })
    .get()?.attempts ?? 0;

// el que pasó las reglas (sustituye al anterior del mismo run); false si ya está decidido, informado o empezado a crear
export const saveProgramResult = (userId: number, id: number, program: Program, ai: { model: string | null; provider: string | null }): boolean =>
  getDb()
    .update(trainingProgram)
    .set({ program, status: 'done', aiModel: ai.model, aiProvider: ai.provider, updatedAt: bumped() })
    .where(and(eq(trainingProgram.userId, userId), eq(trainingProgram.id, id), undecided, isNull(trainingProgram.created), isNull(trainingProgram.reportedAt), inArray(trainingProgram.status, ['evaluating', 'done'])))
    .run().changes > 0;

export const discardProgram = (userId: number, seen: SeenProposal): boolean =>
  getDb()
    .update(trainingProgram)
    .set({ discardedAt: new Date(), updatedAt: bumped() })
    .where(and(eq(trainingProgram.userId, userId), eq(trainingProgram.id, seen.id), isNull(trainingProgram.discardedAt), eq(trainingProgram.updatedAt, new Date(seen.updatedAt))))
    .run().changes > 0;

// solo uno hecho, y una vez
export const markProgramReported = (userId: number, id: number): boolean =>
  getDb()
    .update(trainingProgram)
    .set({ reportedAt: new Date() })
    .where(and(eq(trainingProgram.userId, userId), eq(trainingProgram.id, id), eq(trainingProgram.status, 'done'), isNull(trainingProgram.reportedAt)))
    .run().changes > 0;

/** lo creado en hevy hasta ahora y, con `complete` (su nombre), el programa en marcha y su ciclo, el que sigue; comprueba el enlace: nada tras una desconexión */
export const saveProgramCreated = (userId: number, hevyUserId: string, id: number, created: ProgramCreated, complete: string | null): void =>
  getDb().transaction((tx) => {
    assertLinked(userId, hevyUserId, tx);
    tx.update(trainingProgram)
      .set({ created, ...(complete !== null ? { appliedAt: new Date() } : {}), updatedAt: bumped() })
      .where(and(eq(trainingProgram.userId, userId), eq(trainingProgram.id, id)))
      .run();
    if (complete !== null) createCycle(userId, { name: complete, routineIds: created.routines.map((routine) => routine.id) }, id);
  });
