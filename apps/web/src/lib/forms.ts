import { enhance as enhanceAction, type SubmitFunction } from '$app/forms';
import { fromAction, type Attachment } from 'svelte/attachments';

/** SvelteKit's `enhance` form action as an attachment: `<form {@attach enhance(submit)}>`. */
export function enhance<
	Success extends Record<string, unknown> | undefined,
	Failure extends Record<string, unknown> | undefined
>(submit?: SubmitFunction<Success, Failure>): Attachment<HTMLFormElement> {
	return fromAction(enhanceAction<Success, Failure>, () => submit);
}
