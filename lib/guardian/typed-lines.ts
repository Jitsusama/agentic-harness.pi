/**
 * The lines the person typed to a session, kept for a guard that
 * takes one as their yes. Whoever hears what is typed decides whose
 * words they are and keeps them here (`review-integration/typed.ts`:
 * interactive input in the person's own window, never a start prompt,
 * a relayed message or a command to pi); a guard only reads.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { sessionSlot } from "../core/session/index.ts";

/** A line the person typed, when, and the command it has run. */
export interface KeptLine {
	readonly text: string;
	readonly at: number;
	ran?: string;
	/** Whether a panel's answer spent it, not an order read in it. */
	answered?: boolean;
}

/** How many lines are kept, the newest. */
const LINES_MOST = 20;

function kept(session: ExtensionContext): KeptLine[] {
	return sessionSlot<KeptLine[]>("pi:persons-typed-lines", session, () => []);
}

/** Keep `text`, which the person typed in `session` at `at`. */
export function keepTypedLine(
	session: ExtensionContext,
	text: string,
	at: number,
): void {
	const lines = kept(session);
	lines.push({ text, at });
	if (lines.length > LINES_MOST) lines.shift();
}

/** The lines the person typed in `session`, oldest first. */
export function typedLines(session: ExtensionContext): readonly KeptLine[] {
	return [...kept(session)];
}

/**
 * Mark the lines of `session` typed at `ats` as having run `command`,
 * so a guard takes none of them as a yes to another: one order is
 * one command, though the same command may run on it again.
 */
export function spendTypedLines(
	session: ExtensionContext,
	ats: readonly number[],
	command: string,
): void {
	for (const line of kept(session))
		if (ats.includes(line.at)) line.ran ??= command;
}

/**
 * Mark every line of `session` as spent by the person's answer at a
 * panel over `command`, which a line that has run nothing is marked
 * as having run. What they said there, yes or no, is newer than any
 * line typed before it, so none of those is their yes to a command
 * that comes after: not even to the one a line already ran, run
 * again.
 */
export function answerTypedLines(
	session: ExtensionContext,
	command: string,
): void {
	for (const line of kept(session)) {
		line.ran ??= command;
		line.answered = true;
	}
}

/** Forget what `session` heard typed, as it becomes another session. */
export function forgetTypedLines(session: ExtensionContext): void {
	kept(session).length = 0;
}
