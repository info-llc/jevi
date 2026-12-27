// un programa propuesto, contra el historial y las preferencias del titular: solo ejercicios que hevy le conoce, sin
// repetir en un día, series por músculo por debajo de lo recuperable (y con lo que prioriza al menos en su mínimo) y
// sesiones que caben en su tiempo. los pesos de inicio salen de su capacidad reciente, no del agente
import { addDays, PROGRAM_LIMITS, type ExerciseType, type MuscleGroup, type MuscleVolume, type ProgramDay, type ProgramPrefs, type TrendDirection } from '@jevi/contracts';
import { round } from '../stats.js';
import type { History, TemplateInput } from '../types.js';
import { adviseExercise, BOTH_SIDES_REPS, startingWeight } from './advice.js';
import { byTemplate, exposuresOf } from './exposures.js';
import { PRIMARY_SHARE, RP_LANDMARKS, SECONDARY_SHARE, volumeZone } from './volume.js';

// con repeticiones: los de tiempo o distancia no se programan por series y peso
const PROGRAMMABLE: ReadonlySet<ExerciseType> = new Set(['weight_reps', 'reps_only', 'bodyweight_reps', 'bodyweight_assisted_reps']);
const SET_SECONDS = 45;
const SETUP_SECONDS = 90;
const SECONDS_PER_MINUTE = 60;
// margen sobre el tiempo pedido
const TIME_SLACK = 1.15;
const CATALOG_DAYS = 365;
const SETS_DIGITS = 1;
// músculos grandes: si uno se queda corto, el agente lo sabe
const MAJOR: readonly MuscleGroup[] = ['chest', 'lats', 'upper_back', 'shoulders', 'biceps', 'triceps', 'quadriceps', 'hamstrings', 'glutes', 'calves'];

export interface DraftExercise {
  templateId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSeconds: number;
  note: string | null;
}
export interface DraftDay {
  title: string;
  exercises: DraftExercise[];
}

export const PROGRAM_ISSUES = ['days', 'exercises', 'unknown_exercise', 'repeated_exercise', 'reps', 'too_long', 'volume_over', 'focus_low'] as const;
export interface ProgramIssue {
  path: string;
  code: (typeof PROGRAM_ISSUES)[number];
}

export interface CheckedProgram {
  issues: ProgramIssue[];
  // músculos grandes por debajo de su mínimo: no lo rechaza
  low: MuscleGroup[];
  days: ProgramDay[];
  volume: MuscleVolume[];
}

const minutesOf = (exercises: readonly DraftExercise[]): number =>
  Math.round(exercises.reduce((seconds, exercise) => seconds + SETUP_SECONDS + exercise.sets * (SET_SECONDS + exercise.restSeconds), 0) / SECONDS_PER_MINUTE);

const programmable = (history: History): Map<string, TemplateInput> => new Map(history.templates.filter((template) => PROGRAMMABLE.has(template.type)).map((template) => [template.id, template]));

function weeklySets(days: readonly DraftDay[], templates: ReadonlyMap<string, TemplateInput>): Map<string, number> {
  const sets = new Map<string, number>();
  const add = (muscle: string, n: number) => sets.set(muscle, (sets.get(muscle) ?? 0) + n);
  days.flatMap((day) => day.exercises).forEach((exercise) => {
    const template = templates.get(exercise.templateId);
    if (!template) return;
    add(template.primary, exercise.sets * PRIMARY_SHARE);
    template.secondary.filter((muscle) => muscle !== template.primary).forEach((muscle) => add(muscle, exercise.sets * SECONDARY_SHARE));
  });
  return sets;
}

export function checkProgram(history: History, asOf: string, prefs: ProgramPrefs, draft: readonly DraftDay[]): CheckedProgram {
  const templates = programmable(history);
  const groups = byTemplate(exposuresOf(history, asOf));
  const { exercises: count } = PROGRAM_LIMITS;
  const days = draft.map((day) => ({
    title: day.title,
    minutes: minutesOf(day.exercises),
    exercises: day.exercises.map((exercise) => ({
      ...exercise,
      title: templates.get(exercise.templateId)?.title ?? '',
      type: templates.get(exercise.templateId)?.type ?? ('weight_reps' as const),
      weightKg: startingWeight(groups.get(exercise.templateId) ?? [], exercise.repMin, exercise.repMax, asOf),
    })),
  }));
  const sets = weeklySets(draft, templates);
  const volume = (Object.keys(RP_LANDMARKS) as MuscleGroup[])
    .filter((muscle) => sets.has(muscle))
    .map((muscle) => ({ muscle, sets: round(sets.get(muscle)!, SETS_DIGITS), zone: volumeZone(sets.get(muscle)!, RP_LANDMARKS[muscle]), landmarks: RP_LANDMARKS[muscle] }));
  const under = (muscle: MuscleGroup) => (sets.get(muscle) ?? 0) < RP_LANDMARKS[muscle].mev;
  const issues: ProgramIssue[] = [
    ...(draft.length === prefs.days ? [] : [{ path: 'days', code: 'days' as const }]),
    ...draft.flatMap((day, i): ProgramIssue[] => [
      ...(day.exercises.length >= count.min && day.exercises.length <= count.max ? [] : [{ path: `days[${i}]`, code: 'exercises' as const }]),
      ...(days[i]!.minutes <= prefs.minutes * TIME_SLACK ? [] : [{ path: `days[${i}]`, code: 'too_long' as const }]),
      ...day.exercises.flatMap((exercise, j): ProgramIssue[] => {
        const path = `days[${i}].exercises[${j}]`;
        return [
          ...(templates.has(exercise.templateId) ? [] : [{ path, code: 'unknown_exercise' as const }]),
          ...(day.exercises.findIndex((other) => other.templateId === exercise.templateId) === j ? [] : [{ path, code: 'repeated_exercise' as const }]),
          ...(exercise.repMin <= exercise.repMax ? [] : [{ path, code: 'reps' as const }]),
        ];
      }),
    ]),
    ...volume.filter(({ sets: n, landmarks }) => n > landmarks.mrv).map(({ muscle }) => ({ path: `volume.${muscle}`, code: 'volume_over' as const })),
    ...prefs.focus.filter(under).map((muscle) => ({ path: `volume.${muscle}`, code: 'focus_low' as const })),
  ];
  return { issues, low: MAJOR.filter((muscle) => under(muscle) && !prefs.focus.includes(muscle)), days, volume };
}

export interface CatalogExercise {
  templateId: string;
  title: string;
  primary: string;
  secondary: string[];
  // sesiones en el último año (0: hevy lo conoce, pero no lo ha hecho)
  sessions: number;
  lastDate: string | null;
  // la última vez: su peso anotado y sus repeticiones; con muchas (bothSides), cuenta los dos lados juntos
  lastKg: number | null;
  lastReps: number | null;
  bothSides: boolean;
  trend: TrendDirection | null;
}

/** los ejercicios con los que se puede hacer un programa: los que hevy conoce del titular, primero los que más hace */
export function programCatalog(history: History, asOf: string): CatalogExercise[] {
  const groups = byTemplate(exposuresOf(history, asOf));
  const from = addDays(asOf, -CATALOG_DAYS);
  return [...programmable(history).values()]
    .map((template) => {
      const group = groups.get(template.id) ?? [];
      const working = group.at(-1)?.sets.filter((set) => set.factor === 1 && set.reps) ?? [];
      const reps = working.length ? Math.max(...working.map((set) => set.reps!)) : null;
      return {
        templateId: template.id,
        title: template.title,
        primary: template.primary,
        secondary: template.secondary,
        sessions: group.filter((exposure) => exposure.date >= from).length,
        lastDate: group.at(-1)?.date ?? null,
        lastKg: working.length ? Math.max(...working.map((set) => set.weightKg ?? 0)) || null : null,
        lastReps: reps,
        bothSides: reps !== null && reps >= BOTH_SIDES_REPS,
        trend: adviseExercise(group, undefined, asOf)?.trend ?? null,
      };
    })
    .sort((a, b) => b.sessions - a.sessions || a.title.localeCompare(b.title));
}
