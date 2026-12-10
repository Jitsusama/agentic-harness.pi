/** Bounded LF framing preserves split UTF-8 and refuses truncated records. */
const MAX_FRAME_BYTES = 1024 * 1024;

/**
 * The most of a screen's drawing one frame carries, in UTF-16 units.
 * JSON writes a unit as six bytes at the most (an escape such as
 * `\u001b`), so a frame of this many is under 800 KiB as written,
 * inside the megabyte a reader holds a frame to.
 */
const DRAWN_MOST_UNITS = 128 * 1024;

/**
 * What a screen drew, cut into the pieces it is sent in, in order:
 * each of `most` units at the most, and none ending between the two
 * units of one character, which a reader stricter than JavaScript's
 * refuses as no text. A piece may end inside an escape sequence, since
 * a terminal reads the pieces as one stream. A `most` under two is
 * taken as two, the fewest that hold any character whole.
 */
export function drawnFrames(drawn: string, most = DRAWN_MOST_UNITS): string[] {
	const frames: string[] = [];
	const each = most >= 2 ? most : 2;
	let at = 0;
	while (at < drawn.length) {
		let end = Math.min(drawn.length, at + each);
		const last = drawn.charCodeAt(end - 1);
		if (last >= 0xd800 && last <= 0xdbff && end < drawn.length) end -= 1;
		frames.push(drawn.slice(at, end));
		at = end;
	}
	return frames;
}

/** Decode complete JSON lines without treating Unicode separators as LF. */
export function jsonLines(limit = MAX_FRAME_BYTES) {
	let pending: Buffer | undefined;
	let bytes = 0;
	let failed = false;
	const decoder = new TextDecoder("utf-8", { fatal: true });
	function fail(message: string): never {
		failed = true;
		pending = undefined;
		bytes = 0;
		throw new Error(message);
	}
	return {
		push(chunk: Buffer): unknown[] {
			if (failed) throw new Error("Host frame decoder is closed");
			const frames: unknown[] = [];
			let start = 0;
			while (start < chunk.length) {
				const lf = chunk.indexOf(10, start);
				const end = lf === -1 ? chunk.length : lf;
				const part = chunk.subarray(start, end);
				if (bytes + part.length > limit) fail("Host frame exceeds byte limit");
				if (part.length) {
					pending ??= Buffer.allocUnsafe(limit);
					part.copy(pending, bytes);
				}
				bytes += part.length;
				if (lf === -1) break;
				const line = pending?.subarray(0, bytes) ?? Buffer.alloc(0);
				bytes = 0;
				try {
					frames.push(JSON.parse(decoder.decode(line)));
				} catch {
					fail("Host frame is not valid UTF-8 JSON");
				}
				start = lf + 1;
			}
			return frames;
		},
		end(): void {
			if (bytes) fail("Host frame ended before LF");
			failed = true;
		},
		/**
		 * Stop decoding and hand back the bytes of a line not yet ended, so
		 * a connection passed on whole to another reader loses none of it.
		 */
		rest(): Buffer {
			const held = Buffer.from(pending?.subarray(0, bytes) ?? Buffer.alloc(0));
			pending = undefined;
			bytes = 0;
			failed = true;
			return held;
		},
	};
}
