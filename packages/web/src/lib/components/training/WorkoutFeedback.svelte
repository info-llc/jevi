<script lang="ts">
  // lo que el titular opina de un entreno: de una a cinco estrellas (la elegida, otra vez, la quita) y una nota corta,
  // que leen las revisiones con ia. en solo lectura, lo que haya
  import { untrack } from 'svelte';
  import Star from '@lucide/svelte/icons/star';
  import { WORKOUT_NOTE_MAX_CHARS, WORKOUT_RATING, type WorkoutFeedback } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api } from '$lib/api';

  let { workoutId, feedback, readonly }: { workoutId: string; feedback: WorkoutFeedback; readonly: boolean } = $props();

  const STARS = Array.from({ length: WORKOUT_RATING.max }, (_, i) => i + WORKOUT_RATING.min);
  let saved = $state.raw(untrack(() => feedback));
  let rating = $state(untrack(() => feedback.rating));
  let note = $state(untrack(() => feedback.note ?? ''));
  let busy = $state(false);
  let failed = $state(false);

  const dirty = $derived(rating !== saved.rating || note.trim() !== (saved.note ?? ''));
  const stored = $derived(saved.rating !== null || saved.note !== null);

  async function save(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    failed = false;
    try {
      saved = await api.setWorkoutFeedback({ workoutId, rating, note: note.trim() || null });
      note = saved.note ?? '';
    } catch (err) {
      console.error('[training] valoración fallida:', err);
      failed = true;
    } finally {
      busy = false;
    }
  }
</script>

{#if !readonly || stored}
  <form class="card" onsubmit={save}>
    <fieldset disabled={readonly || busy}>
      <legend><h2>{m.workout_feedback_title()}</h2></legend>
      <div class="stars">
        {#each STARS as value (value)}
          <label class:on={rating !== null && value <= rating}>
            <input type="radio" name="rating" class="visually-hidden" {value} checked={rating === value} onclick={() => (rating = rating === value ? null : value)} />
            <span class="visually-hidden">{m.workout_feedback_stars({ rating: value, max: WORKOUT_RATING.max })}</span>
            <Star size={28} aria-hidden="true" />
          </label>
        {/each}
      </div>
    </fieldset>
    {#if readonly}
      {#if saved.note}<p class="note">{saved.note}</p>{/if}
    {:else}
      <textarea rows="2" maxlength={WORKOUT_NOTE_MAX_CHARS} aria-label={m.workout_feedback_note()} placeholder={m.workout_feedback_note()} disabled={busy} bind:value={note}></textarea>
      <button type="submit" class="button secondary" disabled={busy || !dirty}>{stored && !dirty ? m.workout_feedback_saved() : m.action_save()}</button>
      {#if failed}<p class="error" role="alert">{m.error_generic()}</p>{/if}
    {/if}
  </form>
{/if}

<style>
  fieldset {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    float: left;
    padding: 0;
  }
  .stars {
    display: flex;
    /* el dibujo de la última, al borde de la tarjeta */
    margin-inline-end: calc(var(--sp-2) * -1);
  }
  label {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--touch);
    height: var(--touch);
    border-radius: var(--radius);
    color: var(--muted);
    cursor: pointer;
  }
  label.on {
    color: var(--accent);
  }
  label.on :global(svg) {
    fill: currentColor;
  }
  label:has(:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  fieldset:disabled label {
    cursor: default;
  }
  .button {
    justify-self: start;
  }
  .note {
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
</style>
