/**
 * The two notes driven through pi's events: a line the person says,
 * typed at the window or sent from the launcher, after a stretch nobody
 * attended, which has its note placed behind it in what each request
 * sends; and a change the session merged with the Landed line still
 * behind it a turn on.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import standingWidget from "../../../extensions/standing-widget/index.ts";
import {
	OWED_MESSAGE,
	STALE_MESSAGE,
} from "../../../extensions/standing-widget/told.ts";
import { automatedText } from "../../../lib/internal/automated.ts";
import {
	comeBack,
	goAway,
	resetAway,
} from "../../../lib/internal/away/state.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import { sayLanded } from "../../../lib/internal/session/landings.ts";
import { ASKING_FROM_OUTSIDE } from "../../../lib/mesh/steer.ts";
import { plainTheme } from "../../lib/ui/fake-theme.ts";
import { fakePi } from "../../support/fake-pi.ts";

/** A user message as pi makes one. */
interface Line {
	role: "user";
	content: string;
	timestamp: number;
}

/** Half past two on a Friday afternoon, in the machine's own zone. */
const START = new Date(2026, 11, 4, 14, 30);
const MINUTE = 60_000;

/** A message a session's log keeps, as its branch reads it back. */
const kept = (message: Line) => ({
	type: "message",
	timestamp: new Date(message.timestamp).toISOString(),
	message,
});

/** A session with the extension loaded, on the entries of `began`. */
function loaded(began: unknown[] = []) {
	let branch = began;
	const pi = fakePi();
	standingWidget(pi, {});
	// No terminal, so no strip is mounted: these cases are about notes.
	const ctx = {
		hasUI: true,
		mode: "rpc",
		isIdle: () => true,
		sessionManager: { getBranch: () => branch },
		ui: { theme: plainTheme(), setWidget: () => undefined },
	};
	const fire = async (event: string, payload: unknown = {}) => {
		let answer: unknown;
		for (const handler of pi.recorded.handlers.get(event) ?? []) {
			answer = (await handler(payload, ctx)) ?? answer;
		}
		return answer;
	};
	/** pi reads `text` as a user's message, made now. */
	const reads = async (text: string): Promise<Line> => {
		const message: Line = {
			role: "user",
			content: text,
			timestamp: Date.now(),
		};
		await fire("message_start", { message });
		return message;
	};
	/** A turn's answer comes in. */
	const answered = () =>
		fire("message_end", {
			message: { role: "assistant", content: [], stopReason: "stop" },
		});
	return {
		pi,
		/** The notes placed behind a line so far, as the session records them. */
		placed: () =>
			pi.recorded.entries.filter((entry) => entry.customType === OWED_MESSAGE),
		/** The notes of the Landed line said to the model, and beside which turn. */
		stale: () =>
			pi.recorded.sentWith
				.filter((one) => one.message.customType === STALE_MESSAGE)
				.map((one) => ({
					content: one.message.content,
					how: one.options?.deliverAs,
				})),
		start: () => fire("session_start", { reason: "startup" }),
		/** The session moves to another branch of its tree. */
		movesTo: (entries: unknown[]) => {
			branch = entries;
			return fire("session_tree");
		},
		/** pi reads a line of the person's, typed or sent by a client. */
		says: (text = "where are we at?") => reads(text),
		/** pi reads words that came as a user's and are nobody's own. */
		reads,
		/** A run the person's line starts, of one turn. */
		asks: async (text = "where are we at?", during?: () => void) => {
			await fire("agent_start");
			const line = await reads(text);
			during?.();
			await answered();
			await fire("agent_end", { messages: [] });
			return line;
		},
		/** The person's words from the launcher, written at `writtenAt`, are read. */
		talks: async (writtenAt?: number) => {
			pi.events.emit(PERSON_TALKED, {
				intoRun: false,
				...(writtenAt === undefined
					? {}
					: { at: new Date(writtenAt).toISOString() }),
			});
			return reads(`[The person${ASKING_FROM_OUTSIDE}: answer first.]\n\nhi`);
		},
		/** A run nobody's line started begins. */
		begins: () => fire("agent_start"),
		/** The run under way ends. */
		ends: () => fire("agent_end", { messages: [] }),
		/** What a request holding `messages` is sent. */
		sends: (messages: unknown[]) => fire("context", { messages }),
		/** A turn of the run under way ends, and the next begins. */
		turn: async () => {
			await answered();
			await fire("turn_start");
		},
		/** A turn ends, and the run with it. */
		lastTurn: async () => {
			await answered();
			await fire("agent_end", { messages: [] });
		},
		call: (params: object) =>
			pi.recorded.tools[0]?.execute(
				"call-1",
				params as never,
				undefined,
				undefined,
				ctx as never,
			),
		shutdown: () => fire("session_shutdown", { reason: "quit" }),
	};
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(START);
});

afterEach(() => {
	vi.useRealTimers();
	resetAway();
});

/** Move the clock on by `minutes`. */
const later = (minutes: number) =>
	vi.setSystemTime(new Date(Date.now() + minutes * MINUTE));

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
						"The message before this one is the person's first here in 60 minutes. Answer what they said first. Then, in the same reply, say where things stand",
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
				/^The message before this one is the first the person has said here\. /,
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

describe("a change the session merged", () => {
	const merged = {
		ref: "agentic-harness.pi#2814",
		what: "Start a Review Round When It Is Asked",
		url: "https://github.com/Jitsusama/agentic-harness.pi/pull/2814",
	};

	it("is told once the turn that merged it and one more have ended, with the Landed line still behind", async () => {
		const session = loaded();
		await session.start();
		await session.call({ landed: "the fence fix" });
		later(10);
		await session.begins();
		sayLanded(session.pi.events, merged);

		await session.turn();
		expect(
			session.stale(),
			"the session has had no turn of its own to set the line yet",
		).toEqual([]);
		await session.turn();

		expect(session.stale()).toEqual([
			{
				how: "steer",
				content:
					'agentic-harness.pi#2814 was said landed at 14:40, titled "Start a Review Round When It Is Asked", and the strip\'s Landed line was last said at 14:30 ("the fence fix"). If the line doesn\'t already say it, set it with standing, in a few plain words the person reads at a glance.',
			},
		]);
	});

	it("is told beside the next run when the second turn ended this one", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);
		await session.turn();

		await session.lastTurn();

		expect(session.stale().map((one) => one.how)).toEqual(["nextTurn"]);
	});

	it("is told once, however many turns follow", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);

		await session.turn();
		await session.turn();
		await session.turn();
		await session.turn();

		expect(session.stale()).toHaveLength(1);
	});

	it("is told to nobody once the session set the Landed line after it", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);
		await session.turn();
		later(1);
		await session.call({ landed: "no-wait review rounds" });

		await session.turn();
		await session.turn();

		expect(session.stale()).toEqual([]);
	});

	// A queued change is said landed up to five minutes after it merged,
	// by when the session may have set the line already.
	it("is told to nobody where the Landed line names it, though it was said before the landing was", async () => {
		const session = loaded();
		await session.start();
		await session.call({ landed: "#2814 merged: no-wait review rounds" });
		later(4);
		await session.begins();
		sayLanded(session.pi.events, merged);

		await session.turn();
		await session.turn();

		expect(session.stale()).toEqual([]);
	});

	it("is still told where only another line was set after it", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);
		await session.turn();
		later(1);
		await session.call({ now: "the next change" });

		await session.turn();

		expect(session.stale()[0]?.content).toContain(
			"the strip's Landed line says nothing",
		);
	});

	it("tells of the newest when two landed before the session was told", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);
		await session.turn();
		later(3);
		sayLanded(session.pi.events, {
			...merged,
			ref: "agentic-harness.pi#2811",
		});

		await session.turn();
		await session.turn();

		expect(session.stale().map((one) => one.content)).toEqual([
			expect.stringContaining(
				"agentic-harness.pi#2811 was said landed at 14:33",
			),
		]);
	});

	it("is told though its read-back failed, and so it has no page", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, { ref: merged.ref, what: merged.what });

		await session.turn();
		await session.turn();

		expect(session.stale()).toHaveLength(1);
	});

	it("says nothing of a ticked plan item, which lands too", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, {
			ref: "PLAN-20261203-DQS157#3",
			what: "the gate asks for a check",
		});

		await session.turn();
		await session.turn();

		expect(session.stale()).toEqual([]);
	});

	it("is heard no more once the session has shut down", async () => {
		const session = loaded();
		await session.start();
		await session.shutdown();
		await session.begins();
		sayLanded(session.pi.events, merged);

		await session.turn();
		await session.turn();

		expect(session.stale()).toEqual([]);
	});
});
