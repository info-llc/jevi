<script lang="ts">
  // entreno: la semana, todos los entrenos, los ejercicios y el programa, en pestañas; sin hevy conectado, la invitación a hacerlo
  import Tabs from '$lib/components/Tabs.svelte';
  import { m } from '$lib/paraglide/messages';
  import { EXERCISES_PATH, HEVY_SETTINGS_PATH, PROGRAM_PATH, TRAINING_PATH, WORKOUTS_PATH } from '$lib/paths';
  import type { LayoutProps } from './$types';

  let { data, children }: LayoutProps = $props();

  const SECTIONS = [
    { href: TRAINING_PATH, label: m.training_tab_week },
    { href: WORKOUTS_PATH, label: m.training_tab_workouts },
    { href: EXERCISES_PATH, label: m.training_tab_exercises },
    { href: PROGRAM_PATH, label: m.training_tab_program },
  ];
</script>

<h1 class="wide">{m.tab_training()}</h1>

{#if data.hevy?.connection || data.demo}
  <Tabs tabs={SECTIONS} label={m.training_nav_label()} />
  {@render children()}
{:else}
  <section class="card">
    <p class="muted">{m.training_connect()}</p>
    <a class="button" href={HEVY_SETTINGS_PATH}>{m.hevy_connect()}</a>
  </section>
{/if}
