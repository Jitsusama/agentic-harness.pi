/** Telling when a child's last frame to a window sent it to join again. */
import { Writable } from "node:stream";
import { finished } from "node:stream/promises";
import { describe, expect, it } from "vitest";
import {
	leftToJoinAgain,
	RESTARTING_LINE,
	restartingTail,
} from "../../../host/service/restarting-tail.ts";

const DRAWN = Buffer.from(`${JSON.stringify({ type: "output", data: "x" })}\n`);

describe("a window passed on to a child, as its host restarts", () => {
	it("tells the child it is coming back after what was still on its way there, and only then ends", async () => {
		// A link destroyed under the word drops whatever the child had
		// not yet taken, the word with it.
		const got: string[] = [];
		const child = new Writable({
			write(chunk, _encoding, done) {
				got.push(String(chunk));
				setImmediate(done);
			},
		});
		child.write("typed\n");

		leftToJoinAgain(undefined, child);
		await finished(child);

		expect(got).toEqual([
			"typed\n",
			`${JSON.stringify({ type: "leave", why: "restarting" })}\n`,
		]);
	});
});

describe("a child's last frame to a window", () => {
	it("says restarting when the frame ends a long chunk", () => {
		const tail = restartingTail();
		tail.saw(Buffer.concat([DRAWN, DRAWN, RESTARTING_LINE]));
		expect(tail.restarting(), "the tail says restarting").toBe(true);
	});

	it("says restarting when the frame arrives split across chunks", () => {
		const tail = restartingTail();
		tail.saw(DRAWN);
		for (const byte of RESTARTING_LINE) tail.saw(Buffer.from([byte]));
		expect(tail.restarting(), "the tail says restarting").toBe(true);
	});

	it("says nothing of a frame drawn after it", () => {
		const tail = restartingTail();
		tail.saw(RESTARTING_LINE);
		tail.saw(DRAWN);
		expect(tail.restarting(), "the tail says nothing of restarting").toBe(
			false,
		);
	});

	it("says nothing before the child sends a byte", () => {
		expect(
			restartingTail().restarting(),
			"the tail says nothing of restarting",
		).toBe(false);
	});
});
