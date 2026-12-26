<script lang="ts">
  // las secciones de una pantalla (entreno, ajustes), cada una con su ruta
  import { page } from '$app/state';

  let { tabs, label }: { tabs: { href: string; label: () => string }[]; label: string } = $props();
</script>

<nav aria-label={label}>
  {#each tabs as { href, label: text } (href)}
    <a {href} aria-current={page.url.pathname === href ? 'page' : undefined}>{text()}</a>
  {/each}
</nav>

<style>
  nav {
    display: grid;
    grid-auto-columns: auto;
    grid-auto-flow: column;
    gap: var(--sp-1);
    padding: var(--sp-1);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }
  a {
    display: grid;
    place-items: center;
    min-height: var(--touch);
    padding-inline: var(--sp-1);
    border-radius: calc(var(--radius-lg) - var(--sp-1));
    color: var(--muted);
    font-weight: 500;
    text-decoration: none;
  }
  a[aria-current] {
    background: var(--raised);
    color: var(--text);
  }
  @media (min-width: 900px) {
    nav {
      justify-self: start;
      min-width: 420px;
    }
    a {
      padding-inline: var(--sp-4);
    }
  }
</style>
