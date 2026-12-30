<script lang="ts" module>
  import { nutrientsToDraft, parseAmount, withDraft, type NutrientDraft } from '$lib/nutrition';
  import type { Nutrients, UserFoodInput } from '@jevi/contracts';

  // un alimento propio tal como se teclea
  export interface FoodDraft {
    name: string;
    brand: string;
    ean: string;
    serving: string;
    nutrients: NutrientDraft;
  }

  export const foodDraft = ({ name, brand, ean, servingG, per100 }: UserFoodInput): FoodDraft => ({
    name,
    brand: brand ?? '',
    ean: ean ?? '',
    serving: servingG ? String(servingG) : '',
    nutrients: nutrientsToDraft(per100),
  });

  /** lo tecleado sobre los nutrientes de partida; null si le falta el nombre o algo no vale */
  export function draftFood(draft: FoodDraft, base: Nutrients): UserFoodInput | null {
    const [name, per100] = [draft.name.trim(), withDraft(base, draft.nutrients)];
    return name && per100 ? { name, brand: draft.brand.trim() || null, ean: draft.ean.trim() || null, servingG: parseAmount(draft.serving) || null, per100 } : null;
  }
</script>

<script lang="ts">
  // los campos de un alimento propio: nombre, marca, código, ración y nutrición por 100 g
  import { m } from '$lib/paraglide/messages';
  import NutrientFields from './NutrientFields.svelte';

  let { draft = $bindable() }: { draft: FoodDraft } = $props();
</script>

<div class="fields">
  <label><span>{m.field_name()}</span><input type="text" required bind:value={draft.name} /></label>
  <label><span>{m.userfood_brand()}</span><input type="text" bind:value={draft.brand} /></label>
  <label><span>{m.barcode_typed()}</span><input type="text" inputmode="numeric" bind:value={draft.ean} /></label>
  <label><span>{m.userfood_serving()}</span><input type="text" inputmode="decimal" bind:value={draft.serving} /></label>
</div>
<p class="muted">{m.userfood_per100()}</p>
<NutrientFields bind:draft={draft.nutrients} />

<style>
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--sp-4) var(--sp-3);
  }
  label {
    display: grid;
    gap: var(--sp-1);
  }
</style>
