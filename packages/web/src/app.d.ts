// See https://svelte.dev/docs/kit/types#app.d.ts
import type { AddView } from '$lib/food-log';

declare global {
  namespace App {
    interface PageState {
      // la vista abierta en /food/add: el atrás del navegador vuelve a la búsqueda
      addView?: AddView;
    }
  }
}

export {};
