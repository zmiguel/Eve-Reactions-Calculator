import { enhance as enhanceForm, type SubmitFunction } from '$app/forms';
import { refreshAll } from '$app/navigation';
import { tick } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { formError } from './form-error.svelte.js';

/**
 * SvelteKit's `enhance` as an attachment: `<form {@attach enhance(submit)}>`, with three differences for
 * every form of the site. A request that fails (offline, a server error) keeps the page and what was typed,
 * and the layout says why: SvelteKit would replace the page by the error page. The keyboard focus stays on the
 * control that sent the form: SvelteKit moves it to the top of the page. And who has opened another page by
 * the time of the answer stays there, unless the form was rejected: SvelteKit returns to the form's page.
 */
export function enhance<
	Success extends Record<string, unknown> | undefined,
	Failure extends Record<string, unknown> | undefined
>(submit?: SubmitFunction<Success, Failure>): Attachment<HTMLFormElement> {
	return enhanceForm<Success, Failure>(async (input) => {
		const sender = document.activeElement;
		formError.message = '';
		const done = await submit?.(input);
		return async (options) => {
			const { result } = options;
			// Meanwhile the user may have gone on to another field.
			const focused = document.activeElement === document.body ? sender : document.activeElement;
			const failed = result.type === 'error';
			// The message of a 5xx, also given when no answer came, says nothing to the reader.
			if (failed) {
				formError.message = result.error.status < 500 ? result.error.message : 'The server did not answer.';
			}
			const update: typeof options.update = async (how) => {
				if (failed) return;
				const left = location.pathname !== input.action.pathname;
				if (left && result.type !== 'failure') await refreshAll();
				else await options.update(left ? { ...how, navigate: true } : how);
			};
			await (done ? done({ ...options, update }) : update());
			await tick();
			if (document.activeElement === document.body && focused instanceof HTMLElement && focused.isConnected) {
				focused.focus({ preventScroll: true });
			}
		};
	});
}
