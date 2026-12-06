/**
 * What a hosted conversation's presence says while its host speaks for
 * it: parked as the host rests it, and running as the host wakes it.
 *
 * A conversation's own pi writes its presence, and says parked as it
 * parks idle. One whose child crashed or was stopped never said so: the
 * host rested it parked ("its process ended, parked"), but its presence
 * still named the dead child, busy or ended, so the census read it gone
 * and no question woke it; on 28 November 1DZYLJ sat so for four hours
 * (#2483). The other way round, a woken one kept saying parked until its
 * new pi first published, which a start waiting its turn put off for
 * minutes (1HE06W, I9ZA9A, OYZZ3G, 15277F02). So the host rewrites the
 * presence itself at both turns: parked, with its wake file, as it takes
 * one on resting; running as a wake starts it; parked again where that
 * wake started nothing and its wake is still watched. A wake drops the
 * process its presence named, which has ended, so a census doesn't read
 * it gone before its new pi names its own; resting it parked again
 * names that process once more, or else, with none named, a census could
 * never read it gone.
 */
import { join } from "node:path";
import { currentBootToken } from "../../lib/internal/boot-token.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import type { TickedOwner } from "../../lib/internal/process-ticks.ts";
import {
	heldAsParked,
	parkedPresence,
	wokenPresence,
} from "../../lib/mesh/parked.ts";
import { presenceOf, rewritePresence } from "../../lib/mesh/presence.ts";
import type { HeldBy } from "../../lib/mesh/steer-held.ts";

/** What the host says of a conversation in its presence. */
export interface ParkPresence {
	/** It rests parked, woken through `wake`: said as an idle park says it. */
	parked(sessionId: string, wake: string): void;
	/** A wake starts it: said as running until its own pi says more. */
	woken(sessionId: string): void;
}

/** Where the mesh keeps each session's presence on this machine. */
const presenceDir = () => join(stateDir("mesh-workflow"), "presence");

/**
 * Who held a conversation as it parked, as its presence under `dir`,
 * the mesh's by default, says now: asked as another's steer lands for
 * it parked, since while its person holds it their words wake nothing
 * (parked.ts). Nobody where it has no presence there, or its presence
 * doesn't say parked, as while a wake of it is under way.
 */
export async function pausedAsParked(
	sessionId: string,
	dir: string = presenceDir(),
): Promise<HeldBy> {
	const presence = await presenceOf(dir, sessionId);
	return presence === undefined ? undefined : heldAsParked(presence);
}

/**
 * The presences under `dir`, the mesh's by default, rewritten for the
 * host. A rewrite that fails is reported, never thrown: the park or wake
 * goes on, and the conversation's own pi says the truth once it runs.
 */
export function parkPresence(options: {
	readonly report: (error: unknown) => void;
	readonly dir?: string;
	readonly now?: () => Date;
	/** The boot this host runs in, which a wake names; the machine's own. */
	readonly boot?: () => string | undefined;
}): ParkPresence {
	const dir = options.dir ?? presenceDir();
	const now = options.now ?? (() => new Date());
	const boot = options.boot ?? currentBootToken;
	const rewrite = (
		sessionId: string,
		change: Parameters<typeof rewritePresence>[2],
	) => {
		try {
			rewritePresence(dir, sessionId, change);
		} catch (error) {
			options.report(error);
		}
	};
	// What each wake dropped, until the conversation rests again; one a
	// conversation's own pi named since is its own, and is kept.
	const dropped = new Map<string, TickedOwner>();
	return {
		parked: (sessionId, wake) => {
			const owner = dropped.get(sessionId);
			dropped.delete(sessionId);
			rewrite(sessionId, (presence) =>
				parkedPresence(
					presence.owner === undefined && owner !== undefined
						? { ...presence, owner }
						: presence,
					wake,
					now(),
				),
			);
		},
		woken: (sessionId) =>
			rewrite(sessionId, (presence) => {
				const woken = wokenPresence(presence, now(), boot());
				if (woken && presence.owner) dropped.set(sessionId, presence.owner);
				return woken;
			}),
	};
}
