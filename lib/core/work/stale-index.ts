/**
 * Whether a tree's index would commit changes to files its sparse
 * checkout doesn't hold. Not built yet: the cases of
 * `tests/core/work/stale-index.test.ts` say what it does.
 */

import type { Exec } from "../exec/index.ts";

/** Why the index isn't committed as it stands, or nothing. */
export async function indexBehind(
	_exec: Exec,
	_treePath: string,
): Promise<string | undefined> {
	return undefined;
}
