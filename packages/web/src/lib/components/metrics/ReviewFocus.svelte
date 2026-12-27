<script lang="ts">
  // lo que dejó la última revisión con ia, fuera de su pantalla: su foco y, con `area`, sus recomendaciones de ella
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import type { LatestReview, ReviewArea } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { WEEK_PARAM } from '$lib/metrics';
  import { REVIEWS_PATH } from '$lib/paths';

  let { review, area = null }: { review: LatestReview; area?: ReviewArea | null } = $props();

  const recommendations = $derived(area ? review.recommendations.filter((rec) => rec.area === area) : []);
</script>

{#if review.focus || recommendations.length}
  <section class="card">
    <div class="card-head">
      <h2>{m.review_focus_title()}</h2>
      <a href={`${REVIEWS_PATH}?${WEEK_PARAM}=${review.weekStart}`}>{m.review_focus_link()}<ChevronRight size={18} aria-hidden="true" /></a>
    </div>
    {#if review.focus}<p class="focus num">{review.focus}</p>{/if}
    {#if recommendations.length}
      <ul>
        {#each recommendations as rec, i (i)}<li>{rec.text}</li>{/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  .focus {
    font-size: 1.35rem;
    line-height: 1.25;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    padding-block: var(--sp-3);
    border-top: 1px solid var(--rule);
  }
  li:last-child {
    padding-bottom: 0;
  }
</style>
