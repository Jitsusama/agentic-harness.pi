/**
 * What a look may open, by its kind: the one rule show_person holds a
 * look's target to, and a look read from outside is held to as well, so
 * the person's launcher never opens a target that rule would refuse.
 */

import { isSessionId } from "../../core/session/roster.ts";
import { sessionAddress } from "../address.ts";

/**
 * Why show_person refuses `target` for a look of `kind`, or nothing
 * when it opens: a pull request or a page by its web address, a file by
 * its absolute path, so an editor never reads one as an option.
 */
export function targetRefusal(
	kind: string,
	target: string,
): string | undefined {
	if ((kind === "pr" || kind === "page") && !/^https?:\/\//.test(target)) {
		return `A ${kind === "pr" ? "pull request" : "page"} opens by its URL.`;
	}
	if (kind === "file" && !target.startsWith("/")) {
		return "A file opens by its absolute path.";
	}
	return undefined;
}

/**
 * How the last sentence of a look's refusal opens: the call that takes
 * the look, by the tool's name and the part to change, so a session
 * refused is told what to send next and never left with the rule alone.
 */
export const CALL_AGAIN = "Call show_person again with";

/**
 * What a look's target is said as in that call, by the look's kind. A
 * terminal's says both names show_person takes: any session's id, and
 * for the session's own terminal the mesh address it signs with, the
 * one name of itself a session is told.
 */
const TARGET_SAID: Readonly<Record<string, string>> = {
	pr: "the pull request's URL, beginning https://",
	page: "the page's URL, beginning https://",
	file: "the file's absolute path, beginning with a slash",
	diff: "the diff's URL, beginning https://, or its file's absolute path, beginning with a slash",
	terminal:
		"the session's id, or this session's own mesh address for its own terminal",
};

/** The call that takes a look of `kind` refused for what it opens. */
export function targetCall(kind: string): string {
	// A kind's own entry alone: a word every object carries is no kind.
	const said = Object.hasOwn(TARGET_SAID, kind) ? TARGET_SAID[kind] : undefined;
	return `${CALL_AGAIN} target set to ${said ?? "what it opens"}.`;
}

/** The session saying a look: its id, and the address it signs with. */
export interface Sayer {
	readonly session: string;
	readonly signature: string;
}

/**
 * What a look of `kind` at `target` opens when `sayer` says it: a
 * terminal named by one of the sayer's own mesh addresses, the one it
 * signs with or its session's own, is its own session's, by its id,
 * and anything else is as it was named. A session is told its address
 * on every line of the mesh and its id on none, so a look at its own
 * terminal named the one thing it knew and was refused (10 December).
 * The id is the tool's to hold.
 */
export function ownTerminal(
	kind: string,
	target: string,
	sayer: Sayer,
): string {
	if (kind !== "terminal") return target;
	const named = target.trim().replace(/^@/, "").toUpperCase();
	if (named === "") return target;
	const own = [sayer.signature, sessionAddress(sayer.session)];
	return own.some((address) => address.toUpperCase() === named)
		? sayer.session
		: target;
}

/**
 * Why a look of `kind` read from another machine can't open `target`,
 * or nothing when it can: whatever show_person refuses, and beyond it
 * a diff that is neither a web address nor an absolute path, and a
 * terminal that names no session by its id, since nobody on this
 * machine checked what such a look's session wrote (48BD93D0, 3
 * December, R-room-look-target-unheld).
 */
export function outsideTargetRefusal(
	kind: string,
	target: string,
): string | undefined {
	const refused = targetRefusal(kind, target);
	if (refused) return refused;
	if (kind === "diff" && !/^(?:https?:\/\/|\/)/.test(target)) {
		return "A diff opens by its URL or its absolute path.";
	}
	if (kind === "terminal" && !isSessionId(target)) {
		return "A terminal opens by its session's id.";
	}
	return undefined;
}
