/**
 * A session learns as it starts whether its start has no person.
 *
 * The asking goes to the session's node (lib/internal/session/
 * no-person.ts) as the session starts, and the start waits for the
 * answer: this is registered before all else of a session's start,
 * so what a start says from before, as its kept wants are, is said
 * once the answer is in and not to a launcher nobody reads. Each run
 * waits for it too, which costs nothing once the node has answered
 * and asks again where it had not. The wait is a round trip to a
 * node that answers, and a few seconds, a few times, to one that
 * doesn't. A session under a host asks nothing and waits on nothing.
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
		await learn();
	});
	pi.on("before_agent_start", async () => {
		await learn();
	});
}
