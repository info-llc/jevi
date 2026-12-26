<script lang="ts">
  // serie temporal: eje con su mínimo y su máximo, el último punto marcado y, al pasar por encima, la fecha y el valor
  // del punto más cercano. con `compare`, una segunda serie de referencia en el mismo eje (quien lo usa pone la leyenda).
  // los valores van también en una lista: la de quien lo usa o, con `listed`, una oculta
  interface Point {
    date: string;
    value: number;
  }

  let {
    points,
    compare = [],
    listed = false,
    label,
    format,
    formatDate,
    height = 132,
  }: { points: Point[]; compare?: Point[]; listed?: boolean; label: string; format: (value: number) => string; formatDate: (date: string) => string; height?: number } = $props();

  const PAD = { top: 12, right: 12, bottom: 22, left: 36 };
  const DOT = 4;
  const TICK_GAP = 8;
  const WIDE_TICK = 50;

  let width = $state(0);
  let hovered = $state<number | null>(null);

  const time = (p: Point) => Date.parse(`${p.date}T00:00:00Z`);
  const all = $derived([...points, ...compare]);
  const dates = $derived([...new Set(all.map((p) => p.date))].sort());
  const [first, last] = $derived([Date.parse(`${dates[0]}T00:00:00Z`), Date.parse(`${dates.at(-1)}T00:00:00Z`)]);
  const lowest = $derived(Math.min(...all.map((p) => p.value)));
  const highest = $derived(Math.max(...all.map((p) => p.value)));
  // el eje acaba en enteros o, en rangos grandes (kcal), en múltiplos de WIDE_TICK
  const tick = $derived(highest - lowest > WIDE_TICK ? WIDE_TICK : 1);
  const low = $derived(Math.floor(lowest / tick) * tick);
  const high = $derived(Math.max(Math.ceil(highest / tick) * tick, low + tick));
  const baseline = $derived(height - PAD.bottom);
  const place = $derived((p: Point) => ({
    ...p,
    x: PAD.left + ((time(p) - first) / (last - first || 1)) * (width - PAD.left - PAD.right),
    y: baseline - ((p.value - low) / (high - low)) * (baseline - PAD.top),
  }));
  const path = (list: { x: number; y: number }[]) => list.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const placed = $derived(points.map(place));
  const reference = $derived(compare.map(place));
  const line = $derived(path(placed));
  const area = $derived(placed.length ? `${placed[0]!.x},${baseline} ${line} ${placed.at(-1)!.x},${baseline}` : '');
  // el punto señalado: una fecha, con lo que haya de cada serie en ella
  const day = $derived(dates[hovered ?? -1] ?? null);
  const marked = $derived(hovered === null ? placed.at(-1) : placed.find((p) => p.date === day));
  const referenced = $derived(hovered === null ? reference.at(-1) : reference.find((p) => p.date === day));
  const cross = $derived(hovered === null ? null : ((marked ?? referenced)?.x ?? null));
  const tip = $derived([marked, ...(compare.length ? [referenced] : [])].map((p) => (p ? format(p.value) : '—')).join(' / '));

  function track(event: PointerEvent) {
    const x = event.clientX - (event.currentTarget as SVGElement).getBoundingClientRect().left;
    const distance = (i: number) => Math.abs(place({ date: dates[i]!, value: low }).x - x);
    hovered = dates.reduce((best, _, i) => (distance(i) < distance(best) ? i : best), 0);
  }
</script>

<div class="chart" bind:clientWidth={width}>
  {#if width && dates.length}
    <svg {width} {height} role="img" aria-label={label} onpointermove={track} onpointerdown={track} onpointerleave={() => (hovered = null)}>
      {#each [high, low] as end (end)}
        {@const y = end === low ? baseline : PAD.top}
        <line class="grid" x1={PAD.left} x2={width - PAD.right} y1={y} y2={y} />
        <text x={PAD.left - TICK_GAP} {y} text-anchor="end" dominant-baseline="middle">{format(end)}</text>
      {/each}
      {#if !compare.length}<polygon class="area" points={area} />{/if}
      {#if reference.length}<polyline class="line reference" points={path(reference)} />{/if}
      <polyline class="line" points={line} />
      {#if cross !== null}<line class="cross" x1={cross} x2={cross} y1={PAD.top} y2={baseline} />{/if}
      {#if referenced}<circle class="dot reference" cx={referenced.x} cy={referenced.y} r={DOT} />{/if}
      {#if marked}<circle class="dot" cx={marked.x} cy={marked.y} r={DOT} />{/if}
      <text x={PAD.left} y={height - 4}>{formatDate(dates[0]!)}</text>
      <text x={width - PAD.right} y={height - 4} text-anchor="end">{formatDate(dates.at(-1)!)}</text>
    </svg>
    {#if cross !== null && day}
      <p class="tip" class:flip={cross > width / 2} style:left="{cross}px"><strong>{tip}</strong> <span class="muted">{formatDate(day)}</span></p>
    {/if}
  {/if}
</div>
{#if listed}
  <ul class="visually-hidden">
    {#each dates as date (date)}
      <li>{formatDate(date)}: {[points, ...(compare.length ? [compare] : [])].map((serie) => serie.find((p) => p.date === date)).map((p) => (p ? format(p.value) : '—')).join(' / ')}</li>
    {/each}
  </ul>
{/if}

<style>
  .chart {
    position: relative;
    min-height: 132px;
    touch-action: pan-y;
  }
  svg {
    display: block;
  }
  text {
    fill: var(--muted);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }
  .grid,
  .cross {
    stroke: var(--rule);
  }
  .cross {
    stroke: var(--muted);
  }
  .area {
    fill: var(--accent);
    opacity: 0.1;
  }
  .line {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .line.reference {
    stroke: var(--muted);
  }
  .dot {
    fill: var(--accent);
    stroke: var(--surface);
    stroke-width: 2;
    paint-order: stroke;
  }
  .dot.reference {
    fill: var(--muted);
  }
  .tip {
    position: absolute;
    top: 0;
    padding: var(--sp-1) var(--sp-2);
    border-radius: var(--radius);
    background: var(--raised);
    font-size: 0.8rem;
    white-space: nowrap;
    pointer-events: none;
    transform: translateX(var(--sp-2));
  }
  .tip.flip {
    transform: translateX(calc(-100% - var(--sp-2)));
  }
</style>
