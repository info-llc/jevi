// operador: probe-routine --create crea en hevy la rutina desechable de la prueba (con [jevi-probe] en el título) y da su
// id; probe-routine <routineId> [--put] enseña la forma de una rutina en hevy (solo claves) para la prueba en vivo
// de CLAUDE.md. con --put, una escritura idéntica y su re-GET con la deriva, solo sobre una copia con [jevi-probe] en el
// título: docker compose exec jevi node dist/probe-routine.js --create | <routineId> [--put]
import { closeDb } from '../db/connection.js';
import { createProbeRoutine, probeRoutine } from '../services/routines.js';
import { routineProbeLines } from './routine-probe-lines.js';

const PUT_FLAG = '--put';
const CREATE_FLAG = '--create';
const USAGE_EXIT = 2;
const FAILED_EXIT = 1;
const DONE: ReadonlySet<string> = new Set(['read', 'created', 'written']);

const args = process.argv.slice(2);
const create = args.length === 1 && args[0] === CREATE_FLAG;
const ids = args.filter((arg) => arg !== PUT_FLAG);
if (!create && (ids.length !== 1 || !ids[0] || ids[0].startsWith('-'))) {
  console.error(`uso: probe-routine ${CREATE_FLAG} | <routineId> [${PUT_FLAG}]`);
  process.exit(USAGE_EXIT);
}
try {
  const probe = create ? await createProbeRoutine() : await probeRoutine(ids[0]!, { put: args.includes(PUT_FLAG) });
  routineProbeLines(probe).forEach((line) => console.log(line));
  if (!DONE.has(probe.result)) process.exitCode = FAILED_EXIT;
} finally {
  closeDb();
}
