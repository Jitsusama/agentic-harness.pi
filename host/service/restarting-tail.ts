/** Whether the last frame a child sent a window sent it to join again. */

/** The frame sending a window to join its conversation again, as it goes on the wire. */
export const RESTARTING_LINE = Buffer.from(
	`${JSON.stringify({ type: "restarting" })}\n`,
);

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
