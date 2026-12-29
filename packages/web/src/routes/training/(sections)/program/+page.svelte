<script lang="ts">
  // /training/program: el ciclo que sigue y los demás, y los programas: pedir un programa al agente del titular, seguir cómo lo hace, verlo y crearlo en hevy (rutinas
  // nuevas en su carpeta) o descartarlo; con uno en marcha, sus días y en qué semana va. mientras su ordenador trabaja,
  // el estado se sondea cada vez más despacio
  import { untrack } from 'svelte';
  import { AGENT_ERRORS, type ProgramPrefs } from '@jevi/contracts';
  import { api, apiErrorCode } from '$lib/api';
  import { AGENT_ERROR_TEXT, AGENT_POLL_MS, aiLabel, backoff, poll } from '$lib/agent';
  import { m } from '$lib/paraglide/messages';
  import { AGENT_SETTINGS_PATH } from '$lib/paths';
  import { ROUTINE_ERROR_TEXT } from '$lib/routines';
  import AgentQuestion from '$lib/components/AgentQuestion.svelte';
  import HealthConsent from '$lib/components/HealthConsent.svelte';
  import Cycles from '$lib/components/program/Cycles.svelte';
  import ProgramForm from '$lib/components/program/ProgramForm.svelte';
  import ProgramPlan from '$lib/components/program/ProgramPlan.svelte';
  import RunFeed from '$lib/components/RunFeed.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  // lo de la carga hasta que una acción o el sondeo lo sustituyen
  let status = $state(untrack(() => data.status));
  let busy = $state(false);
  let error = $state<string | null>(null);
  // el formulario, aunque ya haya un programa
  let asking = $state(false);

  const draft = $derived(status?.draft ?? null);
  const shown = $derived(draft?.program ? draft : draft ? null : (status?.active ?? null));
  const working = $derived(draft?.status === 'evaluating');
  const form = $derived(!working && (asking || !shown));
  const partial = $derived(draft?.hevy && !draft.hevy.complete ? draft.hevy.routines.length : null);

  $effect(() => {
    if (!working || draft?.question || status?.blocked) return;
    let wait = AGENT_POLL_MS;
    return poll(async () => {
      await refresh();
      return (wait = backoff(wait));
    }, AGENT_POLL_MS);
  });

  async function refresh() {
    try {
      status = await api.program();
    } catch (err) {
      console.error('[program] sondeo fallido:', err);
    }
  }

  async function run(what: string, task: () => Promise<unknown>) {
    busy = true;
    error = null;
    try {
      await task();
      asking = false;
    } catch (err) {
      console.error(`[program] ${what} fallido:`, err);
      const code = apiErrorCode(err) ?? '';
      error = (ROUTINE_ERROR_TEXT[code] ?? AGENT_ERROR_TEXT[code as keyof typeof AGENT_ERROR_TEXT])?.() ?? m.error_generic();
    } finally {
      await refresh();
      busy = false;
    }
  }
  const request = (prefs: ProgramPrefs) => run('pedido', () => api.requestProgram(prefs));
</script>

<svelte:head><title>{m.training_tab_program()} · {m.app_name()}</title></svelte:head>

{#if !status}
  <p>{m.health_consent_needed()}</p>
  <HealthConsent readonly={data.readonly} />
{:else}
  {#if data.cycles}{#key data.cycles}<Cycles initial={data.cycles} readonly={data.readonly} onchange={refresh} />{/key}{/if}
  {#if status.blocked && !shown}
    <section class="card">
      <h2>{m.program_form_title()}</h2>
      {#if status.blocked === AGENT_ERRORS.hevyGate}<p>{AGENT_ERROR_TEXT.hevy_gate()}</p>{:else}<p>{m.program_setup()} <a href={AGENT_SETTINGS_PATH}>{m.estimate_settings_link()}</a></p>{/if}
    </section>
  {:else if working && draft}
    <section class="card">
      <h2>{m.program_form_title()}</h2>
      {#if draft.question}
        <AgentQuestion question={draft.question} readonly={data.readonly} onchange={refresh} />
      {:else}
        <p role="status">{m.program_waiting()}</p>
        {#if draft.live && draft.runId !== null}<RunFeed runId={draft.runId} onend={refresh} />{/if}
      {/if}
    </section>
  {:else if form}
    {#if draft?.status === 'failed'}<p class="notice">{m.program_failed()}</p>{/if}
    <ProgramForm defaults={status.defaults} disabled={busy || data.readonly || status.blocked !== null} onsubmit={request} oncancel={shown ? () => (asking = false) : null} />
  {:else if shown?.program}
    <ProgramPlan view={shown} program={shown.program}>
      {#if partial !== null}<p class="notice">{m.program_partial({ done: partial, total: shown.program.days.length })}</p>{/if}
      {#if !data.readonly}
        <div class="row">
          {#if shown === draft}
            <button type="button" class="button" disabled={busy || !status.writes} onclick={() => run('creación', () => api.applyProgram(shown.id, { updatedAt: shown.updatedAt }))}>{partial === null ? m.program_create() : m.program_resume()}</button>
            <button type="button" class="button secondary" disabled={busy || status.blocked !== null} onclick={() => (asking = true)}>{m.program_another()}</button>
            <button type="button" class="button secondary" disabled={busy} onclick={() => run('descarte', () => api.discardProgram(shown.id, { updatedAt: shown.updatedAt }))}>{m.program_discard()}</button>
          {:else}
            <button type="button" class="button secondary" disabled={busy || status.blocked !== null} onclick={() => (asking = true)}>{m.program_new()}</button>
          {/if}
        </div>
        {#if shown === draft && !status.writes}<p class="muted small">{ROUTINE_ERROR_TEXT.hevy_write_off?.()}</p>{/if}
      {/if}
      {#if shown.ai}<p class="muted small">{aiLabel(shown.ai)}</p>{/if}
      {#if shown.reported}<p class="muted small">{m.weekly_reported()}</p>{:else if !data.readonly}<button type="button" class="link" disabled={busy} onclick={() => run('informe', () => api.reportProgram(shown.id))}>{m.weekly_report()}</button>{/if}
    </ProgramPlan>
  {/if}
  {#if error}<div class="dock"><p class="error" role="alert">{error}</p></div>{/if}
{/if}

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
</style>
