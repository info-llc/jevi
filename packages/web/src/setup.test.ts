// configuración inicial: qué pasos hay y cuáles están hechos, el que toca y el siguiente al saltarse uno
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextStep, setupItems, setupView, type SetupState } from './lib/setup.ts';

const FRESH: SetupState = { health: false, goal: null, profile: null, weighed: false, hevyConnected: false, machinePaired: false };
const CONSENTED: SetupState = { ...FRESH, health: true, profile: { sex: null, birthYear: null, heightCm: null } };
const PROFILE = { sex: 'female', birthYear: 1990, heightCm: 170 } as const;

test('los pasos que este servidor no ofrece no salen, y el cuerpo pide perfil entero y un peso', () => {
  assert.deepEqual(setupItems({ ...FRESH, hevyConnected: null, machinePaired: null }).map((item) => item.step), ['health', 'goal', 'body']);
  const body = (state: Partial<SetupState>) => setupItems({ ...CONSENTED, ...state }).find((item) => item.step === 'body')!.done;
  assert.deepEqual([body({ profile: PROFILE }), body({ weighed: true }), body({ profile: PROFILE, weighed: true })], [false, false, true]);
});

test('sin el consentimiento de salud no se pasa de él; con él, el pedido o el primero pendiente', () => {
  assert.equal(setupView('hevy', setupItems(FRESH)), 'health');
  const items = setupItems({ ...CONSENTED, goal: { kind: 'cut', ratePctPerWeek: 0.5 } });
  assert.equal(setupView(null, items), 'body');
  assert.equal(setupView('health', items), 'body');
  assert.equal(setupView('goal', items), 'goal');
  assert.equal(setupView('nada', items), 'body');
  assert.equal(setupView('ready', items), 'ready');
});

test('saltarse un paso lleva al siguiente pendiente, y tras el último, al final', () => {
  const items = setupItems({ ...CONSENTED, hevyConnected: true });
  assert.equal(nextStep('goal', items), 'body');
  assert.equal(nextStep('body', items), 'ai');
  assert.equal(nextStep('ai', items), 'ready');
});
