/** Whether the last frame a child sent a window sent it to join again. */

import type { Writable } from "node:stream";

/** The frame sending a window to join its conversation again, as it goes on the wire. */
export const RESTARTING_LINE = Buffer.from(
	`${JSON.stringify({ type: "restarting" })}\n`,
);

/**
 * The frame a restarting host leaves a child for a window it passed
 * on, as a viewer's own: the window is coming back.
 */
const COMING_BACK_LINE = Buffer.from(
	`${JSON.stringify({ type: "leave", why: "restarting" })}\n`,
);

/**
 * Lets a window passed on to `child` go as its host restarts. The
 * `window`, where its connection is still open, is sent to join
 * again. The child is told the window is coming back and then that
 * it has gone, so its dialling again wakes nothing the child keeps
 * parked (window-back.ts). A child on older code refuses the frame
 * and reports it, of a viewer that is leaving it all the same.
 */
export function leftToJoinAgain(
	window: Writable | undefined,
	child: Writable,
): void {
	if (window) {
		window.write(RESTARTING_LINE);
		window.end();
	}
	child.end(COMING_BACK_LINE);
}

/** What a relay keeps of the bytes a child sends a window. */
export interface RestartingTail {
	/** Keep the end of what the child just sent. */
	saw(chunk: Buffer): void;
	/** Whether what the child sent last was the frame saying it restarts. */
	restarting(): boolean;
}

/**
 * The last bytes a child sent a window, no more of them than the frame
 * saying it restarts, as a child rolled onto new code under a window
 * sends it; a chunk at least that long is kept without a copy.
 */
export function restartingTail(): RestartingTail {
	const length = RESTARTING_LINE.length;
	let tail: Buffer = Buffer.alloc(0);
	return {
		saw(chunk) {
			tail =
				chunk.length >= length
					? chunk.subarray(-length)
					: Buffer.concat([tail, chunk]).subarray(-length);
		},
		restarting: () => tail.equals(RESTARTING_LINE),
	};
}
