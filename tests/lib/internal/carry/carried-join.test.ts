/**
 * Looking for a carried session's arrival: the window that carried it
 * joins it only on the machine it went to, by the words that machine's
 * row gives, and gives up, saying why, once it waited its whole wait.
 * The clock here moves only when the look pauses, so nothing waits.
 */
import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
	ARRIVAL_WAIT_MS,
	arrivalOf,
	failedSays,
	gaveUpSays,
	keysWhileWaiting,
	NODE_STARTS_WITHIN_MS,
	nodeStartsStill,
	STAMPED_AHEAD_MS,
	sameMachine,
} from "../../../../lib/internal/carry/carried-join.ts";
import {
	NODE_PATIENCE_MS,
	type NodeSession,
} from "../../../../lib/mesh/node.ts";

const ATTACH = ["gcp-provider", "run", "kestrel", "--", "mycelium", "attach"];

/** A look whose node answers each row list in turn, the last for good. */
function looking(...answers: (readonly NodeSession[] | undefined)[]) {
	let clock = 0;
	let asked = 0;
	const said: string[] = [];
	const pauses: number[] = [];
	return {
		said,
		pauses,
		asked: () => asked,
		sessions: async () => {
			const answer = answers[Math.min(asked, answers.length - 1)];
			asked += 1;
			return answer;
		},
		say: (line: string) => said.push(line),
		now: () => clock,
		pause: async (ms: number) => {
			pauses.push(ms);
			clock += ms;
		},
	};
}

const here: NodeSession = { id: "01a1", machine: "osprey", state: "idle" };
const arrived: NodeSession = {
	id: "01a1",
	machine: "kestrel",
	state: "idle",
	attach: ATTACH,
};

describe("a carried session's arrival", () => {
	it("joins it at once by its words where it is there already", async () => {
		const look = looking([here, arrived]);

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			attach: ATTACH,
		});
		expect(look.said, "nothing said of a wait").toEqual([]);
	});

	it("says once that it waits, then joins it once it arrives", async () => {
		const look = looking(undefined, [here], [here], [here, arrived]);

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			attach: ATTACH,
		});
		expect(look.said).toEqual([
			"Carried to kestrel; this window joins it there once it arrives.",
		]);
		expect(look.pauses, "each wait longer than the last").toEqual([
			1000, 2000, 4000,
		]);
	});

	it("never joins a row on another machine, nor one with no words", async () => {
		const elsewhere = { ...arrived, machine: "skiff" };
		const unheld: NodeSession = {
			id: "01a1",
			machine: "kestrel",
			state: "idle",
		};
		const other = { ...arrived, id: "0b2c" };
		const look = looking([elsewhere, unheld, other]);

		const arrival = await arrivalOf(look, "01a1", "kestrel", 60_000);

		expect(arrival).toEqual({
			gaveUp:
				"It hadn't arrived on kestrel after 1 minute, so this window can't join it; `mycelium sessions` says where it is.",
		});
		expect(
			look.pauses.every((ms) => ms <= 15_000),
			"no wait past 15 s",
		).toBe(true);
	});

	it("gives up after its whole wait, and not before", async () => {
		const look = looking([here]);

		const arrival = await arrivalOf(look, "01a1", "kestrel");
		const waited = look.pauses.reduce((sum, ms) => sum + ms, 0);

		expect(arrival).toHaveProperty("gaveUp");
		expect(waited).toBeGreaterThanOrEqual(ARRIVAL_WAIT_MS);
		expect(waited - (look.pauses.at(-1) ?? 0)).toBeLessThan(ARRIVAL_WAIT_MS);
	});

	// On 7 December a hub's arrival took longer than this window looks,
	// and a window in a hold nobody watches waited on a key for good.
	it("says it looks again once woken where its holder parks it, and asks a key to close where none does", () => {
		const gaveUp = "It hadn't arrived on kestrel after 20 minutes.";

		expect(gaveUpSays(gaveUp, true)).toBe(
			`${gaveUp} This window looks for it again once it is woken; Ctrl-C while it looks closes it.`,
		);
		expect(gaveUpSays(gaveUp, false)).toBe(
			`${gaveUp} Press any key to close this window.`,
		);
	});

	it("knows a machine by its name before the first dot, in any case", async () => {
		const look = looking([{ ...arrived, machine: "Kestrel.local" }]);

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			attach: ATTACH,
		});
		expect(sameMachine("kestrel", "KESTREL"), "any case").toBe(true);
		expect(sameMachine("kestrel", "kestrel2"), "another name it begins").toBe(
			false,
		);
		expect(sameMachine("", ".local"), "no name before the dot").toBe(false);
	});
});

/**
 * A terminal's keyboard that says how it was left. As a real one does,
 * it keeps what is typed while nobody reads it, and gives it to the
 * first reader once it flows: a key typed in the wait is never lost
 * merely because nothing listened then.
 */
function keyboard(found: { isRaw?: boolean } = {}) {
	const typed = new EventEmitter();
	const raw: boolean[] = [];
	const kept: Buffer[] = [];
	let flowing = false;
	const give = () => {
		while (flowing && typed.listenerCount("data") > 0 && kept.length > 0) {
			typed.emit("data", kept.shift());
		}
	};
	return {
		raw,
		flowing: () => flowing,
		type: (key: string) => {
			kept.push(Buffer.from(key));
			give();
		},
		listeners: () => typed.listenerCount("data"),
		input: {
			...found,
			setRawMode: (on: boolean) => raw.push(on),
			resume: () => {
				flowing = true;
				give();
			},
			pause: () => {
				flowing = false;
			},
			on: (event: "data", listener: (chunk: unknown) => void) => {
				typed.on(event, listener);
				give();
			},
			off: (event: "data", listener: (chunk: unknown) => void) =>
				typed.off(event, listener),
		},
	};
}

/** Says whether `pending` has settled, once the turn its settling queued has run. */
function watched(pending: Promise<void>): () => Promise<boolean> {
	let done = false;
	pending.then(() => {
		done = true;
	});
	return async () => {
		await Promise.resolve();
		return done;
	};
}

describe("the keys a waiting window takes", () => {
	it("lets no key typed while it waited close the give-up line", async () => {
		const keys = keyboard();
		const waiting = keysWhileWaiting(keys.input, () => undefined);
		keys.type("q");
		keys.type("\r");

		const settled = watched(waiting.next());

		expect(await settled(), "keys typed in the wait answer nothing").toBe(
			false,
		);
		keys.type(" ");
		expect(await settled(), "a key typed after the line closes it").toBe(true);
	});

	it("still stops the wait on a Ctrl-C or a Ctrl-\\", () => {
		const keys = keyboard();
		let stopped = 0;
		keysWhileWaiting(keys.input, () => {
			stopped += 1;
		});

		keys.type("x");
		expect(stopped, "another key stops nothing").toBe(0);
		keys.type("\u0003");
		expect(stopped, "a Ctrl-C stops the wait").toBe(1);
		keys.type("\u001c");
		expect(stopped, "a Ctrl-\\ stops it too").toBe(2);
	});

	it("leaves a keyboard found raw raw", () => {
		const keys = keyboard({ isRaw: true });

		keysWhileWaiting(keys.input, () => undefined).release();

		expect(keys.raw, "raw while waiting, and raw again after").toEqual([
			true,
			true,
		]);
	});

	it("gives the keyboard back as it was for the join", () => {
		const keys = keyboard();
		const waiting = keysWhileWaiting(keys.input, () => undefined);
		expect(keys.flowing(), "it reads keys while it waits").toBe(true);

		waiting.release();

		expect(keys.raw, "raw while waiting, then cooked again").toEqual([
			true,
			false,
		]);
		expect(keys.flowing(), "it reads no key the join should have").toBe(false);
		expect(keys.listeners(), "no key is taken after").toBe(0);
	});
});

describe("a carried session the machine it went to said didn't come whole", () => {
	const notWhole = (lacking: readonly string[]) => ({
		whole: false as const,
		why: "No file came in 25 minutes.",
		lacking,
	});
	const SAYS =
		'kestrel says the session arrived there and didn\'t come whole: "No file came in 25 minutes."';
	const CANT =
		"So this window can't join it; `mycelium sessions` says where it is.";

	it("gives up at its first look, saying what that machine said and what it lacked", async () => {
		const look = {
			...looking([here]),
			ended: () => notWhole(["a.jsonl", "b.bundle"]),
		};

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			gaveUp: `${SAYS} It said it still lacked "a.jsonl" and "b.bundle". ${CANT}`,
		});
		expect(look.pauses, "no wait").toEqual([]);
		expect(look.said, "nothing said of a wait").toEqual([]);
	});

	it("names up to five files lacked and counts the rest, and says nothing of none", async () => {
		const says = async (lacking: readonly string[]) => {
			const look = { ...looking([here]), ended: () => notWhole(lacking) };
			const arrival = await arrivalOf(look, "01a1", "kestrel");
			return "gaveUp" in arrival ? arrival.gaveUp : "joined";
		};

		expect(await says([])).toBe(`${SAYS} ${CANT}`);
		expect(await says(["a"])).toBe(
			`${SAYS} It said it still lacked "a". ${CANT}`,
		);
		expect(await says(["a", "b", "c", "d", "e"])).toBe(
			`${SAYS} It said it still lacked "a", "b", "c", "d" and "e". ${CANT}`,
		);
		expect(await says(["a", "b", "c", "d", "e", "f", "g", "h"])).toBe(
			`${SAYS} It said it still lacked "a", "b", "c", "d", "e" and 3 more. ${CANT}`,
		);
	});

	it("joins it by a row with words whatever that machine said of an arrival", async () => {
		const look = { ...looking([here, arrived]), ended: () => notWhole([]) };

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			attach: ATTACH,
		});
	});

	it("goes on looking where that machine said it came whole, or said nothing", async () => {
		for (const ended of [() => ({ whole: true as const }), () => undefined]) {
			const look = { ...looking([here]), ended };

			expect(await arrivalOf(look, "01a1", "kestrel", 60_000)).toEqual({
				gaveUp:
					"It hadn't arrived on kestrel after 1 minute, so this window can't join it; `mycelium sessions` says where it is.",
			});
		}
	});

	it("gives up at the look that first finds the word, however long it waited before", async () => {
		let asked = 0;
		const look = {
			...looking([here]),
			ended: () => {
				asked += 1;
				return asked > 2 ? notWhole([]) : undefined;
			},
		};

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			gaveUp: `${SAYS} ${CANT}`,
		});
		expect(look.pauses).toEqual([1000, 2000]);
	});
});

// A carry closes its session before its node pushes it. Where the node
// then says the push or the share failed, nothing started anywhere, so
// the window stops looking for a row that never comes.
describe("a carried session whose carry failed before it left", () => {
	/** The word that it failed at its push, holding no time it was said. */
	const PUSH = { step: "push" as const };

	it("stops at the look that finds the word, saying the step, having waited no longer", async () => {
		let looks = 0;
		const look = {
			...looking([here]),
			failed: () => {
				looks += 1;
				return looks < 3 ? undefined : { step: "share" as const, said: 5 };
			},
		};

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			failed: { step: "share", said: 5 },
		});
		expect(look.pauses, "two waits, then the word").toEqual([1000, 2000]);
		expect(look.said, "the wait was said once").toEqual([
			"Carried to kestrel; this window joins it there once it arrives.",
		]);
	});

	it("stops at its first look where the word is there already, saying nothing of a wait", async () => {
		const look = { ...looking([here]), failed: () => PUSH };

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			failed: PUSH,
		});
		expect(look.said).toEqual([]);
	});

	// An arrival that didn't come whole started no pi, so the word still
	// stands, and its node starts the session here: the window says that
	// rather than that it can't join.
	it("says the word over a machine's saying its arrival didn't come whole", async () => {
		const look = {
			...looking([here]),
			failed: () => ({ step: "share" as const }),
			ended: () => ({ whole: false, why: "a tree was missing", lacking: [] }),
		};

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			failed: { step: "share" },
		});
	});

	// A row with words is the session running there, whatever a word says.
	it("joins it by a row with words whatever the word says", async () => {
		const look = {
			...looking([here, arrived]),
			failed: () => PUSH,
		};

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			attach: ATTACH,
		});
	});

	it("looks on as before where no word is there", async () => {
		const look = { ...looking([here], [arrived]), failed: () => undefined };

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			attach: ATTACH,
		});
	});

	// The window starts nothing: a holder runs what it is named in its
	// own environment, without the fence the session was started under.
	it("says the step it failed at and that its node starts it here, within what time", () => {
		const now = 10 * 60_000;
		const fresh = (step: "push" | "share" | "start-unsent", ago: number) =>
			failedSays("kestrel", { step, said: now - ago }, "01a1", now);

		expect(fresh("push", 0)).toBe(
			"Its carry to kestrel failed at the push, before anything started there, so the session is still this machine's. Its node starts it here again within 1 minute; `mycelium sessions` says where it is.",
		);
		expect(fresh("share", NODE_STARTS_WITHIN_MS)).toContain(
			"failed at the share, before anything started there, so the session is still this machine's. Its node starts it here again within 1 minute;",
		);
		// Said as "the start", the line would read as something started.
		expect(fresh("start-unsent", 0)).toContain(
			"Its carry to kestrel failed at the start, which was never sent, before anything started there, so the session is still this machine's.",
		);
	});

	// Its node waits that long for no hold to name the session and then
	// starts nothing: a window that finds the word later, as one woken
	// again or a join typed by hand, promises no start that isn't coming.
	it("promises no start once its node's wait is over, and says what opens the session here", () => {
		const now = 10 * 60_000;
		const late = (ago: number) =>
			failedSays("kestrel", { step: "push", said: now - ago }, "01a1", now);

		// Rounded, its first half minute past the wait read as inside it.
		expect(late(NODE_STARTS_WITHIN_MS + 1)).toBe(
			"Its carry to kestrel failed at the push, before anything started there, so the session is still this machine's. Its node starts it here again only within 1 minute of saying so, and it said so over 1 minute ago: `mycelium sessions` says whether it runs, and where it runs nowhere, `pi --session 01a1` opens it here, under the fence of the shell it is typed in and not the one its node kept for it.",
		);
		expect(late(89_999)).toContain(", and it said so over 1 minute ago: ");
		expect(late(90_000)).toContain(", and it said so 2 minutes ago: ");
		expect(late(7.4 * 60_000)).toContain(", and it said so 7 minutes ago: ");
	});

	// Its node starts nothing any more, so no hold of the window's keeps
	// a start back: under no holder it stays until a key, as a look that
	// gave up does, since the line is all that says what opens the
	// session, and it goes with a window that closes.
	it("says a key closes the window where it stays, which it does only once no start is coming", () => {
		const now = 10 * 60_000;
		const word = (ago: number) => ({ step: "push" as const, said: now - ago });

		expect(nodeStartsStill(word(0), now), "said now").toBe(true);
		expect(
			nodeStartsStill(word(NODE_STARTS_WITHIN_MS), now),
			"at the end of its wait",
		).toBe(true);
		expect(
			nodeStartsStill(word(NODE_STARTS_WITHIN_MS + 1), now),
			"a moment past it",
		).toBe(false);
		// A stamp rounded up to its second, or a clock stepped back a
		// moment: kept waiting on a key, the window would hold the session
		// through the very minute its node starts it in.
		expect(STAMPED_AHEAD_MS, "a moment is two seconds, no more").toBe(2_000);
		expect(
			nodeStartsStill(word(-STAMPED_AHEAD_MS), now),
			"stamped a moment ahead",
		).toBe(true);
		expect(
			nodeStartsStill(word(-STAMPED_AHEAD_MS - 1), now),
			"stamped further ahead than that",
		).toBe(false);
		expect(nodeStartsStill({ step: "push" }, now), "no time").toBe(false);
		expect(failedSays("kestrel", word(5 * 60_000), "01a1", now, true)).toBe(
			"Its carry to kestrel failed at the push, before anything started there, so the session is still this machine's. Its node starts it here again only within 1 minute of saying so, and it said so 5 minutes ago: `mycelium sessions` says whether it runs, and where it runs nowhere, `pi --session 01a1` opens it here, under the fence of the shell it is typed in and not the one its node kept for it. Press any key to close this window.",
		);
		expect(
			failedSays("kestrel", word(0), "01a1", now, true),
			"a start is coming, so the window ends",
		).not.toContain("Press any key");
	});

	it("promises no start where the word doesn't say when it was said", () => {
		expect(failedSays("kestrel", { step: "share" }, "01a1", 0)).toBe(
			"Its carry to kestrel failed at the share, before anything started there, so the session is still this machine's. Its node starts it here again only within 1 minute of saying so, and its word doesn't say when that was: `mycelium sessions` says whether it runs, and where it runs nowhere, `pi --session 01a1` opens it here, under the fence of the shell it is typed in and not the one its node kept for it.",
		);
	});

	// Its node writes the word by this machine's clock, so one stamped
	// ahead of it was said before that clock was set back, or by
	// something else: it would read as said this minute for good. One a
	// moment ahead reads as just said.
	it("promises no start where the word is stamped ahead of this clock by more than a moment", () => {
		const now = 10 * 60_000;
		const ahead = (by: number) =>
			failedSays("kestrel", { step: "push", said: now + by }, "01a1", now);

		expect(ahead(STAMPED_AHEAD_MS)).toBe(
			"Its carry to kestrel failed at the push, before anything started there, so the session is still this machine's. Its node starts it here again within 1 minute; `mycelium sessions` says where it is.",
		);
		expect(ahead(STAMPED_AHEAD_MS + 1)).toBe(
			"Its carry to kestrel failed at the push, before anything started there, so the session is still this machine's. Its node starts it here again only within 1 minute of saying so, and its word is stamped ahead of this machine's clock: `mycelium sessions` says whether it runs, and where it runs nowhere, `pi --session 01a1` opens it here, under the fence of the shell it is typed in and not the one its node kept for it.",
		);
		expect(ahead(60 * 60_000)).toContain(
			", and its word is stamped ahead of this machine's clock: ",
		);
	});

	// Its node starts the session only once no hold names it, and stops
	// waiting for that: the window must be gone well inside that wait,
	// however long it had looked before the word came.
	it("ends at the look after the word comes, each look well inside the time its node waits for the hold to go", async () => {
		let word: { step: "push" } | undefined;
		const look = {
			...looking([here]),
			failed: () => word,
		};
		const pause = look.pause;
		look.pause = async (ms: number) => {
			await pause(ms);
			// Said during the twelfth wait, long after the waits stopped growing.
			if (look.pauses.length === 12) word = { step: "push" };
		};

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			failed: { step: "push" },
		});
		expect(look.pauses, "no wait after the one it came in").toHaveLength(12);
		const longest = Math.max(...look.pauses);
		expect(look.pauses.slice(-3), "the waits stopped growing").toEqual([
			longest,
			longest,
			longest,
		]);
		expect(
			(longest + NODE_PATIENCE_MS) * 2,
			"its longest wait and its node's answer, twice over",
		).toBeLessThan(NODE_STARTS_WITHIN_MS);
	});
});
