import type { ChainNode } from '@reactions/engine';
import { formatNumber } from '#lib/format.js';

export type FlowNodeKind = 'bought' | 'byproduct' | 'intermediate' | 'final';

export interface FlowNode {
	/**
	 * `buy:<typeId>` for materials on the left (bought, or reused from the previous cycle's reprocessing),
	 * `job:<id>` for reactions (chains: the tree path, `job:0` = final product; plans: the blueprint id).
	 */
	id: string;
	/** `byproduct`: a material the previous cycle's reprocessing covers in full, so nothing of it is bought. */
	kind: FlowNodeKind;
	typeId: number;
	name: string;
	/** Name wrapped to at most two lines. */
	lines: string[];
	/** Materials: total over every job; reactions: quantity the job produces. */
	quantity: number;
	/**
	 * Materials: units of `quantity` that come from the previous cycle's reprocessing (a back edge from the
	 * unrefined job) instead of being bought; null for reactions.
	 */
	reused: number | null;
	/** Job runs (null for bought materials and byproducts). */
	runs: number | null;
	/** Parallel slots of the job with optimal slots (null for bought materials and single-slot allocation). */
	slots: number | null;
	/** Unrefined job: the material its reprocessed product replaces; null otherwise. */
	reprocessedInto: string | null;
	/** Bought material without a market price. */
	unpriced: boolean;
	/** 0 = bought materials and byproducts; reactions sit at their level (the final product is the last column). */
	column: number;
	x: number;
	y: number;
	width: number;
	height: number;
	/** Where its line leaves the right side, and the line's colour; null when nothing uses it. */
	out: { y: number; tone: number } | null;
}

export interface FlowEdge {
	id: string;
	from: string;
	to: string;
	/** Quantity the consuming job uses (back edges: units reused). */
	quantity: number;
	/** Material carried (an unrefined job's edges: what its reprocessing yields). */
	material: string;
	/**
	 * SVG path from the source's right side to the consumer's left side, along the trunk the edges of one
	 * source share in each gap; a back edge runs from the source's right side down to a lane below the
	 * diagram and back left into the target's left side.
	 */
	path: string;
	/** Colour of the source's lines, 0 to `FLOW_TONES - 1`. */
	tone: number;
	/** Label anchor (right-aligned): above the edge, left of its arrow head, or above a back edge's lane. */
	labelX: number;
	labelY: number;
}

export interface FlowLayout {
	/** At least what the lines need; up to the width asked for, when wider gaps make them easier to follow. */
	width: number;
	height: number;
	columns: number;
	nodes: FlowNode[];
	edges: FlowEdge[];
	/**
	 * Edges for reprocessing byproducts reused next cycle, from the unrefined job to the bought material
	 * they replace.
	 */
	backEdges: FlowEdge[];
}

/** A node before layout. */
export type FlowNodeSpec = Omit<FlowNode, 'x' | 'y' | 'width' | 'height' | 'out'>;

/** An edge before layout; `order` keeps a consumer's inputs in blueprint order. */
export interface FlowEdgeSpec {
	id: string;
	from: string;
	to: string;
	quantity: number;
	material: string;
	order: number;
}

/**
 * A material flow to lay out: every edge runs from a lower to a higher column; back edges run the other
 * way (drawn below the diagram). `top` nodes (fuel blocks) lead their column, like fuel blocks lead every
 * material list.
 */
export interface FlowGraph {
	nodes: FlowNodeSpec[];
	edges: FlowEdgeSpec[];
	backEdges: FlowEdgeSpec[];
	top?: ReadonlySet<string>;
}

/** Line colours (`--color-flow-1` to `-6`). They keep neighbouring lines apart; they stand for nothing else. */
export const FLOW_TONES = 6;

export const FLOW_GEOMETRY = {
	nodeWidth: 220,
	rowGap: 14,
	padding: 8,
	/** Node heights for a one- and two-line name. */
	nodeHeight: [48, 62],
	/** Minimum distance between edge ports on one side of a node (room for a label). */
	portSpacing: 18,
	/** Height reserved where a line crosses a column it does not stop in. */
	laneHeight: 6,
	/** Distance between the trunks in a gap: what they need, and the most a wide page gives them. */
	trackSpacing: [6, 40],
	/** Clear space right of the boxes, before the first trunk. */
	trackLead: 8,
	/** A gap never grows past this for the page's width alone. */
	maxGap: 640,
	lineChars: 24
} as const;

const G = FLOW_GEOMETRY;

/**
 * The path of an item: the ids of the nodes and edges that end up in it and of those it ends up in, and
 * the reuse (back edges) it takes part in itself.
 */
export function flowPath(layout: Pick<FlowLayout, 'edges' | 'backEdges'>, id: string): Set<string> {
	const ids = new Set([id]);
	const walk = (at: string, end: 'from' | 'to', other: 'from' | 'to') => {
		for (const e of layout.edges) {
			if (e[end] !== at) continue;
			ids.add(e.id);
			if (ids.has(e[other])) continue;
			ids.add(e[other]);
			walk(e[other], end, other);
		}
	};
	walk(id, 'to', 'from');
	walk(id, 'from', 'to');
	for (const e of layout.backEdges)
		if (e.from === id || e.to === id) for (const lit of [e.id, e.from, e.to]) ids.add(lit);
	return ids;
}

/** Splits a name into at most two lines of `max` characters at word boundaries; overflow ends in `…`. */
export function wrapName(name: string, max: number = G.lineChars): string[] {
	if (name.length <= max) return [name];
	const words = name.split(' ');
	let first = '';
	while (words.length > 0 && (first ? `${first} ${words[0]}` : words[0]).length <= max)
		first = first ? `${first} ${words.shift()}` : words.shift()!;
	if (!first) first = words.shift()!;
	const clip = (s: string) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
	const rest = words.join(' ');
	return rest ? [clip(first), clip(rest)] : [clip(first)];
}

interface PendingEdge extends FlowEdgeSpec {
	fromCol: number;
	toCol: number;
}

/** Everything one item sends across one gap: a line in at `entry`, a trunk, and a branch out at every exit. */
interface Net {
	item: string;
	source: string;
	entry: number;
	exits: number[];
	track: number;
}

const round = (n: number) => Math.round(n * 10) / 10;
const mean = (list: number[]) => list.reduce((a, n) => a + n, 0) / list.length;
const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
	const list = map.get(key);
	if (list) list.push(value);
	else map.set(key, [value]);
};

/** Vertical distance between the lanes of back edges below the diagram (room for a label above each). */
const BACK_LANE = 16;
/** Horizontal distance between the vertical runs of back edges, and their first offset. */
const BACK_STEP = 8;
const BACK_FIRST = 10;
/** Width of an edge label (11 px digits, narrower commas), and the arrow head with the space around the label. */
const labelWidth = (quantity: number) =>
	[...formatNumber(quantity)].reduce((width, char) => width + (char === ',' ? 3.1 : 6.2), 0);
const LABEL_SPACE = 18;
/** Lines of two items on one height keep at least this distance. */
const CLEAR = 5;

/** The heights closest to `wanted` that keep the order of the list and `sizes` + `gap` apart, in 0..`room`. */
function placeColumn(wanted: number[], sizes: number[], gap: number, room: number): number[] {
	let offset = 0;
	const offsets = sizes.map((size) => {
		const at = offset;
		offset += size + gap;
		return at;
	});
	const slack = Math.max(0, room - (offset - gap));
	// Items that would overlap form a block placed at the mean of what its items want.
	const blocks: { sum: number; count: number }[] = [];
	wanted.forEach((y, i) => {
		let block = { sum: y - offsets[i], count: 1 };
		while (blocks.length > 0 && blocks.at(-1)!.sum / blocks.at(-1)!.count > block.sum / block.count) {
			const last = blocks.pop()!;
			block = { sum: last.sum + block.sum, count: last.count + block.count };
		}
		blocks.push(block);
	});
	return blocks
		.flatMap((b) => Array<number>(b.count).fill(Math.min(slack, Math.max(0, b.sum / b.count))))
		.map((shift, i) => shift + offsets[i]);
}

/**
 * Puts the trunks of a gap in the order with the fewest crossings, then on as few tracks as possible:
 * trunks that do not pass each other share one.
 */
function assignTracks(nets: Net[]): number {
	const spans = new Map(nets.map((n) => [n, [Math.min(n.entry, ...n.exits), Math.max(n.entry, ...n.exits)]]));
	const span = (n: Net) => spans.get(n)!;
	const inside = (y: number, [low, high]: number[]) => y > low && y < high;
	/** Crossings when `a`'s trunk is left of `b`'s: `a`'s branches cross `b`'s trunk, `b`'s entry crosses `a`'s. */
	const cost = (a: Net, b: Net) =>
		a.exits.filter((y) => inside(y, span(b))).length + Number(inside(b.entry, span(a)));
	const order = nets.filter((n) => n.exits.some((y) => y !== n.entry)).sort((a, b) => a.entry - b.entry);
	for (let round = 0, moved = true; moved && round < 8; round++) {
		moved = false;
		for (const net of [...order]) {
			const at = order.indexOf(net);
			const rest = order.filter((n) => n !== net);
			let current = rest.reduce((sum, n, i) => sum + (i < at ? cost(n, net) : cost(net, n)), 0);
			const here = current;
			// Walk from the first place to the last, one neighbour changing side at a time.
			let best = { place: at, cost: here };
			current = rest.reduce((sum, n) => sum + cost(net, n), 0);
			for (let place = 0; place <= rest.length; place++) {
				if (place > 0) current += cost(rest[place - 1], net) - cost(net, rest[place - 1]);
				if (current < best.cost) best = { place, cost: current };
			}
			if (best.cost < here) {
				rest.splice(best.place, 0, net);
				order.splice(0, order.length, ...rest);
				moved = true;
			}
		}
	}
	let tracks = 0;
	order.forEach((net, i) => {
		const [low, high] = span(net);
		for (const other of order.slice(0, i)) {
			const [otherLow, otherHigh] = span(other);
			if (low <= otherHigh + CLEAR && otherLow <= high + CLEAR)
				net.track = Math.max(net.track, other.track + 1);
		}
		tracks = Math.max(tracks, net.track + 1);
	});
	return tracks;
}

/**
 * Column layout of a material flow, drawn like a circuit: everything an item sends across a gap shares one
 * trunk, from which a branch leaves to each consumer. Lines therefore only cross at right angles, and one
 * that skips a column runs through one reserved lane in it, never under a node. Columns are ordered to
 * cross as few lines as possible (`top` leads), and boxes sit near what they are linked to. The gaps hold
 * the trunks, then a strip for the quantities; they grow with `width`, those with more trunks first.
 *
 * Back edges leave their source's right side, run in their own lane below the diagram and enter their
 * target's left side; the target highest up gets the lowest lane and the outermost vertical runs, so back
 * edges do not cross each other.
 */
export function layoutFlow(graph: FlowGraph, width = 0): FlowLayout {
	const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
	const columns = Math.max(...graph.nodes.map((n) => n.column)) + 1;
	const edges: PendingEdge[] = graph.edges.map((e) => ({
		...e,
		fromCol: nodes.get(e.from)!.column,
		toCol: nodes.get(e.to)!.column
	}));

	/** Item of an edge in `col`: its source, its target, or the lane its source's edges cross. */
	const hop = (e: PendingEdge, col: number) =>
		col === e.fromCol ? e.from : col === e.toCol ? e.to : `${e.from}@${col}`;
	const items: string[][] = Array.from({ length: columns }, () => []);
	for (const node of nodes.values()) items[node.column].push(node.id);
	const top = graph.top ?? new Set<string>();
	/** Items an item is linked to in the next and in the previous column, once each. */
	const next = new Map<string, string[]>();
	const previous = new Map<string, string[]>();
	const inputs = new Map<string, PendingEdge[]>();
	const sourceOf = new Map<string, string>(graph.nodes.map((n) => [n.id, n.id]));
	for (const e of edges) {
		push(inputs, e.to, e);
		for (let col = e.fromCol; col < e.toCol; col++) {
			const from = hop(e, col);
			const to = hop(e, col + 1);
			if (!sourceOf.has(to)) {
				sourceOf.set(to, e.from);
				items[col + 1].push(to);
			}
			if (next.get(from)?.includes(to)) continue;
			push(next, from, to);
			push(previous, to, from);
		}
	}
	const backOut = new Map<string, FlowEdgeSpec[]>();
	const backIn = new Map<string, FlowEdgeSpec[]>();
	for (const e of graph.backEdges) {
		push(backOut, e.from, e);
		push(backIn, e.to, e);
	}

	// Order the columns: sweeps that put each item at the mean place of its links, keeping the best one seen.
	const place = new Map<string, number>();
	const number = (list: string[]) => list.forEach((item, i) => place.set(item, (i + 0.5) / list.length));
	const crossings = () => {
		let count = 0;
		for (const list of items) {
			const links = list.flatMap((a) => (next.get(a) ?? []).map((b) => [place.get(a)!, place.get(b)!]));
			links.forEach(([a, b], i) => {
				for (let j = 0; j < i; j++) if ((a - links[j][0]) * (b - links[j][1]) < 0) count++;
			});
		}
		return count;
	};
	const leads = (item: string) => Number(top.has(sourceOf.get(item)!));
	/** What says where an item belongs: `top` items go nearly everywhere, so they do not count. */
	const pulls = (item: string, links: Map<string, string[]>) =>
		(links.get(item) ?? []).filter((other) => leads(item) === leads(other));
	const sortColumn = (col: number, links: Map<string, string[]>) => {
		const key = new Map(
			items[col].map((item) => {
				const linked = pulls(item, links);
				return [item, linked.length > 0 ? mean(linked.map((x) => place.get(x)!)) : place.get(item)!];
			})
		);
		items[col].sort(
			(a, b) => leads(b) - leads(a) || key.get(a)! - key.get(b)! || place.get(a)! - place.get(b)!
		);
		number(items[col]);
	};
	items.forEach(number);
	let best = { count: Infinity, items: items.map((list) => [...list]) };
	for (let sweep = 0; sweep < 12; sweep++) {
		if (sweep % 2 === 0) for (let col = columns - 1; col >= 0; col--) sortColumn(col, next);
		else for (let col = 0; col < columns; col++) sortColumn(col, previous);
		const count = crossings();
		if (count < best.count) best = { count, items: items.map((list) => [...list]) };
	}
	const ordered = best.items;

	const heightOf = (item: string) => {
		const node = nodes.get(item);
		if (!node) return G.laneHeight;
		const ports = Math.max(
			Number(next.has(item)) + (backOut.get(item)?.length ?? 0),
			(inputs.get(item)?.length ?? 0) + (backIn.get(item)?.length ?? 0)
		);
		return Math.max(G.nodeHeight[node.lines.length - 1], ports * G.portSpacing + 8);
	};
	const sizes = ordered.map((list) => list.map(heightOf));
	const columnHeight = (list: number[]) => list.reduce((a, h) => a + h, 0) + (list.length - 1) * G.rowGap;
	const innerHeight = Math.max(...sizes.map(columnHeight));

	// Boxes near the middle of what they are linked to; the tallest column has no room to move.
	const boxes = new Map<string, { y: number; height: number }>();
	const middle = (item: string) => boxes.get(item)!.y + boxes.get(item)!.height / 2;
	ordered.forEach((list, col) => {
		let y = (innerHeight - columnHeight(sizes[col])) / 2;
		list.forEach((item, i) => {
			boxes.set(item, { y, height: sizes[col][i] });
			y += sizes[col][i] + G.rowGap;
		});
	});
	for (let pass = 0; pass < 6; pass++)
		ordered.forEach((list, col) => {
			const wanted = list.map((item, i) => {
				const linked = [...pulls(item, previous), ...pulls(item, next)];
				return (linked.length > 0 ? mean(linked.map(middle)) : middle(item)) - sizes[col][i] / 2;
			});
			placeColumn(wanted, sizes[col], G.rowGap, innerHeight).forEach((y, i) => (boxes.get(list[i])!.y = y));
		});
	for (const box of boxes.values()) box.y += G.padding;

	// Back edge lanes: the lowest target first, so a back edge to a higher target runs further out.
	const backs = [...graph.backEdges].sort(
		(a, b) => boxes.get(b.to)!.y - boxes.get(a.to)!.y || boxes.get(a.from)!.y - boxes.get(b.from)!.y
	);
	/** The vertical run of a back edge among those in the gap (or margin) right of its source. */
	const backRun = new Map<FlowEdgeSpec, number>();
	const backRuns = Array<number>(columns).fill(0);
	for (const e of backs) backRun.set(e, backRuns[nodes.get(e.from)!.column]++);

	/** Heights at which the inputs enter a node: back edges first (outermost on top), then by their source. */
	const inPort = new Map<FlowEdgeSpec, number>();
	for (const node of nodes.values()) {
		const box = boxes.get(node.id)!;
		const back = backs.filter((e) => e.to === node.id).reverse();
		const forward = [...(inputs.get(node.id) ?? [])].sort(
			(a, b) => middle(hop(a, node.column - 1)) - middle(hop(b, node.column - 1)) || a.order - b.order
		);
		const list = [...back, ...forward];
		list.forEach((e, i) => inPort.set(e, box.y + (box.height * (i + 1)) / (list.length + 1)));
	}

	/** Height of an item's line where it leaves the item; a lane is entered and left at the same height. */
	const outPort = new Map<string, number>();
	const gaps: { nets: Net[]; tracks: number; labels: number }[] = [];
	const exitOf = (e: PendingEdge, col: number) =>
		col + 1 === e.toCol ? inPort.get(e)! : outPort.get(hop(e, col + 1))!;
	for (let col = columns - 2; col >= 0; col--) {
		const crossing = edges.filter((e) => e.fromCol <= col && col < e.toCol);
		const exits = new Map<string, number[]>();
		for (const e of crossing) push(exits, hop(e, col), exitOf(e, col));
		const nets: Net[] = [];
		for (const item of ordered[col]) {
			const own = exits.get(item);
			if (!own) continue;
			const box = boxes.get(item)!;
			const others = [...exits].flatMap(([key, ys]) => (key === item ? [] : ys));
			// Straight into a consumer where possible, else near the middle, but clear of the heights of other lines.
			const reach = nodes.has(item) ? box.height / 2 - 8 : (G.rowGap + G.laneHeight - CLEAR) / 2;
			const off = (y: number) => Math.abs(y - middle(item));
			const clear = (y: number) => Math.min(CLEAR + 2, ...others.map((other) => Math.abs(other - y)));
			// Above the lines of what the job's reprocessing sends back, which leave its box at the bottom.
			const reused = backOut.get(item)?.length ?? 0;
			const lowest = reused > 0 ? box.y + box.height - 8 * reused - CLEAR : Infinity;
			const straight = own.filter((y) => y <= lowest && off(y) <= reach && clear(y) >= CLEAR);
			const steps = Array.from(
				{ length: Math.floor(reach) * 2 + 1 },
				(_, i) => middle(item) + i - Math.floor(reach)
			).filter((y) => y <= lowest);
			const [[entry]] = (straight.length > 0 ? straight : steps)
				.map((y) => [y, clear(y)])
				.sort((a, b) => b[1] - a[1] || off(a[0]) - off(b[0]));
			outPort.set(item, entry);
			nets.push({ item, source: sourceOf.get(item)!, entry, exits: [...new Set(own)], track: 0 });
		}
		const labels = crossing.filter((e) => e.toCol === col + 1).map((e) => labelWidth(e.quantity));
		gaps[col] = {
			nets,
			tracks: assignTracks(nets),
			labels: Math.max(0, ...labels) + LABEL_SPACE
		};
	}

	// Widths: what the trunks and labels need, then the rest of the page by how many trunks a gap has.
	const backWidth = (runs: number) => (runs > 0 ? BACK_FIRST + BACK_STEP * (runs - 1) : 0);
	const sides = gaps.map((gap, col) => backWidth(backRuns[col]) + G.trackLead + gap.labels);
	const least = gaps.map((gap, col) => sides[col] + gap.tracks * G.trackSpacing[0]);
	const most = gaps.map((gap, col) =>
		Math.max(least[col], Math.min(G.maxGap, sides[col] + (gap.tracks + 1) * G.trackSpacing[1]))
	);
	const leftMargin = backs.length > 0 ? BACK_FIRST + 4 + BACK_STEP * backs.length : 0;
	const rightMargin = backRuns[columns - 1] > 0 ? backWidth(backRuns[columns - 1]) + 4 : 0;
	const sum = (list: number[]) => list.reduce((a, n) => a + n, 0);
	const fixed = G.padding * 2 + leftMargin + rightMargin + columns * G.nodeWidth;
	const room = sum(most) - sum(least);
	const share = room > 0 ? Math.min(1, Math.max(0, width - fixed - sum(least)) / room) : 0;
	const gapWidth = least.map((n, col) => Math.floor(n + (most[col] - n) * share));
	const columnX = Array.from(
		{ length: columns },
		(_, col) => G.padding + leftMargin + col * G.nodeWidth + sum(gapWidth.slice(0, col))
	);
	const trackX = (col: number, track: number) => {
		const start = columnX[col] + G.nodeWidth + backWidth(backRuns[col]) + G.trackLead;
		const step = (gapWidth[col] - sides[col]) / gaps[col].tracks;
		return start + step * (track + 0.5);
	};

	// Colours: apart from the other inputs of the same consumers first, then from the lines close beside it.
	const sources = ordered.flat().filter((item) => nodes.has(item) && next.has(item));
	const beside = new Map(sources.map((source) => [source, new Map<string, number>()]));
	const keepApart = (a: string, b: string, weight: number) => {
		if (a === b) return;
		beside.get(a)!.set(b, (beside.get(a)!.get(b) ?? 0) + weight);
		beside.get(b)!.set(a, (beside.get(b)!.get(a) ?? 0) + weight);
	};
	for (const list of inputs.values())
		list.forEach((e, i) => list.slice(0, i).forEach((other) => keepApart(e.from, other.from, 20)));
	for (const { nets } of gaps)
		nets.forEach((net, i) => {
			for (const other of nets.slice(0, i)) {
				const close = (n: Net, y: number) => n.exits.some((exit) => Math.abs(exit - y) < 12);
				if (close(net, other.entry) || close(other, net.entry)) keepApart(net.source, other.source, 3);
				if (Math.abs(net.track - other.track) <= 1) keepApart(net.source, other.source, 2);
			}
		});
	const tones = new Map<string, number>();
	for (let pass = 0; pass < 6; pass++)
		for (const source of sources) {
			const weight = Array<number>(FLOW_TONES).fill(0);
			// The small share of every other source spreads the colours evenly.
			for (const [other, tone] of tones)
				if (other !== source) weight[tone] += (beside.get(source)!.get(other) ?? 0) + 0.01;
			tones.set(source, weight.indexOf(Math.min(...weight)));
		}

	const trackOf = gaps.map((gap) => new Map(gap.nets.map((n) => [n.item, n.track])));
	const flowEdges = edges.map((e): FlowEdge => {
		let y = outPort.get(e.from)!;
		const parts = [`M${round(columnX[e.fromCol] + G.nodeWidth)} ${round(y)}`];
		for (let col = e.fromCol; col < e.toCol; col++) {
			const exit = exitOf(e, col);
			if (exit !== y) {
				const x = trackX(col, trackOf[col].get(hop(e, col))!);
				const bend = Math.min(7, Math.abs(exit - y) / 2);
				const turn = exit > y ? bend : -bend;
				parts.push(
					`H${round(x - bend)}`,
					`Q${round(x)} ${round(y)} ${round(x)} ${round(y + turn)}`,
					`V${round(exit - turn)}`,
					`Q${round(x)} ${round(exit)} ${round(x + bend)} ${round(exit)}`
				);
				y = exit;
			}
			parts.push(`L${round(columnX[col + 1])} ${round(y)}`);
			if (col + 1 < e.toCol) parts.push(`L${round(columnX[col + 1] + G.nodeWidth)} ${round(y)}`);
		}
		return {
			id: e.id,
			from: e.from,
			to: e.to,
			quantity: e.quantity,
			material: e.material,
			path: parts.join(' '),
			tone: tones.get(e.from)!,
			labelX: round(columnX[e.toCol] - 12),
			labelY: round(y - 4)
		};
	});

	const lanesTop = G.padding + innerHeight + G.rowGap + BACK_LANE;
	const backEdges = backs.map((e, i): FlowEdge => {
		const box = boxes.get(e.from)!;
		const own = backs.filter((b) => b.from === e.from);
		const sx = columnX[nodes.get(e.from)!.column] + G.nodeWidth;
		// Below the line to the consumers, the outermost on top.
		const sy = box.y + box.height - 8 - 8 * own.indexOf(e);
		const tx = columnX[nodes.get(e.to)!.column];
		const ty = inPort.get(e)!;
		const vx = sx + BACK_FIRST + BACK_STEP * backRun.get(e)!;
		const ly = lanesTop + BACK_LANE * i;
		const lx = tx - BACK_FIRST - BACK_STEP * i;
		return {
			id: e.id,
			from: e.from,
			to: e.to,
			quantity: e.quantity,
			material: e.material,
			path: `M${round(sx)} ${round(sy)} H${round(vx)} V${round(ly)} H${round(lx)} V${round(ty)} H${round(tx)}`,
			tone: tones.get(e.from) ?? 0,
			labelX: round(vx - 6),
			labelY: round(ly - 4)
		};
	});

	const flowNodes = ordered.flatMap((list, col) =>
		list.flatMap((item) => {
			const node = nodes.get(item);
			if (!node) return [];
			const { y, height } = boxes.get(item)!;
			const out = outPort.has(item) ? { y: round(outPort.get(item)!), tone: tones.get(item)! } : null;
			return [{ ...node, x: columnX[col], y: round(y), width: G.nodeWidth, height, out }];
		})
	);

	const lanesHeight = backs.length > 0 ? G.rowGap + BACK_LANE * backs.length + 4 : 0;
	return {
		width: fixed + sum(gapWidth),
		height: Math.ceil(G.padding * 2 + innerHeight + lanesHeight),
		columns,
		nodes: flowNodes,
		edges: flowEdges,
		backEdges
	};
}

/**
 * Material flow of a reaction: bought materials on the left (fuel blocks first), every reaction in the
 * column of its build step (`ChainNode.step`), the final product on the right. A material bought by several
 * jobs appears once with one edge per consumer. In one line (single slot) a reprocessing byproduct runs
 * from the unrefined job to the later job using it. In a steady cycle of optimal slots every job uses the
 * previous cycle's byproducts (its own included), so, as in the planner, the byproduct joins the material
 * node on the left (`reused`) and a back edge runs from the unrefined job to it.
 */
export function layoutChainFlow(
	root: ChainNode,
	fuel: ReadonlySet<number> = new Set(),
	width = 0
): FlowLayout {
	const nodes = new Map<string, FlowNodeSpec>();
	const edges = new Map<string, FlowEdgeSpec>();
	const backEdges = new Map<string, FlowEdgeSpec>();
	const steady = root.runsPerSlot !== undefined;
	const unrefinedJobs = new Map<number, string>();
	const index = (node: ChainNode, path: string) => {
		if (node.reprocess) unrefinedJobs.set(node.blueprintTypeId, `job:${path}`);
		node.children.forEach((child, i) => index(child, `${path}.${i}`));
	};
	index(root, '0');

	const visit = (node: ChainNode, path: string) => {
		node.children.forEach((child, i) => visit(child, `${path}.${i}`));
		const id = `job:${path}`;
		nodes.set(id, {
			id,
			kind: path === '0' ? 'final' : 'intermediate',
			typeId: node.productTypeId,
			name: node.name,
			lines: wrapName(node.name),
			quantity: node.quantityProduced,
			reused: null,
			runs: node.runs,
			slots: node.runsPerSlot?.length ?? null,
			reprocessedInto: node.reprocess
				? (node.reprocess.outputs.find((o) => o.typeId === node.reprocess!.typeId)?.name ?? null)
				: null,
			unpriced: false,
			column: node.step
		});
		node.materials.forEach((m, order) => {
			let from: string;
			if (m.source === 'chain') {
				const child = node.children.findIndex((c) => (c.reprocess?.typeId ?? c.productTypeId) === m.typeId);
				from = `job:${path}.${child}`;
			} else if (m.source === 'byproduct' && !steady) {
				from = unrefinedJobs.get(m.blueprintTypeId)!;
			} else {
				from = `buy:${m.typeId}`;
				const reused = m.source === 'byproduct' ? m.quantity : 0;
				const unpriced = m.source === 'buy' && m.unitPrice === null;
				const material = nodes.get(from);
				if (material) {
					material.quantity += m.quantity;
					material.reused! += reused;
					material.unpriced ||= unpriced;
				} else {
					nodes.set(from, {
						id: from,
						kind: 'bought',
						typeId: m.typeId,
						name: m.name,
						lines: wrapName(m.name),
						quantity: m.quantity,
						reused,
						runs: null,
						slots: null,
						reprocessedInto: null,
						unpriced,
						column: 0
					});
				}
				if (m.source === 'byproduct') {
					const producer = unrefinedJobs.get(m.blueprintTypeId)!;
					const back = backEdges.get(`${producer}>${from}`);
					if (back) back.quantity += m.quantity;
					else
						backEdges.set(`${producer}>${from}`, {
							id: `${producer}>${from}`,
							from: producer,
							to: from,
							quantity: m.quantity,
							material: m.name,
							order: 0
						});
				}
			}
			// A purchase partly covered by reuse is two rows of one material: one edge.
			const edge = edges.get(`${from}>${id}`);
			if (edge) edge.quantity += m.quantity;
			else
				edges.set(`${from}>${id}`, {
					id: `${from}>${id}#${order}`,
					from,
					to: id,
					quantity: m.quantity,
					material: m.name,
					order
				});
		});
	};
	visit(root, '0');
	for (const n of nodes.values()) if (n.reused !== null && n.reused === n.quantity) n.kind = 'byproduct';
	const graph = {
		nodes: [...nodes.values()],
		edges: [...edges.values()],
		backEdges: [...backEdges.values()],
		top: new Set([...nodes.values()].filter((n) => n.column === 0 && fuel.has(n.typeId)).map((n) => n.id))
	};
	return layoutFlow(graph, width);
}
