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
}

/** Nothing judged yet. */
export function nothingJudged(): Judged {
	return { under: "", notes: new Map() };
}

/** One look's judging of the notes it meets. */
export interface Look {
	/**
	 * Why `note` is held, or null where it isn't: as `judged` holds it,
	 * or by the rule. Undefined, and counted late, where the note is new
	 * and the look's time is up.
	 */
	judge(note: JudgedFact): HeldReason | null | undefined;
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
	return {
		judge(note) {
			const key = digestOf([note.text, note.source ?? "", ...note.tags]);
			// As judged on an earlier look, or earlier in this one where two
			// machines keep the same note.
			let why = before.has(key) ? before.get(key) : met.get(key);
			if (why === undefined) {
				if (elapsed() >= until) {
					late += 1;
					return undefined;
				}
				why = heldFact(note, noToolListed, known)?.reason ?? null;
			}
			met.set(key, why);
			return why;
		},
		end() {
			judged.under = under;
			judged.notes = met;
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
