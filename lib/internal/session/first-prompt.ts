/**
 * Whether pi's own first prompt, the message its command line gave it,
 * has yet to become a run. pi submits it once every extension has
 * started, and refuses it ("Agent is already processing") if a turn is
 * under way by then, so a turn the harness starts in that moment takes
 * its place and the words are lost. On 11-02 at 18:41 a session Reopen
 * Them All started with its carry-on words lost them to the job host's
 * cut-off notice (Y2YBTS [6508f771]). Whatever would start a turn on
 * its own asks this first, and waits or says its piece without a turn.
 *
 * Plain pi reads its command line and process uptime, keeping the slot
 * across reloads. A first prompt pi refused, or one an extension command
 * took, never becomes a run, so its wait is bounded by that uptime.
 *
 * A host admits each conversation's initial words before extension
 * loading, and they stay pending until a run starts or the host has
 * handed them to pi, which bounds the wait without a clock. A window
 * timed from admission closed while two host cases spent 63.5 s and
 * 88.8 s loading their extensions (27 November), so quest-workflow's
 * start said the host's first words too, and the model ran its first
 * command twice.
 */

import { parseArgs } from "@earendil-works/pi-coding-agent";
import { hosted } from "../../core/session/index.ts";
import { firstPromptSlot as slot } from "./first-prompt-slot.ts";

export { firstPromptHandedOn, noteFirstPrompt } from "./first-prompt-slot.ts";

/**
 * How long after the process starts its first prompt may still be on
 * its way. Under load after a boot, 35 reopened sessions took 3 to 7 s
 * from their first log entry to their first prompt (11-02, 18:40).
 */
export const FIRST_PROMPT_MS = 60_000;

/** Whether these command-line words give pi a first prompt. */
export function givesFirstPrompt(args: readonly string[]): boolean {
	try {
		return parseArgs([...args]).messages.length > 0;
	} catch {
		// Words pi's parser can't read: pi refuses them itself, with no prompt.
		return false;
	}
}

/**
 * What these command-line words start pi with, which it submits
 * through the same door as a typed line: whether a first prompt, made
 * of any file's text and the first message, and the messages after
 * it, each submitted whole.
 */
export function startPrompts(args: readonly string[] = process.argv.slice(2)): {
	first: boolean;
	later: readonly string[];
} {
	try {
		const { messages, fileArgs } = parseArgs([...args]);
		return {
			first: messages.length > 0 || fileArgs.length > 0,
			later: messages.slice(1),
		};
	} catch {
		// Words pi's parser can't read: pi refuses them itself, with no prompt.
		return { first: false, later: [] };
	}
}

/** The words a command line handed pi that no reader has taken yet. */
export interface StartWords {
	/** The first message, until it is taken. */
	first?: string;
	/** Whether files were named with it, whose text stands before it. */
	readonly files: boolean;
	/** The messages after it still to be taken. */
	readonly later: string[];
}

/** The words these command-line words hand pi, none taken yet. */
export function startWords(
	args: readonly string[] = process.argv.slice(2),
): StartWords {
	try {
		const { messages, fileArgs } = parseArgs([...args]);
		const [first, ...later] = messages;
		return {
			...(first === undefined ? {} : { first }),
			files: fileArgs.length > 0,
			later,
		};
	} catch {
		// Words pi's parser can't read: pi refuses them itself, with no prompt.
		return { files: false, later: [] };
	}
}

/**
 * Whether `words`, a line pi read, is one of `left`, which holds it no
 * longer: the first message, alone or behind the text of the files
 * named with it, or a message after it. pi submits each once, so a
 * reader that keeps `left` takes the same words read again for
 * somebody's typing. Words handed in on standard input are not known
 * here.
 */
export function takeStartWords(left: StartWords, words: string): boolean {
	const { first } = left;
	if (
		first !== undefined &&
		first !== "" &&
		(words === first || (left.files && words.endsWith(first)))
	) {
		delete left.first;
		return true;
	}
	const at = words === "" ? -1 : left.later.indexOf(words);
	if (at < 0) return false;
	left.later.splice(at, 1);
	return true;
}

/**
 * Whether `words`, a line pi read, is one these command-line words
 * handed it, asked with no memory of what was read before: a line
 * typed later in the same words answers yes too.
 */
export function isStartPrompt(
	words: string,
	args: readonly string[] = process.argv.slice(2),
): boolean {
	return takeStartWords(startWords(args), words);
}

/** Whether the conversation's first prompt is still to become a run. */
export function firstPromptPending(
	args: readonly string[] = process.argv.slice(2),
	upMs: number = process.uptime() * 1000,
): boolean {
	const current = slot();
	if (current.ran) return false;
	if (hosted()) return current.hasInitialWords === true;
	return upMs < FIRST_PROMPT_MS && givesFirstPrompt(args);
}

/** A run started: whatever prompt was first has had its turn. */
export function runStarted(): void {
	slot().ran = true;
}
