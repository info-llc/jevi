<script lang="ts">
  // qué cambiar del plan según las últimas 4 semanas; los músculos cortos de volumen van juntos, con las series de ahora,
  // las que hacen falta y el ejercicio que ya se usa para cada uno
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import type { TrainingInsight } from '@jevi/contracts';
  import { getLocale } from '$lib/i18n';
  import { m } from '$lib/paraglide/messages';
  import { MUSCLE_LABELS } from '$lib/metrics';
  import { decimal } from '$lib/nutrition';
  import { exerciseHref } from '$lib/paths';

  let { insights }: { insights: TrainingInsight[] } = $props();

  type Kind<K extends TrainingInsight['kind']> = Extract<TrainingInsight, { kind: K }>;
  const low = $derived(insights.filter((item): item is Kind<'volume_low'> => item.kind === 'volume_low'));
  const rest = $derived(insights.filter((item): item is Exclude<TrainingInsight, Kind<'volume_low'>> => item.kind !== 'volume_low'));
  const inline = (item: Kind<'volume_high' | 'frequency'>) => MUSCLE_LABELS[item.muscle]().toLocaleLowerCase(getLocale());

  function textOf(item: Exclude<TrainingInsight, Kind<'volume_low'>>): { title: string; body: string } {
    if (item.kind === 'easy_week') return { title: m.insight_easy_week(), body: m.insight_easy_week_body({ down: item.down, lifts: item.lifts, weeks: item.weeks }) };
    if (item.kind === 'volume_high') return { title: m.insight_volume_high({ muscle: inline(item) }), body: m.insight_volume_high_body({ sets: decimal(item.sets), limit: item.limit }) };
    return { title: m.insight_frequency({ muscle: inline(item) }), body: m.insight_frequency_body({ sets: decimal(item.sets) }) };
  }
</script>

<section class="card">
  <h2>{m.insights_title()}</h2>
  {#each rest.map(textOf) as { title, body } (title)}
    <div class="item"><h3>{title}</h3><p class="muted">{body}</p></div>
  {/each}
  {#if low.length}
    <div class="item">
      <h3>{m.insight_volume_low()}</h3>
      <ul>
        {#each low as item (item.muscle)}
          <li>
            <span class="what"><strong>{MUSCLE_LABELS[item.muscle]()}</strong>{#if item.templateId && item.title}<a class="small" href={exerciseHref(item.templateId)}>{item.title}</a>{/if}</span>
            <span class="num"><span class="muted">{decimal(item.sets)}</span><ArrowRight size={14} aria-hidden="true" />{item.target}</span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</section>

<style>
  .item {
    display: grid;
    gap: var(--sp-1);
  }
  .item + .item {
    padding-top: var(--sp-4);
    border-top: 1px solid var(--rule);
  }
  h3 {
    font-size: 1.1rem;
    font-weight: 600;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-3);
    padding-block: var(--sp-2);
  }
  li:last-child {
    padding-bottom: 0;
  }
  .what {
    display: grid;
    min-width: 0;
  }
  a {
    color: var(--muted);
    text-decoration: none;
  }
  a:hover {
    color: var(--accent);
  }
  .num {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    font-size: 1.35rem;
    white-space: nowrap;
  }
</style>
