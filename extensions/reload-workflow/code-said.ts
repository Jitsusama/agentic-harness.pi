/**
 * What a follower says of its session's code: on the bus, for the
 * session's presence (lib/internal/session/code.ts), the version it
 * runs and whether it follows its install. Each saying goes out once,
 * so a look that finds nothing new says nothing, and a reason that
 * comes to hold again after another is said again. One that could not
 * be said is said at the next telling; a teller whose follower has
 * stopped says nothing, since another runtime speaks for the session.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type FollowState, sayCode } from "../../lib/internal/session/code.ts";

/** One session's saying of its code. */
export interface CodeTeller {
	/**
	 * Say what the session runs and whether it follows; with no
	 * `state`, the version alone, as one that follows nothing says it.
	 */
	tell(state?: FollowState, why?: string): void;
	/** Whether it follows, as last said. */
	following(): FollowState | undefined;
	/** Say nothing more: its follower has stopped. */
	stop(): void;
}

/**
 * The teller for `session`, whose version `runs` reads as it is asked.
 * A session with no id says nothing, having no presence to say it in.
 * With `versionAlone` it says the version and never a state: another
 * follows for the session, and this one's state would not be its.
 * Every saying carries `loaded`, when this runtime took the session up:
 * the teller's own making, which a follower does as it starts.
 */
export function codeTeller(
	events: ExtensionAPI["events"],
	session: string | undefined,
	runs: () => string,
	{
		versionAlone = false,
		loaded = Date.now(),
	}: { versionAlone?: boolean; loaded?: number } = {},
): CodeTeller {
	let following: FollowState | undefined;
	let told: string | undefined;
	let stopped = false;
	return {
		tell(asState, asWhy) {
			if (session === undefined || stopped) return;
			const state = versionAlone ? undefined : asState;
			const why = versionAlone ? undefined : asWhy;
			const saying = `${state ?? ""}\n${why ?? ""}`;
			if (saying === told) return;
			try {
				sayCode(events, session, {
					runs: runs(),
					...(state === undefined ? {} : { follow: state }),
					...(why === undefined ? {} : { why }),
					at: Date.now(),
					loaded,
				});
			} catch {
				// A version that couldn't be read, or a bus that threw, must not
				// take the follower with it: the next telling says it.
				return;
			}
			told = saying;
			following = state;
		},
		following: () => following,
		stop() {
			stopped = true;
		},
	};
}
