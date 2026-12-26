<script lang="ts">
  // el cuerpo, para estimar el gasto hasta que haya registros (mifflin–st jeor): sexo, año de nacimiento y altura, todos
  // opcionales; en la configuración inicial, también el peso de hoy
  import { untrack } from 'svelte';
  import { BMR_SEXES, BODY_PROFILE_LIMITS, WEIGHT_LIMITS, type BmrSex, type BodyProfile } from '@jevi/contracts';
  import { m } from '$lib/paraglide/messages';
  import { api } from '$lib/api';
  import { parseAmount, today } from '$lib/nutrition';
  import { metricsApi } from '$lib/metrics';

  let {
    profile,
    kg,
    submitLabel,
    readonly = false,
    setup = false,
    onSaved,
  }: {
    profile: BodyProfile;
    // con él (aunque no haya ninguno), pide el peso; sin él, no
    kg?: number | null;
    submitLabel: string;
    readonly?: boolean;
    // en la configuración inicial: sin título (lo pone el paso) y seguir guarda también lo que ya estaba
    setup?: boolean;
    onSaved: () => Promise<void>;
  } = $props();

  const SEX_LABELS: Record<BmrSex, () => string> = { male: m.profile_sex_male, female: m.profile_sex_female };
  const YEAR_DIGITS = 4;
  const text = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value));

  let sex = $state(untrack(() => profile.sex));
  let birthYear = $state(untrack(() => text(profile.birthYear)));
  let heightCm = $state(untrack(() => text(profile.heightCm)));
  let weight = $state(untrack(() => text(kg)));
  let busy = $state(false);
  let error = $state<string | null>(null);

  const changed = $derived(sex !== profile.sex || birthYear !== text(profile.birthYear) || heightCm !== text(profile.heightCm) || weight !== text(kg));
  const maxBirthYear = Number(today().slice(0, YEAR_DIGITS)) - BODY_PROFILE_LIMITS.minAgeYears;
  const within = (value: number | null, min: number, max: number) => value === null || (value >= min && value <= max);

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const [year, height, weighed] = [parseAmount(birthYear), parseAmount(heightCm), parseAmount(weight)];
    if (!within(year, BODY_PROFILE_LIMITS.minBirthYear, maxBirthYear) || !Number.isInteger(year ?? 0) || !within(height, BODY_PROFILE_LIMITS.minHeightCm, BODY_PROFILE_LIMITS.maxHeightCm)) {
      error = m.profile_invalid({ min: BODY_PROFILE_LIMITS.minHeightCm, max: BODY_PROFILE_LIMITS.maxHeightCm });
      return;
    }
    if (!within(weighed, WEIGHT_LIMITS.minKg, WEIGHT_LIMITS.maxKg)) {
      error = m.weight_invalid({ min: WEIGHT_LIMITS.minKg, max: WEIGHT_LIMITS.maxKg });
      return;
    }
    busy = true;
    error = null;
    try {
      await metricsApi.setProfile({ sex, birthYear: year, heightCm: height });
      if (weighed !== null && weighed !== kg) await api.setWeight(today(), { kg: weighed, fatPct: null });
      await onSaved();
    } catch (err) {
      console.error('[profile] guardado fallido:', err);
      error = m.error_generic();
    } finally {
      busy = false;
    }
  }
</script>

<form class="card" onsubmit={save}>
  {#if !setup}<h2>{m.reviews_profile_title()}</h2>{/if}
  <div class="field">
    <span id="profile-sex">{m.profile_sex()}</span>
    <div class="chips" role="group" aria-labelledby="profile-sex">
      {#each BMR_SEXES as option (option)}
        <button type="button" class="chip" aria-pressed={sex === option} disabled={readonly} onclick={() => (sex = sex === option ? null : option)}>{SEX_LABELS[option]()}</button>
      {/each}
    </div>
  </div>
  <div class="fields">
    <label class="field"><span>{m.profile_birth_year()}</span><input type="text" inputmode="numeric" autocomplete="bday-year" bind:value={birthYear} disabled={readonly} /></label>
    <label class="field"><span>{m.profile_height()}</span><input type="text" inputmode="decimal" autocomplete="off" bind:value={heightCm} disabled={readonly} /></label>
    {#if kg !== undefined}<label class="field"><span>{m.weight_kg()}</span><input type="text" inputmode="decimal" autocomplete="off" bind:value={weight} disabled={readonly} /></label>{/if}
  </div>
  {#if !readonly}<button class="button" type="submit" disabled={busy || (!setup && !changed)}>{submitLabel}</button>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</form>

<style>
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
    gap: var(--sp-3);
  }
  .field {
    display: grid;
    gap: var(--sp-1);
  }
</style>
