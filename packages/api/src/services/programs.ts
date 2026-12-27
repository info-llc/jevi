// crear en hevy un programa aprobado (en la versión que vio el titular): una carpeta y una rutina por día, en orden, con
// los pesos de inicio y los rangos. no toca ninguna rutina que ya exista. cada rutina se guarda en cuanto hevy la crea:
// si algo falla a medias, lo creado se queda y repetir la petición sigue por donde iba (antes busca en la carpeta una
// que hevy creara sin que jevi lo supiera, para no duplicarla). las mismas puertas que un cambio de rutina: la escritura
// encendida, la spec de hevy como la conoce jevi y su propio tope por titular. a los logs, solo códigos
import { createLogger } from '@platform/observability';
import { type ProgramDay, type ProgramView } from '@jevi/contracts';
import { addHevyRoutine, getHevyConnection } from '../queries/hevy.js';
import { getProgram, saveProgramCreated } from '../queries/program.js';
import type { SeenProposal } from '../queries/weekly.js';
import type { ProgramCreated } from '../db/schema.js';
import { WindowLimiter } from '../rate-limit.js';
import { API_ERRORS, HEVY_INTERACTIVE_WAIT_MS, HEVY_PROGRAM_CREATE_LIMIT, HTTP_STATUS, type ProgramApplyError } from '../constants.js';
import { agentAccess } from './agent/access.js';
import { programView } from './agent/program.js';
import { HevyHttpError, HevyShapeError, reserveRoutineCreate, type HevyApi, type HevyRoutinePost } from './hevy/client.js';
import { writableRoutineSchema, type WritableRoutine } from './hevy/routine-body.js';
import { routineWritesBlocked } from './hevy/spec-drift.js';
import { hevyAccessToken, hevyApiFor } from './hevy/tokens.js';
import { codeOf, errorOf, writesOn } from './routines.js';

const log = createLogger('hevy');
// los programas que se están creando en este proceso
const creating = new Set<number>();
const createLimiter = new WindowLimiter(HEVY_PROGRAM_CREATE_LIMIT.max, HEVY_PROGRAM_CREATE_LIMIT.windowMs);
const FOLDER_PREFIX = 'jevi · ';
const RESUME_PAGES = [1, 2];

const routineBody = (day: ProgramDay, folderId: number, notes: string): HevyRoutinePost => ({
  routine: {
    title: day.title,
    folder_id: folderId,
    notes,
    exercises: day.exercises.map((exercise) => ({
      exercise_template_id: exercise.templateId,
      superset_id: null,
      rest_seconds: exercise.restSeconds,
      ...(exercise.note ? { notes: exercise.note } : {}),
      sets: Array.from({ length: exercise.sets }, () => ({ type: 'normal' as const, weight_kg: exercise.weightKg, reps: null, rep_range: { start: exercise.repMin, end: exercise.repMax } })),
    })),
  },
});

// una rutina de la carpeta con ese título que jevi no llegó a apuntar (hevy la creó y la respuesta se perdió)
async function orphan(api: HevyApi, folderId: number, title: string, known: ReadonlySet<string>): Promise<unknown> {
  const pages = await Promise.all(RESUME_PAGES.map((page) => api.routines(page)));
  return pages.flatMap((page) => page.items).find((routine) => routine.folder_id === folderId && routine.title === title && !known.has(routine.id ?? '')) ?? null;
}

const routineOf = (value: unknown): WritableRoutine => {
  const parsed = writableRoutineSchema.safeParse(value);
  if (!parsed.success) throw new HevyShapeError('rutina creada con una forma desconocida');
  return parsed.data;
};

export async function applyProgram(userId: number, seen: SeenProposal): Promise<{ program: ProgramView } | { error: ProgramApplyError }> {
  const row = getProgram(userId, seen.id);
  if (!row) return { error: API_ERRORS.notFound };
  const { program } = row;
  if (row.status !== 'done' || !program || row.discardedAt || row.appliedAt || row.updatedAt.getTime() !== seen.updatedAt || creating.has(row.id)) return { error: API_ERRORS.closed };
  if (!writesOn()) return { error: API_ERRORS.writeOff };
  if (routineWritesBlocked()) return { error: API_ERRORS.hevyUnavailable };
  const conn = getHevyConnection(userId);
  if (conn?.status !== 'active') return { error: API_ERRORS.hevyDisconnected };
  if (!agentAccess(userId).hevy) return { error: API_ERRORS.hevyGate };
  if (!createLimiter.take(String(userId))) return { error: API_ERRORS.rateLimited };
  creating.add(row.id);
  const resuming = row.created !== null;
  let created: ProgramCreated = row.created ?? { folderId: null, routines: [] };
  const save = (next: ProgramCreated, complete = false) => {
    created = next;
    saveProgramCreated(userId, conn.hevyUserId, row.id, created, complete);
  };
  try {
    const options = await reserveRoutineCreate(program.days.length - created.routines.length, HEVY_INTERACTIVE_WAIT_MS);
    await hevyAccessToken(userId, conn.hevyUserId);
    const api = hevyApiFor(userId, conn.hevyUserId, options);
    const folderId = created.folderId ?? (await api.createFolder(`${FOLDER_PREFIX}${program.name}`));
    save({ ...created, folderId });
    // una a una y en orden: hevy pone la última creada donde toca, y lo guardado es siempre un prefijo de los días
    for (const day of program.days.slice(created.routines.length)) {
      const known = new Set(created.routines.map((routine) => routine.id));
      const found = resuming ? await orphan(api, folderId, day.title, known) : null;
      const routine = routineOf(found ?? (await api.createRoutine(routineBody(day, folderId, program.name))));
      addHevyRoutine(userId, conn.hevyUserId, { id: routine.id, title: routine.title ?? day.title, updatedAt: new Date(routine.updated_at), payloadJson: JSON.stringify(routine) });
      save({ ...created, routines: [...created.routines, { id: routine.id, title: day.title }] });
    }
    save(created, true);
  } catch (err) {
    log.warn(`programa sin crear del todo (titular ${userId}, ${created.routines.length}/${program.days.length}): ${codeOf(err)}`);
    return { error: err instanceof HevyHttpError && err.status === HTTP_STATUS.forbidden ? API_ERRORS.routineLimit : errorOf(err) };
  } finally {
    creating.delete(row.id);
  }
  return { program: programView(getProgram(userId, row.id)!) };
}
