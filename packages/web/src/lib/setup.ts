// los pasos de la configuración inicial: qué queda de cada uno según lo guardado (nada más lo recuerda), cuál toca y el
// siguiente
import type { BodyProfile, Goal } from '@jevi/contracts';

export const SETUP_STEPS = ['health', 'goal', 'body', 'hevy', 'ai'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export const SETUP_READY = 'ready';
export type SetupView = SetupStep | typeof SETUP_READY;

export interface SetupState {
  health: boolean;
  goal: Goal | null;
  profile: BodyProfile | null;
  weighed: boolean;
  // null: este servidor no lo ofrece
  hevyConnected: boolean | null;
  machinePaired: boolean | null;
}

export interface SetupItem {
  step: SetupStep;
  done: boolean;
}

export const setupItems = ({ health, goal, profile, weighed, hevyConnected, machinePaired }: SetupState): SetupItem[] => [
  { step: 'health', done: health },
  { step: 'goal', done: goal !== null },
  { step: 'body', done: weighed && !!profile && Object.values(profile).every((value) => value !== null) },
  ...(hevyConnected === null ? [] : [{ step: 'hevy' as const, done: hevyConnected }]),
  ...(machinePaired === null ? [] : [{ step: 'ai' as const, done: machinePaired }]),
];

const firstPending = (items: readonly SetupItem[]): SetupView => items.find((item) => !item.done)?.step ?? SETUP_READY;

/** el pedido en la url si existe; sin él, el primero pendiente. sin el consentimiento de salud no hay otro */
export function setupView(requested: string | null, items: readonly SetupItem[]): SetupView {
  if (items.some((item) => item.step === 'health' && !item.done)) return 'health';
  const known = items.find((item) => item.step === requested && item.step !== 'health')?.step;
  return known ?? (requested === SETUP_READY ? SETUP_READY : firstPending(items));
}

/** el siguiente pendiente después de `step` (los que se saltaron antes no vuelven) */
export const nextStep = (step: SetupView, items: readonly SetupItem[]): SetupView => firstPending(items.slice(items.findIndex((item) => item.step === step) + 1));
