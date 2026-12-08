/**
 * A session whose log lost an entry comes back with its core tools.
 *
 * pi sets a resumed session's tools by replaying the system messages
 * on its branch, and the branch is walked back from the leaf through
 * each entry's parent. Only a session's first system message names
 * the tools pi declares by itself. So where one entry is gone, the
 * walk ends there, the replay never reaches that first message, and
 * the session starts without `read`, `bash`, `edit` and `write`; its
 * first run then writes their removal into the log, and every later
 * start replays that. On 8 December a cloud session came back from a
 * restart with no shell or file tools: two writes had run together
 * into one line of its log three days before and swallowed an entry.
 * It had run on with its tools in memory until that start.
 *
 * So when a session starts on a branch whose first entry names a
 * parent the log does not hold, it is given back each tool a fresh
 * session would declare that nothing it can still read ever added:
 * registered, declared directly, and not active. A tool a readable
 * system message added and a later one removed was put down on
 * purpose, and stays down. A start that names its tools itself, by a
 * flag, is left as it asked.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";

/** The custom entry a log gets when its tools are given back. */
export const TOOLS_GIVEN_BACK = "tools-given-back";

/**
 * The parent a branch's first entry names though the log holds no such
 * entry, or undefined for a branch that reaches its log's first entry.
 */
export function missingParent(_branch: readonly unknown[]): string | undefined {
	return undefined;
}

/** Whether a start names its tools itself, by one of pi's flags. */
export function namesItsTools(_argv: readonly string[]): boolean {
	return false;
}

/**
 * Give a session on a broken branch the tools its start could not
 * read, saying so in its window and its log. Returns their names.
 */
export function restoreToolsOfBrokenChain(
	_pi: Pick<
		ExtensionAPI,
		"getActiveTools" | "getAllTools" | "setActiveTools" | "appendEntry"
	>,
	_ctx: Pick<ExtensionContext, "sessionManager" | "hasUI" | "ui">,
	_argv: readonly string[] = process.argv,
): string[] {
	return [];
}
