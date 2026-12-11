/**
 * What stands on a repository's origin besides its trunk, and what
 * became of each: a census, never an act.
 *
 * A merge and a close by the review tools end the branch they settled
 * (merged-ending.ts, closed-ending.ts), and a sweep reads no remote. So
 * a branch pushed and never proposed, and a draft nobody closed, stand
 * on origin for good, and nothing said how many: on 11 December 2026
 * one repository held 136, 96 of them a week or more old with nothing
 * merged. Tidy says them, so whoever asks what is spent sees the pile
 * a local listing can't show.
 */

import type { Exec } from "../exec/index.ts";

/** A change that names a branch as its head, as its host lists it. */
export interface StandingChange {
	readonly number: number;
	readonly state: "open" | "closed" | "merged";
	readonly draft: boolean;
	/** The commit the change's head stood at when its host last saw it. */
	readonly head: string;
}

/** One branch standing on origin. */
export interface StandingBranch {
	readonly name: string;
	readonly sha: string;
	/** When its tip was committed, as its host says it. */
	readonly committed: string;
	readonly changes: readonly StandingChange[];
}

/** One branch of the census, as tidy's stored listing holds it. */
export interface StandingRecord {
	readonly what: string;
	readonly verdict: "can go" | "decide" | "kept";
	readonly why: string;
}

/** The census: its lines for a reader, and a record for each branch. */
export interface StandingCensus {
	readonly lines: readonly string[];
	readonly records: readonly StandingRecord[];
}

/** How old a tip is before a branch nothing proposes is a person's call. */
export const RESTED_MS = 7 * 24 * 60 * 60_000;

/**
 * What stands on origin besides `trunk`, counted by what became of each
 * branch's change, with the tips over a week old at `now` counted apart.
 */
export function standingCensus(
	_branches: readonly StandingBranch[],
	_at: { readonly trunk: string; readonly now: number },
): StandingCensus {
	return { lines: [], records: [] };
}

/**
 * The branches `checkout`'s origin holds, with the changes naming each
 * as their head, in one listing; or why there is none.
 */
export async function standingBranches(
	_exec: Exec,
	_checkout: string,
): Promise<readonly StandingBranch[] | string> {
	return "not read yet";
}
