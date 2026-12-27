// qué hacer la próxima vez en cada ejercicio en uso, desde lo que el titular levanta de verdad (carga, repeticiones y
// rpe) y sin exigir un rango en la rutina: si no lo hay, sale de sus repeticiones habituales. la capacidad de una serie
// es carga × (1 + repeticiones hasta el fallo / 30), sin el tope de 12 del e1rm (que no ve progresar a quien entrena
// por encima); con ella se sabe cuántas repeticiones saldrían con el siguiente peso. por orden: sube si llega arriba del
// rango y el siguiente peso cabe en él, baja si ya no entra en el rango o cayó, cambia de rango si se estancó y, si no,
// más repeticiones con el mismo peso
import { addDays, daysBetween, type AdviceAction, type AdviceReason, type ExerciseAdvice, type RoutineEvidenceSession, type TrendDirection } from '@jevi/contracts';
import { clamp, mean, median, round, theilSen } from '../stats.js';
import type { History, RepRangeInput } from '../types.js';
import { byTemplate, exposuresOf, type Exposure } from './exposures.js';
import { isWorking } from './sets.js';

// un ejercicio está en uso si se hizo en las últimas 4 semanas; se miran las 8 últimas (y un año para sus saltos de peso)
export const ACTIVE_DAYS = 28;
export const ADVICE_DAYS = 56;
// lo que hace falta de historial para que el consejo sea el mismo en cualquier pantalla
export const ADVICE_HISTORY_DAYS = 365;
const MIN_EXPOSURES = 2;
const MAX_RPE = 10;
// repeticiones en reserva a las que se apunta, y las que se suponen a una serie sin rpe
export const TARGET_RIR = 1;
const EPLEY_DIVISOR = 30;
// la estimación se queda corta al subir de peso (con historiales reales, unas 3 repeticiones de mediana): una de margen
const SLACK_REPS = 1;
// un salto así entre dos sesiones no es progreso ni fatiga: otra máquina, otra variante o una errata
const REBASE_RATIO = 0.2;
// rango deducido: de sus repeticiones habituales hacia abajo
const UPPER_QUARTILE = 0.75;
const RANGE_SPAN = 0.25;
const MIN_SPAN = 2;
const DEFAULT_STEP_KG = 2.5;
// un salto visto una sola vez vale si es pequeño: uno grande puede ser un peso que se saltó
const STEP_KG = { min: 0.5, once: 5, max: 10 } as const;
// el siguiente peso, aunque no lo haya usado nunca, no se aleja más que esto del actual
const MAX_STEP_RATIO = 0.15;
const MIN_STEP_RATIO = 0.025;
// repeticiones de más que se piden antes de un salto de peso grande
const MAX_EXTRA_REPS = 3;
// cayó: por debajo de esta parte de su mejor marca reciente, a tope y sin remontar
const REGRESSED_RATIO = 0.93;
const HARD_RPE = 9;
const EASE_RATIO = 0.93;
// la tendencia mira 12 semanas: con menos, una sesión floja parece una caída
export const TREND_DAYS = 84;
const TREND_MIN_EXPOSURES = 5;
const TREND_MIN_DAYS = 28;
const FLAT_PCT = 1;
const STALL_MIN_EXPOSURES = 5;
const STALL_MIN_DAYS = 28;
const STALL_MARGIN = 1.005;
// desde repeticiones altas, un compuesto (tiene músculos secundarios) va a más peso y uno de aislamiento a más
// repeticiones; desde bajas, a medias. con muchas ya (las dos piernas contadas juntas) no se propone. el peso cambia al
// menos esto
const HIGH_REPS = 12;
export const BOTH_SIDES_REPS = 20;
const RANGES = { heavy: [6, 8], medium: [12, 15], light: [15, 20] } as const;
const NEW_RANGE_MIN_RATIO = 0.05;
const PCT = 100;
const DIGITS = { kg: 2, pct: 1 } as const;
const EPSILON = 1e-6;
const ASSISTED = 'bodyweight_assisted_reps';

export interface AdviceEvent extends ExerciseAdvice {
  hevy_derived: boolean;
}

// las series que mandan en una exposición: las efectivas con el mayor peso anotado (o la menor asistencia)
interface Bout {
  date: string;
  weight: number;
  load: number;
  reps: number[];
  rpe: number | null;
  // la de las series con ese peso, y la de la mejor serie de la sesión
  capacity: number;
  peak: number;
  sets: number;
  hevy_derived: boolean;
}

const toFailure = (reps: number, rpe: number | null): number => reps + (rpe === null ? TARGET_RIR : MAX_RPE - rpe);
const capacityOf = (load: number, reps: number, rpe: number | null): number => load * (1 + toFailure(reps, rpe) / EPLEY_DIVISOR);
// repeticiones que salen con `load` dejando TARGET_RIR en reserva
const repsAt = (capacity: number, load: number): number => EPLEY_DIVISOR * (capacity / load - 1) - TARGET_RIR;
const loadFor = (capacity: number, reps: number): number => capacity / (1 + (reps + TARGET_RIR) / EPLEY_DIVISOR);

function boutOf(exposure: Exposure): Bout | null {
  const working = exposure.sets.filter(isWorking).flatMap((set) => (set.reps && set.loadKg ? [{ weight: set.weightKg ?? 0, load: set.loadKg, reps: set.reps, rpe: set.rpe }] : []));
  if (!working.length) return null;
  const weights = working.map((set) => set.weight);
  const weight = exposure.type === ASSISTED ? Math.min(...weights) : Math.max(...weights);
  const top = working.filter((set) => set.weight === weight);
  return {
    date: exposure.date,
    weight,
    load: top[0]!.load,
    reps: top.map((set) => set.reps),
    rpe: mean(top.flatMap((set) => set.rpe ?? [])),
    capacity: mean(top.map((set) => capacityOf(set.load, set.reps, set.rpe)))!,
    peak: Math.max(...working.map((set) => capacityOf(set.load, set.reps, set.rpe))),
    sets: working.length,
    hevy_derived: exposure.hevy_derived,
  };
}

const jumps = (from: Bout, to: Bout): boolean => Math.abs(to.peak / from.peak - 1) > REBASE_RATIO;
// sin las sesiones sueltas que saltan y vuelven (una errata) y desde el último salto que se queda (otra máquina o
// variante): lo de antes no es comparable
function comparable(bouts: readonly Bout[]): Bout[] {
  const steady = bouts.filter((bout, i) => {
    const before = bouts[i - 1];
    const after = bouts[i + 1];
    return !(before && after && jumps(before, bout) && jumps(bout, after) && !jumps(before, after));
  });
  return steady.slice(steady.reduce((cut, bout, i) => (i > 0 && jumps(steady[i - 1]!, bout) ? i : cut), 0));
}

/** el rango que usa: hasta lo que hace en sus mejores sesiones (el cuartil alto), y una cuarta parte por debajo */
export function usualRange(reps: readonly number[]): { min: number; max: number } {
  const sorted = [...reps].sort((a, b) => a - b);
  const max = Math.max(1, sorted[Math.ceil(sorted.length * UPPER_QUARTILE) - 1] ?? 1);
  return { min: Math.max(1, max - Math.max(MIN_SPAN, Math.round(max * RANGE_SPAN))), max };
}

// el salto entre pesos que más se repite en lo que ha usado (discos, placas de la máquina, mancuernas)
export function weightStep(weights: readonly number[]): number {
  const sorted = [...new Set(weights)].sort((a, b) => a - b);
  const gaps = sorted.slice(1).map((weight, i) => round(weight - sorted[i]!, DIGITS.kg)).filter((gap) => gap >= STEP_KG.min && gap <= STEP_KG.max);
  const counts = new Map<number, number>();
  gaps.forEach((gap) => counts.set(gap, (counts.get(gap) ?? 0) + 1));
  return [...counts].filter(([gap, n]) => n > 1 || gap <= STEP_KG.once).sort(([a, n], [b, k]) => k - n || a - b)[0]?.[0] ?? DEFAULT_STEP_KG;
}

// el siguiente peso anotado hacia más carga: el más cercano que ya usó más de una vez (uno suelto puede ser de otra
// máquina) o, sin él, un salto más; null si no hay
function harder(weight: number, used: readonly number[], step: number, assisted: boolean): number | null {
  if (assisted) return weight > 0 ? Math.max(0, weight - step) : null;
  const known = used.filter((w, i) => w - weight >= weight * MIN_STEP_RATIO && used.indexOf(w) !== i).sort((a, b) => a - b)[0];
  return known !== undefined && known > weight + EPSILON && known - weight <= Math.max(step, weight * MAX_STEP_RATIO) ? known : weight + step;
}

/** el cambio de la capacidad en 4 semanas (%), por theil–sen sobre lo comparable; null sin sesiones o tiempo bastante */
function changeOf(bouts: readonly Bout[]): number | null {
  const first = bouts[0];
  if (!first || bouts.length < TREND_MIN_EXPOSURES || daysBetween(first.date, bouts.at(-1)!.date) < TREND_MIN_DAYS) return null;
  const slope = theilSen(bouts.map((bout) => ({ x: daysBetween(first.date, bout.date), y: bout.peak })));
  return slope === null ? null : round((slope * ACTIVE_DAYS * PCT) / median(bouts.map((bout) => bout.peak))!, DIGITS.pct);
}
const directionOf = (change: number | null): TrendDirection | null => (change === null ? null : change >= FLAT_PCT ? 'up' : change <= -FLAT_PCT ? 'down' : 'flat');

// sin una marca mejor en las últimas 4 semanas que en las 4 anteriores
function stalled(bouts: readonly Bout[], asOf: string): boolean {
  const recentFrom = addDays(asOf, -ACTIVE_DAYS);
  const before = bouts.filter((bout) => bout.date < recentFrom);
  const recent = bouts.filter((bout) => bout.date >= recentFrom);
  if (bouts.length < STALL_MIN_EXPOSURES || !before.length || recent.length < MIN_EXPOSURES || daysBetween(bouts[0]!.date, bouts.at(-1)!.date) < STALL_MIN_DAYS) return false;
  return Math.max(...recent.map((bout) => bout.peak)) <= Math.max(...before.map((bout) => bout.peak)) * STALL_MARGIN;
}

/** el consejo de un ejercicio a partir de sus exposiciones (cronológicas); null si no está en uso o no hay con qué */
export function adviseExercise(exposures: readonly Exposure[], range: RepRangeInput | undefined, asOf: string): AdviceEvent | null {
  const latest = exposures.at(-1);
  if (!latest || latest.date < addDays(asOf, -ACTIVE_DAYS)) return null;
  const season = comparable(exposures.filter((exposure) => exposure.date >= addDays(asOf, -TREND_DAYS)).flatMap((exposure) => boutOf(exposure) ?? []));
  const bouts = season.filter((bout) => bout.date >= addDays(asOf, -ADVICE_DAYS));
  const last = bouts.at(-1);
  if (!last || (bouts.length < MIN_EXPOSURES && exposures.length < MIN_EXPOSURES)) return null;

  const assisted = latest.type === ASSISTED;
  const { min, max } = range ?? usualRange(bouts.map((bout) => Math.max(...bout.reps)));
  const used = exposures.filter((exposure) => exposure.date >= addDays(asOf, -ADVICE_HISTORY_DAYS)).flatMap((exposure) => boutOf(exposure)?.weight ?? []);
  const step = weightStep(used);
  // dos sesiones seguidas con el mismo peso cuentan juntas: una sola buena o mala no decide
  const previous = bouts.at(-2);
  const capacity = previous && Math.abs(previous.weight - last.weight) < EPSILON ? (previous.capacity + last.capacity) / 2 : last.capacity;
  // peso anotado ↔ carga que mueve (el corporal suma o resta aparte)
  const loadOf = (weight: number) => last.load + (assisted ? last.weight - weight : weight - last.weight);
  const weightAt = (load: number) => {
    const weight = assisted ? last.weight + last.load - load : last.weight + load - last.load;
    return round(Math.max(0, Math.round(weight / step) * step), DIGITS.kg);
  };
  const next = latest.type === 'reps_only' ? null : harder(last.weight, used, step, assisted);
  const change = changeOf(season);
  const trend = directionOf(change);
  const reps = mean(last.reps)!;
  const best = Math.max(...bouts.map((bout) => bout.peak));
  const regressed = trend === 'down' && (last.rpe ?? 0) >= HARD_RPE && previous !== undefined && last.peak <= previous.peak && previous.peak < best * REGRESSED_RATIO;

  const base = {
    templateId: latest.templateId,
    title: latest.title,
    type: latest.type,
    sets: last.sets,
    fromKg: last.weight,
    trend,
    changePct: change,
    lastDate: last.date,
    hevy_derived: (range?.hevy_derived ?? false) || bouts.some((bout) => bout.hevy_derived),
  };
  const advise = (action: AdviceAction, reason: AdviceReason, toKg: number, repMin: number, repMax: number, nextKg: number | null = null): AdviceEvent => ({ ...base, action, reason, toKg, repMin, repMax, nextKg });

  const atTop = repsAt(capacity, last.load) >= max - EPSILON && Math.min(...last.reps) >= max - 1;
  if (atTop && next !== null && repsAt(capacity, loadOf(next)) >= min - SLACK_REPS) return advise('add_load', 'ready', next, min, max);

  const lighter = weightAt(last.load * EASE_RATIO);
  const canEase = assisted ? lighter > last.weight : lighter < last.weight && lighter > 0;
  if (canEase && reps < min) return advise('reduce_load', 'below_range', lighter, min, max);
  if (canEase && !atTop && regressed) return advise('reduce_load', 'regressed', lighter, min, max);

  if (trend !== 'up' && stalled(bouts, asOf) && max < BOTH_SIDES_REPS && next !== null) {
    const [low, high] = max < HIGH_REPS ? RANGES.medium : latest.template?.secondary.length ? RANGES.heavy : RANGES.light;
    const target = weightAt(loadFor(capacity, high));
    if (target > 0 && Math.abs(target - last.weight) >= last.load * NEW_RANGE_MIN_RATIO) return advise('new_range', 'stalled', target, low, high);
  }

  if (atTop && next !== null) {
    // el siguiente peso aún no cabe en el rango: las repeticiones que hacen falta con el de ahora
    const needed = Math.ceil(repsAt(loadOf(next) * (1 + (min - SLACK_REPS + TARGET_RIR) / EPLEY_DIVISOR), last.load));
    const goal = clamp(needed, max + 1, max + MAX_EXTRA_REPS);
    return advise('add_reps', 'step_too_big', last.weight, goal, goal, next);
  }
  // siempre más de lo que ya hizo
  const goal = Math.max(min, Math.floor(reps) + 1);
  return advise('add_reps', 'below_top', last.weight, goal, Math.max(goal, max), next);
}

// con qué historial se calcula un peso de inicio, y las repeticiones que se dejan en reserva la primera semana
const START_DAYS = 180;
const START_RIR = 2;
// contando los dos lados juntos, un rango desde aquí también los cuenta
const BOTH_SIDES_RANGE = 16;
const SIDES = 2;

/** el peso anotado con el que empezar un ejercicio en otro rango: el de mitad del rango con START_RIR en reserva, según
 *  su última sesión y redondeado hacia abajo a su salto; null sin peso o sin historial reciente */
export function startingWeight(exposures: readonly Exposure[], repMin: number, repMax: number, asOf: string): number | null {
  const latest = exposures.at(-1);
  const bout = latest && latest.type !== 'reps_only' && latest.date >= addDays(asOf, -START_DAYS) ? boutOf(latest) : null;
  if (!bout || !bout.weight) return null;
  const halved = Math.max(...bout.reps) >= BOTH_SIDES_REPS;
  const perSide = (reps: number, counted: boolean) => (counted ? reps / SIDES : reps);
  const capacity = bout.load * (1 + (perSide(mean(bout.reps)!, halved) + (bout.rpe === null ? TARGET_RIR : MAX_RPE - bout.rpe)) / EPLEY_DIVISOR);
  const reps = perSide((repMin + repMax) / 2, halved && repMax >= BOTH_SIDES_RANGE);
  const load = capacity / (1 + (reps + START_RIR) / EPLEY_DIVISOR);
  const assisted = latest!.type === ASSISTED;
  const weight = assisted ? bout.weight + bout.load - load : bout.weight + load - bout.load;
  const step = weightStep(exposures.filter((exposure) => exposure.date >= addDays(asOf, -ADVICE_HISTORY_DAYS)).flatMap((exposure) => boutOf(exposure)?.weight ?? []));
  // hacia el lado fácil: menos peso, o más asistencia
  const rounded = round((assisted ? Math.ceil(weight / step) : Math.floor(weight / step + EPSILON)) * step, DIGITS.kg);
  return rounded > 0 ? rounded : null;
}

/** los consejos de todos los ejercicios en uso hasta `asOf`, del último entrenado al más antiguo */
export function exerciseAdvice(history: History, asOf: string, groups = byTemplate(exposuresOf(history, asOf))): AdviceEvent[] {
  const ranges = new Map(history.repRanges.map((range) => [range.templateId, range]));
  return [...groups]
    .flatMap(([templateId, group]) => adviseExercise(group, ranges.get(templateId), asOf) ?? [])
    .sort((a, b) => (a.lastDate === b.lastDate ? a.title.localeCompare(b.title) : a.lastDate < b.lastDate ? 1 : -1));
}

export interface RoutineAdvice<R> {
  target: R;
  advice: AdviceEvent;
  // el entreno de la última exposición: con la rutina y el ejercicio, identifica la propuesta
  workoutId: string;
  // las sesiones en que se apoya, con sus series efectivas
  sessions: RoutineEvidenceSession[];
}

/** el consejo de cada ejercicio de una rutina (con su rango en ella, si lo tiene), con sus dos últimas sesiones */
export function routineAdvice<R extends { templateId: string; range: RepRangeInput | null }>(history: History, asOf: string, targets: readonly R[]): RoutineAdvice<R>[] {
  const groups = byTemplate(exposuresOf(history, asOf));
  return targets.flatMap((target) => {
    const group = groups.get(target.templateId) ?? [];
    const advice = adviseExercise(group, target.range ?? undefined, asOf);
    if (!advice) return [];
    const last = group.slice(-MIN_EXPOSURES);
    const sessions = last.map((exposure) => ({ date: exposure.date, sets: exposure.sets.filter(isWorking).map(({ weightKg, reps, rpe }) => ({ weightKg, reps, rpe })) }));
    return [{ target, advice, workoutId: last.at(-1)!.workoutId, sessions }];
  });
}
