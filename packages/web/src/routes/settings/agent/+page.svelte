<script lang="ts">
  // /settings/agent: el consentimiento de ia y los ordenadores vinculados
  import AiConsent from '$lib/components/AiConsent.svelte';
  import AgentPairing from '$lib/components/agent/AgentPairing.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<div class="dashboard">
  <div class="column"><AiConsent given={data.agent?.aiConsent ?? false} readonly={data.readonly} /></div>
  <div class="column"><AgentPairing agent={data.agent} readonly={data.readonly} /></div>
</div>
