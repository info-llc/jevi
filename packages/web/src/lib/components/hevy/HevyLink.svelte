<script lang="ts">
  // la conexión con hevy: conectarla (oauth, navegación completa), cómo volvió del callback (?connected o
  // ?error=<motivo>), la última sync y desconectarla con su purga. en la configuración inicial, el callback vuelve a ella
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import { HEVY_CONNECTED_PARAM, HEVY_ERROR_PARAM, HEVY_RELINK_PARAM, HEVY_SETUP_PARAM, type HevyConnectError, type HevyStatusResponse } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api, API_BASE } from '$lib/api';
  import { getLocale } from '$lib/i18n';
  import { HEVY_START_PATH } from '$lib/paths';

  let { status, readonly, setup = false }: { status: HevyStatusResponse | null; readonly: boolean; setup?: boolean } = $props();

  const ON = '1';
  const dateTime = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  const ERRORS: Record<HevyConnectError, () => string> = {
    unconfigured: m.hevy_unavailable,
    readonly: m.settings_readonly,
    consent: m.hevy_error_consent,
    denied: m.hevy_error_denied,
    state: m.hevy_error_state,
    session: m.hevy_error_session,
    exchange: m.hevy_error_exchange,
    linked_elsewhere: m.hevy_error_linked_elsewhere,
    rate_limited: m.hevy_error_rate_limited,
  };

  let busy = $state(false);
  let failed = $state(false);

  const connection = $derived(status?.connection ?? null);
  const error = $derived(page.url.searchParams.get(HEVY_ERROR_PARAM) as HevyConnectError | null);
  const justConnected = $derived(page.url.searchParams.has(HEVY_CONNECTED_PARAM) && connection !== null);
  const startUrl = (params: Record<string, string> = {}) => `${API_BASE}${HEVY_START_PATH}?${new URLSearchParams({ ...params, ...(setup && { [HEVY_SETUP_PARAM]: ON }) })}`;

  async function disconnect() {
    if (!confirm(m.hevy_disconnect_confirm())) return;
    busy = true;
    failed = false;
    try {
      await api.disconnectHevy();
      await invalidateAll();
    } catch (err) {
      console.error('[hevy] desconexión fallida:', err);
      failed = true;
    } finally {
      busy = false;
    }
  }
</script>

{#if justConnected}<p class="notice" role="status">{m.hevy_just_connected()}</p>{/if}
{#if error && ERRORS[error]}
  <div class="notice" role="alert">
    <p>{ERRORS[error]()}</p>
    {#if error === 'linked_elsewhere' && !readonly}<a href={startUrl({ [HEVY_RELINK_PARAM]: ON })} data-sveltekit-reload>{m.hevy_relink()}</a>{/if}
  </div>
{/if}

<section class="card">
  <h2>{m.settings_hevy()}</h2>
  {#if !status?.available}
    <p class="muted">{m.hevy_unavailable()}</p>
  {:else if connection}
    <dl>
      <div><dt class="muted">{m.hevy_account()}</dt><dd>{connection.username ?? '—'}</dd></div>
      <div>
        <dt class="muted">{m.hevy_last_sync()}</dt>
        <dd>{connection.lastSyncAt ? dateTime.format(connection.lastSyncAt) : m.hevy_never()}</dd>
      </div>
    </dl>
    {#if !status.healthConsent}
      <p class="notice" role="alert">{m.hevy_consent_paused()}</p>
    {:else if connection.status === 'broken'}
      <p class="notice" role="alert">{m.hevy_broken()}</p>
      {#if !readonly}<a class="button" href={startUrl()} data-sveltekit-reload>{m.hevy_reconnect()}</a>{/if}
    {:else if connection.backfilling}
      <p class="muted">{m.hevy_backfilling()}</p>
    {/if}
    {#if !setup}<button type="button" class="button secondary" onclick={disconnect} disabled={busy || readonly}>{m.hevy_disconnect()}</button>{/if}
  {:else if status.healthConsent}
    <p>{m.hevy_connect_body()}</p>
    {#if !readonly}<a class="button" href={startUrl()} data-sveltekit-reload>{m.hevy_connect()}</a>{/if}
  {:else}
    <p class="muted">{m.hevy_error_consent()}</p>
  {/if}
  {#if failed}<p class="error" role="alert">{m.error_generic()}</p>{/if}
</section>

<style>
  dl {
    display: grid;
    gap: var(--sp-2);
  }
  dl div {
    display: flex;
    justify-content: space-between;
    gap: var(--sp-4);
  }
  .notice {
    display: grid;
    gap: var(--sp-2);
  }
</style>
