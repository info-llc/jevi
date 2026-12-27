<script lang="ts">
  // cómo va un ejercicio: hacia dónde y cuánto en 4 semanas
  import Minus from '@lucide/svelte/icons/minus';
  import TrendingDown from '@lucide/svelte/icons/trending-down';
  import TrendingUp from '@lucide/svelte/icons/trending-up';
  import type { TrendDirection } from '@jevi/contracts';
  import { TREND_LABELS } from '$lib/advice';
  import { signed } from '$lib/metrics';
  import { m } from '$lib/paraglide/messages';

  // full: con el periodo escrito
  let { trend, changePct, full = false }: { trend: TrendDirection; changePct: number | null; full?: boolean } = $props();

  const ICONS = { up: TrendingUp, flat: Minus, down: TrendingDown } as const;
  const Icon = $derived(ICONS[trend]);
  const label = $derived([TREND_LABELS[trend](), ...(changePct === null ? [] : [m.trend_change({ pct: signed(changePct) })])].join(', '));
</script>

<span class="trend small {trend}" title={label}>
  <Icon size={16} aria-hidden="true" />{#if changePct !== null}<span aria-hidden="true">{(full ? m.trend_change : m.exercise_trend)({ pct: signed(changePct) })}</span>{/if}<span class="visually-hidden">{label}</span>
</span>

<style>
  .trend {
    display: inline-flex;
    align-items: center;
    gap: var(--sp-1);
    color: var(--muted);
    font-weight: 500;
    white-space: nowrap;
  }
  .up {
    color: var(--accent);
  }
  .down {
    color: var(--danger);
  }
</style>
