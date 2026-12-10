/**
 * The trees a round's own asks took, given back as its call ends.
 */

import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import type {
	HeldTree,
	TreeBroker,
	TreeRequest,
} from "../../lib/core/work/index.ts";

/** A tree for a round to read, asked of `broker`. */
export function ensuredForRound(
	broker: TreeBroker,
	request: TreeRequest,
): Promise<HeldTree> {
	return broker.ensure(request);
}

/** What `run` answers; `keeps` says its round reads on after the call. */
export function answerGivingBack(
	_keeps: boolean,
	run: () => Promise<AgentToolResult<unknown>>,
): Promise<AgentToolResult<unknown>> {
	return run();
}
