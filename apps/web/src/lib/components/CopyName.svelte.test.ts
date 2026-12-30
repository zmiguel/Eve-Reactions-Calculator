import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CopyName from './CopyName.svelte';

const clipboard = (writeText: () => Promise<void>) =>
	vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

describe('CopyName', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('copies the name and says so', async () => {
		const writeText = vi.fn(() => Promise.resolve());
		clipboard(writeText);
		render(CopyName, { name: 'Titanium Chromide' });
		await fireEvent.click(screen.getByRole('button', { name: 'Copy Titanium Chromide' }));
		expect(writeText).toHaveBeenCalledWith('Titanium Chromide');
		expect((await screen.findByText('Copied')).getAttribute('role')).toBe('status');
	});

	it('says when the clipboard is unavailable', async () => {
		clipboard(() => Promise.reject(new Error('denied')));
		render(CopyName, { name: 'Titanium Chromide' });
		await fireEvent.click(screen.getByRole('button'));
		await screen.findByText(/select the name/);
	});
});
