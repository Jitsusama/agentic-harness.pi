/**
 * A session started with no person.
 *
 * A stub: the red tests beside it say what it is to do.
 */

import type { SessionRef } from "../../core/session/index.ts";

/** What every road to the person answers in such a session. */
export const NO_PERSON = "(a stub says nothing yet)";

/** What a refused `what` says: that nobody is reached, and what to do. */
export function noPersonSaid(_what: string): string {
	return "";
}

/** Ask this session's node, once, whether its start has no person. */
export function learnNoPerson(
	_env: NodeJS.ProcessEnv,
	_ask?: (socket: string) => Promise<boolean>,
	_ref?: SessionRef,
): Promise<boolean> {
	return Promise.resolve(false);
}

/** Whether this session was started with no person, once learnt. */
export function noPersonHere(_ref?: SessionRef): boolean {
	return false;
}

/** Forget what was learnt, for a test. */
export function forgetNoPerson(_ref?: SessionRef): void {}
