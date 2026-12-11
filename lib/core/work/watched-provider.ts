/**
 * A provider as the sweep outside the hosts asks it: each call noted
 * as answered, thrown or hung, a judging held to a clock, and whatever
 * the sweep says of a tree carried on to it. Apart from the script
 * that runs that sweep, which loads providers and says what a run did.
 */

import type { TreeProvider } from "./broker.ts";
import { saysTreeStands, type TreeEndedOptions } from "./tree-ended.ts";

/**
 * Which providers' calls answered, threw or hung this run, by their ids.
 */
export interface ProviderCalls {
	/** Took past their time, so are asked nothing more and left unstamped. */
	hung: Set<string>;
	/** The kinds of call each threw for at least one tree, which is kept. */
	threw: Map<string, Set<CallKind>>;
	/** The kinds of call each answered for at least one tree. */
	answered: Map<string, Set<CallKind>>;
}

/** A provider's two calls a sweep makes for each of its trees. */
type CallKind = "judge" | "take";

/** Notes in `seen` that provider `id` made a call of `kind`. */
export function note(
	seen: Map<string, Set<CallKind>>,
	id: string,
	kind: CallKind,
): void {
	const kinds = seen.get(id) ?? new Set<CallKind>();
	kinds.add(kind);
	seen.set(id, kinds);
}

/**
 * `promise`, unless it takes longer than `ms` to settle, when `late` is
 * told first, so what it started can be stopped.
 */
export async function within<T>(
	ms: number,
	promise: Promise<T>,
	late?: () => void,
): Promise<T> {
	let timer: NodeJS.Timeout | undefined;
	const past = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			late?.();
			reject(new Error(`it gave nothing within ${ms / 1000} s`));
		}, ms);
	});
	try {
		return await Promise.race([promise, past]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * `provider`, noting in `calls` which providers answered, threw or took
 * longer than `withinMs` to judge, so the stamp names only those that
 * judged their trees. A judgement past its time is told to stop, and the rest of
 * the run asks that provider nothing more, so one that hangs costs one
 * wait rather than one for every tree. One that threw is still asked
 * about its other trees, since a single bad tree says nothing of them.
 */
export function watched(
	provider: TreeProvider,
	calls: ProviderCalls,
	withinMs: number,
): TreeProvider {
	const noted = async <T>(
		kind: CallKind,
		options: TreeEndedOptions | undefined,
		call: (options: TreeEndedOptions) => Promise<T>,
	): Promise<T> => {
		if (calls.hung.has(provider.id)) {
			throw new Error(`${provider.id} hung earlier in this sweep`);
		}
		const stop = new AbortController();
		const signal =
			options?.signal === undefined
				? stop.signal
				: AbortSignal.any([options.signal, stop.signal]);
		let late = false;
		try {
			const asked = call({ ...options, signal });
			// A take goes unclocked: one cut off may still be removing the tree,
			// and one that fails leaves its mark stopped for the next sweep or
			// ask to finish, so waiting it out costs nothing a clock would save.
			const answer = await (kind === "take"
				? asked
				: within(withinMs, asked, () => {
						late = true;
						stop.abort();
					}));
			note(calls.answered, provider.id, kind);
			return answer;
		} catch (error) {
			if (late) calls.hung.add(provider.id);
			// A release that says the tree stands took nothing by design:
			// the sweep keeps the tree, and its provider answered.
			else if (kind === "take" && saysTreeStands(error)) {
				note(calls.answered, provider.id, kind);
			} else note(calls.threw, provider.id, kind);
			throw error;
		}
	};
	const { whyKept, releaseNeedsFolder } = provider;
	return {
		id: provider.id,
		specificity: provider.specificity,
		// Carried, so a failed release of a tree whose folder went ends as
		// its provider says it can: finished, or stopped to be released again.
		...(releaseNeedsFolder === undefined ? {} : { releaseNeedsFolder }),
		appliesTo: (repo) => provider.appliesTo(repo),
		ensure: (request, options) => provider.ensure(request, options),
		release: (held, options) =>
			noted("take", options, (given) => provider.release(held, given)),
		...(typeof whyKept !== "function"
			? {}
			: {
					whyKept: (held, options) =>
						noted("judge", options, (given) =>
							whyKept.call(provider, held, given),
						),
				}),
	};
}
