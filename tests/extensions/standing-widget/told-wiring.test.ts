/**
 * The note a line the person says is owed, driven through pi's events:
 * a line typed at the window or sent from the launcher, after a stretch
 * nobody attended, has its note placed behind it in what each request
 * sends. The Landed line's note is driven in stale-wiring.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	OWED_MESSAGE,
	STANDING_CARRY,
} from "../../../extensions/standing-widget/told.ts";
import { automatedText } from "../../../lib/internal/automated.ts";
import {
	comeBack,
	goAway,
	resetAway,
} from "../../../lib/internal/away/state.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import { ownWordsAsk } from "../../../lib/internal/quest/sessions/necromass.ts";
import { ROLLOVER_RECORD } from "../../../lib/internal/session/rollover.ts";
import { ASKING_FROM_OUTSIDE, RESUMED_TEXT } from "../../../lib/mesh/steer.ts";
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
	resetAway();
});

/** The note as it stands behind `line` in a request. */
const behind = (line: Line, content: unknown) => ({
	role: "custom",
	customType: OWED_MESSAGE,
	content,
	display: false,
	timestamp: line.timestamp,
});

describe("a line the person says", () => {
	it("has nothing behind it as the first in a new session", async () => {
		const session = loaded();
		await session.start();

		const line = await session.asks();

		expect(session.placed()).toEqual([]);
		expect(await session.sends([line])).toBeUndefined();
	});

	it("has a note right behind it an hour after their last, with the strip as it reads", async () => {
		const session = loaded();
		await session.start();
		const first = await session.asks();
		await session.call({ landed: "the fence fix" });
		later(60);

		const line = await session.asks();

		const answer = { role: "assistant", content: [], timestamp: Date.now() };
		const sent = await session.sends([first, line, answer]);
		expect(sent).toEqual({
			messages: [
				first,
				line,
				behind(
					line,
					expect.stringContaining(
						"The person's message just above is their first here in 60 minutes. Answer what they said first, in a line where a note beside this one asks for that. Then, in the same reply, say where things stand",
					),
				),
				answer,
			],
		});
		expect(session.placed()).toEqual([
			{
				customType: OWED_MESSAGE,
				data: {
					at: line.timestamp,
					says: expect.stringContaining("Landed: the fence fix (said 14:30)"),
				},
			},
		]);
		expect(
			session.pi.recorded.sent,
			"placed behind the line, never sent as a message a step apart from it",
		).toEqual([]);
	});

	it("has nothing behind it a minute short of the hour", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(59);

		await session.asks();

		expect(session.placed()).toEqual([]);
	});

	it("has it once: the line after it is a minute old, not an hour", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(90);
		await session.asks();
		later(1);

		await session.asks();

		expect(session.placed()).toHaveLength(1);
	});

	it("has it read into a run under way as into one it starts", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(100);
		await session.begins();

		const line = await session.says();

		expect(await session.sends([line])).toEqual({
			messages: [line, behind(line, expect.stringContaining("100 minutes"))],
		});
	});

	it("has it ten minutes after their last, when a run went on while they were away", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		goAway("carry on");
		later(5);
		await session.begins();
		await session.ends();
		comeBack();
		later(5);

		await session.asks();

		expect(session.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining(
				"first here in 10 minutes, and work ran here with nobody attending.",
			),
		});
	});

	it("has it for a run that began before they left and ended after", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		await session.begins();
		goAway("carry on");
		await session.ends();
		comeBack();
		later(10);

		await session.asks();

		expect(session.placed()).toHaveLength(1);
	});

	it("has it for a run that began while they were away and ended once they were back", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		goAway("carry on");
		await session.begins();
		comeBack();
		await session.ends();
		later(10);

		await session.asks();

		expect(session.placed()).toHaveLength(1);
	});

	it("has it once for an absence: their next line starts a stretch of its own", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		goAway("carry on");
		await session.begins();
		await session.ends();
		comeBack();
		later(15);
		await session.asks();
		later(15);

		await session.asks();

		expect(session.placed()).toHaveLength(1);
	});

	// Where a line doesn't end the absence, as from the launcher or on a
	// cloud room, which is away always, the run answering it is theirs.
	it("has nothing behind it for the run that answered their last, though they stay away", async () => {
		const session = loaded();
		await session.start();
		goAway("on a room");
		await session.asks();
		later(10);

		await session.asks();
		later(10);
		await session.asks();

		expect(session.placed()).toEqual([]);
	});

	it("has it once they left during the run their line started, ten minutes on and not one", async () => {
		const session = loaded();
		await session.start();
		await session.asks("carry on, I'm off", () => goAway("carry on"));
		later(1);
		comeBack();
		await session.says("one more thing");
		expect(session.placed(), "a second thought, a minute on").toEqual([]);
		await session.asks("carry on, I'm off", () => goAway("carry on"));
		later(10);

		await session.says();

		expect(session.placed()).toHaveLength(1);
	});

	// A run that worked on while they were away has not ended when they
	// speak into it, so it is judged as far as it has got.
	it("has it read into a run that worked on after they left, ten minutes on", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		await session.says("carry on, I'm off");
		goAway("carry on");
		await session.turn();
		later(15);
		comeBack();

		await session.says();

		expect(session.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining(
				"first here in 15 minutes, and work ran here with nobody attending.",
			),
		});
	});

	it("has it read into a run that began while they were away, ten minutes on", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		goAway("carry on");
		await session.begins();
		await session.turn();
		later(15);
		comeBack();

		await session.says();

		expect(session.placed()).toHaveLength(1);
	});

	it("has it once for a run they left: a later line into the same run has none", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		await session.says("carry on, I'm off");
		goAway("carry on");
		await session.turn();
		later(15);
		comeBack();
		await session.says();
		later(15);

		await session.says("and this too");

		expect(session.placed()).toHaveLength(1);
	});

	it("has nothing behind a second line read into a run they stayed for", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		await session.says("start on it");
		await session.turn();
		later(15);

		await session.says("and this too");

		expect(session.placed()).toEqual([]);
	});

	// A room's sessions are away always, so "away" there says nothing of
	// whether the person saw the work: a job's report between two of
	// their lines is no absence.
	it("has nothing behind it on a cloud room for runs between their lines, short of the hour", async () => {
		const session = loaded([], ROOM);
		await session.start();
		goAway("nobody sits at this room's screen");
		await session.asks("build it");
		later(4);
		await session.begins();
		await session.turn();
		await session.ends();
		later(8);

		await session.asks("and the tests?");
		expect(session.placed(), "twelve minutes after their last").toEqual([]);
		later(60);
		await session.asks();

		expect(session.placed(), "an hour after their last").toHaveLength(1);
	});

	it("has nothing behind a line read into a run under way on a cloud room, short of the hour", async () => {
		const session = loaded([], ROOM);
		await session.start();
		goAway("nobody sits at this room's screen");
		await session.asks("build it");
		later(4);
		await session.begins();
		await session.turn();
		later(8);

		await session.says("and the tests?");

		expect(session.placed()).toEqual([]);
	});

	// Away mode says a change for more than a leaving: a new goal too.
	it("has nothing behind a line into their own run for a change in an absence that never ended", async () => {
		const session = loaded();
		await session.start();
		goAway("carry on");
		await session.begins();
		await session.says("said from the launcher");
		goAway("and the tests too");
		await session.turn();
		later(15);

		await session.says("how goes it?");

		expect(session.placed()).toEqual([]);
	});

	it("has it off a room for the same runs, where away says they left", async () => {
		const session = loaded();
		await session.start();
		await session.asks("build it");
		goAway("carry on");
		later(4);
		await session.begins();
		await session.turn();
		await session.ends();
		later(8);

		await session.asks("and the tests?");

		expect(session.placed()).toHaveLength(1);
	});

	it("has nothing behind it after an absence in which nothing ran", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		goAway();
		later(20);
		comeBack();

		await session.asks();

		expect(session.placed()).toEqual([]);
	});

	it("has it after a park or a reload, from their last line in the log, with the earlier note placed again", async () => {
		const first = loaded();
		await first.start();
		const old = await first.asks();
		later(90);
		const told = await first.asks();
		later(180);
		const again = loaded([
			kept(old),
			...first.placed().map((entry) => ({ type: "custom", ...entry })),
			kept(told),
		]);
		await again.start();

		await again.asks();

		expect(again.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining("first here in 3 hours"),
		});
		expect(await again.sends([old, told])).toEqual({
			messages: [
				old,
				told,
				behind(told, expect.stringContaining("90 minutes")),
			],
		});
	});

	it("has it as the first in a session that has run an hour with nobody speaking", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		await session.ends();
		later(75);

		await session.asks();

		expect(session.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringMatching(
				/^The person's message just above is the first they have said here\. /,
			),
		});
	});

	it("has it as the first after a reload, in a session its log says began an hour ago", async () => {
		const brief: Line = {
			role: "user",
			content: automatedText("a spawn's brief", "do the thing"),
			timestamp: START.getTime() - 60 * MINUTE,
		};
		const session = loaded([kept(brief)]);
		await session.start();

		await session.asks();

		expect(session.placed()).toHaveLength(1);
	});

	it("hands a rollover when they last spoke, and a fresh log that kept no line of theirs starts from it", async () => {
		const first = loaded([{ type: "custom", customType: "opened", id: "e1" }]);
		await first.start();
		expect(first.carries(), "before they ever spoke").toEqual({
			[STANDING_CARRY]: { leaf: "e1" },
		});
		const line = await first.asks();
		later(20);
		const carried = first.carries();
		expect(carried).toEqual({
			[STANDING_CARRY]: { leaf: "e1", lastLineAt: line.timestamp },
		});
		const fresh = loaded([
			{
				type: "message",
				timestamp: new Date().toISOString(),
				message: { role: "assistant", content: [], timestamp: Date.now() },
			},
			{
				type: "custom",
				customType: ROLLOVER_RECORD,
				data: {
					parentSession: "/logs/parent.jsonl",
					parentLeaf: "e1",
					carried,
				},
			},
		]);
		await fresh.start();
		later(10);

		await fresh.asks();
		expect(fresh.placed(), "half an hour after their last line").toEqual([]);
		later(60);
		await fresh.asks();

		expect(fresh.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining("is their first here in 60 minutes"),
		});
	});

	// Council 000013, F71 and F85: a host opens a compacted log with a
	// record of its own, holding what an earlier roll carried.
	it("places nothing behind a line said minutes after a host's own record, whatever an earlier roll carried", async () => {
		const days = 3 * 24 * 60 * MINUTE;
		const session = loaded([
			{
				type: "message",
				timestamp: new Date(START.getTime() - days).toISOString(),
				message: {
					role: "system",
					content: "the tools changed",
					timestamp: START.getTime() - days,
				},
			},
			{
				type: "custom",
				customType: ROLLOVER_RECORD,
				timestamp: new Date(START.getTime() - 5 * MINUTE).toISOString(),
				data: {
					parentSession: "/logs/held.jsonl",
					parentLeaf: "h1",
					carried: {
						[STANDING_CARRY]: {
							leaf: "e1",
							lastLineAt: START.getTime() - days,
							ranAway: true,
						},
					},
				},
			},
		]);
		await session.start();
		later(15);

		await session.asks();

		expect(session.placed()).toEqual([]);
	});

	it("keeps when they last spoke through a move to a branch whose last line is older", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(30);
		await session.movesTo([
			kept({
				role: "user",
				content: "hours ago",
				timestamp: START.getTime() - 180 * MINUTE,
			}),
		]);

		await session.asks();

		expect(session.placed()).toEqual([]);
	});

	it("takes a line the log dates ahead of the clock as said now", async () => {
		const session = loaded([
			kept({
				role: "user",
				content: "from a clock set forward",
				timestamp: START.getTime() + 600 * MINUTE,
			}),
		]);
		await session.start();
		later(60);

		await session.asks();

		expect(session.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining("first here in 60 minutes"),
		});
	});
});

describe("words that come as a user's and are not the person's own", () => {
	it.each([
		["under the harness's header", automatedText("a reopen", "carry on")],
		["written for a bare Resume from the launcher", RESUMED_TEXT],
		[
			"the ask a session is sent as its quest ends",
			ownWordsAsk("quest-workflow, its quest QEST-1 being ended"),
		],
		[
			"in a peer's frame",
			`[5GV2AH${ASKING_FROM_OUTSIDE}: answer first.]\n\nwhy?`,
		],
	])(
		"%s have nothing behind them, and leave their last line where it was",
		async (_how, text) => {
			const session = loaded();
			await session.start();
			await session.asks();
			later(100);

			const words = await session.reads(text);
			expect(session.placed()).toEqual([]);
			expect(await session.sends([words])).toBeUndefined();
			later(1);
			await session.asks();

			expect(session.placed()[0]?.data).toEqual({
				at: Date.now(),
				says: expect.stringContaining("first here in 101 minutes"),
			});
		},
	);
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

describe("the person's words from the launcher", () => {
	it("are a line of theirs, with the note behind them after an hour", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(61);

		const words = await session.talks();

		expect(await session.sends([words])).toEqual({
			messages: [words, behind(words, expect.stringContaining("61 minutes"))],
		});
	});

	it("count from when they were written, which a session parked till later takes long after", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(5);
		const written = Date.now();
		later(300);

		await session.talks(written);
		expect(
			session.placed(),
			"written five minutes after their last line",
		).toEqual([]);
		later(40);
		await session.asks();

		expect(session.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining("first here in 5 hours"),
		});
	});

	it("have the note behind the message pi read them in, saying how long before they were written", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(61);
		const written = Date.now();
		later(300);

		const words = await session.talks(written);

		expect(words.timestamp, "read five hours on").toBe(written + 300 * MINUTE);
		expect(await session.sends([words])).toEqual({
			messages: [
				words,
				behind(words, expect.stringContaining("first here in 61 minutes")),
			],
		});
	});

	// The mesh says the words were written before pi reads them, and pi
	// may never: a run stopped, or a steer refused.
	it("that pi never read date no later line: the run they were for ending lets their time go", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(1);
		await session.begins();
		session.talked(Date.now());
		await session.ends();
		later(360);

		await session.asks();

		expect(session.placed()[0]?.data).toEqual({
			at: Date.now(),
			says: expect.stringContaining("is their first here in 6 hours"),
		});
	});

	it("written before a typed line pi read first never move their last line back", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(5);
		const written = Date.now();
		later(5);
		await session.begins();
		await session.says("typed, and read first");
		await session.talks(written);
		await session.ends();
		later(55);

		await session.asks();

		expect(session.placed(), "55 minutes after the typed line").toEqual([]);
	});

	it("reset the hour as a typed line does", async () => {
		const session = loaded();
		await session.start();
		await session.talks();
		later(30);

		await session.asks();

		expect(session.placed()).toEqual([]);
	});

	it("leave no time behind for a later line once the session has shut down", async () => {
		const session = loaded();
		await session.start();
		await session.asks();
		later(120);
		await session.shutdown();
		session.pi.events.emit(PERSON_TALKED, {
			intoRun: false,
			at: new Date(Date.now() - 119 * MINUTE).toISOString(),
		});

		await session.says();

		expect(session.placed()).toHaveLength(1);
	});
});
