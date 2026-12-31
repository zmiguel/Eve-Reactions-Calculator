import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
	LedgerActionResult,
	LedgerContractRow,
	LedgerPriceView,
	LedgerRow,
	LedgerTradeRow
} from '#lib/ledger/types.js';
import { paginate } from '#lib/paging.js';
import { resetPage, setPage } from '../../../test/shims/app/state';
import LedgerTable from './LedgerTable.svelte';
import PriceSource from './PriceSource.svelte';

const AT = Date.UTC(2026, 9, 12, 12);

const price = (ref: string, overrides: Partial<LedgerPriceView> = {}): LedgerPriceView => ({
	kind: ref.startsWith('transaction:') ? 'transaction' : 'contract_item',
	ref,
	unitPrice: 100,
	total: 1000,
	sourceKind: 'market',
	sourceText: 'Market trade',
	needsReview: false,
	correction: null,
	...overrides
});

const trade = (id: number, overrides: Partial<LedgerTradeRow> = {}): LedgerTradeRow => ({
	kind: 'market',
	transactionId: id,
	at: AT,
	owner: { name: 'Alpha', division: null },
	direction: 'bought',
	typeId: 16634,
	name: 'Atmospheric Gases',
	formula: false,
	quantity: 10,
	grossUnitPrice: 95,
	tax: 0,
	taxSource: 'none',
	brokerFee: 50,
	brokerFeeSource: 'journal',
	price: price(`transaction:${id}`),
	...overrides
});

const contract = (overrides: Partial<LedgerContractRow> = {}): LedgerContractRow => ({
	kind: 'contract',
	contractId: 201,
	at: AT,
	owner: { name: 'Moon Corp', division: null },
	direction: 'buy',
	title: 'Moon goo',
	janiceCode: 'AbC',
	janiceOwn: false,
	titleJanice: true,
	total: 1_000_000,
	itemCount: 2,
	needsReview: true,
	items: [
		{
			typeId: 16634,
			name: 'Atmospheric Gases',
			formula: false,
			quantity: 100,
			incoming: true,
			price: price('contract:201:16634', { sourceKind: 'janice', sourceText: 'Janice appraisal AbC' })
		},
		{
			typeId: 16635,
			name: 'Evaporite Deposits',
			formula: false,
			quantity: 50,
			incoming: true,
			price: price('contract:201:16635', {
				sourceKind: 'review',
				sourceText: 'No reference price',
				needsReview: true,
				correction: { unitPrice: 8000, note: 'Agreed' }
			})
		}
	],
	...overrides
});

const transfer = contract({
	contractId: 202,
	direction: 'transfer',
	title: null,
	janiceCode: null,
	titleJanice: false,
	itemCount: 1,
	needsReview: false,
	items: [
		{ typeId: 16634, name: 'Atmospheric Gases', formula: false, quantity: 5, incoming: null, price: null }
	]
});

const renderTable = (rows: LedgerRow[], form: LedgerActionResult | null = null) =>
	render(LedgerTable, { data: paginate(rows, 1), form }).container;

beforeEach(() => setPage({ url: 'https://reactions.coalition.space/profits/ledger?type=16634&page=2' }));
afterEach(() => resetPage());

describe('PriceSource', () => {
	it.each([
		['market', false, false, 'Market'],
		['market', false, true, 'Estimated fees'],
		['contract_single', false, false, 'Contract'],
		['janice', false, false, 'Janice'],
		['rule_match', false, false, 'Price rule'],
		['rule_outside', true, false, 'Price rule: check'],
		['review', true, false, 'Needs review'],
		['janice', true, false, 'Needs review'],
		['correction', false, false, 'Your correction'],
		['correction', true, false, 'Your correction'],
		['market_fallback', false, false, 'Market estimate'],
		['contract_mixed', false, false, 'Estimated (mixed contract)']
	])(
		'%s (review %s, estimated fees %s) shows "%s" and the full text',
		(kind, needsReview, estimatedFees, label) => {
			const { container } = render(PriceSource, {
				kind,
				needsReview,
				estimatedFees,
				text: 'Full source text'
			});
			expect(container.querySelector('summary [data-pill]')?.textContent).toBe(label);
			expect(container.querySelector('details')?.open).toBe(false);
			expect(container.querySelector('[data-source-text]')?.textContent).toBe('Full source text');
		}
	);

	it('gives each kind of attention its own color: review amber, correction purple, worked out blue, plain gray', () => {
		const tone = (kind: string, needsReview = false, estimatedFees = false) =>
			render(PriceSource, { kind, needsReview, estimatedFees, text: 'x' })
				.container.querySelector('[data-pill]')
				?.getAttribute('data-pill');
		expect([
			tone('review', true),
			tone('correction'),
			tone('market'),
			tone('janice'),
			tone('market', false, true)
		]).toEqual(['amber', 'purple', 'gray', 'blue', 'blue']);
	});

	it('marks an untracked item "Not tracked" in gray, never as needing review, with its own explanation', () => {
		const { container } = render(PriceSource, {
			kind: 'untracked',
			text: 'Stored text',
			lines: ['Broker fee: 1 ISK']
		});
		const pill = container.querySelector('summary [data-pill]')!;
		expect(pill.textContent).toBe('Not tracked');
		expect(pill.getAttribute('data-pill')).toBe('gray');
		const explanation = container.querySelector('[data-source-text]')?.textContent;
		expect(explanation).not.toBe('Stored text');
		expect(container.querySelector('summary')?.getAttribute('title')).toBe(explanation);
		expect(container.querySelectorAll('[data-source-line]')).toHaveLength(0);
	});
});

describe('LedgerTable', () => {
	it('links items to their page and shows the direction, owner and date', () => {
		const container = renderTable([trade(101, { owner: { name: 'Moon Corp', division: 'Industry' } })]);
		const row = container.querySelector('[data-trade="101"]')!;
		expect(row.querySelector('[data-item]')?.getAttribute('href')).toBe('/profits/ledger/16634');
		expect(row.querySelector('[data-direction] [data-pill]')?.textContent).toBe('Bought');
		expect(row.textContent).toContain('Moon Corp · Industry');
		expect(row.querySelector('[data-date]')?.getAttribute('title')).toBe('2026-10-12 12:00 UTC');
	});

	it('explains a trade price: gross price and fees in the title, fee lines in the source', () => {
		const sale = trade(102, {
			direction: 'sold',
			tax: 30,
			taxSource: 'estimated',
			brokerFee: 0,
			brokerFeeSource: 'none'
		});
		const row = renderTable([sale]).querySelector('[data-trade="102"]')!;
		const title = row.querySelector('[data-unit-price]')?.getAttribute('title') ?? '';
		expect(title).toContain('95.00 ISK');
		expect(title).toContain('30.00 ISK');
		expect(row.querySelectorAll('[data-source-line]')).toHaveLength(2);
		// The estimated sales tax marks the unit price and the badge.
		expect(row.querySelector('[data-estimated]')).not.toBeNull();
		expect(row.querySelector('[data-source] [data-pill]')?.textContent).toBe('Estimated fees');
	});

	it('has no sales tax line on purchases and no estimate marker when fees come from the journal', () => {
		const row = renderTable([trade(101)]).querySelector('[data-trade="101"]')!;
		expect(row.querySelectorAll('[data-source-line]')).toHaveLength(1);
		expect(row.querySelector('[data-estimated]')).toBeNull();
	});

	it('offers a correction form that works without JS and keeps the filters and page', () => {
		const row = renderTable([trade(101)]).querySelector('[data-trade="101"]')!;
		const form = row.querySelector<HTMLFormElement>('[data-correct] form')!;
		expect(form.method).toBe('post');
		expect(form.getAttribute('action')).toBe('?/correct&type=16634&page=2');
		const fields = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)]));
		expect(fields).toEqual({ kind: 'transaction', ref: 'transaction:101', unitPrice: '', note: '' });
		expect(row.querySelector('[data-undo]')).toBeNull();
	});

	it('offers Undo for a corrected price and prefills the form with it', () => {
		const corrected = trade(101, {
			price: price('transaction:101', {
				sourceKind: 'correction',
				correction: { unitPrice: 90, note: 'Cash' }
			})
		});
		const row = renderTable([corrected]).querySelector('[data-trade="101"]')!;
		const undo = row.querySelector<HTMLFormElement>('form[data-undo]')!;
		expect(undo.getAttribute('action')).toBe('?/undo&type=16634&page=2');
		expect(row.querySelector<HTMLInputElement>('input[name="unitPrice"]')?.value).toBe('90');
		expect(row.querySelector<HTMLInputElement>('input[name="note"]')?.value).toBe('Cash');
	});

	it('keeps what is typed in one correction form when another one is saved or rejected', async () => {
		const table = (saved: LedgerPriceView['correction'], form: LedgerActionResult | null) => ({
			data: paginate([trade(101, { price: price('transaction:101', { correction: saved }) }), trade(102)], 1),
			form
		});
		const { container, rerender } = render(LedgerTable, { props: table(null, null) });
		const input = (id: number, name: string) =>
			container.querySelector<HTMLInputElement>(`[data-trade="${id}"] input[name="${name}"]`)!;
		await fireEvent.input(input(102, 'unitPrice'), { target: { value: '222' } });
		await fireEvent.input(input(102, 'note'), { target: { value: 'B' } });
		await rerender(table({ unitPrice: 111, note: 'A' }, { action: 'correct', ref: 'transaction:101' }));
		expect(input(101, 'unitPrice').value).toBe('111');
		expect([input(102, 'unitPrice').value, input(102, 'note').value]).toEqual(['222', 'B']);

		const rejected = (id: number, unitPrice: string): LedgerActionResult => ({
			action: 'correct',
			ref: `transaction:${id}`,
			error: 'Nope.',
			values: { unitPrice, note: '' }
		});
		await rerender(table(null, rejected(102, '2x')));
		await rerender(table(null, rejected(101, '1x')));
		expect([input(101, 'unitPrice').value, input(102, 'unitPrice').value]).toEqual(['1x', '2x']);
		expect(container.querySelectorAll('details[data-correct][open]')).toHaveLength(2);
	});

	it('does not offer corrections on transfer trades', () => {
		const row = renderTable([trade(103, { direction: 'transfer' })]).querySelector('[data-trade="103"]')!;
		expect(row.querySelector('form')).toBeNull();
		expect(row.querySelector('[data-direction] [data-pill]')?.textContent).toBe('Transfer');
	});

	it('shows a contract as one row with its item count, title and Janice link, items folded below', () => {
		const container = renderTable([contract()]);
		const row = container.querySelector('[data-contract="201"]')!;
		expect(row.querySelector('[data-contract-label]')?.textContent?.replace(/\s+/g, ' ')).toBe(
			'Contract · 2 items'
		);
		expect(row.querySelector('[data-title]')?.textContent).toBe('Moon goo');
		expect(row.querySelector('[data-janice]')?.getAttribute('href')).toBe('https://janice.e-351.com/a/AbC');
		expect(row.querySelector('[data-source] [data-pill]')?.textContent).toBe('Needs review');

		const items = container.querySelector<HTMLDetailsElement>('[data-contract-items="201"] details')!;
		expect(items.open).toBe(false);
		const lines = [...items.querySelectorAll('[data-contract-item]')];
		expect(lines.map((l) => l.querySelector('[data-item]')?.getAttribute('href'))).toEqual([
			'/profits/ledger/16634',
			'/profits/ledger/16635'
		]);
		expect(lines.map((l) => l.querySelector('[data-source] [data-pill]')?.textContent)).toEqual([
			'Janice',
			'Needs review'
		]);
		// Each priced item has its own correction form; the corrected one also Undo.
		expect(lines.map((l) => l.querySelector<HTMLInputElement>('input[name="ref"]')?.value)).toEqual([
			'contract:201:16634',
			'contract:201:16635'
		]);
		expect(lines.map((l) => l.querySelector('form[data-undo]') !== null)).toEqual([false, true]);
	});

	it('opens the items and the form of a rejected item correction, with its error', () => {
		const container = renderTable([contract()], {
			action: 'correct',
			ref: 'contract:201:16635',
			error: 'Enter a unit price of 0 ISK or more.'
		});
		expect(container.querySelector<HTMLDetailsElement>('[data-contract-items="201"] details')?.open).toBe(
			true
		);
		const line = container.querySelector('[data-contract-item="16635"]')!;
		expect(line.querySelector<HTMLDetailsElement>('[data-correct]')?.open).toBe(true);
		expect(line.querySelector('[data-form-error]')?.textContent).toBe('Enter a unit price of 0 ISK or more.');
		expect(
			container.querySelector<HTMLDetailsElement>('[data-contract-item="16634"] [data-correct]')?.open
		).toBe(false);
	});

	it('offers a Janice link form on a priced contract that works without JS', () => {
		const container = renderTable([contract()]);
		const box = container.querySelector('[data-contract-items="201"] [data-contract-janice]')!;
		const apply = box.querySelector<HTMLFormElement>('form[data-janice-apply]')!;
		expect(apply.method).toBe('post');
		expect(apply.getAttribute('action')).toBe('?/contractJanice&type=16634&page=2');
		const fields = Object.fromEntries([...new FormData(apply)].map(([k, v]) => [k, String(v)]));
		expect(fields).toEqual({ ref: 'contract:201', link: '' });
		// The appraisal comes from the title: nothing of the user's to remove.
		expect(box.querySelector('form[data-janice-remove]')).toBeNull();
	});

	it("offers to remove the user's appraisal and names it on the contract", () => {
		const container = renderTable([contract({ janiceCode: 'XyZ9', janiceOwn: true })]);
		const remove = container.querySelector<HTMLFormElement>('form[data-janice-remove]')!;
		expect(remove.getAttribute('action')).toBe('?/removeContractJanice&type=16634&page=2');
		expect(new FormData(remove).get('ref')).toBe('contract:201');
		expect(container.querySelector('[data-contract="201"] [data-janice]')?.getAttribute('href')).toBe(
			'https://janice.e-351.com/a/XyZ9'
		);
	});

	it('opens the items of a contract whose Janice link was rejected, with the error and the link typed', () => {
		const container = renderTable([contract()], {
			action: 'contractJanice',
			ref: 'contract:201',
			error: 'Not a link',
			link: 'janice?'
		});
		expect(container.querySelector<HTMLDetailsElement>('[data-contract-items="201"] details')?.open).toBe(
			true
		);
		const box = container.querySelector('[data-contract-janice="201"]')!;
		expect(box.querySelector('[data-form-error]')?.textContent).toBe('Not a link');
		expect(box.querySelector<HTMLInputElement>('input[name="link"]')?.value).toBe('janice?');
	});

	it('shows transfer contracts without prices or forms', () => {
		const container = renderTable([transfer]);
		expect(container.querySelector('[data-contract="202"] [data-direction] [data-pill]')?.textContent).toBe(
			'Transfer'
		);
		expect(container.querySelector('[data-contract-items="202"] form')).toBeNull();
	});

	it('links a transferred item only when its page lists it', () => {
		const items = transfer.items.map((i) => ({ ...i, unlisted: true }));
		expect(renderTable([transfer]).querySelector('[data-item="16634"]')).not.toBeNull();
		const container = renderTable([{ ...transfer, items }]);
		expect(container.querySelector('[data-item="16634"]')).toBeNull();
		expect(container.querySelector('[data-item-name="16634"]')).not.toBeNull();
	});

	it('shows an untracked trade without a price, an estimate marker or a correction form', () => {
		const untracked = trade(106, {
			brokerFeeSource: 'estimated',
			price: price('transaction:106', { sourceKind: 'untracked', sourceText: 'Not tracked' })
		});
		const row = renderTable([untracked]).querySelector('[data-trade="106"]')!;
		expect(row.hasAttribute('data-untracked')).toBe(true);
		expect(row.querySelector('[data-source]')?.getAttribute('data-source')).toBe('untracked');
		expect(row.querySelector('[data-unit-price]')).toBeNull();
		expect(row.querySelectorAll('[data-isk="none"]')).toHaveLength(2);
		expect(row.querySelector('[data-estimated]')).toBeNull();
		expect(row.querySelector('form, [data-correct]')).toBeNull();
		expect(row.querySelector('[data-item]')).toBeNull();
		expect(row.querySelector('[data-item-name]')?.textContent?.trim()).toBe('Atmospheric Gases');
	});

	it('shows untracked contract items without a price or form, and badges the contract by its tracked items', () => {
		const mixed = contract({
			contractId: 205,
			needsReview: false,
			items: [
				{
					typeId: 4405,
					name: 'Drone Damage Amplifier II',
					formula: false,
					quantity: 1,
					incoming: true,
					price: price('contract:205:4405', { sourceKind: 'untracked', sourceText: 'Not tracked' })
				},
				{
					typeId: 16634,
					name: 'Atmospheric Gases',
					formula: false,
					quantity: 10,
					incoming: true,
					price: price('contract:205:16634', { sourceKind: 'contract_mixed', sourceText: 'Estimated' })
				}
			]
		});
		const container = renderTable([mixed]);
		expect(container.querySelector('[data-contract="205"] [data-source]')?.getAttribute('data-source')).toBe(
			'contract_mixed'
		);
		const module = container.querySelector('[data-contract-item="4405"]')!;
		expect(module.hasAttribute('data-untracked')).toBe(true);
		expect(module.querySelector('[data-source]')?.getAttribute('data-source')).toBe('untracked');
		expect(module.querySelectorAll('[data-isk="none"]')).toHaveLength(2);
		expect(module.querySelector('form, [data-correct]')).toBeNull();
		const tracked = container.querySelector('[data-contract-item="16634"]')!;
		expect(tracked.hasAttribute('data-untracked')).toBe(false);
		expect(tracked.querySelector('[data-correct]')).not.toBeNull();
	});

	it('badges a contract of only untracked items "Not tracked", not "Needs review"', () => {
		const free = contract({
			contractId: 206,
			total: 0,
			needsReview: false,
			itemCount: 1,
			items: [
				{
					typeId: 4405,
					name: 'Type 4405',
					formula: false,
					quantity: 1,
					incoming: true,
					price: price('contract:206:4405', { sourceKind: 'untracked', unitPrice: 0, total: 0 })
				}
			]
		});
		const container = renderTable([free]);
		const pill = container.querySelector('[data-contract="206"] [data-source] [data-pill]');
		expect(pill?.textContent).toBe('Not tracked');
		const line = container.querySelector('[data-contract-item="4405"]')!;
		expect(line.querySelector('[data-item]')).toBeNull();
		expect(container.querySelector('[data-contract-items="206"] form')).toBeNull();
	});
});
