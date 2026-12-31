import { untrack } from 'svelte';
import { deleteAccountPlan, putAccountPlan } from './accountPlans';
import {
	ACTIVE_KEY,
	FIRST_PLAN_NAME,
	dropPlan,
	freeName,
	loadPlans,
	storePlan,
	type AccountPlan,
	type PlanStorage,
	type SavedPlan
} from './plans';
import { emptyState, parseState, type PlannerState } from './state';

/** An open plan and where it is kept. */
export interface OpenPlan extends SavedPlan {
	/** `shared`: an opened share link, kept nowhere until its first edit moves it to this browser. */
	place: 'browser' | 'account' | 'shared';
	/** Account revision this version is based on; `null` = not on the account. */
	revision: number | null;
	/** The account does not have the latest edits yet (account plans only). */
	unsaved: boolean;
	/** The request to the account that is running. */
	busy: 'saving' | 'deleting' | null;
	/** Why the last save or delete failed. */
	error: string | null;
	/** Which of the two it was, for "Try again". */
	failed: OpenPlan['busy'];
	/** The account holds another version (`saved`) or lost the plan (`null`); saving waits for a choice. */
	conflict: { saved: AccountPlan | null } | null;
}

/** Edits of an account plan are sent this long after the last one. */
const SAVE_DELAY_MS = 1000;
const NOT_STORED = 'Not saved. This browser refuses to store it because its storage is full or disabled.';

const contentOf = (plan: SavedPlan) => JSON.stringify([plan.name, plan.state]);

/** {@link contentOf} in the field order of a stored plan, to compare with the account's version. */
const storedContentOf = (plan: SavedPlan) => JSON.stringify([plan.name, parseState(plan.state)]);

/** Makes `target` equal to `source` in place: rows of what did not change stay, with a number half typed in them. */
function patch(target: object, source: object) {
	if (Array.isArray(target)) target.length = (source as unknown[]).length;
	const to = target as Record<string, unknown>;
	const from = source as Record<string, unknown>;
	for (const key of Object.keys({ ...to, ...from })) {
		const [now, next] = [to[key], from[key]];
		if (typeof now === 'object' && typeof next === 'object' && now && next) patch(now, next);
		else if (!(key in from)) delete to[key];
		else if (now !== next) to[key] = next;
	}
}

const openPlan = (plan: SavedPlan, place: OpenPlan['place'], revision: number | null = null): OpenPlan => ({
	id: plan.id,
	name: plan.name,
	state: plan.state,
	place,
	revision,
	unsaved: false,
	busy: null,
	error: null,
	failed: null,
	conflict: null
});

const blankPlan = (name = FIRST_PLAN_NAME) =>
	openPlan({ id: crypto.randomUUID(), name, state: emptyState() }, 'browser');

/**
 * The planner's open plans. Each is kept either in this browser (localStorage, written on every edit)
 * or on the account (sent shortly after an edit, refused when another device saved it meanwhile).
 */
export class PlanBook {
	plans = $state<OpenPlan[]>([blankPlan()]);
	#activeId = $state('');
	#store: PlanStorage | undefined;
	/* eslint-disable svelte/prefer-svelte-reactivity -- bookkeeping nothing renders; reactive maps would re-run `track` */
	/** Content of each plan as last stored, sent or opened: only a difference counts as an edit. */
	#seen = new Map<string, string>();
	#timers = new Map<string, ReturnType<typeof setTimeout>>();
	/** Last account request per plan: requests of one plan run one after the other. */
	#tail = new Map<string, Promise<void>>();
	/** Contents of the saves without an answer per plan: each may have reached the account all the same. */
	#unanswered = new Map<string, string[]>();
	/* eslint-enable svelte/prefer-svelte-reactivity */

	readonly active: OpenPlan = $derived(this.plans.find((p) => p.id === this.#activeId) ?? this.plans[0]);
	/** Some edits have not reached the account. */
	readonly unsaved = $derived(this.plans.some((p) => p.unsaved));
	/** Edits that will not reach the account on their own: a failed save or an open conflict. */
	readonly stuck = $derived(this.plans.some((p) => p.unsaved && (p.error || p.conflict)));

	/** Opens the account's and this browser's plans, showing the shared plan or the one shown last. */
	open(store: PlanStorage | undefined, account: readonly AccountPlan[], shared: PlannerState | null) {
		this.#store = store;
		const browser = loadPlans(store).flatMap((plan) => {
			const saved = account.find((p) => p.id === plan.id);
			if (!saved) return [plan];
			// Moved to the account, but the answer never came: the same plan.
			if (contentOf(saved) === contentOf(plan)) {
				dropPlan(store, plan.id);
				return [];
			}
			// Another tab went on editing a plan that was moved to the account: a plan of its own.
			const own = { ...plan, id: crypto.randomUUID() };
			if (storePlan(store, own)) dropPlan(store, plan.id);
			return [own];
		});
		const plans = [
			...account.map((p) => openPlan(p, 'account', p.revision)),
			...browser.map((p) => openPlan(p, 'browser'))
		];
		const names = plans.map((p) => p.name);
		if (shared) {
			const plan = { id: crypto.randomUUID(), name: freeName('Shared plan', names), state: shared };
			plans.push(openPlan(plan, 'shared'));
		}
		if (plans.length === 0) plans.push(blankPlan());
		this.plans = plans;
		for (const plan of plans) this.#seen.set(plan.id, contentOf(plan));
		this.#activeId = shared ? plans.at(-1)!.id : (this.#lastShown() ?? plans[0].id);
	}

	#lastShown(): string | null {
		try {
			return this.#store?.getItem(ACTIVE_KEY) ?? null;
		} catch {
			return null;
		}
	}

	/** Shows a plan; an unedited shared plan is closed. */
	select(id: string) {
		this.plans = this.plans.filter((p) => p.place !== 'shared' || p.id === id);
		this.#activeId = id;
		this.#remember();
	}

	#remember() {
		try {
			this.#store?.setItem(ACTIVE_KEY, this.#activeId);
		} catch {
			// Only the plan shown first after a reload.
		}
	}

	/** Reads every field of `plan` (for an effect) and saves it when an edit changed it; `true` then. */
	track(plan: OpenPlan): boolean {
		const content = contentOf(plan);
		if (content === this.#seen.get(plan.id)) return false;
		this.#seen.set(plan.id, content);
		untrack(() => {
			if (plan.place !== 'account') return this.keepInBrowser(plan);
			plan.unsaved = true;
			plan.error = null;
			if (!plan.conflict) this.#sendLater(plan);
		});
		return true;
	}

	/** Stores a browser or shared plan in this browser. */
	keepInBrowser(plan: OpenPlan) {
		plan.error = storePlan(this.#store, $state.snapshot(plan) as OpenPlan) ? null : NOT_STORED;
		plan.failed = null;
		if (plan.place !== 'shared') return;
		plan.place = 'browser';
		this.#remember();
	}

	/** Another tab wrote to the storage: its version of a plan that is open here too becomes this one. */
	takeStored() {
		for (const stored of loadPlans(this.#store)) {
			const plan = this.plans.find((p) => p.id === stored.id);
			// Edits that could not be stored are only here.
			if (plan?.place !== 'browser' || plan.error === NOT_STORED) continue;
			plan.name = stored.name;
			patch(plan.state, stored.state);
			this.#seen.set(plan.id, contentOf(plan));
		}
	}

	/** Adds a plan in this browser and shows it: blank, or a copy of `source`. */
	add(source?: OpenPlan) {
		const names = this.plans.map((p) => p.name);
		const plan = blankPlan(freeName(source?.name ?? FIRST_PLAN_NAME, names));
		if (source) plan.state = $state.snapshot(source.state) as PlannerState;
		this.plans.push(plan);
		this.#seen.set(plan.id, contentOf(plan));
		this.keepInBrowser(this.plans.at(-1)!);
		this.select(plan.id);
	}

	/** Deletes a plan where it is kept. */
	async remove(plan: OpenPlan): Promise<void> {
		// A move to the account may be under way.
		await this.#tail.get(plan.id);
		if (plan.place !== 'account' && !this.#unanswered.has(plan.id)) {
			dropPlan(this.#store, plan.id);
			this.#close(plan);
			return;
		}
		await this.#request(plan, 'deleting', async () => {
			const error = await deleteAccountPlan(plan.id);
			if (error) {
				plan.error = `Not deleted: ${error}.`;
				return;
			}
			if (plan.place !== 'account') dropPlan(this.#store, plan.id);
			this.#close(plan);
		});
	}

	#close(plan: OpenPlan) {
		clearTimeout(this.#timers.get(plan.id));
		this.#unanswered.delete(plan.id);
		const index = this.plans.findIndex((p) => p.id === plan.id);
		if (index < 0) return;
		const wasActive = this.active.id === plan.id;
		this.plans.splice(index, 1);
		if (this.plans.length === 0) {
			const blank = blankPlan();
			this.#seen.set(blank.id, contentOf(blank));
			this.plans.push(blank);
		}
		if (wasActive) this.select(this.plans[Math.min(index, this.plans.length - 1)].id);
	}

	#sendLater(plan: OpenPlan) {
		clearTimeout(this.#timers.get(plan.id));
		this.#timers.set(
			plan.id,
			setTimeout(() => void this.send(plan), SAVE_DELAY_MS)
		);
	}

	/** Runs an account request of `plan` after its earlier ones. */
	#request(plan: OpenPlan, busy: NonNullable<OpenPlan['busy']>, task: () => Promise<void>): Promise<void> {
		const run = (this.#tail.get(plan.id) ?? Promise.resolve()).then(async () => {
			// Deleted (or closed) while this waited.
			if (!this.plans.some((p) => p.id === plan.id)) return;
			plan.busy = busy;
			await task();
			plan.busy = null;
			plan.failed = plan.error ? busy : null;
		});
		this.#tail.set(plan.id, run);
		return run;
	}

	/** Saves the plan to the account now; a browser plan moves there. */
	send(plan: OpenPlan): Promise<void> {
		clearTimeout(this.#timers.get(plan.id));
		return this.#request(plan, 'saving', async () => {
			if (plan.conflict || (plan.place === 'account' && !plan.unsaved)) return;
			let sent = $state.snapshot(plan) as OpenPlan;
			let result = await putAccountPlan(sent);
			if (!result.ok && result.conflict && result.saved) {
				// The other version is this one's last save, whose answer was lost: go on from it.
				if (this.#unanswered.get(plan.id)?.includes(storedContentOf(result.saved))) {
					plan.revision = result.saved.revision;
					sent = $state.snapshot(plan) as OpenPlan;
					result = await putAccountPlan(sent);
				}
			}
			if (result.ok) {
				this.#unanswered.delete(plan.id);
				plan.revision = result.revision;
				plan.error = null;
				this.#movedToAccount(plan);
				plan.unsaved = contentOf(plan) !== contentOf(sent);
				if (plan.unsaved) this.#sendLater(plan);
			} else if (result.conflict) {
				plan.error = null;
				plan.conflict = { saved: result.saved };
			} else {
				if (result.unanswered) {
					const earlier = this.#unanswered.get(plan.id) ?? [];
					this.#unanswered.set(plan.id, [...earlier, storedContentOf(sent)]);
				}
				plan.error = `Not saved to your account: ${result.message}.`;
			}
		});
	}

	#movedToAccount(plan: OpenPlan) {
		if (plan.place === 'account') return;
		plan.place = 'account';
		dropPlan(this.#store, plan.id);
	}

	/** Sends every waiting edit now. */
	async flush() {
		await Promise.all(this.plans.filter((p) => p.unsaved && !p.conflict).map((p) => this.send(p)));
	}

	/** Conflict: this version replaces the account's (or is saved again when it was deleted there). */
	keepMine(plan: OpenPlan) {
		plan.revision = plan.conflict?.saved?.revision ?? null;
		plan.conflict = null;
		return this.send(plan);
	}

	/** Conflict: the account's version replaces this one (or the plan closes when it was deleted there). */
	takeSaved(plan: OpenPlan) {
		const saved = plan.conflict?.saved;
		if (!saved) return this.#close(plan);
		plan.name = saved.name;
		plan.state = saved.state;
		plan.revision = saved.revision;
		plan.conflict = null;
		plan.unsaved = false;
		this.#movedToAccount(plan);
		this.#seen.set(plan.id, contentOf(plan));
	}
}
