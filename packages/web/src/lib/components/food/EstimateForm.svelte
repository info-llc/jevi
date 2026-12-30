<script lang="ts">
  // describir algo al agente del titular para registrarlo o guardarlo (comida, receta, alimento o ingredientes de una receta): por texto o dictado del
  // teclado, o con una foto (que se re-codifica aquí a jpeg sin metadatos) y una nota opcional; su ordenador propone
  // alimentos y gramos, y se revisan antes de contar. sin ordenador o sin consentimiento de ia, cómo configurarlo
  import { untrack } from 'svelte';
  import { INGREDIENTS_GOAL, MEAL_INPUT_MAX_CHARS, type AgentError, type MealEstimateGoal, type MealSlot } from '@jevi/contracts';
  import Camera from '@lucide/svelte/icons/camera';
  import Images from '@lucide/svelte/icons/images';
  import X from '@lucide/svelte/icons/x';
  import { m } from '$lib/paraglide/messages';
  import { api, apiErrorCode } from '$lib/api';
  import { AGENT_ERROR_TEXT, DESCRIBE_GOALS, GOAL_TEXT } from '$lib/agent';
  import { PHOTO_ACCEPT, shrinkPhoto } from '$lib/runner';
  import { AGENT_SETTINGS_PATH } from '$lib/paths';

  let {
    date,
    slot,
    goal: opening,
    text: initial,
    photo = $bindable(),
    ready,
    onRequested,
  }: { date: string; slot: MealSlot; goal: MealEstimateGoal; text: string; photo: File | null; ready: boolean; onRequested: () => void } = $props();

  let text = $state(untrack(() => initial));
  let goal = $state(untrack(() => opening));
  let dictated = $state(false);
  let busy = $state(false);
  let error = $state<string | null>(null);

  let preview = $state<string | null>(null);
  $effect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    preview = url;
    return () => {
      URL.revokeObjectURL(url);
      preview = null;
    };
  });

  const pick = (event: Event & { currentTarget: HTMLInputElement }) => (photo = event.currentTarget.files?.[0] ?? photo);

  async function request(event: SubmitEvent) {
    event.preventDefault();
    const description = text.trim();
    if (!description && !photo) return;
    busy = true;
    error = null;
    try {
      if (photo) await api.requestMealPhotoEstimate({ localDate: date, slot, goal, ...(description ? { text: description } : {}) }, await shrinkPhoto(photo));
      else await api.requestMealEstimate({ localDate: date, slot, goal, input: dictated ? 'voice' : 'text', text: description });
      photo = null;
      onRequested();
    } catch (err) {
      console.error('[estimate] petición fallida:', err);
      error = AGENT_ERROR_TEXT[apiErrorCode(err) as AgentError]?.() ?? m.error_generic();
    } finally {
      busy = false;
    }
  }
</script>

<section class="card">
  <h2>{m.estimate_title()}</h2>
  {#if ready}
    <form onsubmit={request}>
      {#if opening !== INGREDIENTS_GOAL}
        <div class="chips" role="group" aria-label={m.estimate_goal()}>
          {#each DESCRIBE_GOALS as value (value)}
            <button type="button" class="chip" aria-pressed={goal === value} onclick={() => (goal = value)}>{GOAL_TEXT[value].label()}</button>
          {/each}
        </div>
      {/if}
      {#if preview}<img src={preview} alt={m.estimate_photo_label()} />{/if}
      <div class="photo">
        <label class="button secondary take">
          <Camera size={18} aria-hidden="true" />{m.estimate_photo_take()}
          <input class="visually-hidden" type="file" accept={PHOTO_ACCEPT} capture="environment" onchange={pick} />
        </label>
        <label class="button secondary">
          <Images size={18} aria-hidden="true" />{m.estimate_photo_choose()}
          <input class="visually-hidden" type="file" accept={PHOTO_ACCEPT} onchange={pick} />
        </label>
        {#if photo}<button type="button" class="button secondary icon" aria-label={m.estimate_photo_remove()} onclick={() => (photo = null)}><X size={20} aria-hidden="true" /></button>{/if}
      </div>
      <label class="text">
        <span>{photo ? m.estimate_note() : GOAL_TEXT[goal].describe()}</span>
        <textarea rows="3" maxlength={MEAL_INPUT_MAX_CHARS} bind:value={text}></textarea>
      </label>
      {#if !photo}<label class="check"><input type="checkbox" bind:checked={dictated} /> {m.estimate_dictated()}</label>{/if}
      <button class="button" type="submit" disabled={busy || (!text.trim() && !photo)}>{m.estimate_submit()}</button>
    </form>
  {:else}
    <p>{m.estimate_setup()}</p>
    <a class="button" href={AGENT_SETTINGS_PATH}>{m.estimate_settings_link()}</a>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  form {
    display: grid;
    gap: var(--sp-4);
  }
  img {
    width: 100%;
    max-height: 40vh;
    border-radius: var(--radius);
    object-fit: cover;
  }
  .photo {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
  /* sin pantalla táctil no hay cámara que abrir: los dos botones harían lo mismo */
  @media not (pointer: coarse) {
    .take {
      display: none;
    }
  }
  .text {
    display: grid;
    gap: var(--sp-1);
  }
  .check {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
  }
</style>
