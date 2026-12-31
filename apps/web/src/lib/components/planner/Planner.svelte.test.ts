import {
	STOCK_PLAN_MAX_CYCLES,
	Settings,
	isFuelBlock,
	planFromStock,
	type StockPlan
} from '@reactions/engine';
import type * as Engine from '@reactions/engine';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserInventory } from '#lib/server/inventory.js';
import { plannerContext } from '#lib/planner/plan.js';
import { ACTIVE_KEY, LEGACY_KEY, PLANS_KEY, type AccountPlan, type SavedPlan } from '#lib/planner/plans.js';
import { decodeShare, emptyState, encodeShare, type PlannerState } from '#lib/planner/state.js';
import type { StockPlanner } from '#lib/planner/stockPlanner.js';
import { plannerData } from '../../../test/planner';
import { MemoryStorage } from '../../../test/storage';
import {
	beforeNavigateHooks,
	gotoCalls,
	resetNavigation,
	shallowUrls
} from '../../../test/shims/app/navigation';
import { resetPage, setPage } from '../../../test/shims/app/state';
import Planner from './Planner.svelte';

vi.mock('@reactions/engine', async (importOriginal) => {
	const engine = await importOriginal<typeof Engine>();
	return { ...engine, planFromStock: vi.fn(engine.planFromStock) };
});
const lastStockInput = () => vi.mocked(planFromStock).mock.lastCall?.[0];

const CRYSTALLINE_CARBONIDE = 46205;
const CARBON_POLYMERS = 16659;
const COBALT = 16640;

afterEach(() => {
	resetNavigation();
	resetPage();
});

const stateWith = (overrides: Partial<PlannerState>): PlannerState => ({
	...emptyState(),
	slots: 150,
	targets: [{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 2 }],
	...overrides
});

function stored(state: PlannerState) {
	const storage = new MemoryStorage();
	storage.setItem(PLANS_KEY, JSON.stringify([{ id: 'p1', name: 'Plan 1', state }]));
	return storage;
}

const savedPlans = (storage: MemoryStorage) => JSON.parse(storage.getItem(PLANS_KEY) ?? '[]') as SavedPlan[];
/** The plan `stored` put there. */
const savedState = (storage: MemoryStorage) => savedPlans(storage).find((p) => p.id === 'p1')!.state;

/** Renders the planner and waits for the client-side load (stored or shared plan) to apply. */
async function setup(storage: MemoryStorage, share: string | null = null, slots = 150, data = plannerData()) {
	window.history.replaceState(null, '', share ? `/planner?s=${share}` : '/planner');
	const view = render(Planner, { props: { data, share, storage } });
	await waitFor(() => expect((screen.getByLabelText('Slots') as HTMLInputElement).value).toBe(String(slots)));
	return view;
}

const text = (el: Element | null) => el!.textContent!.replace(/\s+/g, ' ').trim();
const slotsUsed = (c: HTMLElement) => text(c.querySelector('[data-field="slotsUsed"]'));
const runReactions = (c: HTMLElement) =>
	[...c.querySelectorAll('[data-plan-reaction] [data-field="name"]')].map((e) => text(e));
const listQuantity = (c: HTMLElement, list: string, typeId: number) => {
	const row = c.querySelector(`section[aria-label^="${list}"] tr[data-type-id="${typeId}"]`);
	return row ? Number(text(row.children[1]).replace(/,/g, '')) : null;
};
/** Units of a type over every start-up list (stock is taken from the first cycles). */
const startupQuantity = (c: HTMLElement, typeId: number) =>
	[...c.querySelectorAll(`[data-plan-startup] tr[data-type-id="${typeId}"]`)].reduce(
		(acc, row) => acc + Number(text(row.children[1]).replace(/,/g, '')),
		0
	);

const inventory = (): UserInventory => ({
	stock: { [COBALT]: 1000 },
	formulas: { [CRYSTALLINE_CARBONIDE]: 2 },
	sources: [
		{
			sourceId: 1,
			ownerName: 'Alpha',
			kind: 'character',
			status: 'ok',
			lastSyncedAt: Date.UTC(2026, 9, 6, 12, 5),
			dataAsOf: Date.UTC(2026, 9, 6, 12)
		}
	],
	oldestSyncAt: Date.UTC(2026, 9, 6, 12, 5)
});

describe('Planner', () => {
	it('loads the stored plan and computes it with the client engine', async () => {
		const { container } = await setup(stored(stateWith({})));
		expect(slotsUsed(container)).toBe('4 / 150');
		expect(runReactions(container)).toEqual([
			'Crystalline Carbonide',
			'Carbon Polymers',
			'Crystallite Alloy'
		]);
		expect([...container.querySelectorAll('[data-phase]')].map((p) => text(p))).toEqual([
			'Cycle 1 2 slots · build-up',
			'Cycle 2+ 4 slots · steady'
		]);
	});

	it('Build/Buy: buying an intermediate removes its reaction and adds it to the purchases', async () => {
		const storage = stored(stateWith({}));
		const { container } = await setup(storage);
		expect(listQuantity(container, 'Shopping list per cycle', CARBON_POLYMERS)).toBeNull();
		expect(screen.getByRole('button', { name: 'Build Carbon Polymers' }).getAttribute('aria-pressed')).toBe(
			'true'
		);

		await fireEvent.click(screen.getByRole('button', { name: 'Buy Carbon Polymers' }));
		expect(runReactions(container)).toEqual(['Crystalline Carbonide', 'Crystallite Alloy']);
		expect(slotsUsed(container)).toBe('3 / 150');
		expect(listQuantity(container, 'Shopping list per cycle', CARBON_POLYMERS)).toBeGreaterThan(0);
		// The final reaction buys it, from its first cycle (2) on.
		expect(listQuantity(container, 'Cycle 1, start-up', CARBON_POLYMERS)).toBeNull();
		expect(listQuantity(container, 'Cycle 2, steady', CARBON_POLYMERS)).toBeGreaterThan(0);
		expect(screen.getByRole('button', { name: 'Buy Carbon Polymers' }).getAttribute('aria-pressed')).toBe(
			'true'
		);
		expect(savedState(storage).buy).toEqual([CARBON_POLYMERS]);

		await fireEvent.click(screen.getByRole('button', { name: 'Build Carbon Polymers' }));
		expect(runReactions(container)).toContain('Carbon Polymers');
		expect(listQuantity(container, 'Shopping list per cycle', CARBON_POLYMERS)).toBeNull();
	});

	it('pasted stock reduces the first start-up purchases and reports unknown names', async () => {
		const { container } = await setup(stored(stateWith({})));
		const before = startupQuantity(container, COBALT);
		const firstCycle = listQuantity(container, 'Cycle 1, start-up', COBALT)!;
		const recurring = text(container.querySelector('[data-metric="Recurring / cycle"] dd'));

		await fireEvent.input(screen.getByRole('textbox', { name: 'Stock' }), {
			target: { value: 'Cobalt\t1,000\nUnobtainium\t5' }
		});
		expect(startupQuantity(container, COBALT)).toBe(before - 1000);
		expect(listQuantity(container, 'Cycle 1, start-up', COBALT)).toBe(firstCycle - 1000);
		expect(text(container.querySelector('[data-metric="Recurring / cycle"] dd'))).toBe(recurring);
		expect(text(container.querySelector('[data-paste="item"] [data-paste-errors]'))).toBe(
			'Not used by any reaction, ignored: Line 2: Unobtainium'
		);
	});

	it('shopping list for N cycles: the cycles input extends it, the toggle stops subtracting the stock', async () => {
		// Crystallite Alloy buys 11,976 Cobalt per cycle (cycles 1 and 2 of the start-up, then every cycle).
		const storage = stored(stateWith({ stockText: 'Cobalt\t20,000' }));
		const { container } = await setup(storage);
		const shopping = () => container.querySelector('[data-plan-shopping]')!;
		const cobalt = () => {
			const row = shopping().querySelector(`tr[data-type-id="${COBALT}"]`);
			return row ? Number(text(row.children[1]).replace(/,/g, '')) : null;
		};
		const cycles = screen.getByRole('spinbutton', { name: 'Cycles' }) as HTMLInputElement;
		expect(cycles.value).toBe('2');
		expect(text(shopping().querySelector('h3'))).toBe('Shopping list for 2 cycles');
		expect(cobalt()).toBe(2 * 11_976 - 20_000);

		await fireEvent.change(cycles, { target: { value: '4' } });
		expect(text(shopping().querySelector('h3'))).toBe('Shopping list for 4 cycles');
		expect(cobalt()).toBe(4 * 11_976 - 20_000);
		expect(listQuantity(container, 'Shopping list per cycle', COBALT)).toBe(11_976);

		const toggle = screen.getByRole('checkbox', { name: 'Subtract my stock' }) as HTMLInputElement;
		expect(toggle.checked).toBe(true);
		await fireEvent.click(toggle);
		expect(toggle.checked).toBe(false);
		expect(cobalt()).toBe(4 * 11_976);
		// The start-up tables keep subtracting it.
		expect(startupQuantity(container, COBALT)).toBe(2 * 11_976 - 20_000);
		expect(savedState(storage)).toMatchObject({
			shoppingCycles: 4,
			shoppingUseStock: false
		});
	});

	it('no stock toggle without stock the plan uses', async () => {
		await setup(stored(stateWith({ stockText: 'Caesarium Cadmide\t5' })));
		expect(screen.getByRole('spinbutton', { name: 'Cycles' })).toBeTruthy();
		expect(screen.queryByRole('checkbox', { name: 'Subtract my stock' })).toBeNull();
	});

	it('owned formulas are not bought', async () => {
		const { container } = await setup(stored(stateWith({})));
		expect(container.querySelector('[data-formula="46205"]')).not.toBeNull();
		await fireEvent.input(screen.getByRole('textbox', { name: 'Owned formulas' }), {
			target: { value: 'Crystalline Carbonide Reaction Formula\t2' }
		});
		expect(container.querySelector('[data-formula="46205"]')).toBeNull();
	});

	it('auto-fill adds lines up to the slot limit without exceeding it', async () => {
		const { container } = await setup(stored(stateWith({ slots: 20, targets: [] })), null, 20);
		expect(container.querySelector('[data-results]')).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Auto-fill best' }));
		const [used, total] = slotsUsed(container).split(' / ').map(Number);
		expect(total).toBe(20);
		expect(used).toBeGreaterThan(0);
		expect(used).toBeLessThanOrEqual(20);
		expect(container.querySelector('[data-warning="SLOTS_EXCEEDED"]')).toBeNull();
		expect(container.querySelector('[data-fill-note]')).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Auto-fill best' }));
		expect(text(container.querySelector('[data-fill-note]'))).toContain('Nothing changed');
	}, 15_000);

	it('auto-fill leaves the order helper at the target it was set to', async () => {
		const targets = [
			{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 1 },
			{ blueprintTypeId: 46209, lines: 1 }
		];
		await setup(stored(stateWith({ slots: 20, targets })), null, 20);
		const target = () => (screen.getByLabelText('Target of the order') as HTMLInputElement).value;
		await fireEvent.change(screen.getByLabelText('Target of the order'), { target: { value: '1' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Auto-fill best' }));
		expect(screen.getByRole('list', { name: 'Auto-fill targets' })).toBeTruthy();
		expect(target()).toBe('1');
	}, 15_000);

	it('auto-fill says why it added nothing', async () => {
		const { container } = await setup(stored(stateWith({ slots: 3 })), null, 3);
		expect(container.querySelector('[data-fill-note]')).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Auto-fill best' }));
		expect(text(container.querySelector('[data-fill-note]'))).toContain('No slot is free');
	});

	it('auto-fill honours the chosen scope and the daily-volume cap', async () => {
		const dataset = plannerData().dataset;
		const volumes = {
			10000002: Object.fromEntries(dataset.reactions.map((r) => [r.product.typeId, 3_000_000]))
		};
		const storage = stored(stateWith({ targets: [], fillScope: 'composite_chains', maxVolumePct: 10 }));
		const { container } = await setup(storage, null, 150, plannerData({ volumes }));
		expect(screen.getByRole('button', { name: 'Auto-fill picks: Composite chains' })).toBeTruthy();
		expect((screen.getByLabelText(/max share of daily volume/) as HTMLInputElement).value).toBe('10');

		await fireEvent.click(screen.getByRole('button', { name: 'Auto-fill best' }));
		const saved = savedState(storage);
		// The scope limits every reaction auto-fill adds, slot-time top-ups included.
		const tiers = saved.targets.map(
			(t) => dataset.reactions.find((r) => r.blueprintTypeId === t.blueprintTypeId)!.tier
		);
		expect(saved.targets.length).toBeGreaterThan(1);
		// Started with no targets: every target is one auto-fill added.
		for (const target of saved.targets) expect(target.auto).toBe(true);
		expect(new Set(tiers)).toEqual(new Set(['composite']));
		// One output row per product, with its whole share of the region's volume within the cap.
		const shares = [...container.querySelectorAll('[data-output] [data-field="volumeShare"]')].map((c) =>
			parseFloat(text(c))
		);
		expect(shares.length).toBe(new Set(saved.targets.map((t) => t.blueprintTypeId)).size);
		for (const share of shares) expect(share).toBeLessThanOrEqual(10);
	}, 15_000);

	it('"Composites, buying intermediates" buys the intermediates of what it adds', async () => {
		// Volume data for every product and a 100 % cap: only the scope is under test here.
		const volumes = {
			10000002: Object.fromEntries(plannerData().dataset.reactions.map((r) => [r.product.typeId, 1e9]))
		};
		const storage = stored(
			stateWith({ slots: 10, targets: [], fillScope: 'composite_buy', maxVolumePct: 100 })
		);
		const { container } = await setup(storage, null, 10, plannerData({ volumes }));
		await fireEvent.click(screen.getByRole('button', { name: 'Auto-fill best' }));
		const saved = savedState(storage);
		expect(saved.buy.length).toBeGreaterThan(0);
		expect(slotsUsed(container)).toBe('10 / 10');
		// Every planned reaction is a final product: its intermediates are bought.
		for (const row of container.querySelectorAll<HTMLElement>('[data-plan-reaction]'))
			expect(row.dataset.depth).toBe('0');
		const types = plannerData().dataset.types;
		for (const id of saved.buy)
			expect(screen.getByRole('button', { name: `Buy ${types[id].name}` }).getAttribute('aria-pressed')).toBe(
				'true'
			);
	}, 15_000);

	it('the volume cap is stored with the plan and kept within 1–100 %', async () => {
		const storage = stored(stateWith({}));
		await setup(storage);
		const cap = screen.getByLabelText(/max share of daily volume/) as HTMLInputElement;
		await fireEvent.change(cap, { target: { value: '25' } });
		expect(savedState(storage).maxVolumePct).toBe(25);
		await fireEvent.change(cap, { target: { value: '500' } });
		expect(cap.value).toBe('100');
		await fireEvent.change(cap, { target: { value: '0' } });
		expect(cap.value).toBe('1');
	});

	it('plans a quantity target: 35,280,000 Crystalline Carbonide per cycle', async () => {
		const { container } = await setup(
			stored(
				stateWith({ targets: [{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 1, quantity: 35_280_000 }] })
			)
		);
		expect(slotsUsed(container)).toBe('56 / 150');
		expect(text(container.querySelector('[data-target-row="0"] [data-field="slots"]'))).toBe(
			'56 slots · 28 final'
		);
		expect(text(container.querySelector('[data-output="16670"] [data-field="perCycle"]'))).toBe('35,280,000');
	});

	it('"Shared slots" packs leftover runs into shared slots only when chosen, and keeps the choice', async () => {
		// 150 Crystalline Carbonide runs (126 + 24) and 74 runs each of its two intermediates: the 24-run
		// job fits next to one intermediate's 74 runs.
		const storage = stored(
			stateWith({ targets: [{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 1, quantity: 1_500_000 }] })
		);
		const { container } = await setup(storage);
		const shared = () => container.querySelectorAll('[data-shared-slot]').length;
		// "With auto-fill" (the default) shares nothing without auto-fill targets.
		expect([slotsUsed(container), shared()]).toEqual(['4 / 150', 0]);

		await fireEvent.click(screen.getByRole('button', { name: 'Always' }));
		expect([slotsUsed(container), shared()]).toEqual(['3 / 150', 1]);
		expect(savedState(storage).slotSharing).toBe('always');

		await fireEvent.click(screen.getByRole('button', { name: 'Never' }));
		expect([slotsUsed(container), shared()]).toEqual(['4 / 150', 0]);
	});

	it('the slot calculator sets the slots', async () => {
		await setup(stored(stateWith({})));
		await fireEvent.input(screen.getByRole('spinbutton', { name: 'Characters' }), { target: { value: '3' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Use 33' }));
		expect((screen.getByLabelText('Slots') as HTMLInputElement).value).toBe('33');
	});

	it('opens a share link without overwriting the stored plan until the first edit', async () => {
		const mine = stateWith({ targets: [{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 3 }] });
		const storage = stored(mine);
		const code = await encodeShare(stateWith({}));
		setPage({ url: `http://localhost/planner?s=${code}&inputsDaysAgo=2` });
		const { container } = await setup(storage, code);
		expect(slotsUsed(container)).toBe('4 / 150');
		expect(savedState(storage)).toEqual(mine);
		expect(shallowUrls).toEqual([]);

		await fireEvent.click(screen.getByRole('button', { name: 'Buy Carbon Polymers' }));
		// The shared plan became a plan of its own; the visitor's is untouched.
		expect(savedPlans(storage).map((p) => [p.name, p.state])).toEqual([
			['Plan 1', mine],
			['Shared plan', stateWith({ buy: [CARBON_POLYMERS] })]
		]);
		expect(shallowUrls).toEqual(['http://localhost/planner?inputsDaysAgo=2']);
	});

	it('falls back to the stored plan for an invalid share link', async () => {
		const { container } = await setup(stored(stateWith({})), 'garbage');
		expect(slotsUsed(container)).toBe('4 / 150');
		expect(container.textContent).toContain('The shared plan could not be opened');
	});

	it('share links carry the settings the plan is computed with', async () => {
		const writeText = vi.fn(async (_data: string) => {});
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
		const data = plannerData();
		data.settings = { ...data.settings, cycleDays: 2 };
		await setup(stored(stateWith({})), null, 150, data);
		const button = screen.getByRole('button', { name: 'Share' });
		await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
		await fireEvent.click(button);
		const code = new URL(writeText.mock.calls[0][0]).searchParams.get('s')!;
		expect(await decodeShare(code)).toEqual({ state: stateWith({}), settings: data.settings });
	});

	it("a shared plan with other settings links to the visitor's settings and the import preview", async () => {
		const code = await encodeShare(stateWith({}), Settings.parse({ cycleDays: 3 }));
		setPage({ url: `http://localhost/planner?s=${code}&inputsDaysAgo=2` });
		const sharedSettings = { planCode: 'PLAN', importCode: 'IMPORT' };
		const { container } = await setup(new MemoryStorage(), code, 150, plannerData({ sharedSettings }));
		const note = container.querySelector('[data-shared-settings]')!;
		expect(text(note)).toContain('This plan uses the settings it was shared with, which differ from yours.');
		expect(screen.getByRole('link', { name: 'Use my settings' }).getAttribute('href')).toBe(
			'/planner?s=PLAN&inputsDaysAgo=2'
		);
		expect(screen.getByRole('link', { name: 'Review these settings' }).getAttribute('href')).toBe(
			'/settings?import=IMPORT'
		);
		// Re-pricing inputs keeps the unedited shared plan and its settings.
		const hiddenShare = 'form input[type="hidden"][name="s"]';
		expect(container.querySelector<HTMLInputElement>(hiddenShare)?.value).toBe(code);
		// Once edited, the plan is the stored one: the visitor's settings open it without the link.
		await fireEvent.click(screen.getByRole('button', { name: 'Buy Carbon Polymers' }));
		expect(screen.getByRole('link', { name: 'Use my settings' }).getAttribute('href')).toBe(
			'/planner?inputsDaysAgo=2'
		);
		expect(container.querySelector(hiddenShare)).toBeNull();
	});

	it('no settings notice when the shared settings match', async () => {
		const code = await encodeShare(stateWith({}), plannerData().settings);
		const { container } = await setup(new MemoryStorage(), code);
		expect(container.querySelector('[data-shared-settings]')).toBeNull();
		expect(screen.queryByRole('link', { name: 'Use my settings' })).toBeNull();
		expect(screen.queryByRole('link', { name: 'Review these settings' })).toBeNull();
	});

	it('"My inventory" replaces the paste boxes with a summary and plans with the inventory', async () => {
		const pasted = await setup(stored(stateWith({})));
		const pastedCobalt = startupQuantity(pasted.container, COBALT);
		pasted.unmount();

		const storage = stored(stateWith({ stockText: 'Cobalt\t5', formulasText: '' }));
		const { container } = await setup(storage, null, 150, plannerData({ inventory: inventory() }));
		expect(screen.getByRole('button', { name: 'My inventory' }).getAttribute('aria-pressed')).toBe('true');
		expect(screen.queryByRole('textbox', { name: 'Stock' })).toBeNull();
		expect(screen.queryByRole('textbox', { name: 'Owned formulas' })).toBeNull();
		const summary = container.querySelector('[data-inventory-summary]')!;
		expect(text(summary.querySelector('p'))).toBe(
			'1 material and 2 formulas from Alpha, synced 2026-10-06 12:05 UTC. Choose places'
		);
		expect(summary.querySelector('a')!.getAttribute('href')).toBe('/account/inventory');
		expect(startupQuantity(container, COBALT)).toBe(pastedCobalt - 1000);
		expect(container.querySelector('[data-formula="46205"]')).toBeNull();

		await fireEvent.click(screen.getByRole('button', { name: 'Pasted lists' }));
		expect(container.querySelector('[data-inventory-summary]')).toBeNull();
		expect((screen.getByRole('textbox', { name: 'Stock' }) as HTMLTextAreaElement).value).toBe('Cobalt\t5');
		expect(startupQuantity(container, COBALT)).toBe(pastedCobalt - 5);
		expect(container.querySelector('[data-formula="46205"]')).not.toBeNull();
		expect(savedState(storage).stockSource).toBe('paste');
	});

	it('notes failed and old syncs of the inventory', async () => {
		const inv = inventory();
		inv.sources.push({ ...inv.sources[0], sourceId: 2, ownerName: 'Seed Corp', status: 'error' });
		inv.oldestSyncAt = Date.now() - 3 * 86_400_000;
		const { container } = await setup(stored(stateWith({})), null, 150, plannerData({ inventory: inv }));
		expect(text(container.querySelector('[data-inventory-summary] p'))).toContain('from Alpha, Seed Corp');
		expect(text(container.querySelector('[data-inventory-error]'))).toBe(
			'Last sync of Seed Corp failed, so the sync before is used.'
		);
		expect(container.querySelector('[data-inventory-stale]')).not.toBeNull();
	});

	it('share links keep the inventory as stock source but never carry the inventory', async () => {
		const writeText = vi.fn(async (_data: string) => {});
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
		await setup(stored(stateWith({})), null, 150, plannerData({ inventory: inventory() }));
		const button = screen.getByRole('button', { name: 'Share' });
		await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
		await fireEvent.click(button);
		const code = new URL(writeText.mock.calls[0][0]).searchParams.get('s')!;
		expect((await decodeShare(code))?.state).toEqual(stateWith({ stockSource: 'account' }));
	});

	it('a shared plan using an inventory falls back to the pasted lists without one', async () => {
		const code = await encodeShare(stateWith({ stockSource: 'account', stockText: 'Cobalt\t1,000' }));
		const plain = await setup(new MemoryStorage(), await encodeShare(stateWith({})));
		const before = startupQuantity(plain.container, COBALT);
		expect(plain.container.querySelector('[data-inventory-fallback]')).toBeNull();
		plain.unmount();

		const { container } = await setup(new MemoryStorage(), code);
		expect(text(container.querySelector('[data-inventory-fallback]'))).toBe(
			'This plan takes stock and formulas from an account inventory, but you have no synced inventory here. Your pasted lists are used instead.'
		);
		expect(screen.queryByRole('button', { name: 'My inventory' })).toBeNull();
		expect((screen.getByRole('textbox', { name: 'Stock' }) as HTMLTextAreaElement).value).toBe(
			'Cobalt\t1,000'
		);
		expect(startupQuantity(container, COBALT)).toBe(before - 1000);
	});
});

describe('Planner: closed options and the result bar', () => {
	it('shows the values behind More options and the headline once there is a result', async () => {
		// jsdom has no layout: the summary lies below the window at first.
		let top = 5000;
		const rect = vi
			.spyOn(Element.prototype, 'getBoundingClientRect')
			.mockImplementation(() => ({ top, bottom: top + 200 }) as DOMRect);
		const storage = stored(stateWith({ targets: [], maxVolumePct: 25, slotSharing: 'never' }));
		const { container } = await setup(storage, null, 150, { ...plannerData(), inputsDaysAgo: 2 });
		expect(text(container.querySelector('[data-more-options] summary'))).toBe(
			'More options Auto-fill to 25% of volume · inputs of 2 days ago'
		);
		expect(container.querySelector('[data-result-bar]')).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: '+ Add target' }));
		const bar = container.querySelector<HTMLAnchorElement>('[data-result-bar]')!;
		expect(bar.getAttribute('href')).toBe('#plan-results');
		expect(text(bar)).toContain(
			text(container.querySelector('[data-results] [data-metric="Profit / slot / day"] dd'))
		);
		// Wide screens: only while the summary is scrolled out of the window.
		expect(bar.className).toContain('lg:hidden');
		expect(bar.className).not.toContain('max-lg:invisible');
		// Phones: not while the summary itself is on the screen, also when it got there without a scroll.
		top = 100;
		await fireEvent.click(screen.getByRole('button', { name: '+ Add target' }));
		expect(bar.className).toContain('max-lg:invisible');
		top = -200;
		await fireEvent.scroll(window);
		expect(bar.className).not.toContain('lg:hidden');
		expect(bar.className).not.toContain('max-lg:invisible');
		rect.mockRestore();
	});
});

describe('Planner: Use what I have', () => {
	beforeEach(() => {
		vi.mocked(planFromStock).mockClear();
	});

	it('the mode tabs swap the targets for the stock options and keep the targets', async () => {
		const storage = stored(stateWith({}));
		const { container } = await setup(storage);
		const targetsTab = screen.getByRole('button', { name: 'Plan targets' });
		expect(targetsTab.getAttribute('aria-pressed')).toBe('true');
		expect(screen.getByRole('heading', { name: 'Targets' })).not.toBeNull();

		await fireEvent.click(screen.getByRole('button', { name: 'Use what I have' }));
		expect(screen.queryByRole('heading', { name: 'Targets' })).toBeNull();
		expect(screen.getByRole('checkbox', { name: "Allow formulas I don't own" })).not.toBeNull();
		expect(screen.getByRole('textbox', { name: 'Stock' })).not.toBeNull();
		expect(container.querySelector('[data-results]')).toBeNull();
		expect(text(container.querySelector('[data-stock-status]'))).toBe('Planning…');
		expect(savedState(storage)).toMatchObject({ mode: 'stock', targets: stateWith({}).targets });

		await fireEvent.click(targetsTab);
		expect(screen.queryByRole('checkbox', { name: "Allow formulas I don't own" })).toBeNull();
		expect(slotsUsed(container)).toBe('4 / 150');
		expect(runReactions(container)).toContain('Crystalline Carbonide');
	});

	it('plans from the pasted stock with the chosen cycles, search time and formula option', async () => {
		const storage = stored(
			stateWith({
				mode: 'stock',
				slots: 11,
				stockText: 'Carbon Polymers\t20,000',
				formulasText: 'Crystalline Carbonide Reaction Formula\t2'
			})
		);
		await setup(storage, null, 11);
		await waitFor(() =>
			expect(lastStockInput()).toMatchObject({
				totalSlots: 11,
				stock: { [CARBON_POLYMERS]: 20_000 },
				ownedFormulas: { [CRYSTALLINE_CARBONIDE]: 2 },
				maxCycles: undefined,
				allowUnownedFormulas: false,
				timeLimitMs: 10_000
			})
		);
		const cycles = screen.getByRole('slider', { name: 'Cycles' }) as HTMLInputElement;
		expect([cycles.min, cycles.max]).toEqual(['1', String(STOCK_PLAN_MAX_CYCLES)]);
		// Unset: the slider sits on the engine's default for this stock, marked as the default.
		await waitFor(() => expect(screen.getByText('(default)')).toBeTruthy());

		await fireEvent.click(screen.getByRole('checkbox', { name: "Allow formulas I don't own" }));
		await waitFor(() => expect(lastStockInput()?.allowUnownedFormulas).toBe(true));
		await fireEvent.input(cycles, { target: { value: '2' } });
		await waitFor(() => expect(lastStockInput()?.maxCycles).toBe(2));
		const search = screen.getByRole('slider', { name: 'Search time' }) as HTMLInputElement;
		expect([search.min, search.max]).toEqual(['10', '60']);
		await fireEvent.input(search, { target: { value: '45' } });
		await waitFor(() => expect(lastStockInput()?.timeLimitMs).toBe(45_000));
		expect(savedState(storage)).toMatchObject({
			allowUnownedFormulas: true,
			stockCycles: 2,
			stockSearchSeconds: 45
		});

		await fireEvent.click(screen.getByRole('checkbox', { name: "Allow formulas I don't own" }));
		await waitFor(() => expect(lastStockInput()?.allowUnownedFormulas).toBe(false));
		await fireEvent.click(screen.getByRole('button', { name: 'Use default' }));
		await waitFor(() => expect(lastStockInput()?.maxCycles).toBeUndefined());
	});

	it('shows each plan found so far, then the final one', async () => {
		const runs: { incumbent: (plan: StockPlan) => void; finish: (plan: StockPlan) => void }[] = [];
		const planStock: StockPlanner = (_input, _signal, onIncumbent) => {
			const { promise, resolve } = Promise.withResolvers<StockPlan>();
			runs.push({ incumbent: (plan) => onIncumbent?.(plan), finish: resolve });
			return promise;
		};
		const real = planFromStock({
			ctx: plannerContext(plannerData(), 7),
			totalSlots: 11,
			stock: { [CARBON_POLYMERS]: 20_000, 16655: 20_000 },
			ownedFormulas: { [CRYSTALLINE_CARBONIDE]: 2 }
		});
		const { container } = render(Planner, {
			props: { data: plannerData(), storage: stored(stateWith({ mode: 'stock' })), planStock }
		});
		await waitFor(() => expect(runs).toHaveLength(1));
		const status = () => text(container.querySelector('[data-stock-status]'));
		expect(status()).toBe('Planning…');
		expect(container.querySelector('[data-stock-results]')).toBeNull();

		runs[0].incumbent({ ...real, optimal: false });
		await waitFor(() => expect(container.querySelector('[data-stock-results]')).not.toBeNull());
		expect(status()).toBe('Looking for a better plan…');
		expect(container.querySelector('[data-stock-plan]')!.className).not.toMatch(/opacity-50/);
		expect(container.querySelector('[data-not-optimal]')).toBeNull();

		runs[0].finish({ ...real, optimal: false });
		await waitFor(() => expect(status()).toBe(''));
		expect(container.querySelector('[data-not-optimal]')).not.toBeNull();
	});

	it("turns pasted intermediates into the owned formula's product, buying only fuel blocks", async () => {
		const { container } = await setup(
			stored(
				stateWith({
					mode: 'stock',
					slots: 11,
					stockText: 'Carbon Polymers\t20,000\nCrystallite Alloy\t20,000',
					formulasText: 'Crystalline Carbonide Reaction Formula\t2'
				})
			),
			null,
			11
		);
		await waitFor(() => expect(container.querySelector('[data-stock-results]')).not.toBeNull());
		const jobs = [...container.querySelectorAll('[data-stock-job]')].map((j) =>
			j.getAttribute('data-stock-job')
		);
		expect(jobs).toContain(String(CRYSTALLINE_CARBONIDE));
		expect(text(container.querySelector('[data-stock-status]'))).toBe('');
		const { dataset } = plannerData();
		const bought = [...container.querySelectorAll('[data-stock-fuel] tr[data-type-id]')].map((row) =>
			Number(row.getAttribute('data-type-id'))
		);
		expect(bought.length).toBeGreaterThan(0);
		for (const typeId of bought) expect(isFuelBlock(dataset, typeId)).toBe(true);
		expect(container.querySelector('[data-stock-formulas]')).toBeNull();
		expect(container.querySelector('[data-results]')).toBeNull();

		// A change keeps the plan on screen, dimmed, until the next one is ready.
		await fireEvent.input(screen.getByRole('slider', { name: 'Cycles' }), { target: { value: '1' } });
		const shown = container.querySelector('[data-stock-plan]')!;
		expect(shown.getAttribute('aria-busy')).toBe('true');
		expect(shown.querySelector('[data-stock-results]')).not.toBeNull();
		expect(text(container.querySelector('[data-stock-status]'))).toBe('Planning…');
		await waitFor(() => expect(shown.getAttribute('aria-busy')).toBe('false'));
		expect(lastStockInput()?.maxCycles).toBe(1);
	});

	it('share links carry the mode, cycles, search time and formula option', async () => {
		const writeText = vi.fn(async (_data: string) => {});
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
		const state = stateWith({
			mode: 'stock',
			allowUnownedFormulas: true,
			stockCycles: 3,
			stockSearchSeconds: 30
		});
		const sharer = await setup(stored(state));
		const button = screen.getByRole('button', { name: 'Share' });
		await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
		await fireEvent.click(button);
		const code = new URL(writeText.mock.calls[0][0]).searchParams.get('s')!;
		expect((await decodeShare(code))?.state).toEqual(state);
		sharer.unmount();

		await setup(new MemoryStorage(), code);
		expect(screen.getByRole('button', { name: 'Use what I have' }).getAttribute('aria-pressed')).toBe('true');
		expect((screen.getByRole('slider', { name: 'Cycles' }) as HTMLInputElement).value).toBe('3');
		expect((screen.getByRole('slider', { name: 'Search time' }) as HTMLInputElement).value).toBe('30');
		expect(
			(screen.getByRole('checkbox', { name: "Allow formulas I don't own" }) as HTMLInputElement).checked
		).toBe(true);
	});
});

describe('Planner: several plans', () => {
	const slots = () => (screen.getByLabelText('Slots') as HTMLInputElement).value;
	const tabs = () => {
		const group = screen.getByRole('group', { name: 'Open plan' });
		// The only plan is a name, not a switch with one choice.
		const only = group.querySelector('[data-plan-name]');
		if (only) return [`${text(only)} *`];
		return within(group)
			.getAllByRole('button')
			.map((b) => text(b) + (b.getAttribute('aria-pressed') === 'true' ? ' *' : ''))
			.slice(0, -1);
	};
	const status = (c: HTMLElement) => text(c.querySelector('[data-plan-status]'));
	const setSlots = (value: string) => fireEvent.change(screen.getByLabelText('Slots'), { target: { value } });
	const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

	type Answer = { status: number; body?: unknown };
	/** Records the account requests; `answer` decides each response. */
	function stubFetch(answer: (body: { revision: number | null }) => Answer | Promise<Answer>) {
		const calls: {
			method: string;
			url: string;
			body: { name: string; code: string; revision: number | null };
		}[] = [];
		vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
			const body = init.body ? JSON.parse(init.body as string) : null;
			calls.push({ method: init.method!, url, body });
			const { status, body: reply } = await answer(body);
			return new Response(reply === undefined ? null : JSON.stringify(reply), { status });
		});
		return calls;
	}
	const accountPlan = (overrides: Partial<AccountPlan> = {}): AccountPlan => ({
		id: 'a1',
		name: 'Moon goo',
		state: stateWith({ slots: 40 }),
		revision: 3,
		...overrides
	});
	const ok = (body: { revision: number | null }) => ({
		status: 200,
		body: { revision: (body.revision ?? 0) + 1 }
	});

	/** The tab goes to the background: waiting edits are sent at once. */
	function hidePage() {
		vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
		document.dispatchEvent(new Event('visibilitychange'));
	}
	/** An in-app link to another page is clicked; returns the navigation's `cancel`. */
	function leave(navigation: Record<string, unknown> = {}) {
		const cancel = vi.fn();
		const to = { route: { id: '/' }, url: new URL('http://localhost/') };
		for (const hook of beforeNavigateHooks)
			hook({ type: 'link', willUnload: false, to, cancel, ...navigation });
		return cancel;
	}
	const openAccountPlan = (storage = new MemoryStorage()) =>
		setup(storage, null, 40, plannerData({ savedPlans: [accountPlan()] }));

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('opens the single plan of older releases as the first plan', async () => {
		const storage = new MemoryStorage();
		storage.setItem(LEGACY_KEY, JSON.stringify(stateWith({})));
		await setup(storage);
		expect(tabs()).toEqual(['Plan 1 *']);
		expect(screen.queryByRole('button', { name: 'Plan 1' })).toBeNull();
		expect(savedPlans(storage).map((p) => p.state)).toEqual([stateWith({})]);
	});

	it('adds, switches, renames, copies and deletes plans, each with its own inputs', async () => {
		const storage = stored(stateWith({}));
		const { container, unmount } = await setup(storage);
		await click('+ New plan');
		expect(tabs()).toEqual(['Plan 1', 'Plan 2 *']);
		expect(slots()).toBe('11');
		await setSlots('20');
		const name = screen.getByLabelText('Plan name') as HTMLInputElement;
		await fireEvent.change(name, { target: { value: '  Boosters ' } });
		expect(savedPlans(storage).map((p) => [p.name, p.state.slots])).toEqual([
			['Plan 1', 150],
			['Boosters', 20]
		]);
		await fireEvent.change(name, { target: { value: ' ' } });
		expect(name.value).toBe('Boosters');

		await click('Plan 1');
		expect(slots()).toBe('150');
		expect(slotsUsed(container)).toBe('4 / 150');
		await click('Duplicate');
		expect(tabs()).toEqual(['Plan 1', 'Boosters', 'Plan 2 *']);
		await setSlots('99');
		expect(savedPlans(storage).map((p) => p.state.slots)).toEqual([150, 20, 99]);

		const ask = vi.fn(() => false);
		vi.stubGlobal('confirm', ask);
		await click('Delete');
		expect(tabs()).toHaveLength(3);
		ask.mockReturnValue(true);
		await click('Delete');
		await waitFor(() => expect(tabs()).toEqual(['Plan 1', 'Boosters *']));
		expect(savedPlans(storage).map((p) => p.name)).toEqual(['Plan 1', 'Boosters']);

		// The plan shown last opens again.
		expect(storage.getItem(ACTIVE_KEY)).toBe(savedPlans(storage)[1].id);
		unmount();
		await setup(storage, null, 20);
		expect(tabs()).toEqual(['Plan 1', 'Boosters *']);
	});

	it('takes over what another tab changed in the same plan, and keeps a number half typed here', async () => {
		const target = { blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 2, quantity: 500 };
		const storage = stored(stateWith({ targets: [target] }));
		await setup(storage);
		const quantity = () => screen.getByLabelText('Quantity per cycle of target 1') as HTMLInputElement;
		const field = quantity();
		await fireEvent.input(field, { target: { value: '2.5' } });
		const other = stateWith({
			slots: 44,
			buy: [CARBON_POLYMERS],
			targets: [target, { ...target, lines: 7 }]
		});
		storage.setItem(PLANS_KEY, JSON.stringify([{ id: 'p1', name: 'Fuel', state: other }]));
		await fireEvent(window, new StorageEvent('storage', { key: PLANS_KEY }));
		expect(slots()).toBe('44');
		expect((screen.getByLabelText('Plan name') as HTMLInputElement).value).toBe('Fuel');
		expect(quantity()).toBe(field);
		expect(field.value).toBe('2.5');

		await fireEvent.change(field, { target: { value: '2.5m' } });
		expect(savedPlans(storage)).toEqual([
			{
				id: 'p1',
				name: 'Fuel',
				state: { ...other, targets: [{ ...target, quantity: 2_500_000 }, other.targets[1]] }
			}
		]);
	});

	it('Clear asks first, unless the plan is empty', async () => {
		const storage = stored(stateWith({}));
		await setup(storage);
		const ask = vi.fn(() => false);
		vi.stubGlobal('confirm', ask);
		await click('Clear');
		expect(savedState(storage)).toEqual(stateWith({}));
		ask.mockReturnValue(true);
		await click('Clear');
		expect(savedState(storage).targets).toEqual([]);
		await click('Clear');
		expect(ask).toHaveBeenCalledTimes(2);
	});

	it('deleting the last plan leaves a blank one', async () => {
		const storage = stored(stateWith({}));
		await setup(storage);
		vi.stubGlobal('confirm', () => true);
		await click('Delete');
		await waitFor(() => expect(slots()).toBe('11'));
		expect(tabs()).toEqual(['Plan 1 *']);
		expect(savedPlans(storage)).toEqual([]);
	});

	it("an unedited shared plan is dropped for another plan, which loads with the visitor's settings", async () => {
		const storage = stored(stateWith({ slots: 30 }));
		const code = await encodeShare(stateWith({}));
		setPage({ url: `http://localhost/planner?s=${code}&inputsDaysAgo=2` });
		const { container } = await setup(storage, code);
		expect(tabs()).toEqual(['Plan 1', 'Shared plan *']);
		expect(status(container)).toContain('not saved');
		await click('Plan 1');
		expect(tabs()).toEqual(['Plan 1 *']);
		expect(gotoCalls).toEqual([
			{ url: '/planner?inputsDaysAgo=2', opts: { replace: true, reset: false, refreshAll: true } }
		]);
		expect(savedPlans(storage)).toHaveLength(1);
	});

	it('"Keep this plan" stores a shared plan without an edit', async () => {
		const storage = stored(stateWith({ slots: 30 }));
		const code = await encodeShare(stateWith({}));
		setPage({ url: `http://localhost/planner?s=${code}` });
		const { container } = await setup(storage, code);
		await click('Keep this plan');
		expect(savedPlans(storage).map((p) => p.name)).toEqual(['Plan 1', 'Shared plan']);
		expect(shallowUrls).toEqual(['http://localhost/planner']);
		expect(status(container)).toBe('Saved in this browser');
		// Logging in must not open the kept plan's link again.
		expect(
			screen.getByRole('link', { name: 'Log in to save plans to your account' }).getAttribute('href')
		).toBe('/auth/login?purpose=login&returnTo=%2Fplanner');
	});

	it('anonymous visitors get a login link instead of "Save to account"', async () => {
		await setup(stored(stateWith({})));
		expect(screen.queryByRole('button', { name: 'Save to account' })).toBeNull();
		expect(
			screen.getByRole('link', { name: 'Log in to save plans to your account' }).getAttribute('href')
		).toMatch(/^\/auth\/login\?purpose=login&returnTo=/);
	});

	it('"Save to account" moves the plan there; later edits are sent together', async () => {
		const calls = stubFetch(ok);
		const storage = stored(stateWith({}));
		const { container } = await setup(storage, null, 150, plannerData({ savedPlans: [] }));
		await click('Save to account');
		await waitFor(() => expect(status(container)).toBe('Saved to your account'));
		expect(savedPlans(storage)).toEqual([]);
		expect(tabs()).toEqual(['Plan 1 (on your account) *']);

		await setSlots('60');
		await setSlots('70');
		expect(status(container)).toBe('Saving…');
		await waitFor(() => expect(status(container)).toBe('Saved to your account'), { timeout: 3000 });
		expect(calls.map((c) => [c.method, c.url, c.body.revision])).toEqual([
			['PUT', '/planner/plans/p1', null],
			['PUT', '/planner/plans/p1', 1]
		]);
		expect((await decodeShare(calls[1].body.code))?.state).toEqual(stateWith({ slots: 70 }));
		expect(savedPlans(storage)).toEqual([]);
	});

	it('an edit made while a save runs is sent after it, with the new revision', async () => {
		const first = Promise.withResolvers<Answer>();
		let calls: ReturnType<typeof stubFetch> = [];
		calls = stubFetch((body) => (calls.length === 1 ? first.promise : ok(body)));
		const { container } = await setup(
			new MemoryStorage(),
			null,
			40,
			plannerData({ savedPlans: [accountPlan()] })
		);
		await setSlots('41');
		await waitFor(() => expect(calls).toHaveLength(1), { timeout: 3000 });
		await setSlots('42');
		hidePage();
		first.resolve({ status: 200, body: { revision: 4 } });
		await waitFor(() => expect(status(container)).toBe('Saved to your account'));
		expect(calls.map((c) => c.body.revision)).toEqual([3, 4]);
		expect((await decodeShare(calls[1].body.code))?.state.slots).toBe(42);
	});

	it('a failed save keeps the edits, warns on leaving and can be tried again', async () => {
		let answer: Answer = {
			status: 401,
			body: { message: 'you are logged out (log in again in another tab, then try again)' }
		};
		stubFetch((body) => (answer.status === 200 ? ok(body) : answer));
		const { container } = await setup(
			new MemoryStorage(),
			null,
			40,
			plannerData({ savedPlans: [accountPlan()] })
		);
		await setSlots('41');
		// Leaving waits for the save; it fails, so the page asks before it goes.
		vi.stubGlobal('confirm', () => false);
		expect(leave()).toHaveBeenCalledTimes(1);
		await waitFor(() =>
			expect(status(container)).toBe(
				'Not saved to your account: you are logged out (log in again in another tab, then try again).'
			)
		);
		await waitFor(() => expect(gotoCalls).toEqual([{ url: 'http://localhost/', opts: undefined }]));
		expect(leave()).toHaveBeenCalledTimes(1);
		expect(leave({ type: 'leave', willUnload: true, to: null })).toHaveBeenCalledTimes(1);
		vi.stubGlobal('confirm', () => true);
		expect(leave()).not.toHaveBeenCalled();

		answer = { status: 200 };
		await click('Try again');
		await waitFor(() => expect(status(container)).toBe('Saved to your account'));
		expect(slots()).toBe('41');
		expect(leave()).not.toHaveBeenCalled();
	});

	it('a plan changed elsewhere asks which version to keep', async () => {
		const saved = accountPlan({ name: 'Theirs', state: stateWith({ slots: 77 }), revision: 9 });
		const calls = stubFetch((body) => (body.revision === 9 ? ok(body) : { status: 409, body: { saved } }));
		const open = () => setup(new MemoryStorage(), null, 40, plannerData({ savedPlans: [accountPlan()] }));
		const flush = async () => {
			await setSlots('41');
			hidePage();
			await screen.findByRole('alert');
		};
		const mine = await open();
		await flush();
		await click('Keep my version');
		await waitFor(() => expect(status(mine.container)).toBe('Saved to your account'));
		expect(calls.map((c) => c.body.revision)).toEqual([3, 9]);
		expect(slots()).toBe('41');
		mine.unmount();
		resetNavigation();

		const theirs = await open();
		await flush();
		await click('Use the saved version');
		expect(slots()).toBe('77');
		expect(tabs()).toEqual(['Theirs (on your account) *']);
		expect(status(theirs.container)).toBe('Saved to your account');
		expect(calls).toHaveLength(3);
	});

	it('deletes an account plan on the account; a failure keeps it', async () => {
		let answer: Answer = { status: 500, body: {} };
		const calls = stubFetch(() => answer);
		const storage = stored(stateWith({}));
		const { container } = await setup(storage, null, 40, plannerData({ savedPlans: [accountPlan()] }));
		vi.stubGlobal('confirm', () => true);
		await click('Delete');
		expect(status(container)).toBe('Deleting…');
		await waitFor(() => expect(status(container)).toBe('Not deleted: the server did not answer.'));
		answer = { status: 204 };
		// Deletes again, it does not save.
		await click('Try again');
		await waitFor(() => expect(tabs()).toEqual(['Plan 1 *']));
		expect(calls.map((c) => [c.method, c.url])).toEqual([
			['DELETE', '/planner/plans/a1'],
			['DELETE', '/planner/plans/a1']
		]);
		expect(savedPlans(storage)).toHaveLength(1);
	});

	it('a plan deleted elsewhere can be saved again or closed', async () => {
		const calls = stubFetch((body) =>
			body.revision === null ? ok(body) : { status: 409, body: { saved: null } }
		);
		for (const choice of ['Keep my version', 'Close this plan']) {
			const { container, unmount } = await openAccountPlan(stored(stateWith({})));
			await setSlots('41');
			hidePage();
			expect(text(await screen.findByRole('alert'))).toContain('was deleted from your account');
			await click(choice);
			// Kept: sent again. Closed: the browser plan is shown.
			await waitFor(() => expect(status(container)).toMatch(/^Saved (to your account|in this browser)$/));
			expect(tabs()).toEqual(
				choice === 'Close this plan' ? ['Plan 1 *'] : ['Moon goo (on your account) *', 'Plan 1']
			);
			unmount();
		}
		expect(calls.map((c) => c.body.revision)).toEqual([3, null, 3]);
	});

	it('"Use the saved version" of a plan another tab moved to the account moves it there too', async () => {
		const saved = accountPlan({ id: 'p1', revision: 2 });
		stubFetch(() => ({ status: 409, body: { saved } }));
		const storage = stored(stateWith({}));
		await setup(storage, null, 150, plannerData({ savedPlans: [] }));
		await click('Save to account');
		await screen.findByRole('alert');
		await click('Use the saved version');
		expect(slots()).toBe('40');
		expect(tabs()).toEqual(['Moon goo (on your account) *']);
		expect(savedPlans(storage)).toEqual([]);
		// The button is gone; the keyboard focus stays in the plan bar.
		await waitFor(() => expect(text(document.activeElement)).toBe('+ New plan'));
	});

	it('goes on from saves whose answer was lost instead of reporting a conflict', async () => {
		let stored: AccountPlan | null = null;
		const calls = stubFetch(async (body) => {
			if (calls.length === 2) throw new TypeError('network'); // still offline
			if (stored && body.revision === 3) return { status: 409, body: { saved: stored } };
			if (body.revision === 4) return ok(body);
			const { state } = (await decodeShare(calls[0].body.code))!;
			stored = accountPlan({ state, revision: 4 });
			throw new TypeError('network');
		});
		const { container } = await openAccountPlan();
		// A field set later comes last in the page's state, not in the stored one.
		await fireEvent.click(screen.getByRole('button', { name: 'Plan targets' }));
		await setSlots('41');
		hidePage();
		await waitFor(() => expect(status(container)).toContain('the server did not answer'));
		await setSlots('42');
		hidePage();
		await waitFor(() => expect(status(container)).toContain('the server did not answer'));
		await setSlots('43');
		hidePage();
		await waitFor(() => expect(status(container)).toBe('Saved to your account'));
		expect(calls.map((c) => c.body.revision)).toEqual([3, 3, 3, 4]);
		expect((await decodeShare(calls[3].body.code))?.state.slots).toBe(43);
	});

	it('going back to a kept share link does not open it again', async () => {
		const code = await encodeShare(stateWith({ slots: 77 }));
		setPage({ url: `http://localhost/planner?s=${code}` });
		window.history.replaceState(null, '', '/planner');
		render(Planner, { props: { data: plannerData(), share: code, storage: stored(stateWith({})) } });
		await waitFor(() => expect(slots()).toBe('150'));
		expect(tabs()).toEqual(['Plan 1 *']);
		expect(gotoCalls.map((c) => c.url)).toEqual(['/planner']);
	});

	it('deleting a plan whose move to the account got no answer deletes it there too', async () => {
		const calls = stubFetch((body) => ({ status: body ? 500 : 204, body: body ? {} : undefined }));
		const storage = stored(stateWith({}));
		const { container } = await setup(storage, null, 150, plannerData({ savedPlans: [] }));
		await click('Save to account');
		await waitFor(() => expect(status(container)).toContain('the server did not answer'));
		vi.stubGlobal('confirm', () => true);
		await click('Delete');
		await waitFor(() => expect(slots()).toBe('11'));
		expect(calls.map((c) => c.method)).toEqual(['PUT', 'DELETE']);
		expect(savedPlans(storage)).toEqual([]);
	});

	it('an edit after a failed delete is saved as usual', async () => {
		stubFetch((body) => (body ? ok(body) : { status: 500, body: {} }));
		const { container } = await openAccountPlan();
		vi.stubGlobal('confirm', () => true);
		await click('Delete');
		await waitFor(() => expect(status(container)).toContain('Not deleted'));
		await setSlots('41');
		expect(status(container)).toBe('Saving…');
		hidePage();
		await waitFor(() => expect(status(container)).toBe('Saved to your account'));
	});

	it('a full account refuses the plan, which stays in the browser', async () => {
		stubFetch(() => ({
			status: 403,
			body: { message: 'an account keeps up to 20 plans, delete one first' }
		}));
		const storage = stored(stateWith({}));
		const { container } = await setup(storage, null, 150, plannerData({ savedPlans: [] }));
		await click('Save to account');
		await waitFor(() => expect(status(container)).toContain('an account keeps up to 20 plans'));
		expect(tabs()).toEqual(['Plan 1 *']);
		expect(savedPlans(storage)).toHaveLength(1);
	});

	it('"Use what I have": another plan does not show the result of the one before', async () => {
		const result = planFromStock({
			ctx: plannerContext(plannerData(), 7),
			totalSlots: 11,
			stock: { [CARBON_POLYMERS]: 20_000, 16655: 20_000 },
			ownedFormulas: { [CRYSTALLINE_CARBONIDE]: 2 }
		});
		let runs = 0;
		const planStock: StockPlanner = () => (++runs === 1 ? Promise.resolve(result) : new Promise(() => {}));
		const { container } = render(Planner, {
			props: { data: plannerData(), storage: stored(stateWith({ mode: 'stock' })), planStock }
		});
		await waitFor(() => expect(container.querySelector('[data-stock-results]')).not.toBeNull());
		await click('Duplicate');
		expect(container.querySelector('[data-stock-results]')).toBeNull();
		expect(text(container.querySelector('[data-stock-status]'))).toBe('Planning…');
	});

	it('a browser entry identical to the account plan is the same plan', async () => {
		const storage = stored(stateWith({ slots: 40 }));
		const plan = accountPlan({ id: 'p1', name: 'Plan 1' });
		await setup(storage, null, 40, plannerData({ savedPlans: [plan] }));
		expect(tabs()).toEqual(['Plan 1 (on your account) *']);
		expect(savedPlans(storage)).toEqual([]);
	});

	it('a browser copy of a plan that is on the account opens as its own plan', async () => {
		const storage = stored(stateWith({ slots: 40 }));
		await setup(storage, null, 40, plannerData({ savedPlans: [accountPlan({ id: 'p1' })] }));
		expect(tabs()).toEqual(['Moon goo (on your account) *', 'Plan 1']);
		expect(savedPlans(storage)).toHaveLength(1);
		expect(savedPlans(storage)[0].id).not.toBe('p1');
	});

	it('says when the browser cannot store the plan', async () => {
		const storage = stored(stateWith({}));
		const { container } = await setup(storage);
		storage.setItem = () => {
			throw new Error('QuotaExceededError');
		};
		await setSlots('60');
		expect(status(container)).toContain('Not saved. This browser refuses to store it');
	});
});
