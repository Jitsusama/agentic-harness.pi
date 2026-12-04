/** Telling when a child's last frame to a window sent it to join again. */
import { describe, expect, it } from "vitest";
import {
	RESTARTING_LINE,
	restartingTail,
} from "../../../host/service/restarting-tail.ts";

const DRAWN = Buffer.from(`${JSON.stringify({ type: "output", data: "x" })}\n`);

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
