<script lang="ts">
  // leer un código de barras con la cámara o teclearlo
  import { m } from '$lib/paraglide/messages';
  import BarcodeScanner from './BarcodeScanner.svelte';

  let { busy, onLookup }: { busy: boolean; onLookup: (code: string) => void } = $props();

  let typed = $state('');

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (typed.trim()) onLookup(typed);
  }
</script>

<section class="card">
  <h2>{m.barcode_scan()}</h2>
  <BarcodeScanner onDetect={onLookup} />
  <form onsubmit={submit}>
    <input type="text" inputmode="numeric" autocomplete="off" placeholder={m.barcode_typed()} aria-label={m.barcode_typed()} bind:value={typed} />
    <button class="button secondary" type="submit" disabled={busy}>{m.barcode_lookup()}</button>
  </form>
</section>

<style>
  form {
    display: flex;
    gap: var(--sp-2);
  }
  .button {
    white-space: nowrap;
  }
</style>
