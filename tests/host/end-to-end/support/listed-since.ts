/**
 * Which conversation a host lists now that it didn't before. A case
 * that opens one and attaches to it before its screen exists reads the
 * host's list for it, and a host lists its conversations oldest first:
 * where an earlier case, or an earlier asking of the same case, left
 * one behind, the first listed is that one, not the one just opened.
 */

/** The first of `now` that `before` doesn't hold, or nothing yet. */
export function listedSince(
	before: readonly string[],
	now: readonly { readonly sessionId: string }[],
): string | undefined {
	return now.find((one) => !before.includes(one.sessionId))?.sessionId;
}
