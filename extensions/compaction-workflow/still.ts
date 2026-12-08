/**
 * The still moments a landed compaction offers, as the workflow that
 * offers them holds one (lib/internal/session/still.ts has the words).
 *
 * A moment something took has the run the compaction cut waiting on
 * it. What took it replaces this runtime, whose successor reads the
 * log and resumes the run, or gives the moment back, and the run is
 * resumed here. One that did neither would leave the run waiting for
 * good in a session nobody is at, so a taken moment is waited on for
 * `STILL_HELD_MS` and no longer. However it comes back, the log is
 * read first: a run something answered meanwhile is not sent again.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { owesResume, type SettledBy } from "../../lib/compaction/resume.ts";
import { whileCurrent } from "../../lib/internal/errors/stale.ts";
import { reloadSlot } from "../../lib/internal/reload/slot.ts";
import {
	isStillReturned,
	STILL_HELD_MS,
	STILL_MOMENT,
	STILL_RETURNED,
	type StillMoment,
} from "../../lib/internal/session/still.ts";

/** A compaction workflow's hold on the moments it offers. */
export interface StillMoments {
	/**
	 * Say the moment, and answer whether something took it. Taken, it
	 * is held until it comes back, whether or not a run waits on it:
	 * the log says which when it does. Not said while messages wait to
	 * go: pi's compaction left them queued, and a runtime replaced now
	 * would drop them.
	 */
	offer(ctx: ExtensionContext): boolean;
	/** Let go of a moment held and stop listening, as the runtime ends. */
	stop(): void;
}

/**
 * Listen for moments given back, and resume through `resume` the run
 * one kept waiting, said with who answers for it.
 */
export function registerStillMoments(
	pi: ExtensionAPI,
	resume: (by: SettledBy) => void,
): StillMoments {
	let held: { session: string; ctx: ExtensionContext } | undefined;
	let wait: ReturnType<typeof setTimeout> | undefined;

	const letGo = (): ExtensionContext | undefined => {
		const ctx = held?.ctx;
		held = undefined;
		clearTimeout(wait);
		wait = undefined;
		return ctx;
	};

	const comeBack = (by: SettledBy) => {
		const ctx = letGo();
		if (ctx && owesResume(ctx.sessionManager.getBranch(), Date.now()))
			resume(by);
	};

	const waitOn = () => {
		wait = setTimeout(
			whileCurrent(() => {
				// A roll under way still replaces this runtime or gives the
				// moment back, and a resume sent across its switch is lost.
				if (reloadSlot().rolling) waitOn();
				else comeBack("unreturned");
			}),
			STILL_HELD_MS,
		);
		wait.unref?.();
	};

	const unlisten = pi.events.on(
		STILL_RETURNED,
		whileCurrent((data: unknown) => {
			if (!isStillReturned(data) || data.session !== held?.session) return;
			comeBack("asker");
		}),
	);

	return {
		offer(ctx) {
			if (ctx.hasPendingMessages()) return false;
			const moment: StillMoment = {
				session: ctx.sessionManager.getSessionId(),
			};
			pi.events.emit(STILL_MOMENT, moment);
			if (moment.taken === undefined) return false;
			letGo();
			held = { session: moment.session, ctx };
			waitOn();
			return true;
		},
		stop() {
			letGo();
			// pi's bus outlives a reload; the runtime that comes next
			// listens for itself.
			unlisten();
		},
	};
}
