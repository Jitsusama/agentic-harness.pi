/**
 * The looks a rollover's handing on left behind, tried again.
 *
 * A start hands the looks its session pointed at before its log rolled
 * over on to the fresh log's session, once. A look whose file couldn't
 * be read or written over in that minute stayed the earlier session's,
 * and so did every look where the folder couldn't be listed: nothing
 * tried them again before the session's next start, which a session
 * that runs for days doesn't have.
 *
 * So the looks clock tries them again at each tick while any is left,
 * and tells the session what became its own. What that costs is the
 * looks folder listed a minute while any is left, its names twice,
 * and each look still left read and written again, on the thread;
 * nothing once a try finds none left. It begins a try only while this
 * session runs on this log: a later rollover's start hands on the
 * looks of this session, and not of the one before it. A try already
 * out as its clock is replaced still writes what it was handing on,
 * and says nothing of it.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { HandedOn } from "../../../lib/mesh/looks/handed-on.ts";

/** The message a session is told with that looks from before its rollover stay behind. */
const LOOKS_NOT_HANDED_ON = "mesh-looks-not-handed-on";

/** The message a session is told with that looks which stayed behind are now its own. */
const LOOKS_HANDED_ON_LATE = "mesh-looks-handed-on-late";

/** What a session can't do with a look that is not its own. */
const CANT =
	"it can't take them back, replace them or bring them along when it is carried";

/** When what stayed behind is tried again, and when no more. */
const TRIED_AGAIN =
	"They are tried again each minute while this session runs, and no more once its log rolls over again.";

/**
 * Tell the agent `content`, with its next turn and starting none. A
 * runtime that can no longer be told is not: what stayed is tried
 * again all the same.
 */
function tell(
	pi: Pick<ExtensionAPI, "sendMessage">,
	customType: string,
	content: string,
): void {
	try {
		pi.sendMessage(
			{ customType, content, display: true },
			{ triggerTurn: false },
		);
	} catch {
		// It can't be told, as a stale runtime can't: the looks are tried
		// again all the same.
	}
}

/**
 * What a session is told of its start's handing on, `first`: how many
 * looks stayed behind, or that none could be read where it failed
 * whole. Nothing is said where every look was handed on.
 */
function saidOfFirst(first: HandedOn | undefined): string | undefined {
	if (first === undefined)
		return `The looks this session pointed at before its log rolled over could not be read to be made its own, so until they are ${CANT}. ${TRIED_AGAIN}`;
	if (first.stayed === 0) return undefined;
	return `${first.stayed} of the looks this session pointed at before its log rolled over could not be made its own, so ${CANT}. ${TRIED_AGAIN}`;
}

/**
 * What a session is told of a later try, `now`: how many looks became
 * its own, and whether any still stays behind. Nothing is said of a
 * try that handed none on, so a look that never can be is said once,
 * at the start, and not each minute.
 */
function saidOfLater(now: HandedOn): string | undefined {
	if (now.handed === 0) return undefined;
	const rest =
		now.stayed === 0
			? "None stays behind."
			: `${now.stayed} still can't be, and are tried again each minute.`;
	return `${now.handed} of the looks this session pointed at before its log rolled over could now be made its own. ${rest}`;
}

/** The looks a handing on left behind, as the looks clock tries them again. */
export interface LooksTriedAgain {
	/**
	 * Take what the start's own handing on answered, `first`, and tell
	 * the session of what it left behind.
	 */
	readonly began: (first: HandedOn | undefined) => void;
	/**
	 * Try again what is left, where any is and no try is out; the
	 * session is told of what became its own only while `stands` says
	 * its clock still does.
	 */
	readonly tick: (stands: () => boolean) => Promise<void>;
}

/**
 * What tries a start's handing on again, by `again`, and tells the
 * session through `pi`. Nothing is tried before the start's own
 * handing on has answered: one that never ends is tried by no tick,
 * since a second would wait on the same folder.
 */
export function looksTriedAgain(
	pi: Pick<ExtensionAPI, "sendMessage">,
	again: () => Promise<HandedOn | undefined>,
): LooksTriedAgain {
	/** Whether any look is left to try: some stayed, or none was read. */
	let left = false;
	/** Whether a try is out, so a slow one is not begun twice. */
	let trying = false;
	const leaves = (handed: HandedOn | undefined) =>
		handed === undefined || handed.stayed > 0;
	return {
		began(first) {
			left = leaves(first);
			const said = saidOfFirst(first);
			if (said) tell(pi, LOOKS_NOT_HANDED_ON, said);
		},
		async tick(stands) {
			if (!left || trying) return;
			trying = true;
			try {
				const now = await again();
				if (!stands()) return;
				left = leaves(now);
				const said = now ? saidOfLater(now) : undefined;
				if (said) tell(pi, LOOKS_HANDED_ON_LATE, said);
			} finally {
				trying = false;
			}
		},
	};
}
