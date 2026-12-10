/**
 * The words a session is started with, on pi's command line, driven
 * through pi's events: whose line they are on a cloud room and off
 * one, read once and read again, and over a session started again.
 * The note a line of the person's is owed is driven in
 * told-wiring.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	kept,
	type Line,
	later,
	loaded,
	MINUTE,
	ROOM,
	START,
} from "./told-session.ts";

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(START);
});

afterEach(() => {
	vi.useRealTimers();
});

// A seat is started again with its words on pi's command line, which
// pi reads through the door a typed line comes by. On a room nobody
// types that line: on 10 December a seat so started answered that its
// starter's words were the person's first there in 2 days.
describe("the words a session is started with, on pi's command line", () => {
	const argv = process.argv;
	const given = "carry on with the build";
	const twoDaysAgo: Line = {
		role: "user",
		content: "build it",
		timestamp: START.getTime() - 2 * 24 * 60 * MINUTE,
	};

	/** What this pi keeps of its command line's words, read anew. */
	const unread = () => {
		delete (globalThis as Record<symbol, unknown>)[
			Symbol.for("agentic-harness.pi/standing-start-words")
		];
	};

	beforeEach(() => {
		process.argv = ["node", "pi", "--session", "the-session", given];
		unread();
	});
	afterEach(() => {
		process.argv = argv;
		unread();
	});

	it("have nothing behind them on a cloud room, and leave their last line where it was", async () => {
		const session = loaded([kept(twoDaysAgo)], ROOM);
		await session.start();

		const words = await session.reads(given);
		expect(session.placed()).toEqual([]);
		expect(await session.sends([words])).toBeUndefined();
		later(1);
		await session.asks();

		expect(session.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining("first here in 2 days"),
		});
	});

	it("are a line of theirs off a room, where they type the command line", async () => {
		const session = loaded([kept(twoDaysAgo)]);
		await session.start();

		await session.reads(given);

		expect(session.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining("first here in 2 days"),
		});
	});

	// pi submits its command line's words once; read again, they
	// were typed at a window joined to the seat.
	it("are a line of theirs on a room when read a second time", async () => {
		const session = loaded([kept(twoDaysAgo)], ROOM);
		await session.start();
		await session.reads(given);
		expect(session.placed()).toEqual([]);

		await session.reads(given);

		expect(session.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining("first here in 2 days"),
		});
	});

	// A reload starts the session again on a log that now holds them,
	// in a pi whose command line still says them.
	it("are no line of theirs to a session started again in the same pi", async () => {
		const session = loaded([kept(twoDaysAgo)], ROOM);
		await session.start();
		const words = await session.reads(given);
		later(10);
		const again = loaded([kept(twoDaysAgo), kept(words)], ROOM);
		await again.start();

		await again.reads(given);

		expect(again.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining("first here in 2 days"),
		});
	});
});
