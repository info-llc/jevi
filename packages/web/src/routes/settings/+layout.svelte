<script lang="ts">
  // /settings: las secciones de ajustes, en pestañas
  import Tabs from '$lib/components/Tabs.svelte';
  import { m } from '$lib/paraglide/messages';
  import { AGENT_SETTINGS_PATH, GOALS_PATH, HEVY_SETTINGS_PATH, SESSIONS_PATH, SETTINGS_PATH } from '$lib/paths';

  let { children } = $props();

  const SECTIONS = [
    { href: SETTINGS_PATH, label: m.settings_general },
    { href: GOALS_PATH, label: m.settings_goals },
    { href: HEVY_SETTINGS_PATH, label: m.settings_hevy },
    { href: AGENT_SETTINGS_PATH, label: m.settings_agent },
    { href: SESSIONS_PATH, label: m.settings_sessions },
  ];
</script>

<svelte:head><title>{m.tab_settings()} · {m.app_name()}</title></svelte:head>

<h1>{m.tab_settings()}</h1>
<Tabs tabs={SECTIONS} label={m.tab_settings()} />
{@render children()}
