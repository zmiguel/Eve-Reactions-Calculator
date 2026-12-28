import type { AccountPlan, SavedPlan } from './plans';
import { encodeShare } from './state';

/**
 * `conflict`: the account holds another version (`saved`), or no longer holds the plan (`null`).
 * `unanswered`: nobody knows whether the plan was stored.
 */
export type SaveResult =
	| { ok: true; revision: number }
	| { ok: false; conflict: true; saved: AccountPlan | null }
	| { ok: false; conflict: false; message: string; unanswered: boolean };

const TIMEOUT_MS = 10_000;
const NO_ANSWER = 'the server did not answer';

const planUrl = (id: string) => `/planner/plans/${encodeURIComponent(id)}`;

async function failure(response: Response): Promise<string> {
	// The request size limit of `hooks.server.ts` answers in plain text.
	if (response.status === 413) return 'it is too large for your account (shorten the pasted stock)';
	const body = (await response.json().catch(() => null)) as { message?: string } | null;
	return body?.message ?? NO_ANSWER;
}

/** Saves a plan to the account. `revision`: the one this version is based on; `null` = not on the account. */
export async function putAccountPlan(plan: SavedPlan & { revision: number | null }): Promise<SaveResult> {
	try {
		const body = JSON.stringify({
			name: plan.name,
			code: await encodeShare(plan.state),
			revision: plan.revision
		});
		const response = await fetch(planUrl(plan.id), {
			method: 'PUT',
			headers: { 'content-type': 'application/json', accept: 'application/json' },
			body,
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (response.ok) return { ok: true, ...((await response.json()) as { revision: number }) };
		if (response.status === 409)
			return { ok: false, conflict: true, ...((await response.json()) as { saved: AccountPlan | null }) };
		const unanswered = response.status >= 500;
		return { ok: false, conflict: false, message: await failure(response), unanswered };
	} catch {
		return { ok: false, conflict: false, message: NO_ANSWER, unanswered: true };
	}
}

/** Deletes a plan from the account; the reason when that failed, else `null`. */
export async function deleteAccountPlan(id: string): Promise<string | null> {
	try {
		const response = await fetch(planUrl(id), {
			method: 'DELETE',
			headers: { accept: 'application/json' },
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		return response.ok ? null : await failure(response);
	} catch {
		return NO_ANSWER;
	}
}
