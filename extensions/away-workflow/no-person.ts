/**
 * A session learns as it starts whether its start has no person.
 *
 * A stub: the red tests beside it say what it is to do.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Ask as the session starts, and have each run wait for the answer. */
export function learnsNoPerson(
	_pi: ExtensionAPI,
	_env: NodeJS.ProcessEnv = process.env,
	_ask?: (socket: string) => Promise<boolean>,
): void {}
