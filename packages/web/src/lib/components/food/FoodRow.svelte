<script lang="ts">
  // una fila de la lista de alimentos o comidas guardadas: tocarla la abre y el + la registra tal como dice
  import type { Snippet } from 'svelte';
  import Check from '@lucide/svelte/icons/check';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Plus from '@lucide/svelte/icons/plus';
  import { m } from '$lib/paraglide/messages';

  let {
    name,
    brand = null,
    detail,
    busy,
    added = false,
    onOpen,
    onAdd,
    action,
  }: {
    name: string;
    brand?: string | null;
    detail: string;
    busy: boolean;
    // se acaba de registrar: un visto en lugar del +
    added?: boolean;
    onOpen?: () => void;
    onAdd?: () => void;
    action?: Snippet;
  } = $props();
</script>

{#snippet about()}
  <span class="name">{name}{#if brand}<span class="muted">{` · ${brand}`}</span>{/if}</span>
  <span class="muted small">{detail}</span>
{/snippet}

<li>
  {#if onOpen}
    <button type="button" class="about" disabled={busy} onclick={onOpen}>{@render about()}</button>
  {:else}
    <div class="about">{@render about()}</div>
  {/if}
  {@render action?.()}
  {#if onAdd}
    <button type="button" class="button secondary icon add" class:added disabled={busy} aria-label={m.food_add_named({ name, detail })} onclick={onAdd}>
      {#if added}<Check size={20} aria-hidden="true" />{:else}<Plus size={20} aria-hidden="true" />{/if}
    </button>
  {:else if onOpen}
    <span class="open muted"><ChevronRight size={18} aria-hidden="true" /></span>
  {/if}
</li>

<style>
  li {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  li + :global(li) {
    border-top: 1px solid var(--rule);
  }
  .about {
    display: grid;
    flex: 1;
    align-content: center;
    min-width: 0;
    min-height: 60px;
    padding: var(--sp-2) 0;
    border: 0;
    background: none;
    color: var(--text);
    font: inherit;
    text-align: start;
  }
  button.about {
    cursor: pointer;
  }
  .name {
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name + span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .add {
    border-radius: 999px;
    color: var(--accent);
  }
  .added {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .open {
    display: grid;
    place-items: center;
    width: var(--touch);
  }
</style>
