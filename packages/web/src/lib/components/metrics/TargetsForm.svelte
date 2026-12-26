<script lang="ts">
  // los objetivos diarios propios (a mano o de una propuesta de la revisión semanal): kcal, proteína y grasa, los
  // hidratos son el resto. la api los valida con las reglas del motor y devuelve los motivos; volver a los calculados
  // los borra
  import { invalidate } from '$app/navigation';
  import type { MacroTargets, UserTargets } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { grams, integer, parseAmount } from '$lib/nutrition';
  import { METRICS_DEPENDENCY, metricsApi, TARGET_ISSUE_LABELS, targetIssues } from '$lib/metrics';

  let { targets, computed, readonly }: { targets: UserTargets | null; computed: MacroTargets | null; readonly: boolean } = $props();

  const SOURCE_LABELS = { manual: m.targets_source_manual, ai: m.targets_source_ai } as const;

  const current = $derived(targets ?? computed);
  let editing = $state(false);
  let draftKcal = $derived(String(Math.round(targets?.kcal ?? computed?.kcal ?? 0)));
  let draftProtein = $derived(String(Math.round(targets?.proteinG ?? computed?.proteinG ?? 0)));
  // la calculada suele ser la mínima y llega redondeada: el gramo siguiente, o no se podría guardar tal cual
  let draftFat = $derived(String(targets ? Math.round(targets.fatG) : Math.floor(computed?.fatG ?? 0) + 1));
  let busy = $state(false);
  let errors = $state<string[]>([]);

  async function run(what: string, task: () => Promise<unknown>) {
    busy = true;
    errors = [];
    try {
      await task();
      editing = false;
      await invalidate(METRICS_DEPENDENCY);
    } catch (err) {
      console.error(`[targets] ${what} fallido:`, err);
      const issues = targetIssues(err);
      errors = issues.length ? issues.map((issue) => TARGET_ISSUE_LABELS[issue]()) : [m.error_generic()];
    } finally {
      busy = false;
    }
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    const [kcalValue, proteinG, fatG] = [parseAmount(draftKcal), parseAmount(draftProtein), parseAmount(draftFat)];
    if (kcalValue === null || proteinG === null || fatG === null) {
      errors = [m.targets_invalid()];
      return;
    }
    void run('guardado', () => metricsApi.setTargets({ kcal: Math.round(kcalValue), proteinG, fatG }));
  }
</script>

<section class="card">
  <div class="card-head">
    <h2>{m.targets_title()}</h2>
    <span class="badge neutral">{targets ? SOURCE_LABELS[targets.source]() : m.targets_source_computed()}</span>
  </div>
  {#if editing}
    <form onsubmit={save}>
      <label><span>{m.targets_kcal()}</span><input type="text" inputmode="numeric" bind:value={draftKcal} /></label>
      <label><span>{m.targets_protein()}</span><input type="text" inputmode="decimal" bind:value={draftProtein} /></label>
      <label><span>{m.targets_fat()}</span><input type="text" inputmode="decimal" bind:value={draftFat} /></label>
      <div class="row">
        <button class="button" type="submit" disabled={busy}>{m.action_save()}</button>
        <button type="button" class="button secondary" onclick={() => (editing = false)}>{m.action_cancel()}</button>
      </div>
    </form>
  {:else if current}
    <p><strong class="num big">{integer(current.kcal)}</strong> <span class="muted">kcal</span></p>
    <dl>
      <div><dt class="muted small">{m.macro_protein()}</dt><dd class="num">{grams(Math.round(current.proteinG))}</dd></div>
      <div><dt class="muted small">{m.macro_carbs()}</dt><dd class="num">{grams(Math.round(current.carbsG))}</dd></div>
      <div><dt class="muted small">{m.macro_fat()}</dt><dd class="num">{grams(Math.round(current.fatG))}</dd></div>
    </dl>
    {#if !readonly}
      <div class="row">
        <button type="button" class="button secondary" onclick={() => (editing = true)}>{targets ? m.reviews_change() : m.targets_edit()}</button>
        {#if targets}<button type="button" class="button secondary" disabled={busy} onclick={() => run('reinicio', () => metricsApi.resetTargets())}>{m.targets_reset()}</button>{/if}
      </div>
    {/if}
  {:else}
    <p class="muted">{m.setup_no_targets()}</p>
  {/if}
  {#each errors as error (error)}<p class="error" role="alert">{error}</p>{/each}
</section>

<style>
  form,
  dl {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    align-items: end;
    gap: var(--sp-3);
  }
  label {
    display: grid;
    gap: var(--sp-1);
    font-size: 0.9rem;
  }
  dd {
    font-size: 1.5rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    grid-column: 1 / -1;
    gap: var(--sp-2);
  }
</style>
