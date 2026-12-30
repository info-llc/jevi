<script lang="ts">
  // /settings/goals: lo que decide los objetivos: el objetivo de peso y su ritmo, los objetivos diarios propios y el
  // perfil corporal, con el aviso de bienestar al lado; sin el consentimiento de salud, el que lo pide
  import { invalidate } from '$app/navigation';
  import { m } from '$lib/paraglide/messages';
  import { METRICS_DEPENDENCY } from '$lib/metrics';
  import HealthConsent from '$lib/components/HealthConsent.svelte';
  import WellbeingNotice from '$lib/components/WellbeingNotice.svelte';
  import GoalForm from '$lib/components/metrics/GoalForm.svelte';
  import ProfileForm from '$lib/components/metrics/ProfileForm.svelte';
  import TargetsForm from '$lib/components/metrics/TargetsForm.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const reload = () => invalidate(METRICS_DEPENDENCY);
</script>

{#if data.goal && data.profile}
  <div class="dashboard">
    <div class="column">
      {#key data.goal.goal}<GoalForm goal={data.goal.goal} kg={data.kg} submitLabel={m.action_save()} readonly={data.readonly} onSaved={reload} />{/key}
      <TargetsForm targets={data.goal.targets} computed={data.computed} readonly={data.readonly} />
    </div>
    <div class="column">
      <WellbeingNotice />
      <ProfileForm profile={data.profile} submitLabel={m.action_save()} readonly={data.readonly} onSaved={reload} />
    </div>
  </div>
{:else}
  <HealthConsent readonly={data.readonly} />
{/if}
