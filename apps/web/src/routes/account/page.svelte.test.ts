import { render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { resetPage, setPage } from '../../test/shims/app/state';
import Page from './+page.svelte';

afterEach(() => resetPage());

const data = {
	user: { characterId: 90000001, name: 'Alpha', isAdmin: false },
	characters: [
		{
			characterId: 90000001,
			name: 'Alpha',
			isLogin: true,
			features: [],
			tokenStatus: 'none' as const,
			lastRefreshedAt: null,
			lastError: null
		},
		{
			characterId: 90000002,
			name: 'Beta',
			isLogin: false,
			features: ['structures' as const],
			tokenStatus: 'ok' as const,
			lastRefreshedAt: Date.UTC(2026, 9, 6, 12),
			lastError: null
		}
	],
	offeredFeatures: ['structures', 'assets', 'corp_assets', 'tracking', 'corp_tracking'],
	createdAt: Date.UTC(2026, 9, 1),
	settingsUpdatedAt: Date.UTC(2026, 9, 6, 12),
	notice: null
};

describe('/account', () => {
	it('lists every character with its controls and the account actions', () => {
		setPage({ url: '/account' });
		const { container } = render(Page, { props: { data, form: null, params: {} } as never });
		expect(
			[...container.querySelectorAll('[data-character]')].map((r) => r.getAttribute('data-character'))
		).toEqual(['90000001', '90000002']);
		expect(screen.getByRole('link', { name: 'Add character' }).getAttribute('href')).toBe(
			'/auth/login?purpose=add_character&returnTo=%2Faccount'
		);
		// The button is the `<summary>` of its confirmation.
		expect(screen.getAllByLabelText(/^Remove /)).toHaveLength(2);
		expect(
			screen.getAllByRole('link', { name: /^Edit permissions of / }).map((a) => a.getAttribute('href'))
		).toEqual(['/account/permissions/90000001', '/account/permissions/90000002']);
		const beta = container.querySelector('[data-character="90000002"]')!;
		expect(beta.querySelector('h3')?.textContent?.trim()).toBe('Beta');
		expect(beta.querySelector('[data-permissions]')?.textContent?.trim()).toBe('Structure markets');
		expect(beta.querySelector('[data-token]')?.textContent).toContain('Token OK');
		expect(container.querySelector('[data-settings-sync]')?.textContent).toContain(
			'Last saved 2026-10-06 12:00 UTC'
		);
		expect(screen.getByRole('link', { name: 'Edit settings' }).getAttribute('href')).toBe('/settings');
		const del = container.querySelector('form[action="?/deleteAccount"]')!;
		expect(del.closest('details')).not.toBeNull();
		expect(del.getAttribute('method')).toBe('POST');
	});

	it('shows action errors and notices', () => {
		render(Page, {
			props: { data: { ...data, notice: 'Character removed.' }, form: null, params: {} } as never
		});
		expect(screen.getByRole('status').textContent).toContain('Character removed.');
	});

	it('shows the permissions notice', () => {
		const notice = 'Permissions updated for Beta. Added: Profit tracking. Removed: Structure markets.';
		render(Page, { props: { data: { ...data, notice }, form: null, params: {} } as never });
		expect(screen.getByRole('status').textContent?.trim()).toBe(notice);
	});
});
