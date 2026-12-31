import { describe, expect, it } from 'vitest';
import { plannerData } from '../../test/planner';
import type { PlannerData } from './plan';
import { PlanSession } from './planSession.svelte';
import { emptyState, type PlannerState } from './state';

const CRYSTALLINE_CARBONIDE = 46205;
const CARBON_POLYMERS = 16659;
const COBALT = 16640;

function open(overrides: Partial<PlannerState> = {}, data: Partial<PlannerData> = {}) {
	const setup: PlannerState = $state({
		...emptyState(),
		slots: 10,
		targets: [{ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 1 }],
		...overrides
	});
	const loaded = plannerData(data);
	return {
		setup,
		session: new PlanSession(
			() => loaded,
			() => setup
		)
	};
}
const inventory: PlannerData['inventory'] = {
	stock: { [COBALT]: 1_000 },
	formulas: {},
	sources: [],
	oldestSyncAt: null
};

describe('PlanSession', () => {
	it('fills in what a saved plan leaves out from the settings and the defaults', () => {
		const { session, setup } = open();
		expect(session).toMatchObject({
			mode: 'targets',
			cycleDays: 7,
			slotSharing: 'auto',
			stockSource: 'paste',
			useStock: true,
			stockInput: null
		});
		setup.cycleDays = 3.5;
		// 63 runs of 10,000 fit into 3.5 days.
		expect(session.plan.outputsPerCycle[0].quantity).toBe(630_000);
	});

	it('uses the inventory when there is one, the pasted lists otherwise', () => {
		const pasted = { stockText: 'Cobalt\t7' };
		expect(open(pasted, { inventory }).session.stockSource).toBe('account');
		expect(open({ ...pasted, mode: 'stock' }, { inventory }).session.stockInput?.stock).toEqual({
			[COBALT]: 1_000
		});
		const without = open({ ...pasted, mode: 'stock', stockSource: 'account' }).session;
		expect(without.inventoryMissing).toBe(true);
		expect(without.stockInput?.stock).toEqual({ [COBALT]: 7 });
	});

	it('plans the shopping list without the stock only when the plan uses some and it is not subtracted', () => {
		const { session, setup } = open({ stockText: 'Cobalt\t1000' });
		expect(session.hasStock).toBe(true);
		expect(session.shoppingPlan).toBe(session.plan);
		setup.shoppingUseStock = false;
		const cobalt = (plan: typeof session.plan) =>
			plan.horizon.purchases.find((p) => p.typeId === COBALT)!.quantity;
		expect(cobalt(session.shoppingPlan) - cobalt(session.plan)).toBe(1_000);
	});

	it('buys an intermediate or builds it again', () => {
		const { session, setup } = open();
		session.setBuy(CARBON_POLYMERS, true);
		session.setBuy(CARBON_POLYMERS, true);
		expect(setup.buy).toEqual([CARBON_POLYMERS]);
		expect(session.buildBuy.find((i) => i.typeId === CARBON_POLYMERS)?.buy).toBe(true);
		session.setBuy(CARBON_POLYMERS, false);
		expect(setup.buy).toEqual([]);
	});

	it('auto-fill replaces only its own targets; its result goes with the next change', () => {
		const { session, setup } = open();
		session.autoFill();
		expect(setup.targets[0]).toEqual({ blueprintTypeId: CRYSTALLINE_CARBONIDE, lines: 1 });
		expect(setup.targets.slice(1).every((t) => t.auto)).toBe(true);
		expect(session.plan.slotsRemaining).toBeGreaterThanOrEqual(0);
		expect(session.fillResult).toMatchObject({ changed: true });

		const targets = setup.targets.length;
		session.autoFill();
		expect(setup.targets).toHaveLength(targets);
		expect(session.fillResult).toMatchObject({
			changed: false,
			text: 'Nothing changed. These are already the best picks.'
		});

		setup.slots = 11;
		expect(session.fillResult).toBeNull();
	});
});
