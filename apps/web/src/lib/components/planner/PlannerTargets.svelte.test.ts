import type { PlanTarget } from '@reactions/engine';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { plannerContext, targetFootprint } from '#lib/planner/plan.js';
import { dataset } from '../../../../../../packages/engine/test/fixtures/dataset';
import { plannerData } from '../../../test/planner';
import PlannerTargets from './PlannerTargets.svelte';

const CRYSTALLINE_CARBONIDE = 46205;

const rows = (container: HTMLElement) => container.querySelectorAll('[data-target-row]');
// Selects are typed as inputs: the workers DOM types make `HTMLSelectElement` unusable; `.value` is shared.
const product = (i: number) =>
	screen.getByRole('combobox', { name: `Product of target ${i}` }) as HTMLInputElement;
const chosen = (select: HTMLElement) => select.querySelector('option:checked')!.textContent;
const lines = (i: number) =>
	screen.getByRole('spinbutton', { name: `Lines of target ${i}` }) as HTMLInputElement;

const planInput = {
	ctx: plannerContext(plannerData(), 7),
	totalSlots: 150,
	targets: [],
	buyInsteadOfBuild: [],
	stock: {},
	ownedFormulas: {},
	dailyVolumes: {}
};

function setup(targets: PlanTarget[] = [{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 2 }]) {
	// State, as in the planner: a target keeps its identity from the first edit on.
	const own = $state({ targets });
	return render(PlannerTargets, {
		props: {
			targets: own.targets,
			reactions: dataset.reactions,
			footprint: (t: PlanTarget) => targetFootprint(planInput, t)
		}
	});
}

const slotsText = (container: HTMLElement, row = 0) =>
	container
		.querySelector(`[data-target-row="${row}"] [data-field="slots"]`)!
		.textContent!.replace(/\s+/g, ' ')
		.trim();
const quantity = (i: number) =>
	screen.getByRole('textbox', { name: `Quantity per cycle of target ${i}` }) as HTMLInputElement;

describe('PlannerTargets', () => {
	it('lists every product in one select, grouped by reactor and tier', async () => {
		setup();
		const select = product(1);
		expect(select.value).toBe(String(CRYSTALLINE_CARBONIDE));
		expect([...select.querySelectorAll('optgroup')].map((g) => g.label)).toEqual([
			'Composite',
			'Composite: Intermediate',
			'Composite: Unrefined',
			'Composite: Unrefined Minerals',
			'Biochemical: Standard',
			'Biochemical: Improved',
			'Biochemical: Strong',
			'Hybrid: Polymers'
		]);
		const composite = select.querySelector('optgroup[label="Composite"]')!;
		expect([...composite.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
			'Crystalline Carbonide',
			'Fullerides',
			'Titanium Carbide'
		]);
		await fireEvent.change(select, { target: { value: '46209' } });
		expect(chosen(product(1))).toBe('Fullerides');
		// The whole name of a product the field may cut.
		expect(product(1).title).toBe('Fullerides');
	});

	it('adds a one-line target and removes rows', async () => {
		const { container } = setup([{ blueprintTypeId: 46209, lines: 2 }]);
		await fireEvent.click(screen.getByRole('button', { name: '+ Add target' }));
		expect(rows(container)).toHaveLength(2);
		expect(lines(2).value).toBe('1');
		expect(chosen(product(2))).toBe('Crystalline Carbonide');
		// The button sits above the list: the focus shows where the new target is.
		await waitFor(() => expect(document.activeElement).toBe(product(2)));

		await fireEvent.click(screen.getByRole('button', { name: 'Remove Fullerides' }));
		expect(rows(container)).toHaveLength(1);
		expect(chosen(product(1))).toBe('Crystalline Carbonide');
		expect(lines(1).value).toBe('1');
		// The keyboard focus goes on to the next row, then to the button that adds one.
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole('button', { name: 'Remove Crystalline Carbonide' })
			)
		);
		await fireEvent.click(document.activeElement!);
		await waitFor(() =>
			expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ Add target' }))
		);
	});

	it('the order helper keeps the target it is for when one before it is removed', async () => {
		setup([
			{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 1, quantity: 10_000 },
			{ blueprintTypeId: 46167, lines: 1, quantity: 5_000 },
			{ blueprintTypeId: 46209, lines: 1, quantity: 3_000 }
		]);
		const total = screen.getByRole('textbox', { name: 'Total needed' }) as HTMLInputElement;
		const target = screen.getByRole('combobox', { name: 'Target of the order' });
		await fireEvent.input(total, { target: { value: '90000' } });
		await fireEvent.change(target, { target: { value: '2' } });
		// An edit of the target keeps it too.
		await fireEvent.change(quantity(3), { target: { value: '4,000' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Remove Crystalline Carbonide' }));
		expect(total.value).toBe('90000');
		await waitFor(() => expect(chosen(target)).toBe('Fullerides'));
		await fireEvent.click(screen.getByRole('button', { name: 'Use' }));
		expect([quantity(1).value, quantity(2).value]).toEqual(['5,000', '90,000']);
	});

	it('keeps lines at 1 or more', async () => {
		setup();
		await fireEvent.change(lines(1), { target: { value: '0' } });
		expect(lines(1).value).toBe('1');
		await fireEvent.change(lines(1), { target: { value: '-5' } });
		expect(lines(1).value).toBe('1');
		await fireEvent.change(lines(1), { target: { value: '' } });
		expect(lines(1).value).toBe('1');
		await fireEvent.change(lines(1), { target: { value: '4' } });
		expect(lines(1).value).toBe('4');
	});

	it('applies lines while they are typed and says when it had to correct them', async () => {
		const { container } = setup();
		await fireEvent.input(lines(1), { target: { value: '1' } });
		expect(slotsText(container)).toBe('3 slots');
		await fireEvent.input(lines(1), { target: { value: '5000' } });
		expect(slotsText(container)).toBe('3 slots');
		await fireEvent.change(lines(1));
		expect(lines(1).value).toBe('1000');
		expect(screen.getByRole('alert').textContent).toBe('Highest is 1,000 lines.');
		await fireEvent.input(lines(1), { target: { value: '2' } });
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it("shows each target's slot footprint", async () => {
		const { container } = setup();
		// 3 slots for one line, 4 for two: the lines share their intermediates, so no figure per line.
		expect(slotsText(container)).toBe('4 slots');
		await fireEvent.change(lines(1), { target: { value: '1' } });
		expect(slotsText(container)).toBe('3 slots');
	});

	it('switches a row to a quantity per cycle and back', async () => {
		const { container } = setup();
		await fireEvent.click(screen.getByRole('button', { name: 'Qty / cycle' }));
		// Starts from what the 2 lines make: 2 × 126 runs × 10,000 units.
		expect(quantity(1).value).toBe('2,520,000');
		expect(screen.queryByRole('spinbutton', { name: 'Lines of target 1' })).toBeNull();

		await fireEvent.change(quantity(1), { target: { value: '35 280 000' } });
		expect(quantity(1).value).toBe('35,280,000');
		expect(slotsText(container)).toBe('56 slots · 28 final');

		await fireEvent.change(quantity(1), { target: { value: 'lots' } });
		expect(quantity(1).value).toBe('35,280,000');
		await fireEvent.change(quantity(1), { target: { value: '0' } });
		expect(quantity(1).value).toBe('35,280,000');
		expect(screen.getByRole('alert').textContent).toContain('like 2,500,000 or 2.5m');
		await fireEvent.change(quantity(1), { target: { value: '2,5m' } });
		expect(quantity(1).value).toBe('2,500,000');

		await fireEvent.click(screen.getByRole('button', { name: 'Lines' }));
		expect(lines(1).value).toBe('2');
		expect(slotsText(container)).toBe('4 slots');
	});

	it('accepts any reaction product as a quantity target, including intermediates', async () => {
		const { container } = setup([{ blueprintTypeId: 46167, lines: 1, quantity: 1_000_000 }]);
		expect(chosen(product(1))).toBe('Carbon Polymers');
		expect(slotsText(container)).toBe('40 slots · 40 final');
	});

	it('derives the quantity per cycle from an order total over N cycles', async () => {
		const { container } = setup([{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 1, quantity: 10_000 }]);
		await fireEvent.input(screen.getByRole('textbox', { name: 'Total needed' }), {
			target: { value: '100,000,001' }
		});
		await fireEvent.input(screen.getByRole('spinbutton', { name: 'Cycles of the order' }), {
			target: { value: '3' }
		});
		expect(container.querySelector('[data-field="perCycle"]')!.textContent).toBe('33,333,334');
		await fireEvent.click(screen.getByRole('button', { name: 'Use' }));
		expect(quantity(1).value).toBe('33,333,334');
	});

	it('invites adding a target when empty', () => {
		const { container } = setup([]);
		expect(rows(container)).toHaveLength(0);
		expect(container.textContent).toContain('No targets yet');
	});

	describe('auto-fill targets', () => {
		const mixed: PlanTarget[] = [
			{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 2 },
			{ blueprintTypeId: 46209, lines: 3, auto: true },
			{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 1, quantity: 12_300, auto: true }
		];
		const autoGroup = (container: HTMLElement) => container.querySelector('[data-auto-targets]');
		const userList = () => screen.getByRole('list', { name: 'Targets' });
		const autoList = () => screen.queryByRole('list', { name: 'Auto-fill targets' });
		const products = (list: HTMLElement | null) =>
			[...(list?.querySelectorAll('[data-target-row]') ?? [])].map((row) =>
				chosen(row.querySelector('select[aria-label^="Product"]')!)
			);

		it("lists them below the user's targets, under a heading of their own, each with what it adds", () => {
			const { container } = setup(mixed);
			expect(products(userList())).toEqual(['Crystalline Carbonide']);
			expect(products(autoList())).toEqual(['Fullerides', 'Crystalline Carbonide']);
			expect(within(autoGroup(container)! as HTMLElement).getByRole('heading').textContent).toBe(
				'Added by auto-fill'
			);
			const amounts = [...autoGroup(container)!.querySelectorAll('[data-field="autoAmount"]')].map((a) =>
				a.textContent!.replace(/\s+/g, ' ').trim()
			);
			expect(amounts[0]).toMatch(/^\+3 lines of Fullerides/);
			expect(amounts[1]).toMatch(/^\+12,300 \/ cycle of Crystalline Carbonide/);
			expect(lines(2).value).toBe('3');
		});

		it('"Clear auto-fill" removes only the auto-fill targets', async () => {
			const { container } = setup(mixed);
			await fireEvent.click(screen.getByRole('button', { name: 'Clear auto-fill' }));
			expect(autoGroup(container)).toBeNull();
			expect(screen.queryByRole('button', { name: 'Clear auto-fill' })).toBeNull();
			expect(products(userList())).toEqual(['Crystalline Carbonide']);
			expect(lines(1).value).toBe('2');
		});

		it("editing an auto-fill target makes it the user's own", async () => {
			const { container } = setup(mixed);
			await fireEvent.change(lines(2), { target: { value: '5' } });
			expect(products(userList())).toEqual(['Crystalline Carbonide', 'Fullerides']);
			expect(products(autoList())).toEqual(['Crystalline Carbonide']);
			expect(lines(2).value).toBe('5');

			// Switching the mode counts as an edit too: the last auto row leaves the group.
			const amount = within(autoList()!).getByRole('group', { name: 'Amount of target 3' });
			await fireEvent.click(within(amount).getByRole('button', { name: 'Lines' }));
			expect(autoGroup(container)).toBeNull();
			expect(products(userList())).toEqual(['Crystalline Carbonide', 'Fullerides', 'Crystalline Carbonide']);
		});

		it('an auto-fill row takes a typed number as a whole: its row moves with the first change', async () => {
			setup(mixed);
			const field = lines(2);
			await fireEvent.input(field, { target: { value: '1' } });
			expect(document.contains(field)).toBe(true);
			expect(products(autoList())).toEqual(['Fullerides', 'Crystalline Carbonide']);
			await fireEvent.input(field, { target: { value: '12' } });
			await fireEvent.change(field);
			expect(products(userList())).toEqual(['Crystalline Carbonide', 'Fullerides']);
			expect(lines(2).value).toBe('12');
		});

		it('removes an auto-fill row like any other', async () => {
			setup(mixed);
			await fireEvent.click(screen.getByRole('button', { name: 'Remove auto-fill Fullerides' }));
			expect(products(autoList())).toEqual(['Crystalline Carbonide']);
			expect(products(userList())).toEqual(['Crystalline Carbonide']);
		});

		it('an opened row does not hand its open state to the one that takes its place', async () => {
			const { container } = setup(mixed);
			container.querySelector<HTMLDetailsElement>('[data-auto] details')!.open = true;
			await fireEvent.click(screen.getByRole('button', { name: 'Remove auto-fill Fullerides' }));
			expect(container.querySelector<HTMLDetailsElement>('[data-auto] details')!.open).toBe(false);
		});

		it('shows the auto-fill group alone when the user has no targets', () => {
			const { container } = setup(mixed.slice(1));
			expect(screen.queryByRole('list', { name: 'Targets' })).toBeNull();
			expect(container.textContent).not.toContain('No targets yet');
			expect(products(autoList())).toEqual(['Fullerides', 'Crystalline Carbonide']);
		});
	});
});
