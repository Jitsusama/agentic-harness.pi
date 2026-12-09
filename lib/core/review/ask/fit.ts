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
 * given; on the round's run, so its answer says it whoever reads the
 * run and whenever; and in a refusal, where leaving every file's out
 * wasn't enough. The ranges a finding may anchor to still name the
 * lines each of those files changed, where a round says them.
 *
 * Files the change adds whole go first, the largest first, since the
 * tree holds every line of one and nothing is lost by reading it
 * there. A changed file's removed lines are in no tree, so those go
 * only where the added ones can't make up what is over, and then
 * ahead of them and only as far as they fall short: one huge
 * rewritten file, a lockfile say, then costs the round its own lines
 * and not every new file's as well. A file lighter than the note that
 * would stand for it stays, since leaving it out saves nothing.
 *
 * The bound is the caller's to give: a council whose reviewers a room
 * would take is fitted to what a room's start carries, which is less
 * than a reviewer can be sent, so a fitted round isn't left between
 * the two with no room to run on.
 */

import { count } from "../../result/counts.ts";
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

/** A file whose lines can be left out, and what that saves. */
interface Leavable {
	path: string;
	saves: number;
	added: boolean;
}

/** How far `prompt` is past what a reviewer can be sent. */
function pastMost(prompt: string): number {
	return prompt.length - MOST_PROMPT_CHARS;
}

/**
 * The prompt `make` gives for `input`, with whole files' lines left
 * out until `past` says it is no longer over: by default, within what
 * a reviewer can be sent. The prompt is still too large when leaving
 * out every file that saves anything wasn't enough, which is the
 * caller's to refuse ({@link tooLargeFitted}).
 */
export function fitToSend<I extends Fittable>(
	input: I,
	make: (input: I & Pick<Fittable, "unsent">) => string,
	past: (prompt: string) => number = pastMost,
): Fitted {
	let prompt = make(input);
	const files = leavable(input.diff.files);
	const unsent: string[] = [];
	// Made again and measured after each leaving, since what a file's
	// note takes is only guessed at.
	for (
		let over = past(prompt);
		over > 0 && unsent.length < files.length;
		over = past(prompt)
	) {
		const left = files.filter(({ path }) => !unsent.includes(path));
		unsent.push(...nextToLeave(left, over));
		prompt = make({ ...input, unsent: new Set(unsent) });
	}
	return { prompt, unsent };
}

/**
 * The files whose lines can be left out, the largest first: those
 * whose lines take more than the note that would stand for them.
 */
function leavable(files: readonly DiffFile[]): Leavable[] {
	return files
		.map((file) => ({
			path: filePath(file),
			saves: weightOf(file) - NOTE_ROOM,
			added: file.status === "added",
		}))
		.filter(({ saves }) => saves > 0)
		.sort((a, b) => b.saves - a.saves);
}

/**
 * Which of `left`, at least one, go next to make up `over`: the added
 * files, the largest first, after as many of the others as it takes
 * for the added ones to make up the rest.
 */
function nextToLeave(left: readonly Leavable[], over: number): string[] {
	const added = left.filter((file) => file.added);
	const others = left.filter((file) => !file.added);
	const reach = added.reduce((sum, file) => sum + file.saves, 0);
	const going: string[] = [];
	let still = over;
	for (const file of others) {
		if (still <= reach) break;
		going.push(file.path);
		still -= file.saves;
	}
	for (const file of added) {
		if (still <= 0) break;
		going.push(file.path);
		still -= file.saves;
	}
	return going;
}

/** About how many characters a file's lines take in a prompt. */
function weightOf(file: DiffFile): number {
	let weight = 0;
	for (const hunk of file.hunks) {
		for (const line of hunk.lines) weight += line.text.length + 2;
	}
	return weight;
}

/**
 * Why a fitted prompt is still too large to put to a reviewer, or
 * nothing when it can be sent. Where files' lines were left out and
 * it is too large even so, it says that, since the advice to ask
 * about less of the diff would send the person after the wrong thing.
 */
export function tooLargeFitted(
	fitted: Fitted,
	narrower: string,
): string | undefined {
	const why = tooLargeToAsk(fitted.prompt, narrower);
	if (why === undefined || fitted.unsent.length === 0) return why;
	const sized = why.slice(0, why.length - narrower.length);
	return `${sized}That is with the lines of the ${count(fitted.unsent.length)} files it could leave out already left out, so the diff isn't what makes it too large. ${narrower}`;
}

/**
 * What a run records of the files in `unsent`, the paths a fitting
 * left out of the change's `files`, or nothing when it left none.
 */
export function unsentGiven(
	unsent: readonly string[],
	files: readonly DiffFile[],
): RoundGiven["unsent"] {
	if (unsent.length === 0) return undefined;
	const byPath = new Map(files.map((file) => [filePath(file), file]));
	return {
		files: unsent.flatMap((path) => {
			const file = byPath.get(path);
			if (file === undefined) return [];
			const { additions, deletions } = changeCounts(file);
			return [{ path, status: file.status, additions, deletions }];
		}),
		of: files.length,
	};
}

/**
 * What a round's answer says of the files `left` records as left out
 * of what it sent, or nothing when it sent them all.
 */
export function saidOfLeftOut(left: RoundGiven["unsent"]): string | undefined {
	if (left === undefined || left.files.length === 0) return undefined;
	const named = left.files
		.slice(0, MOST_NAMED)
		.map((file) => `${file.path} (${sizeOf(file)})`);
	const more = left.files.length - named.length;
	const rest =
		more > 0
			? ` and ${count(more)} more, each named in the round's record`
			: "";
	// The tree is at the head, so it holds no line the change took out.
	const taken = left.files.some((file) => file.deletions > 0);
	const unheld = taken
		? ", which holds what the change put in: the lines it took out of these were in front of nobody"
		: "";
	return `What the round sent was past what a reviewer can be sent, so the lines of ${count(left.files.length)} of the change's ${count(left.of)} files were left out of it: ${named.join(", ")}${rest}. The reviewers were told to read each in the tree they were given${unheld}.`;
}

/** A file's status and how many lines the change put in and took out. */
function sizeOf(
	file: NonNullable<RoundGiven["unsent"]>["files"][number],
): string {
	const { status, additions, deletions } = file;
	if (status === "added") return `added, ${count(additions)} lines`;
	if (status === "deleted") return `deleted, ${count(deletions)} lines`;
	return `${status}, ${count(additions)} in and ${count(deletions)} out`;
}
