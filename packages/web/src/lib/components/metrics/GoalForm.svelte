<script lang="ts">
  // el objetivo de peso (en el servidor: la revisión de los lunes lo usa): perder grasa, mantener o ganar músculo, y el
  // ritmo dentro de su tope, con lo que son en kg
  import { untrack } from 'svelte';
  import Equal from '@lucide/svelte/icons/equal';
  import TrendingDown from '@lucide/svelte/icons/trending-down';
  import TrendingUp from '@lucide/svelte/icons/trending-up';
  import { GOAL_KINDS, GOAL_RATES, type Goal, type GoalKind } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { decimal } from '$lib/nutrition';
  import { GOAL_LABELS, metricsApi, rateLabel } from '$lib/metrics';

  let {
    goal,
    kg,
    submitLabel,
    readonly = false,
    setup = false,
    onSaved,
  }: {
    goal: Goal | null;
    // el peso de ahora, para decir el ritmo en kg
    kg: number | null;
    submitLabel: string;
    readonly?: boolean;
    // en la configuración inicial: sin título (lo pone el paso) y seguir guarda también lo que ya estaba
    setup?: boolean;
    onSaved: () => Promise<void>;
  } = $props();

  const ICONS = { cut: TrendingDown, maintain: Equal, bulk: TrendingUp } as const;
  const RATES: Readonly<Record<GoalKind, readonly number[]>> = { cut: [0.25, 0.5, 0.75, 1], maintain: [], bulk: [0.1, 0.25, 0.5] };
  const PCT = 100;

  let kind = $state(untrack(() => goal?.kind ?? null));
  let rate = $state(untrack(() => goal?.ratePctPerWeek ?? 0));
  let busy = $state(false);
  let error = $state<string | null>(null);

  // mantener no tiene ritmo: sus opciones quedan ocultas con su sitio reservado
  const shown = $derived<GoalKind>(kind === 'bulk' ? 'bulk' : 'cut');
  const hidden = $derived(!kind || kind === 'maintain');
  const rates = $derived([...new Set([...RATES[shown], ...(goal?.kind === shown ? [goal.ratePctPerWeek] : [])])].sort((a, b) => a - b));
  const changed = $derived(kind !== goal?.kind || rate !== goal?.ratePctPerWeek);

  function pick(next: GoalKind) {
    kind = next;
    rate = goal?.kind === next ? goal.ratePctPerWeek : GOAL_RATES[next].default;
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!kind) return;
    busy = true;
    error = null;
    try {
      if (changed) await metricsApi.setGoal({ kind, ratePctPerWeek: rate });
      await onSaved();
    } catch (err) {
      console.error('[goal] guardado fallido:', err);
      error = m.error_generic();
    } finally {
      busy = false;
    }
  }
</script>

<form class="card" onsubmit={save}>
  {#if !setup}<h2>{m.reviews_goal()}</h2>{/if}
  <div class="kinds" role="group" aria-label={m.reviews_goal()}>
    {#each GOAL_KINDS as option (option)}
      {@const Icon = ICONS[option]}
      <button type="button" class="kind" aria-pressed={kind === option} disabled={readonly} onclick={() => pick(option)}><Icon size={24} aria-hidden="true" />{GOAL_LABELS[option]()}</button>
    {/each}
  </div>
  <div class="rate" class:hidden inert={hidden}>
    <p class="muted small" id="goal-rate">{m.goal_rate()}</p>
    <div class="chips" role="group" aria-labelledby="goal-rate">
      {#each rates as option (option)}
        <button type="button" class="chip" aria-pressed={rate === option} disabled={readonly} onclick={() => (rate = option)}>
          {rateLabel(option)}{#if kg}<span class="kg">{` · ${decimal((kg * option) / PCT)} kg`}</span>{/if}
        </button>
      {/each}
    </div>
  </div>
  {#if !readonly}<button class="button" type="submit" disabled={busy || !kind || (!setup && !changed)}>{submitLabel}</button>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</form>

<style>
  .kinds {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--sp-2);
  }
  .kind {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: var(--sp-2);
    min-height: 92px;
    padding: var(--sp-4) var(--sp-2) var(--sp-3);
    border: 2px solid transparent;
    border-radius: var(--radius);
    background: var(--raised);
    color: var(--text);
    font: inherit;
    font-weight: 500;
    cursor: pointer;
  }
  .kind[aria-pressed='true'] {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
  .kind[aria-pressed='true'] :global(svg) {
    color: var(--accent);
  }
  .rate {
    display: grid;
    align-content: start;
    gap: var(--sp-2);
    min-height: 110px;
  }
  .hidden {
    visibility: hidden;
  }
  @media (min-width: 520px) {
    .rate {
      min-height: 0;
    }
  }
</style>
