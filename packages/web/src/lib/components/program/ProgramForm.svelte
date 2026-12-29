<script lang="ts">
  // lo que se pide de un programa: días, tiempo por sesión, objetivo, hasta tres músculos prioritarios y una nota libre;
  // llega relleno con lo que ya entrena
  import { untrack } from 'svelte';
  import { PROGRAM_DAYS, PROGRAM_FOCUS_MAX, PROGRAM_FOCUS_MUSCLES, PROGRAM_GOALS, PROGRAM_MINUTES, PROGRAM_NOTES_MAX_CHARS, type MuscleGroup, type ProgramGoal, type ProgramPrefs } from '@jevi/contracts';
  import { MUSCLE_LABELS } from '$lib/metrics';
  import { m } from '$lib/paraglide/messages';

  let { defaults, disabled, onsubmit, oncancel }: { defaults: ProgramPrefs; disabled: boolean; onsubmit: (prefs: ProgramPrefs) => unknown; oncancel: (() => void) | null } = $props();

  const GOALS: Record<ProgramGoal, () => string> = { muscle: m.program_goal_muscle, strength: m.program_goal_strength, balanced: m.program_goal_balanced };
  let days = $state(untrack(() => defaults.days));
  let minutes = $state(untrack(() => defaults.minutes));
  let goal = $state(untrack(() => defaults.goal));
  let focus = $state<MuscleGroup[]>(untrack(() => [...defaults.focus]));
  let notes = $state(untrack(() => defaults.notes ?? ''));

  const toggle = (muscle: MuscleGroup) => (focus = focus.includes(muscle) ? focus.filter((other) => other !== muscle) : [...focus, muscle]);
  function submit(event: SubmitEvent) {
    event.preventDefault();
    void onsubmit({ days, minutes, goal, focus: [...focus], notes: notes.trim() || null });
  }
</script>

<form class="card" onsubmit={submit}>
  <h2>{m.program_form_title()}</h2>
  <fieldset>
    <legend>{m.program_days()}</legend>
    <div class="chips">{#each PROGRAM_DAYS as option (option)}<button type="button" class="chip" aria-pressed={days === option} onclick={() => (days = option)}>{option}</button>{/each}</div>
  </fieldset>
  <fieldset>
    <legend>{m.program_minutes()}</legend>
    <div class="chips">{#each PROGRAM_MINUTES as option (option)}<button type="button" class="chip" aria-pressed={minutes === option} onclick={() => (minutes = option)}>{m.program_minutes_value({ minutes: option })}</button>{/each}</div>
  </fieldset>
  <fieldset>
    <legend>{m.program_goal()}</legend>
    <div class="chips">{#each PROGRAM_GOALS as option (option)}<button type="button" class="chip" aria-pressed={goal === option} onclick={() => (goal = option)}>{GOALS[option]()}</button>{/each}</div>
  </fieldset>
  <fieldset>
    <legend>{m.program_focus({ max: PROGRAM_FOCUS_MAX })}</legend>
    <div class="chips">
      {#each PROGRAM_FOCUS_MUSCLES as muscle (muscle)}
        <button type="button" class="chip" aria-pressed={focus.includes(muscle)} disabled={!focus.includes(muscle) && focus.length >= PROGRAM_FOCUS_MAX} onclick={() => toggle(muscle)}>{MUSCLE_LABELS[muscle]()}</button>
      {/each}
    </div>
  </fieldset>
  <label>
    <span>{m.program_notes()}</span>
    <textarea rows="2" maxlength={PROGRAM_NOTES_MAX_CHARS} placeholder={m.program_notes_placeholder()} bind:value={notes}></textarea>
  </label>
  <div class="row">
    <button type="submit" class="button" {disabled}>{m.program_request()}</button>
    {#if oncancel}<button type="button" class="button secondary" onclick={oncancel}>{m.program_back()}</button>{/if}
  </div>
</form>

<style>
  form {
    gap: var(--sp-5);
  }
  fieldset {
    display: grid;
    gap: var(--sp-2);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend,
  label span {
    padding: 0 0 var(--sp-2);
    font-weight: 500;
  }
  label {
    display: grid;
  }
  .chip {
    min-width: var(--touch);
    min-height: var(--touch);
  }
  .chip:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
  @media (min-width: 900px) {
    form {
      grid-template-columns: 1fr 1fr;
      column-gap: calc(var(--sp-4) + 2 * var(--sp-5));
    }
    fieldset {
      align-content: start;
    }
    h2,
    label,
    .row {
      grid-column: 1 / -1;
    }
  }
</style>
