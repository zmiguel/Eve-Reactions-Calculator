import { render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { resetPage, setPage } from '../../test/shims/app/state';
import TabBarNav from './TabBarNav.svelte';

afterEach(() => resetPage());

describe('TabBarNav', () => {
	it.each([
		['/', ['Home']],
		['/hybrid/fullerene-intercalated-graphite', ['Reactions']],
		['/profits/ledger', ['Profits']],
		['/about', []]
	])('marks the section of %s as current', (path, labels) => {
		setPage({ url: path });
		render(TabBarNav);
		const current = screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
		expect(current.map((a) => a.textContent!.trim())).toEqual(labels);
	});
});
