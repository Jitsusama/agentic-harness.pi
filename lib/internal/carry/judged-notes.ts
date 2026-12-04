/**
 * What one reader has judged of the notes other machines keep for a
 * quest, so each note meets the drop rule once and no look at them
 * waits long on it.
 *
 * The files are any machine's to write, and the rule's patterns take a
 * time that grows with the square of a note's length on words written
 * to make them: a megabyte of `user-id-` took 1.1 s on 3 December 2026,
 * and sixteen files may hold sixteen, judged again at every recall
 * (#2632's round, B). So a reader that looks more than once keeps what
 * the rule said of each note, by a digest of its words, and a look
 * judges notes new to it for a bounded time and leaves the rest to the
 * next.
 *
 * A machine that writes its file anew before each look keeps its notes
 * new, and read first it would take every look's time and leave the
 * other machines' notes unread for good (the round on #2723). So the
 * reader also keeps how long each machine's notes took to judge, and
 * a look judges first the machines whose notes took least
 * (`judgedFirst`): the others' notes, once judged, cost nothing, and
 * the one that keeps the rule busy waits behind them.
 *
 * A name is its writer's to choose, and a machine the reader has never
 * met took nothing yet: writing under a new name before each look, one
 * was read first every time (the round on #2735, B). So the reader
 * keeps which machines the last look met, and a look judges those
 * before any it meets for the first time. A machine a look had no time
 * for is met all the same, and so goes ahead of the next new name.
 */

import { createHash } from "node:crypto";
import {
	type HeldReason,
	heldFact,
	type JudgedFact,
} from "../../memory/drop-rule.ts";
import type { KnownSecret } from "../secrets/secrets.ts";
import { noToolListed } from "./notes.ts";

/**
 * How long one look judges notes it hasn't judged before, in
 * milliseconds. Sixteen machines' 448 honest notes each, the most a
 * quest held on 2 December 2026, took 127 ms.
 */
export const SHARED_JUDGING_MS = 250;

/** What the drop rule said of the notes a reader has judged. */
export interface Judged {
	/** A digest of the credentials the judgements were made under. */
	under: string;
	/** Each note by its digest: why it is held, or null where it isn't. */
	notes: Map<string, HeldReason | null>;
	/**
	 * How long judging each machine's notes took, in milliseconds, on
	 * the last look that judged any of them: none for a machine whose
	 * notes that look had all judged before, and what it was before for
	 * one the look's time ran out on with none of its notes judged.
	 */
	took: Map<string, number>;
	/** The machines whose notes the last look met, judged or not. */
	met: Set<string>;
}

/** Nothing judged yet. */
export function nothingJudged(): Judged {
	return { under: "", notes: new Map(), took: new Map(), met: new Set() };
}

/**
 * `machines` in the order a look judges their notes: those the last
 * look met before any met for the first time, and among each those
 * whose notes took least to judge last time first, the rest as they
 * came.
 */
export function judgedFirst<T extends { readonly machine: string }>(
	machines: readonly T[],
	judged: Judged | undefined,
): T[] {
	const fresh = (one: T): number => (judged?.met.has(one.machine) ? 0 : 1);
	const took = (one: T): number => judged?.took.get(one.machine) ?? 0;
	return [...machines].sort(
		(one, other) => fresh(one) - fresh(other) || took(one) - took(other),
	);
}

/** One look's judging of the notes it meets. */
export interface Look {
	/**
	 * Why `note`, which `machine` keeps, is held, or null where it
	 * isn't: as `judged` holds it, or by the rule. Undefined, and
	 * counted late, where the note is new and the look's time is up.
	 */
	judge(note: JudgedFact, machine: string): HeldReason | null | undefined;
	/**
	 * Leaves in what the reader keeps only the notes this look met,
	 * answering what was not read, a sentence without its period, where
	 * its time ran out on any.
	 */
	end(): string[];
}

/**
 * A look that reads from `judged` what was judged under `known`'s same
 * values, judges the rest by their words alone (a file's notes carry no
 * origin) until {@link SHARED_JUDGING_MS} have gone by on `elapsed`'s
 * clock, one of milliseconds that only goes forward and the process's
 * own unless given, and at its end leaves in `judged` the notes it
 * met. A look given no `judged` keeps nothing.
 */
export function lookWith(
	known: readonly KnownSecret[],
	judged: Judged = nothingJudged(),
	elapsed: () => number = () => performance.now(),
): Look {
	const under = digestOf(known.map((secret) => secret.value));
	const before = judged.under === under ? judged.notes : new Map();
	const met = new Map<string, HeldReason | null>();
	const until = elapsed() + SHARED_JUDGING_MS;
	let late = 0;
	/** How long each machine's notes took the rule on this look. */
	const took = new Map<string, number>();
	/** The machines with a note this look had no time for. */
	const unreached = new Set<string>();
	/** The machines a note of whose this look was asked to judge. */
	const seen = new Set<string>();
	/** The machine whose note the rule was last put to, and when. */
	let judging: { machine: string; since: number } | undefined;
	const settle = (now: number): void => {
		if (judging === undefined) return;
		const before = took.get(judging.machine) ?? 0;
		took.set(judging.machine, before + now - judging.since);
		judging = undefined;
	};
	return {
		judge(note, machine) {
			seen.add(machine);
			const key = digestOf([note.text, note.source ?? "", ...note.tags]);
			// As judged on an earlier look, or earlier in this one where two
			// machines keep the same note.
			let why = before.has(key) ? before.get(key) : met.get(key);
			if (why === undefined) {
				const now = elapsed();
				settle(now);
				if (now >= until) {
					late += 1;
					unreached.add(machine);
					return undefined;
				}
				judging = { machine, since: now };
				why = heldFact(note, noToolListed, known)?.reason ?? null;
			}
			met.set(key, why);
			return why;
		},
		end() {
			if (judging !== undefined) settle(elapsed());
			// A machine none of whose notes were reached is no quicker
			// for that: it keeps what its notes took before.
			for (const machine of unreached) {
				const before = judged.took.get(machine);
				if (!took.has(machine) && before !== undefined) {
					took.set(machine, before);
				}
			}
			judged.under = under;
			judged.notes = met;
			judged.took = took;
			judged.met = seen;
			return late === 0
				? []
				: [
						`${late} of the other machines' notes were not read this time: judging them took past the ${SHARED_JUDGING_MS} ms a look gives it, and a later look goes on from there`,
					];
		},
	};
}

/** One digest of `words`, each kept apart from the next by its length. */
function digestOf(words: readonly string[]): string {
	const hash = createHash("sha256");
	for (const word of words) hash.update(`${word.length}:${word}`);
	return hash.digest("base64");
}
