import type { SubmitFunction } from '$app/forms';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { savePrice } from './save-price.js';

// What the attachment hands to `enhance`, called here with the results SvelteKit would give it.
let submit: SubmitFunction;
vi.mock('#lib/forms.js', () => ({
	enhance: (fn: SubmitFunction) => {
		submit = fn;
		return () => () => {};
	}
}));

type Options = Parameters<Exclude<Awaited<ReturnType<SubmitFunction>>, void>>[0];
const row = (name: string) => `<tr><td><form id="${name}"><input name="unitPrice" /></form></td></tr>`;
const field = (name: string) => document.querySelector<HTMLInputElement>(`#${name} input`)!;
let leave: () => void;

/** Sends the form of `name`: `meanwhile` happens before the answer, `leaves` with the new rows. */
async function save(name: string, { type = 'success', meanwhile = () => {}, leaves = () => {} }) {
	leave = savePrice(() => {})(document.querySelector<HTMLFormElement>(`#${name}`)!) as () => void;
	field(name).focus();
	const done = await submit({} as Parameters<SubmitFunction>[0]);
	meanwhile();
	await (done as (options: Options) => Promise<void>)({
		result: { type },
		// SvelteKit takes the focus away.
		update: async () => {
			leaves();
			(document.activeElement as HTMLElement).blur();
		}
	} as unknown as Options);
}
const drop = (name: string) => {
	document.querySelector(`#${name}`)!.closest('tr')!.remove();
	leave();
};

beforeEach(() => {
	document.body.innerHTML = `<p data-notice tabindex="-1"></p><table><tbody>${['a', 'b', 'c'].map(row).join('')}</tbody></table>`;
});

describe('savePrice', () => {
	it('moves the focus to the price of the row that takes the place of the saved one', async () => {
		await save('b', { leaves: () => drop('b') });
		expect(document.activeElement).toBe(field('c'));
		await save('c', { leaves: () => drop('c') });
		expect(document.activeElement).toBe(field('a'));
	});

	it('does so too when the row leaves after the answer, with the table loading its page again', async () => {
		await save('a', {});
		expect(document.activeElement).toBe(document.body);
		drop('a');
		await tick();
		expect(document.activeElement).toBe(field('b'));
	});

	it('moves it to the notice when no row is left', async () => {
		await save('a', { leaves: () => document.querySelector('table')!.remove() });
		expect(document.activeElement).toBe(document.querySelector('[data-notice]'));
	});

	it('leaves the focus to `enhance` when the user went on to another field or the price was rejected', async () => {
		await save('a', { meanwhile: () => field('c').focus() });
		expect(document.activeElement).toBe(document.body);
		await save('a', { type: 'failure' });
		expect(document.activeElement).toBe(document.body);
	});
});
