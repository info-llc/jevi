<script lang="ts">
  // una hoja sobre el día para corregir lo registrado: cada cambio pasa por `run`, que la cierra si sale bien
  import { onMount, type Snippet } from 'svelte';
  import X from '@lucide/svelte/icons/x';
  import { MAX_ITEM_KCAL, NUTRITION_ERRORS } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { apiErrorCode } from '$lib/api';

  let {
    label,
    busy = $bindable(false),
    onClose,
    onChanged,
    children,
  }: { label: string; busy?: boolean; onClose: () => void; onChanged: () => void; children: Snippet } = $props();

  let dialog = $state<HTMLDialogElement>();
  let error = $state<string | null>(null);

  onMount(() => dialog?.showModal());

  export const close = () => dialog?.close();

  export async function run(what: string, task: () => Promise<unknown>) {
    busy = true;
    error = null;
    try {
      await task();
      onChanged();
      close();
    } catch (err) {
      if (apiErrorCode(err) === NUTRITION_ERRORS.tooMuchEnergy) error = m.food_too_much_energy({ max: MAX_ITEM_KCAL });
      else {
        console.error(`[food] ${what} fallido:`, err);
        error = m.error_generic();
      }
    } finally {
      busy = false;
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-label={label} onclose={onClose} onclick={(event) => event.target === dialog && close()}>
  <div class="sheet">
    <button type="button" class="button secondary icon close" aria-label={m.action_close()} onclick={close}><X size={20} aria-hidden="true" /></button>
    {@render children()}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </div>
</dialog>

<style>
  dialog {
    width: min(100%, 520px);
    max-width: none;
    max-height: 92dvh;
    margin: auto auto 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    background: var(--surface);
    color: var(--text);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 60%);
  }
  .sheet {
    position: relative;
    display: grid;
    gap: var(--sp-4);
    padding: var(--sp-5) var(--sp-5) max(var(--sp-5), var(--safe-bottom));
  }
  .sheet :global(h2) {
    padding-inline-end: calc(var(--touch) + var(--sp-2));
  }
  .close {
    position: absolute;
    top: var(--sp-3);
    right: var(--sp-3);
    border-radius: 999px;
  }
  .sheet :global(.center) {
    justify-self: center;
  }
  .sheet :global(.remove) {
    color: var(--danger);
  }
  @media (min-width: 900px) {
    dialog {
      margin: auto;
      border-radius: var(--radius-lg);
    }
  }
</style>
