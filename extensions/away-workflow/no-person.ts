/**
 * A session learns as it starts whether its start has no person.
 *
 * The asking goes to the session's node (lib/internal/session/
 * no-person.ts) as the session starts, and each run waits for it
 * before it begins, so a tool called in a session's first seconds
 * reads the answer and not the absence of one. The wait is the
 * node's own bound, paid once: later runs find the answer kept.
 * A session under a host asks nothing and waits on nothing there.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { learnNoPerson } from "../../lib/internal/session/no-person.ts";
import { startUnattended } from "../../lib/mesh/started-own.ts";

/** Ask as the session starts, and have each run wait for the answer. */
export function learnsNoPerson(
	pi: ExtensionAPI,
	env: NodeJS.ProcessEnv = process.env,
	ask: (socket: string) => Promise<boolean | undefined> = startUnattended,
): void {
	const learn = () => learnNoPerson(env, ask);
	pi.on("session_start", async () => {
		// Begun here and awaited at the run, so a start waits on no node.
		void learn();
	});
	pi.on("before_agent_start", async () => {
		await learn();
	});
}
