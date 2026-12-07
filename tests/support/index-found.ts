/**
 * Reading what a look at a tree's index found, for the tests of it.
 */

import type { IndexFound } from "../../lib/core/work/stale-index.ts";

/** Why the look refused, failing where it didn't. */
export function refusal(found: IndexFound | undefined): string {
	if (found === undefined || !("refused" in found)) {
		throw new Error(`it wasn't refused: ${JSON.stringify(found)}`);
	}
	return found.refused;
}

/** What the look said of bringing the index up, failing where it didn't. */
export function broughtUp(found: IndexFound | undefined): string {
	if (found === undefined || !("broughtUp" in found)) {
		throw new Error(`it wasn't brought up: ${JSON.stringify(found)}`);
	}
	return found.broughtUp;
}

/** The commands a refusal names, in its order. */
export const commandsIn = (said: string) =>
	(said.match(/`git [^`]+`/g) ?? []).map((quoted) => quoted.slice(1, -1));
