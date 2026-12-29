<script lang="ts">
  // los ciclos de entreno: cuál sigue (o ninguno: la rotación automática) y su editor, rutinas de hevy en el orden en que
  // se hacen (una puede repetirse)
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Check from '@lucide/svelte/icons/check';
  import Pencil from '@lucide/svelte/icons/pencil';
  import X from '@lucide/svelte/icons/x';
  import { untrack } from 'svelte';
  import { CYCLE_LIMITS, MEAL_LIBRARY_ERRORS, type CyclesResponse, type CycleView, type RoutineOption } from '@jevi/contracts';
  import { api, apiErrorCode } from '$lib/api';
  import { m } from '$lib/paraglide/messages';

  // onchange: cambió cuál sigue o sus rutinas
  let { initial, readonly, onchange }: { initial: CyclesResponse; readonly: boolean; onchange: () => unknown } = $props();

  type Step = RoutineOption & { key: number };
  const ARROW = ' → ';
  let data = $state.raw(untrack(() => initial));
  let editing = $state<{ id: number | null; name: string; steps: Step[] } | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let nextKey = 0;

  const active = $derived(data.cycles.some((cycle) => cycle.active));
  const sequence = (cycle: CycleView) => cycle.routines.map((routine) => routine.title).join(ARROW);
  const step = (routine: RoutineOption): Step => ({ ...routine, key: nextKey++ });

  function edit(cycle: CycleView | null) {
    error = null;
    editing = { id: cycle?.id ?? null, name: cycle?.name ?? '', steps: (cycle?.routines ?? []).map(step) };
  }
  function add(select: HTMLSelectElement) {
    const routine = data.routines.find((option) => option.id === select.value);
    if (routine) editing?.steps.push(step(routine));
    select.value = '';
  }
  function move(index: number, by: number) {
    if (editing) editing.steps.splice(index + by, 0, ...editing.steps.splice(index, 1));
  }

  async function run(what: string, task: () => Promise<CyclesResponse>) {
    busy = true;
    error = null;
    try {
      data = await task();
      editing = null;
      await onchange();
    } catch (err) {
      console.error(`[cycles] ${what} fallido:`, err);
      error = apiErrorCode(err) === MEAL_LIBRARY_ERRORS.libraryFull ? m.cycles_full({ max: CYCLE_LIMITS.perUser }) : m.error_generic();
    } finally {
      busy = false;
    }
  }
  function save(event: SubmitEvent) {
    event.preventDefault();
    if (!editing) return;
    const { id, name, steps } = editing;
    const cycle = { name: name.trim(), routineIds: steps.map((routine) => routine.id) };
    void run('guardado', () => (id === null ? api.createCycle(cycle) : api.updateCycle(id, cycle)));
  }
  function remove(id: number, name: string) {
    if (confirm(m.cycles_delete_confirm({ name }))) void run('borrado', () => api.deleteCycle(id));
  }
  const follow = (id: number | null) => run('cambio', () => api.followCycle(id));
</script>

{#snippet option(label: string, detail: string | null, on: boolean, id: number | null)}
  <button type="button" class="option" aria-pressed={on} disabled={busy || readonly} onclick={() => on || follow(id)}>
    <span class="mark" class:on>{#if on}<Check size={16} aria-hidden="true" />{/if}</span>
    <span class="what"><strong>{label}</strong>{#if detail}<span class="muted small">{detail}</span>{/if}</span>
  </button>
{/snippet}

{#if data.cycles.length || (!readonly && data.routines.length)}
  <section class="card">
    <div class="card-head">
      <h2>{m.cycles_title()}</h2>
      {#if !readonly && !editing && data.cycles.length}<button type="button" class="link" disabled={busy} onclick={() => edit(null)}>{m.cycles_new()}</button>{/if}
    </div>
    {#if editing}
      <form onsubmit={save}>
        <label>
          <span>{m.cycles_name()}</span>
          <input type="text" required maxlength={CYCLE_LIMITS.name} bind:value={editing.name} />
        </label>
        <fieldset>
          <legend>{m.cycles_routines()}</legend>
          {#if editing.steps.length}
            <ol>
              {#each editing.steps as routine, i (routine.key)}
                <li>
                  <span class="num">{i + 1}</span>
                  <span class="what">{routine.title}</span>
                  <button type="button" class="button secondary icon" aria-label={m.cycles_move_up({ routine: routine.title })} disabled={i === 0} onclick={() => move(i, -1)}><ArrowUp size={18} aria-hidden="true" /></button>
                  <button type="button" class="button secondary icon" aria-label={m.cycles_move_down({ routine: routine.title })} disabled={i === editing.steps.length - 1} onclick={() => move(i, 1)}><ArrowDown size={18} aria-hidden="true" /></button>
                  <button type="button" class="button secondary icon" aria-label={m.cycles_remove({ routine: routine.title })} onclick={() => editing?.steps.splice(i, 1)}><X size={18} aria-hidden="true" /></button>
                </li>
              {/each}
            </ol>
          {/if}
          <select aria-label={m.cycles_add()} disabled={editing.steps.length >= CYCLE_LIMITS.routines} onchange={(event) => add(event.currentTarget)}>
            <option value="">{m.cycles_add()}</option>
            {#each data.routines as routine (routine.id)}<option value={routine.id}>{routine.title}</option>{/each}
          </select>
        </fieldset>
        <div class="row">
          <button type="submit" class="button" disabled={busy || !editing.name.trim() || !editing.steps.length}>{m.action_save()}</button>
          <button type="button" class="button secondary" disabled={busy} onclick={() => (editing = null)}>{m.action_cancel()}</button>
          {#if editing.id !== null}{@const { id, name } = editing}<button type="button" class="button danger" disabled={busy} onclick={() => remove(id, name)}>{m.action_delete()}</button>{/if}
        </div>
      </form>
    {:else if data.cycles.length}
      <ul>
        {#each data.cycles as cycle (cycle.id)}
          <li>
            {@render option(cycle.name, sequence(cycle), cycle.active, cycle.id)}
            {#if !readonly}<button type="button" class="button secondary icon" aria-label={m.item_edit({ name: cycle.name })} disabled={busy} onclick={() => edit(cycle)}><Pencil size={18} aria-hidden="true" /></button>{/if}
          </li>
        {/each}
        <li>{@render option(m.next_auto(), null, !active, null)}</li>
      </ul>
    {:else}
      <button type="button" class="button secondary" onclick={() => edit(null)}>{m.cycles_new()}</button>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  ul,
  ol {
    display: grid;
    gap: var(--sp-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  .option {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--sp-3);
    min-width: 0;
    min-height: var(--touch);
    padding: var(--sp-1) 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  .option:disabled {
    cursor: default;
  }
  .mark {
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 24px;
    border: 2px solid var(--rule);
    border-radius: 50%;
  }
  .mark.on {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-ink);
  }
  .what {
    display: grid;
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  form {
    display: grid;
    gap: var(--sp-4);
  }
  label,
  fieldset {
    display: grid;
    gap: var(--sp-2);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  label span,
  legend {
    padding: 0;
    font-weight: 500;
  }
  legend {
    padding-bottom: var(--sp-2);
  }
  ol .num {
    flex: none;
    width: 1.5ch;
    color: var(--muted);
    font-size: 1.15rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
  .row .danger {
    margin-left: auto;
  }
</style>
