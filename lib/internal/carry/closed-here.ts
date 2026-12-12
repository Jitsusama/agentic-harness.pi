/**
 * Whether a carry closed a session on this machine.
 */

import type { AwayAsked } from "./went.ts";

/** Whether a carry closed `asked.session` here. */
export function closedByCarry(asked: AwayAsked): boolean {
	return asked.session === "";
}
