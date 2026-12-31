const UNITS: [number, string][] = [
	[1e3, 'K'],
	[1e6, 'M'],
	[1e9, 'B'],
	[1e12, 'T']
];

/**
 * Compact ISK: `1.23M`, `-4.56B`, `950`. `null` gives `n/a`. The unit is chosen by the rounded value, so
 * 999,999 reads `1.00M`, not `1000.00K`.
 */
export function formatIsk(n: number | null | undefined, digits = 2): string {
	if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
	let text = n.toFixed(Math.abs(n) >= 100 || Number.isInteger(n) ? 0 : digits);
	for (const [size, suffix] of UNITS) {
		if (Math.abs(Number.parseFloat(text)) < 1000) break;
		text = `${(n / size).toFixed(digits)}${suffix}`;
	}
	return text;
}

/** Full value for `title` attributes, always with 2 decimals: `1,234,567.89 ISK`, `6,150,000.00 ISK`. */
export function formatIskFull(n: number | null | undefined): string {
	if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
	return `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ISK`;
}

/**
 * Compact ISK for chart axes: {@link formatIsk} without trailing zeros, so every tick of an axis reads
 * alike (`800`, `1K`, `1.5K`, `800K`, `1.25M`).
 */
export function formatIskAxis(n: number): string {
	return formatIsk(n)
		.replace(/(\.\d*?)0+([KMBT]?)$/, '$1$2')
		.replace(/\.([KMBT]?)$/, '$1');
}

export function formatPct(n: number | null | undefined, digits = 1): string {
	if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
	return `${formatNumber(n, digits)}%`;
}

export function formatNumber(n: number | null | undefined, digits = 0): string {
	if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
	return n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

/** `1d 2h 3m`, `1h 19m 29s`, `45s`. */
export function formatDuration(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) return 'n/a';
	const total = Math.round(seconds);
	const d = Math.floor(total / 86400);
	const h = Math.floor((total % 86400) / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const parts: string[] = [];
	if (d) parts.push(`${d}d`);
	if (h) parts.push(`${h}h`);
	if (m) parts.push(`${m}m`);
	if (s && !d) parts.push(`${s}s`);
	return parts.length ? parts.join(' ') : '0s';
}

/** Slots per distinct run count, the most common first (ties: more runs first). */
function slotRunGroups(runsPerSlot: readonly number[]): { slots: number; runs: number }[] {
	const counts = new Map<number, number>();
	for (const runs of runsPerSlot) counts.set(runs, (counts.get(runs) ?? 0) + 1);
	return [...counts]
		.map(([runs, slots]) => ({ slots, runs }))
		.sort((a, b) => b.slots - a.slots || b.runs - a.runs);
}

/**
 * Runs per slot of a job split over parallel slots, as `slots × runs` groups, the most common first:
 * `2 × 122`, `5 × 62 + 3 × 61`.
 */
export function formatSlotRuns(runsPerSlot: readonly number[]): string {
	return slotRunGroups(runsPerSlot)
		.map((g) => `${formatNumber(g.slots)} × ${formatNumber(g.runs)}`)
		.join(' + ');
}

/** A "Runs / slot" cell: `122` when every slot runs the same, otherwise {@link formatSlotRuns}. */
export function formatRunsPerSlot(runsPerSlot: readonly number[]): string {
	return new Set(runsPerSlot).size === 1 ? formatNumber(runsPerSlot[0]) : formatSlotRuns(runsPerSlot);
}

/** Tooltip of a "Runs / slot" cell: `5 slots of 62 runs and 3 slots of 61 runs, 493 runs in total`. */
export function runsPerSlotTitle(runsPerSlot: readonly number[], place: 'slot' | 'job' = 'slot'): string {
	const plural = (n: number, word: string) => `${formatNumber(n)} ${word}${n === 1 ? '' : 's'}`;
	const groups = slotRunGroups(runsPerSlot).map(
		(g) => `${plural(g.slots, place)} of ${plural(g.runs, 'run')}`
	);
	const total = runsPerSlot.reduce((a, b) => a + b, 0);
	return `${groups.join(' and ')}, ${plural(total, 'run')} in total`;
}

/** `2026-10-06 12:00 UTC`. `null` gives `n/a`. */
export function formatUtc(ms: number | null | undefined): string {
	if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'n/a';
	return `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Coarse relative time: `just now`, `5 min ago`, `3 h ago`, `2 d ago`, `in 4 min`. */
export function formatRelative(ms: number | null | undefined, now: number): string {
	if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'n/a';
	const diff = now - ms;
	const abs = Math.abs(diff);
	if (abs < 45_000) return 'just now';
	const [value, unit] =
		abs < 3_600_000
			? [Math.round(abs / 60_000), 'min']
			: abs < 86_400_000
				? [Math.round(abs / 3_600_000), 'h']
				: [Math.round(abs / 86_400_000), 'd'];
	return diff >= 0 ? `${value} ${unit} ago` : `in ${value} ${unit}`;
}

/** A length of time in its two largest units: `1d 4h`, `5h 12m`, `12m`, `under 1m`. */
export function formatSpan(ms: number): string {
	if (!Number.isFinite(ms) || ms < 0) return 'n/a';
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 1) return 'under 1m';
	const d = Math.floor(minutes / 1440);
	const h = Math.floor((minutes % 1440) / 60);
	const m = minutes % 60;
	const parts: [number, string][] = d
		? [
				[d, 'd'],
				[h, 'h']
			]
		: h
			? [
					[h, 'h'],
					[m, 'm']
				]
			: [[m, 'm']];
	return parts
		.filter(([n], i) => i === 0 || n > 0)
		.map(([n, unit]) => `${n}${unit}`)
		.join(' ');
}

/** Text colour of an ISK amount or percentage: green when earned, red when lost, none for zero or unknown. */
export const toneClass = (n: number | null | undefined): string =>
	!n ? '' : n > 0 ? 'text-gain' : 'text-loss';
