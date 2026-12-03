/**
 * What a look may open, by its kind: the one rule show_person holds a
 * look's target to, and a look read from outside is held to as well, so
 * the person's launcher never opens a target that rule would refuse.
 */

import { isSessionId } from "../../core/session/roster.ts";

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
