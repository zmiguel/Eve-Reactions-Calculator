import { tick } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { enhance } from '#lib/forms.js';

const FOLLOWING = 4;

/**
 * `enhance` for the forms of "Missing prices". A saved price leaves the list, at once or when the table has
 * loaded its page again: the keyboard focus then goes to the price field of the row now in that place, or to
 * the notice when no row is left. A field the user went on to meanwhile keeps the focus.
 */
export const savePrice =
	(sending: (busy: boolean) => void): Attachment<HTMLFormElement> =>
	(form) => {
		const table = form.closest('table')!;
		const prices = () =>
			table.isConnected ? [...table.querySelectorAll<HTMLElement>('input[name="unitPrice"]')] : [];
		/** Where the row stands among the price fields of the table; null until its price is saved. */
		let place: number | null = null;
		const focusPlace = () => {
			if (place === null || form.isConnected || document.activeElement !== document.body) return;
			const left = prices();
			(left[place] ?? left.at(-1) ?? document.querySelector<HTMLElement>('[data-notice]'))?.focus();
		};

		const detach = enhance(() => {
			sending(true);
			return async ({ result, update }) => {
				const row = form.closest('tr')!;
				const index = prices().findIndex((p) => row.compareDocumentPosition(p) & FOLLOWING);
				const held = document.activeElement;
				// Takes the focus away from every field; `enhance` gives it back to one that is still there.
				await update({ reset: false, navigate: false });
				sending(false);
				if (result.type !== 'success') return;
				place = index;
				if (held === document.body || !held?.isConnected) focusPlace();
			};
		})(form);

		return () => {
			detach?.();
			void tick().then(focusPlace);
		};
	};
