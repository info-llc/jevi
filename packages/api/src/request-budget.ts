// presupuesto global de peticiones a una api de terceros (hevy, open food facts): un hueco por petición dentro de una
// ventana deslizante, con pausa tras un 429. en memoria: un reinicio lo vacía

// el presupuesto no deja hueco dentro de la espera admitida
export class BudgetBusyError extends Error {}

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const realClock: Clock = { now: () => Date.now(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };

export interface RequestBudget {
  /** reserva un hueco (o `count`, todos o ninguno) y espera a su turno; con maxWaitMs lanza BudgetBusyError en vez de
   *  esperar más */
  take(maxWaitMs?: number, count?: number): Promise<void>;
  /** ninguna petición nueva hasta dentro de ms */
  pause(ms: number): void;
}

// a lo sumo `requests` peticiones en cualquier ventana de `windowMs`: un anillo con la hora de las últimas
// reservas (la k-ésima no sale antes de que la k-requests cumpla una ventana). un bucket con recarga continua
// dejaría pasar su capacidad más lo recargado dentro de una ventana fija como la de hevy
export function createRequestBudget({ requests, windowMs }: { requests: number; windowMs: number }, clock: Clock = realClock): RequestBudget {
  const slots = new Float64Array(requests).fill(Number.NEGATIVE_INFINITY);
  let next = 0;
  let pausedUntil = 0;
  return {
    take(maxWaitMs = Number.POSITIVE_INFINITY, count = 1) {
      const now = clock.now();
      if (count > requests) return Promise.reject(new BudgetBusyError(`más de ${requests} huecos a la vez`));
      const turns = Array.from({ length: count }, (_, i) => Math.max(now, slots[(next + i) % requests]! + windowMs, pausedUntil));
      // los huecos van en orden: el último es el que más espera
      const at = turns.at(-1) ?? now;
      if (at - now > maxWaitMs) return Promise.reject(new BudgetBusyError(`presupuesto agotado durante ${at - now} ms`));
      turns.forEach((turn, i) => (slots[(next + i) % requests] = turn));
      next = (next + count) % requests;
      return at > now ? clock.sleep(at - now) : Promise.resolve();
    },
    pause(ms) {
      pausedUntil = Math.max(pausedUntil, clock.now() + ms);
    },
  };
}
