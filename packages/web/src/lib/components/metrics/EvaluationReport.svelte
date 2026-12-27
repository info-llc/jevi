<script lang="ts">
  // el cuerpo de una evaluación del agente (la semanal o la de un entreno): su foco y su resumen, las recomendaciones con
  // su métrica de éxito, lo que dice de cada ejercicio, las observaciones y, plegadas, las puntuaciones contra el ancla
  // que calculó jevi. todo es texto del agente: se pinta plano. las antiguas (/1) no traen foco, áreas ni ejercicios
  import type { EvaluationBody, ReviewArea } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { ANCHOR_LABELS, AREA_LABELS } from '$lib/metrics';
  import { exerciseHref } from '$lib/paths';

  let { review }: { review: EvaluationBody } = $props();

  const SCORE_MAX = 5;
  const SEPARATOR = ' · ';
</script>

{#snippet tag(area: ReviewArea | undefined)}{#if area}<span class="badge" class:neutral={area !== 'training'}>{AREA_LABELS[area]()}</span>{/if}{/snippet}

<div class="report">
  {#if review.focus}<p class="focus num">{review.focus}</p>{/if}
  <p class="summary">{review.summary}</p>

  {#if review.recommendations.length}
    <section>
      <h3>{m.weekly_recommendations()}</h3>
      <ol>
        {#each review.recommendations as rec, i (i)}
          <li>{@render tag(rec.area)}<p>{rec.text}</p><p class="muted small">{m.weekly_success_metric({ metric: rec.successMetric })}</p></li>
        {/each}
      </ol>
    </section>
  {/if}

  {#if review.lifts?.length}
    <section>
      <h3>{m.review_lifts()}</h3>
      <ul>
        {#each review.lifts as lift (lift.exercise)}<li><a href={exerciseHref(lift.exercise)}><strong>{lift.title}</strong></a><p>{lift.note}</p></li>{/each}
      </ul>
    </section>
  {/if}

  {#if review.findings.length}
    <section>
      <h3>{m.weekly_findings()}</h3>
      <ul>
        {#each review.findings as finding, i (i)}<li>{@render tag(finding.area)}<p>{finding.text}</p></li>{/each}
      </ul>
    </section>
  {/if}

  {#if review.scores.length}
    <details>
      <summary>{m.reviews_scores_title()}</summary>
      <ul class="scores">
        {#each review.scores as score (score.dimension)}
          <li>
            <div class="split">
              <span>{ANCHOR_LABELS[score.dimension]()}</span>
              <span class="score" role="img" aria-label={m.reviews_score({ score: score.score })}>
                {#each Array.from({ length: SCORE_MAX }, (_, i) => i < score.score) as on, i (i)}<span class="dot" class:on></span>{/each}
              </span>
            </div>
            {#if score.score !== score.anchor}<p class="muted small">{m.weekly_score_moved({ anchor: score.anchor })}{#if score.deltaReason}{SEPARATOR}{score.deltaReason}{/if}</p>{/if}
          </li>
        {/each}
      </ul>
    </details>
  {/if}
</div>

<style>
  .report {
    display: grid;
    gap: var(--sp-5);
  }
  .focus {
    font-size: 1.6rem;
    line-height: 1.2;
  }
  .summary {
    white-space: pre-line;
  }
  section {
    display: grid;
    gap: var(--sp-2);
  }
  h3,
  summary {
    font-family: var(--font-num);
    font-size: 1.15rem;
    font-weight: 600;
  }
  summary {
    min-height: var(--touch);
    align-content: center;
    cursor: pointer;
  }
  ol,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    justify-items: start;
    gap: var(--sp-1);
    padding-block: var(--sp-3);
    border-top: 1px solid var(--rule);
  }
  a {
    color: inherit;
    text-decoration: none;
  }
  a:hover {
    color: var(--accent);
  }
  .scores li {
    justify-items: stretch;
  }
  .split {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-4);
  }
  .score {
    display: inline-flex;
    gap: var(--sp-1);
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--muted) 24%, transparent);
  }
  .dot.on {
    background: var(--accent);
  }
</style>
