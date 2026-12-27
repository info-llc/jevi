<script lang="ts">
  // /reviews: cómo va la semana frente a las anteriores: entreno, peso, energía ingerida y gastada y proteína, cada uno
  // con sus doce semanas; las puntuaciones, qué cambiar del plan de entreno, la revisión con el agente del titular (opcional), los objetivos en vigor
  // (se cambian en ajustes) y el aviso de bienestar; sin el consentimiento de salud, el que lo pide
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import { TARGETS_LIMITS, type WeekTrend } from '@jevi/contracts';
  import { getLocale } from '$lib/i18n';
  import { m } from '$lib/paraglide/messages';
  import { GOALS_PATH, TRAINING_PATH } from '$lib/paths';
  import { decimal, grams, integer, kcal } from '$lib/nutrition';
  import { ANCHOR_LABELS, GOAL_LABELS, PAUSE_LABELS, rateLabel, signed, TDEE_LABELS, WEEK_PARAM } from '$lib/metrics';
  import { LOW_INTAKE_DAYS } from '$lib/constants';
  import { TREND_LABELS } from '$lib/advice';
  import { fuelTargets } from '$lib/today';
  import { countTrends } from '$lib/training';
  import TrendLine from '$lib/components/charts/TrendLine.svelte';
  import WeekBars from '$lib/components/charts/WeekBars.svelte';
  import Insights from '$lib/components/training/Insights.svelte';
  import Trend from '$lib/components/training/Trend.svelte';
  import HealthConsent from '$lib/components/HealthConsent.svelte';
  import WeekNav from '$lib/components/metrics/WeekNav.svelte';
  import WeeklyReview from '$lib/components/metrics/WeeklyReview.svelte';
  import WellbeingNotice from '$lib/components/WellbeingNotice.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const TRENDS = ['up', 'flat', 'down'] as const;
  const SCORE_MAX = 5;
  const MIN_POINTS = 2;
  const SEPARATOR = ' · ';
  const axisFormat = new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const formatDate = (date: string) => axisFormat.format(Date.parse(`${date}T00:00:00Z`));

  const fields = $derived(data.fields);
  // el agente ya la escribió: sus puntuaciones llevan las de jevi
  const reviewed = $derived(data.weekly?.evaluation?.status === 'done');
  const goal = $derived(data.goal?.goal ?? null);
  const slope = $derived(fields?.weightSlope?.value ?? null);
  const tdee = $derived(fields?.tdee?.value ?? null);
  const intake = $derived(fields?.intake?.value ?? null);
  const computed = $derived(fields?.targets?.value ?? null);
  const upcoming = $derived(fields?.nextTargets?.value ?? null);
  const own = $derived(data.goal?.targets ?? null);
  const targets = $derived(fuelTargets(own, computed ?? upcoming));
  const training = $derived(fields?.training?.value ?? null);
  const insights = $derived(fields?.insights.map((f) => f.value) ?? []);
  const lifts = $derived(countTrends(fields?.advice.map((f) => f.value) ?? []));
  // el suelo de energía de la semana (sin objetivos aún, el mínimo que jevi admite para unos propios)
  const floor = $derived(computed?.floorKcal ?? TARGETS_LIMITS.minKcal);
  const lowIntake = $derived((intake?.days.filter((day) => day.status === 'complete' && day.kcal !== null && day.kcal < floor).length ?? 0) >= LOW_INTAKE_DAYS);

  type Measure = Exclude<keyof WeekTrend, 'weekStart'>;
  const weekly = (key: Measure) => data.trends.map((week) => ({ date: week.weekStart, value: week[key] }));
  // una línea no puede dibujar lo que falta: solo las semanas con dato
  const known = (key: Measure) => weekly(key).flatMap(({ date, value }) => (value === null ? [] : [{ date, value }]));
  const weights = $derived(known('trendKg'));
  const eaten = $derived(known('meanKcal'));
  const spent = $derived(known('tdeeKcal'));
</script>

<svelte:head><title>{m.tab_reviews()} · {m.app_name()}</title></svelte:head>

<h1>{m.tab_reviews()}</h1>

{#if !fields}
  <p>{m.health_consent_needed()}</p>
  <HealthConsent readonly={data.readonly} />
{:else}
  <WeekNav week={data.week} />

  {#snippet ai()}
    {#if data.weekly}<WeeklyReview initial={data.weekly} week={data.week} readonly={data.readonly} />{/if}
  {/snippet}

  {#snippet charts()}
    {#if training}
      <section class="card">
        <div class="card-head">
          <h2>{m.tab_training()}</h2>
          <a href={`${TRAINING_PATH}?${WEEK_PARAM}=${data.week}`}>{m.training_week_title()}<ChevronRight size={18} aria-hidden="true" /></a>
        </div>
        <p class="now">
          <span><strong class="num big">{integer(training.workingSets)}</strong> <span class="muted">{m.training_stat_sets()}</span></span>
          <span class="muted small">{m.training_stat_workouts()}: {training.workouts}</span>
        </p>
        <WeekBars points={weekly('workingSets')} label={m.training_stat_sets()} format={integer} {formatDate} />
        {#if lifts.up + lifts.flat + lifts.down}
          <dl class="lifts">
            {#each TRENDS as trend (trend)}<div><dd class="num">{lifts[trend]}</dd><dt class="small"><Trend {trend} changePct={null} />{TREND_LABELS[trend]()}</dt></div>{/each}
          </dl>
        {/if}
      </section>
    {/if}

    <section class="card">
      <div class="card-head">
        <h2>{m.reviews_weight_title()}</h2>
        {#if goal}<span class="muted small">{GOAL_LABELS[goal.kind]()}{#if goal.ratePctPerWeek}{SEPARATOR}{m.reviews_rate_weekly({ rate: rateLabel(goal.ratePctPerWeek) })}{/if}</span>{/if}
      </div>
      <p class="now">
        <span><strong class="num big">{fields.weight ? decimal(fields.weight.value.trendKg) : '—'}</strong> <span class="muted">kg</span></span>
        <span class="muted small">{slope ? m.reviews_slope({ kg: signed(slope.kgPerWeek), pct: signed(slope.pctPerWeek) }) : m.reviews_slope_none()}</span>
      </p>
      {#if weights.length >= MIN_POINTS}<TrendLine points={weights} label={m.reviews_weight_title()} format={decimal} {formatDate} listed />{/if}
    </section>

    <section class="card">
      <div class="card-head">
        <h2>{m.today_energy_title()}</h2>
        {#if tdee}<span class="badge" class:neutral={tdee.status !== 'ok'}>{TDEE_LABELS[tdee.status]()}</span>{/if}
      </div>
      <dl>
        <div><dt class="key eaten">{m.reviews_eaten()}</dt><dd><strong class="num big">{intake?.meanKcal == null ? '—' : integer(intake.meanKcal)}</strong> <span class="muted">kcal</span></dd></div>
        <div><dt class="key spent">{m.reviews_spent()}</dt><dd><strong class="num big">{tdee?.kcal == null ? '—' : integer(tdee.kcal)}</strong> <span class="muted">kcal</span></dd></div>
      </dl>
      {#if eaten.length >= MIN_POINTS || spent.length >= MIN_POINTS}
        <TrendLine points={eaten} compare={spent} label="{m.reviews_eaten()} / {m.reviews_spent()}" format={integer} {formatDate} listed />
      {/if}
      <p class="muted small">
        {#if !tdee?.kcal}{m.reviews_tdee_none()}{:else if tdee.reason}{PAUSE_LABELS[tdee.reason]()}{:else if intake}{m.reviews_days({ complete: intake.completeDays, partial: intake.partialDays, unlogged: intake.unloggedDays })}{/if}
      </p>
    </section>

    <section class="card">
      <h2>{m.macro_protein()}</h2>
      <p>
        <strong class="num big">{intake?.meanProtein == null ? '—' : integer(intake.meanProtein)}</strong>
        <span class="muted">{targets ? `/ ${grams(Math.round(targets.protein))}` : 'g'}</span>
      </p>
      {#if known('meanProtein').length}<WeekBars points={weekly('meanProtein')} label={m.macro_protein()} format={integer} {formatDate} color="var(--protein)" target={targets?.protein ?? null} />{/if}
    </section>
  {/snippet}

  {#snippet dailyTargets()}
    <section class="card">
      <div class="card-head">
        <h2>{m.reviews_targets_title()}</h2>
        <a href={GOALS_PATH}>{m.reviews_change()}<ChevronRight size={18} aria-hidden="true" /></a>
      </div>
      {#if targets}
        <p><strong class="num big">{integer(targets.kcal)}</strong> <span class="muted">kcal</span></p>
        <p class="muted small">{[`${m.macro_protein()} ${grams(Math.round(targets.protein))}`, `${m.macro_carbs()} ${grams(Math.round(targets.carbs))}`, `${m.macro_fat()} ${grams(Math.round(targets.fat))}`].join(SEPARATOR)}</p>
        {#if !own && computed && upcoming && upcoming.kcal !== computed.kcal}
          <p>{m.reviews_targets_next()}: <strong>{kcal(upcoming.kcal)}</strong></p>
          {#if upcoming.floored}<p class="muted small">{m.reviews_floored({ kcal: kcal(upcoming.floorKcal) })}</p>{/if}
          {#if upcoming.stepCapped}<p class="muted small">{m.reviews_step_capped()}</p>{/if}
        {/if}
      {:else}
        <p class="muted">{m.today_no_targets()}</p>
      {/if}
    </section>
  {/snippet}

  <!-- con la revisión hecha, ella abre la página y las gráficas van a su lado; sin ella, las gráficas primero -->
  <div class="dashboard">
    <div class="column">
      {#if reviewed}
        {@render ai()}
        {@render dailyTargets()}
      {:else}
        {@render charts()}
      {/if}
    </div>
    <div class="column">
      {#if !reviewed}
        {@render ai()}
        {#if fields.anchors.length}
          <section class="card">
            <h2>{m.reviews_scores_title()}</h2>
            <ul>
              {#each fields.anchors as { value } (value.dimension)}
                <li>
                  <span>{ANCHOR_LABELS[value.dimension]()}</span>
                  <span class="score" role="img" aria-label={m.reviews_score({ score: value.score })}>
                    {#each Array.from({ length: SCORE_MAX }, (_, i) => i < value.score) as on, i (i)}<span class="dot" class:on></span>{/each}
                  </span>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {/if}
      {#if insights.length}<Insights {insights} />{/if}
      {#if reviewed}{@render charts()}{:else}{@render dailyTargets()}{/if}
      <WellbeingNotice {lowIntake} />
    </div>
  </div>
{/if}

<style>
  .now {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--sp-1) var(--sp-3);
  }
  dl {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-3);
  }
  .lifts {
    grid-template-columns: repeat(3, 1fr);
    padding-top: var(--sp-4);
    border-top: 1px solid var(--rule);
  }
  .lifts .num {
    font-size: 1.9rem;
  }
  .lifts dt {
    display: flex;
    align-items: center;
    gap: var(--sp-1);
  }
  /* la leyenda de las dos líneas */
  .key {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  .key::before {
    content: '';
    width: 14px;
    height: 3px;
    border-radius: 2px;
    background: var(--accent);
  }
  .key.spent::before {
    background: var(--muted);
  }
  ul {
    display: grid;
    gap: var(--sp-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-4);
  }
  .score {
    display: inline-flex;
    gap: var(--sp-1);
  }
  .dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--muted) 24%, transparent);
  }
  .dot.on {
    background: var(--accent);
  }
</style>
