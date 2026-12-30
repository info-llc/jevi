<script lang="ts">
  // /settings/hevy: la conexión con hevy y el consentimiento de datos de salud (requisito para conectar, sincronizar y
  // registrar comida y peso), que se da y se retira aquí: retirarlo desconecta hevy y purga lo derivado y lo registrado
  import { m } from '$lib/paraglide/messages';
  import HealthConsent from '$lib/components/HealthConsent.svelte';
  import HevyLink from '$lib/components/hevy/HevyLink.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<div class="dashboard">
  <div class="column"><HevyLink status={data.hevy} readonly={data.readonly} /></div>
  <div class="column"><HealthConsent given={data.hevy?.healthConsent ?? false} readonly={data.readonly} /></div>
</div>

<p class="muted">{m.app_tagline()}</p>
