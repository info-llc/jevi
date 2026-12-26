<script lang="ts">
  // una cifra por semana en barras desde cero, la última (la que se mira) entera y las anteriores atenuadas, con una
  // línea de objetivo opcional; al pasar por encima, la semana y su valor. los valores van también como lista
  let {
    points,
    label,
    format,
    formatDate,
    color = 'var(--accent)',
    target = null,
    height = 132,
  }: {
    points: { date: string; value: number | null }[];
    label: string;
    format: (value: number) => string;
    formatDate: (date: string) => string;
    color?: string;
    target?: number | null;
    height?: number;
  } = $props();

  const PAD = { top: 12, right: 12, bottom: 22, left: 36 };
  const BAR_MAX = 24;
  const BAR_SHARE = 0.7;
  const RADIUS = 4;
  const TICK_GAP = 8;

  let width = $state(0);
  let hovered = $state<number | null>(null);

  const high = $derived(Math.max(...points.map((p) => p.value ?? 0), target ?? 0, 1));
  const baseline = $derived(height - PAD.bottom);
  const slot = $derived((width - PAD.left - PAD.right) / Math.max(points.length, 1));
  const bar = $derived(Math.max(Math.min(slot * BAR_SHARE, BAR_MAX), 1));
  const y = $derived((value: number) => baseline - (value / high) * (baseline - PAD.top));
  const placed = $derived(points.map((p, i) => ({ ...p, x: PAD.left + slot * (i + 0.5) })));
  const marked = $derived(hovered === null ? null : placed[hovered]);

  // esquinas redondeadas solo arriba: la base se apoya en el eje
  function column(x: number, value: number): string {
    const [top, left, right] = [y(value), x - bar / 2, x + bar / 2];
    const r = Math.min(RADIUS, baseline - top, bar / 2);
    return `M${left},${baseline}V${top + r}Q${left},${top} ${left + r},${top}H${right - r}Q${right},${top} ${right},${top + r}V${baseline}Z`;
  }

  function track(event: PointerEvent) {
    const x = event.clientX - (event.currentTarget as SVGElement).getBoundingClientRect().left;
    hovered = Math.min(Math.max(Math.floor((x - PAD.left) / slot), 0), points.length - 1);
  }
</script>

<div class="chart" bind:clientWidth={width} style:height="{height}px">
  {#if width}
    <svg {width} {height} role="img" aria-label={label} onpointermove={track} onpointerdown={track} onpointerleave={() => (hovered = null)}>
      <line class="grid" x1={PAD.left} x2={width - PAD.right} y1={baseline} y2={baseline} />
      <line class="grid" x1={PAD.left} x2={width - PAD.right} y1={PAD.top} y2={PAD.top} />
      <text x={PAD.left - TICK_GAP} y={PAD.top} text-anchor="end" dominant-baseline="middle">{format(high)}</text>
      <text x={PAD.left - TICK_GAP} y={baseline} text-anchor="end" dominant-baseline="middle">{format(0)}</text>
      {#each placed as p, i (p.date)}
        {#if p.value}<path d={column(p.x, p.value)} fill={color} class:past={i !== (hovered ?? placed.length - 1)} />{/if}
      {/each}
      {#if target !== null}<line class="target" x1={PAD.left} x2={width - PAD.right} y1={y(target)} y2={y(target)} />{/if}
      {#if placed.length}
        <text x={PAD.left} y={height - 4}>{formatDate(placed[0]!.date)}</text>
        <text x={width - PAD.right} y={height - 4} text-anchor="end">{formatDate(placed.at(-1)!.date)}</text>
      {/if}
    </svg>
    {#if marked}
      <p class="tip" class:flip={marked.x > width / 2} style:left="{marked.x}px" aria-hidden="true"><strong>{marked.value === null ? '—' : format(marked.value)}</strong> <span class="muted">{formatDate(marked.date)}</span></p>
    {/if}
  {/if}
</div>
<ul class="visually-hidden">
  {#each points as p (p.date)}<li>{formatDate(p.date)}: {p.value === null ? '—' : format(p.value)}</li>{/each}
</ul>

<style>
  .chart {
    position: relative;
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
  .grid {
    stroke: var(--rule);
  }
  .past {
    opacity: 0.45;
  }
  .target {
    stroke: var(--text);
    stroke-width: 1.5;
    stroke-dasharray: 4 4;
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
