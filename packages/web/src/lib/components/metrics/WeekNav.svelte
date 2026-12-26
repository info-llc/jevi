<script lang="ts">
  // semana de las pantallas de métricas: anterior, la mostrada y siguiente (nunca más allá de la actual)
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import { goto } from '$app/navigation';
  import { m } from '$lib/paraglide/messages';
  import { getLocale } from '$lib/i18n';
  import { currentWeek, shiftWeek, WEEK_PARAM } from '$lib/metrics';

  let { week }: { week: string } = $props();

  const dateFormat = new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const show = (weeks: number) => goto(`?${WEEK_PARAM}=${shiftWeek(week, weeks)}`, { keepFocus: true, noScroll: true });
</script>

<nav>
  <button type="button" class="button secondary icon" aria-label={m.metrics_prev_week()} onclick={() => show(-1)}><ChevronLeft size={22} aria-hidden="true" /></button>
  <strong>{m.metrics_week_of({ date: dateFormat.format(Date.parse(`${week}T00:00:00Z`)) })}</strong>
  <button type="button" class="button secondary icon" aria-label={m.metrics_next_week()} disabled={week >= currentWeek()} onclick={() => show(1)}><ChevronRight size={22} aria-hidden="true" /></button>
</nav>

<style>
  nav {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  strong {
    flex: 1;
    font-weight: 500;
    text-align: center;
  }
</style>
