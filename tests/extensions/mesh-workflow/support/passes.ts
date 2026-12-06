/**
 * The passes a session under test began at holding its asks true, so
 * a case waits for a pass to end rather than for what it hopes the
 * pass says: a case that wants nothing said can only be believed once
 * the pass is over. A test file hands the module that runs the pass
 * through `watching` as it mocks it. This file loads nothing of the
 * mesh, so that mock can load it before the mesh itself is loaded.
 */

import type * as AsksTrue from "../../../../extensions/mesh-workflow/tools/asks-true.ts";

/** Each pass begun and not yet waited for. */
export const passes: Promise<void>[] = [];

/** `real` with each pass it begins kept in {@link passes}. */
export function watching(real: typeof AsksTrue): typeof AsksTrue {
	const asksHeldTrue: typeof real.asksHeldTrue = (...given) => {
		const pass = real.asksHeldTrue(...given);
		// Its own failure is its caller's to hear, never the watcher's.
		passes.push(pass.catch(() => undefined));
		return pass;
	};
	return { ...real, asksHeldTrue };
}
