/**
 * A round's diff, fitted to what a reviewer can be sent.
 *
 * A round whose prompt passed the most a reviewer can be sent was
 * refused whole, so a change of some hundreds of files could be put
 * to no council at all: one of 884 files made a prompt of 1,203,171
 * characters against the 1,200,000 allowed, and a change no round of
 * ours has read can't be marked as read by us first. Asking about
 * fewer commits is no answer for a change that is one commit.
 *
 * So a prompt past the bound leaves the lines of whole files out
 * until it fits, and says so: to the reviewer, ahead of the diff and
 * where each file would stand, so it reads them in the tree it was
 * given, and to whoever asked, in the round's answer. The ranges a
 * finding may anchor to still name the lines each of those files
 * changed, where a round says them.
 *
 * Files the change adds whole go first, since the tree holds every
 * line of one and nothing is lost by reading it there. A changed
 * file's removed lines are in no tree, so those go only when the
 * added ones weren't enough. Within each, the largest goes first,
 * which leaves the fewest files out.
 */

import type { DiffFile, DiffModel } from "../diff.ts";
import { changeCounts, filePath } from "../diff.ts";
import { MOST_PROMPT_CHARS, tooLargeToAsk } from "./prompt.ts";
import type { RoundGiven } from "./run.ts";

/**
 * What a file's note and the line ahead of the diff may take that its
 * lines didn't, counted against what leaving it out saves. A guess on
 * the large side only costs another pass, since the prompt is made
 * again and measured each time.
 */
const NOTE_ROOM = 400;

/** How many of the files left out a round's answer names. */
const MOST_NAMED = 5;

/** What a prompt maker takes that a fitting changes. */
interface Fittable {
	diff: DiffModel;
	/** The files whose lines are not sent, by path. */
	unsent?: ReadonlySet<string>;
}

/** A prompt that can be sent, and the files whose lines it left out. */
export interface Fitted {
	prompt: string;
	/** In the order they were left out. */
	unsent: readonly string[];
}

/**
 * The prompt `make` gives for `input`, with whole files' lines left
 * out until it is within what a reviewer can be sent. The prompt is
 * still too large when leaving every file's lines out wasn't enough,
 * which is the caller's to refuse.
 */
export function fitToSend<I extends Fittable>(
	input: I,
	make: (input: I & Pick<Fittable, "unsent">) => string,
	_past?: (prompt: string) => number,
): Fitted {
	let prompt = make(input);
	const order = leavingOrder(input.diff.files);
	const unsent: string[] = [];
	while (prompt.length > MOST_PROMPT_CHARS && unsent.length < order.length) {
		let over = prompt.length - MOST_PROMPT_CHARS;
		while (over > 0 && unsent.length < order.length) {
			const next = order[unsent.length];
			if (next === undefined) break;
			unsent.push(next.path);
			over -= next.weight - NOTE_ROOM;
		}
		prompt = make({ ...input, unsent: new Set(unsent) });
	}
	return { prompt, unsent };
}

/**
 * The files whose lines can be left out, in the order they go: those
 * the change adds whole, then the rest, the largest first in each.
 */
function leavingOrder(
	files: readonly DiffFile[],
): { path: string; weight: number }[] {
	return files
		.map((file) => ({
			path: filePath(file),
			weight: weightOf(file),
			added: file.status === "added",
		}))
		.filter(({ weight }) => weight > 0)
		.sort((a, b) => Number(b.added) - Number(a.added) || b.weight - a.weight);
}

/** About how many characters a file's lines take in a prompt. */
function weightOf(file: DiffFile): number {
	let weight = 0;
	for (const hunk of file.hunks) {
		for (const line of hunk.lines) weight += line.text.length + 2;
	}
	return weight;
}

/** What a run records of the files in `unsent`. */
export function unsentGiven(
	_unsent: readonly string[],
	_files: readonly DiffFile[],
): RoundGiven["unsent"] {
	return undefined;
}

/** What a round's answer says of the files `left` records. */
export function saidOfLeftOut(_left: RoundGiven["unsent"]): string | undefined {
	return undefined;
}

/** Why a fitted prompt is still too large to ask, or nothing. */
export function tooLargeFitted(
	fitted: Fitted,
	narrower: string,
): string | undefined {
	return tooLargeToAsk(fitted.prompt, narrower);
}

/**
 * What a round's answer says of the files whose lines it left out, or
 * nothing when it sent them all.
 */
export function saidOfUnsent(
	unsent: readonly string[],
	files: readonly DiffFile[],
): string | undefined {
	if (unsent.length === 0) return undefined;
	const byPath = new Map(files.map((file) => [filePath(file), file]));
	const named = unsent.slice(0, MOST_NAMED).map((path) => {
		const file = byPath.get(path);
		return file === undefined ? path : `${path} (${sizeOf(file)})`;
	});
	const more = unsent.length - named.length;
	const rest = more > 0 ? ` and ${count(more)} more` : "";
	return `The diff was past what a reviewer can be sent, so the lines of ${count(unsent.length)} of its ${count(files.length)} files were left out of it and the reviewers were told to read those in the tree: ${named.join(", ")}${rest}.`;
}

/** A file's status and how many lines the change put in and took out. */
function sizeOf(file: DiffFile): string {
	const { additions, deletions } = changeCounts(file);
	if (file.status === "added") return `added, ${count(additions)} lines`;
	if (file.status === "deleted") return `deleted, ${count(deletions)} lines`;
	return `${file.status}, ${count(additions)} in and ${count(deletions)} out`;
}

/** A count as a person reads one. */
function count(n: number): string {
	return n.toLocaleString("en-CA");
}
