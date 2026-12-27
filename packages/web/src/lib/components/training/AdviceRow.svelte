<script lang="ts">
  // un ejercicio y lo que toca la próxima vez: por qué a la izquierda, el peso y las series a la derecha
  import type { ExerciseAdvice } from '@jevi/contracts';
  import { adviceReason, type Prescription } from '$lib/advice';
  import { exerciseHref } from '$lib/paths';

  let { templateId, title, advice, next }: { templateId: string; title: string; advice: ExerciseAdvice | null; next: Prescription } = $props();
</script>

<li>
  <span class="what">
    <a href={exerciseHref(templateId)}><strong>{title}</strong></a>
    {#if advice}<span class="muted small">{adviceReason(advice)}</span>{/if}
  </span>
  <span class="next" class:raise={advice?.action === 'add_load'}>
    {#if next.load}<span class="num">{next.load}</span>{/if}
    {#if next.reps}<span class={next.load ? 'muted small' : 'num'}>{next.reps}</span>{/if}
  </span>
</li>

<style>
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-3);
    padding-block: var(--sp-3);
    list-style: none;
  }
  li + :global(li),
  :global(li) + li {
    border-top: 1px solid var(--rule);
  }
  li:first-child {
    padding-top: 0;
  }
  li:last-child {
    padding-bottom: 0;
  }
  .what,
  .next {
    display: grid;
  }
  .what {
    min-width: 0;
  }
  a {
    color: inherit;
    text-decoration: none;
  }
  a:hover {
    color: var(--accent);
  }
  .next {
    flex: none;
    justify-items: end;
    gap: 2px;
    white-space: nowrap;
  }
  .num {
    font-size: 1.35rem;
  }
  .raise .num {
    color: var(--accent);
  }
</style>
