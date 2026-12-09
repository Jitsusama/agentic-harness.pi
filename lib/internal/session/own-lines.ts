/**
 * One record of the lines the person said to sessions on this machine,
 * written as each is read.
 *
 * A person's line was kept only in the log of the session it was said
 * to: thousands of files, each in pi's own shape, so "what did I ask
 * for yesterday, and where" meant reading every one. Here each line is
 * appended as pi reads it to one file a day:
 * `<state>/own-lines/<local date>-from-<machine>.jsonl`, a JSON line
 * holding when, the session's id and the address it always has, the
 * quest it had loaded or `null`, the machine, and the words whole.
 *
 * The words may hold a secret, as a session's log may, so the folder is
 * the account's alone (0700, each file 0600), it is one of a realm's own
 * folders, and nothing sends it anywhere. It is no proof of who wrote a
 * line: any process of the account can append to it, as it can to a
 * session's log. A line that can't be written is dropped, and never
 * fails the prompt it was said in.
 */

/** One line the person said, as the record keeps it. */
export interface OwnLine {
	/** When pi read it, in milliseconds since the epoch. */
	readonly at: number;
	/** The id of the session it was said to. */
	readonly session: string;
	/** The id of the quest that session had loaded, when it had one. */
	readonly quest?: string;
	/** This machine, as its realm names it. */
	readonly machine: string;
	/** What was said, whole. */
	readonly words: string;
}

/** The file of `folder` that keeps `machine`'s lines of the day of `at`. */
export function ownLinesFile(
	_folder: string,
	_machine: string,
	_at: number,
): string {
	return "";
}

/**
 * Append `line` to its day's file in `folder`, making both where they
 * are missing. Whether it was written whole.
 */
export function keepOwnLine(_folder: string, _line: OwnLine): boolean {
	return false;
}
