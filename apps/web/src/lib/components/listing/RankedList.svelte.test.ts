import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import RankedList from './RankedList.svelte';
import TabBar from './TabBar.svelte';

describe('RankedList', () => {
	it('renders items with icons and sign colours', () => {
		render(RankedList, {
			title: 'Profit leaders',
			empty: 'Nothing',
			items: [
				{
					key: 1,
					name: 'Up',
					productTypeId: 11,
					value: '+1.00M',
					valueTitle: 'full',
					sign: 1
				},
				{
					key: 2,
					name: 'Down',
					productTypeId: 12,
					value: '-2.00M',
					sign: -1,
					detail: 'Jita'
				}
			]
		});
		expect(screen.getByRole('heading').textContent).toBe('Profit leaders');
		const items = screen.getAllByRole('listitem');
		expect(items.map((li) => li.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
			'Up +1.00M',
			'Down Jita -2.00M'
		]);
		expect(screen.getByText('+1.00M').className).toContain('text-gain');
		expect(screen.getByText('+1.00M').getAttribute('title')).toBe('full');
		expect(screen.getByText('-2.00M').className).toContain('text-loss');
		expect(items[0].querySelector('img')!.getAttribute('loading')).toBe('lazy');
	});

	it('shows the empty text without items', () => {
		render(RankedList, { title: 'Movers', items: [], empty: 'No movers yet.' });
		expect(screen.getByText('No movers yet.')).toBeTruthy();
		expect(screen.queryByRole('list')).toBeNull();
	});
});

describe('TabBar', () => {
	it('marks the active tab and reports selections', async () => {
		const selected: string[] = [];
		render(TabBar, {
			tabs: [
				{ id: '24h', label: '24 hours' },
				{ id: '7d', label: '7 days' }
			],
			active: '24h',
			label: 'Period',
			onselect: (id: string) => selected.push(id)
		});
		expect(screen.getByRole('group').getAttribute('aria-label')).toBe('Period');
		expect(screen.getByRole('button', { name: '24 hours' }).getAttribute('aria-pressed')).toBe('true');
		expect(screen.getByRole('button', { name: '7 days' }).getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(screen.getByRole('button', { name: '7 days' }));
		expect(selected).toEqual(['7d']);
	});

	it('shows count badges without changing the tab names', () => {
		render(TabBar, {
			tabs: [
				{ id: 'single', label: 'Buy inputs', count: 12 },
				{ id: 'chain', label: 'Full chain', count: 4 }
			],
			active: 'single',
			label: 'View',
			onselect: () => {}
		});
		expect(screen.getByRole('button', { name: 'Buy inputs' }).textContent?.replace(/\s+/g, ' ').trim()).toBe(
			'Buy inputs 12'
		);
		expect(screen.getByRole('button', { name: 'Full chain' }).textContent).toContain('4');
	});
});
