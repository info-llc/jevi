<script lang="ts">
  // /training: la semana de un vistazo (días, cifras, descarga), sus entrenos, la próxima sesión, qué cambiar del plan, los
  // cambios de rutina (se aplican en hevy a petición), los récords y las series por músculo. las métricas
  // salen de código sobre los entrenos de hevy; las series se registran en hevy
  import { addDays } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { currentWeek, percent } from '$lib/metrics';
  import { dateOfStart, today } from '$lib/nutrition';
  import { readyToRaise, trainedWeek } from '$lib/today';
  import HealthConsent from '$lib/components/HealthConsent.svelte';
  import ReviewFocus from '$lib/components/metrics/ReviewFocus.svelte';
  import WeekNav from '$lib/components/metrics/WeekNav.svelte';
  import NextLoads from '$lib/components/today/NextLoads.svelte';
  import Insights from '$lib/components/training/Insights.svelte';
  import NextSession from '$lib/components/training/NextSession.svelte';
  import RoutineChanges from '$lib/components/training/RoutineChanges.svelte';
  import RecordList from '$lib/components/training/RecordList.svelte';
  import VolumeBars from '$lib/components/training/VolumeBars.svelte';
  import WeekSummary from '$lib/components/training/WeekSummary.svelte';
  import WorkoutList from '$lib/components/training/WorkoutList.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const WEEK = [0, 1, 2, 3, 4, 5, 6];
  const fields = $derived(data.bundle?.fields ?? null);
  const days = $derived(
    trainedWeek(
      WEEK.map((offset) => addDays(data.week, offset)),
      data.workouts.map((workout) => dateOfStart(workout.startTime)),
      today(),
    ),
  );
  const current = $derived(data.week === currentWeek());
  const advice = $derived(fields?.advice.map((f) => f.value) ?? []);
  const insights = $derived(fields?.insights.map((f) => f.value) ?? []);
  const records = $derived(fields?.prs.map((f) => f.value).filter((pr) => pr.status !== 'rejected') ?? []);
  const volume = $derived(fields?.volume.map((f) => f.value) ?? []);
  const deload = $derived(fields?.deload?.value ?? null);
  const quality = $derived(fields?.quality?.value ?? null);
  const reviewed = $derived(new Set(data.reviews?.evaluations.filter((e) => e.status === 'done').map((e) => e.workoutId)));
</script>

<svelte:head><title>{m.tab_training()} · {m.app_name()}</title></svelte:head>

{#if fields}
  <WeekNav week={data.week} />
  <div class="dashboard">
    <div class="column">
      <section class="card">
        <h2>{m.training_week_title()}</h2>
        <WeekSummary {days} training={fields.training?.value ?? null} />
        {#if deload?.deload && deload.ratio !== null}<p class="notice">{m.training_deload({ pct: percent(deload.ratio) })}</p>{/if}
        {#if quality && (quality.setsMissingRpe || quality.probableWarmups)}
          <p class="muted small">{m.training_quality({ rpe: quality.setsMissingRpe, warmups: quality.probableWarmups })}</p>
        {/if}
      </section>
      {#if data.next || (data.routines.length && !data.readonly)}<NextSession next={data.next} routines={data.routines} proposals={data.proposals.filter((p) => p.routineId === data.next?.routineId)} readonly={data.readonly} />{/if}
      {#if !data.next && current && advice.length}<NextLoads ready={readyToRaise(advice)} />{/if}
      {#if data.latest}<ReviewFocus review={data.latest} area="training" />{/if}
    </div>
    <div class="column">
      <section class="card">
        <h2>{m.training_week_workouts()}</h2>
        {#if data.workouts.length}<WorkoutList workouts={data.workouts} {reviewed} />{:else}<p class="muted">{m.training_no_data()}</p>{/if}
      </section>
      {#if current && insights.length}<Insights {insights} />{/if}
      {#if current}<RoutineChanges proposals={data.proposals.filter((p) => p.routineId !== data.next?.routineId)} readonly={data.readonly} />{/if}
      {#if volume.some((v) => v.sets > 0)}<VolumeBars {volume} />{/if}
      {#if records.length}
        <section class="card">
          <h2>{m.training_prs_title()}</h2>
          <RecordList {records} named />
        </section>
      {/if}
    </div>
  </div>
{:else}
  <p>{m.health_consent_needed()}</p>
  <HealthConsent readonly={data.readonly} />
{/if}

