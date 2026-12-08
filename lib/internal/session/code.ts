/**
 * What code a session runs and whether it follows its install, said on
 * the bus so its presence can hold it.
 *
 * A session that follows its install reloads itself when the install
 * moves (extensions/reload-workflow/follow.ts), and says in its own log
 * what it loaded and why it waits. On 7 December eleven sessions could
 * not take a release, their extension links having moved, and which
 * they were was read out of the end of each one's log: low for any
 * busy session, whose note had scrolled out of what was read, and
 * with no telling one that waits from one that cannot follow. Said
 * here as the session starts and each time it changes, the mesh keeps
 * it in the session's presence, where one small read a session counts
 * who runs what.
 *
 * Each saying names its session, as a strip does (strip.ts): a mesh
 * that hears one takes it only for the session it speaks for.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";
import { isRecord } from "../record.ts";

/** Said on the bus with what the session runs, as it stands. */
export const SESSION_CODE = "session:code:v1";

/**
 * Whether a session follows its install: `following` while it runs
 * what its install names or will come up to it by itself; `waiting`
 * once a move is heard that it has not taken, for a reason it says;
 * `cannot` where only a start again would bring it up.
 */
export const FOLLOW_STATES = ["following", "waiting", "cannot"] as const;

/** One of the states a session's following is in. */
export type FollowState = (typeof FOLLOW_STATES)[number];

/** What a session runs, as said. */
export interface SaidCode {
	/**
	 * The version it runs: its commit where it is a checkout, and else
	 * the name of the folder it was loaded from, which an install names
	 * by its commit.
	 */
	readonly runs: string;
	/** Whether it follows its install; left out by one that follows none. */
	readonly follow?: FollowState;
	/** Why it waits or cannot, in the follower's words. */
	readonly why?: string;
	/** When it came to stand so, in milliseconds. */
	readonly at: number;
	/**
	 * When the code saying it was loaded, in milliseconds: a rollover or
	 * a resume leaves it, a reload moves it, and a later change of state
	 * doesn't move it as `at` does.
	 */
	readonly loaded?: number;
}

/** One saying: whose code it is, and what it runs. */
export interface CodeSaid {
	readonly session: string;
	readonly code: SaidCode;
}

/** Whether `value` names one of those states. */
export function isFollowState(value: unknown): value is FollowState {
	return (FOLLOW_STATES as readonly unknown[]).includes(value);
}

/** Say what `session` runs, as it stands now. */
export function sayCode(
	bus: Pick<EventBus, "emit"> | undefined,
	session: string,
	code: SaidCode,
): void {
	const said: CodeSaid = { session, code };
	bus?.emit(SESSION_CODE, said);
}

/** What `data` says a session runs, or nothing when it says none. */
function codeFrom(data: unknown): SaidCode | undefined {
	if (!isRecord(data)) return undefined;
	const { runs, follow, why, at, loaded } = data;
	if (typeof runs !== "string" || runs === "") return undefined;
	if (typeof at !== "number" || !Number.isFinite(at)) return undefined;
	return {
		runs,
		...(isFollowState(follow) ? { follow } : {}),
		...(typeof why === "string" && why !== "" ? { why } : {}),
		at,
		...(typeof loaded === "number" && Number.isFinite(loaded)
			? { loaded }
			: {}),
	};
}

/** Hear what each session runs each time it is said. Returns a disposer. */
export function onCode(
	bus: Pick<EventBus, "on">,
	listener: (said: CodeSaid) => void,
): () => void {
	return bus.on(SESSION_CODE, (data) => {
		if (!isRecord(data) || typeof data.session !== "string") return;
		const code = codeFrom(data.code);
		if (code !== undefined) listener({ session: data.session, code });
	});
}
