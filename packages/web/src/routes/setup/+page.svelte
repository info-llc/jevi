<script lang="ts">
  // /setup: la configuración inicial, un paso por pantalla (?step=, así atrás funciona): consentimiento de salud,
  // objetivo, cuerpo y peso, hevy y el ordenador para la ia. todo menos el primero se puede saltar, y lo que falta se
  // sabe por lo guardado. acaba con los objetivos del día
  import { goto, invalidate } from '$app/navigation';
  import { page } from '$app/state';
  import { m } from '$lib/paraglide/messages';
  import { canEstimate } from '$lib/agent';
  import { METRICS_DEPENDENCY } from '$lib/metrics';
  import { grams, integer, today } from '$lib/nutrition';
  import { addFoodHref, HOME_PATH, setupHref, STEP_PARAM } from '$lib/paths';
  import { nextStep, SETUP_READY, setupItems, setupView, type SetupStep, type SetupView } from '$lib/setup';
  import AiConsent from '$lib/components/AiConsent.svelte';
  import HealthConsent from '$lib/components/HealthConsent.svelte';
  import AgentPairing from '$lib/components/agent/AgentPairing.svelte';
  import HevyLink from '$lib/components/hevy/HevyLink.svelte';
  import GoalForm from '$lib/components/metrics/GoalForm.svelte';
  import ProfileForm from '$lib/components/metrics/ProfileForm.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const TITLES: Record<SetupView, () => string> = {
    health: m.setup_health,
    goal: m.setup_goal,
    body: m.setup_body,
    hevy: m.setup_hevy,
    ai: m.setup_ai,
    [SETUP_READY]: m.setup_ready,
  };
  const items = $derived(
    setupItems({
      health: data.profile !== null,
      goal: data.goal,
      profile: data.profile,
      weighed: data.kg !== null,
      hevyConnected: data.hevy?.available ? data.hevy.connection !== null : null,
      machinePaired: data.agent?.available ? canEstimate(data.agent) : null,
    }),
  );
  const view = $derived(setupView(page.url.searchParams.get(STEP_PARAM), items));
  const position = $derived(items.findIndex((item) => item.step === view));
  const done = $derived(items.find((item) => item.step === view)?.done ?? false);

  // lo que se acaba de consentir se leyó hasta abajo: lo siguiente empieza arriba
  $effect(() => {
    if (view || data.agent?.aiConsent) scrollTo(0, 0);
  });

  const next = (step: SetupStep) => goto(setupHref(nextStep(step, items)));
  const saved = (step: SetupStep) => async () => {
    await invalidate(METRICS_DEPENDENCY);
    await next(step);
  };
</script>

<svelte:head><title>{m.setup_title()} · {m.app_name()}</title></svelte:head>

<header>
  <ol aria-label={m.setup_progress({ step: position < 0 ? items.length : position + 1, total: items.length })}>
    {#each items as item, i (item.step)}<li class:past={position < 0 || i < position} class:now={i === position}></li>{/each}
  </ol>
  <h1>{TITLES[view]()}</h1>
</header>

{#if view === 'health'}
  <HealthConsent readonly={data.readonly} />
{:else if view === 'goal'}
  <GoalForm goal={data.goal} kg={data.kg} submitLabel={m.setup_continue()} setup onSaved={saved('goal')} />
{:else if view === 'body' && data.profile}
  <ProfileForm profile={data.profile} kg={data.kg} submitLabel={m.setup_continue()} setup onSaved={saved('body')} />
{:else if view === 'hevy'}
  <HevyLink status={data.hevy} readonly={data.readonly} setup />
{:else if view === 'ai'}
  {#if data.agent?.aiConsent}<AgentPairing agent={data.agent} readonly={data.readonly} />{:else}<AiConsent readonly={data.readonly} />{/if}
{:else}
  <section class="card">
    {#if data.targets}
      <h2>{m.reviews_targets_title()}</h2>
      <p><strong class="num big">{integer(data.targets.kcal)}</strong> <span class="muted">kcal</span></p>
      <dl>
        <div><dt class="muted small">{m.macro_protein()}</dt><dd class="num">{grams(Math.round(data.targets.protein))}</dd></div>
        <div><dt class="muted small">{m.macro_carbs()}</dt><dd class="num">{grams(Math.round(data.targets.carbs))}</dd></div>
        <div><dt class="muted small">{m.macro_fat()}</dt><dd class="num">{grams(Math.round(data.targets.fat))}</dd></div>
      </dl>
    {:else}
      <p>{m.setup_no_targets()}</p>
      <a class="button secondary" href={setupHref('body')}>{m.setup_body()}</a>
    {/if}
  </section>
  <div class="actions">
    <a class="button" href={addFoodHref(today())}>{m.today_log_food()}</a>
    <a class="button secondary" href={HOME_PATH}>{m.tab_today()}</a>
  </div>
{/if}

{#if view !== 'health' && view !== SETUP_READY}
  {#if done && (view === 'hevy' || view === 'ai')}
    <button type="button" class="button" onclick={() => next(view)}>{m.setup_continue()}</button>
  {:else}
    <button type="button" class="link skip" onclick={() => next(view)}>{m.setup_skip()}</button>
  {/if}
{/if}

<style>
  header {
    display: grid;
    gap: var(--sp-4);
  }
  ol {
    display: flex;
    gap: var(--sp-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    flex: 1;
    height: 6px;
    border-radius: 3px;
    background: var(--raised);
  }
  .past {
    background: color-mix(in srgb, var(--accent) 45%, var(--raised));
  }
  .now {
    background: var(--accent);
  }
  dl {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--sp-3);
  }
  dd {
    font-size: 1.5rem;
  }
  .actions {
    display: flex;
    gap: var(--sp-2);
  }
  .actions > * {
    flex: 1;
  }
  .skip {
    justify-self: center;
    min-height: var(--touch);
  }
</style>
