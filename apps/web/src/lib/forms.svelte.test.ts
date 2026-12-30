import type { SubmitFunction } from '$app/forms';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshAllCalls, resetNavigation } from '../test/shims/app/navigation';
import { formError } from './form-error.svelte.js';
import { enhance } from './forms.js';

// What the wrapper hands to SvelteKit, called here with the results SvelteKit would give it.
let submit: SubmitFunction;
vi.mock('$app/forms', () => ({
	enhance: (fn: SubmitFunction) => {
		submit = fn;
		return () => {};
	}
}));

type Options = Parameters<Exclude<Awaited<ReturnType<SubmitFunction>>, void>>[0];
/** SvelteKit's own update: it moves the focus to the body. */
const update = vi.fn(async () => (document.activeElement as HTMLElement).blur());

async function send(result: Options['result'], own?: SubmitFunction, page = location.href) {
	document.body.innerHTML = '<form><button>Save</button></form>';
	const button = document.querySelector('button')!;
	button.focus();
	enhance(own);
	const done = await submit({ action: new URL(page) } as Parameters<SubmitFunction>[0]);
	await (done as (options: Options) => Promise<void>)({ result, update } as unknown as Options);
	return button;
}

afterEach(() => {
	update.mockClear();
	resetNavigation();
	formError.message = '';
});

describe('enhance', () => {
	it('keeps the focus on the control that sent the form', async () => {
		const button = await send({ type: 'success', status: 200, location: '/settings' });
		expect(update).toHaveBeenCalledOnce();
		expect(document.activeElement).toBe(button);
		expect(formError.message).toBe('');
	});

	it('gives the focus back to the field the user went on to meanwhile', async () => {
		await send({ type: 'success', status: 200, location: '/settings' }, () => {
			document.body.insertAdjacentHTML('beforeend', '<input />');
			document.querySelector('input')!.focus();
		});
		expect(document.activeElement).toBe(document.querySelector('input'));
	});

	it('leaves who went to another page there, with fresh data; only a rejected form takes them back', async () => {
		const form = 'http://localhost/account/tracking?/period';
		await send({ type: 'success', status: 200, location: '/account/tracking' }, undefined, form);
		expect([update.mock.calls.length, refreshAllCalls.length]).toEqual([0, 1]);
		await send({ type: 'failure', status: 400, location: '/account/tracking' }, undefined, form);
		expect([update.mock.calls, refreshAllCalls.length]).toEqual([[[{ navigate: true }]], 1]);
	});

	it.each([
		[500, 'Internal Error', 'The server did not answer.'],
		[403, 'Admins only.', 'Admins only.']
	])('keeps the page after error %i and says why', async (status, answer, message) => {
		const settled = vi.fn();
		await send({ type: 'error', error: { status, message: answer } }, () => async (options) => {
			await options.update();
			settled();
		});
		expect(settled).toHaveBeenCalledOnce();
		expect(update).not.toHaveBeenCalled();
		expect(formError.message).toBe(message);
	});
});
