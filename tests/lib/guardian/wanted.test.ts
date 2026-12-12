/**
 * What a guard refused for want of the person's word, and their yes
 * to it: held until their next line, theirs for each act held where
 * that line is a yes, and told to them; ended by any other line.
 */

import {
	createEventBus,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sessionCell, sessionSlot } from "../../../lib/core/session/index.ts";
import {
	answerWanted,
	forgetWanted,
	leftOnItsRow,
	noteWanted,
	rowsHoldPark,
	tellHeldThrough,
	yesTo,
} from "../../../lib/guardian/wanted.ts";
import {
	forgetNoPerson,
	learnNoPerson,
} from "../../../lib/internal/session/no-person.ts";
import {
	createWants,
	onWants,
	type WantEvent,
	wantId,
} from "../../../lib/internal/session/wants.ts";
import { installTestHost } from "../../support/session-host.ts";

const told: string[] = [];
const SESSION = {
	ui: { notify: (text: string) => told.push(text) },
	sessionManager: { getSessionId: () => "s-1" },
} as unknown as ExtensionContext;
const NOON = 1_800_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The person types `text` at `at`: a yes or not, ending older yeses or not. */
const types = (text: string, at: number, yes: boolean, ends = true) =>
	answerWanted(SESSION, yes, { text, at }, ends);

beforeEach(() => {
	forgetWanted(SESSION);
	told.length = 0;
});

describe("an act held for the person's word", () => {
	it("is theirs to do once they say yes, on the line that said it", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("do it", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBe("do it");
	});

	it("is told to them once, however often it is asked while it waits", () => {
		expect(
			noteWanted(SESSION, "merge:a#1", "merging a#1", NOON),
			"the first refusal",
		).toBe(true);
		expect(
			noteWanted(SESSION, "merge:a#1", "merging a#1", NOON + MINUTE),
			"the second",
		).toBe(false);
	});

	it("is asked anew once it has waited half a day", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);

		expect(
			noteWanted(SESSION, "merge:a#1", "merging a#1", NOON + 12 * HOUR),
			"half a day on",
		).toBe(true);
		types("yes", NOON + 12 * HOUR + MINUTE, true);
		expect(yesTo(SESSION, "merge:a#1", NOON + 12 * HOUR + MINUTE)).toBe("yes");
	});

	it("is answered with each other act held beside it, and they are told which", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		noteWanted(SESSION, "tend:a#1", "an edit of a#1", NOON);
		types("yes", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBe("yes");
		expect(yesTo(SESSION, "tend:a#1", NOON + MINUTE)).toBe("yes");
		expect(told).toEqual(["Your yes takes: merging a#1; an edit of a#1."]);
	});

	// A build from before rows kept no word of whether a typed yes takes
	// an act; a reload carries what it held into this one.
	it("is theirs on a typed yes where a build from before rows held it", () => {
		sessionSlot<{ held: Map<string, object> }>(
			"pi:held-for-the-persons-word",
			SESSION,
			() => ({ held: new Map() }),
		).held.set("merge:a#1", { what: "merging a#1", at: NOON });

		types("yes", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBe("yes");
	});

	it("stands through a line of theirs that ends no yes", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + MINUTE, true);
		types("and say what the checks showed", NOON + 2 * MINUTE, false, false);

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBe("yes");
	});
});

describe("a yes that reaches nothing", () => {
	it("is one typed with nothing held, of which nothing is told", () => {
		types("yes", NOON, true);

		expect(yesTo(SESSION, "merge:a#1", NOON)).toBeUndefined();
		expect(told).toEqual([]);
	});

	it("is one for another act than the one asked of", () => {
		noteWanted(SESSION, "tend:a#1", "an edit of a#1", NOON);
		types("yes", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBeUndefined();
	});

	it("is one to an act held after it was typed", () => {
		noteWanted(SESSION, "tend:a#1", "an edit of a#1", NOON);
		types("yes", NOON + MINUTE, true);
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON + 2 * MINUTE);

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
	});

	it("is one typed after another line, which ended the wait", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("what does it change?", NOON + MINUTE, false);
		types("ok", NOON + 2 * MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
		expect(
			noteWanted(SESSION, "merge:a#1", "merging a#1", NOON + 3 * MINUTE),
			"tried again, it is held and told anew",
		).toBe(true);
	});

	it("is one to an act that waited half a day unasked again", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + 12 * HOUR, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + 12 * HOUR)).toBeUndefined();
		expect(told).toEqual([]);
	});

	it("is one typed more than half an hour ago", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + 31 * MINUTE)).toBe("yes");
		expect(yesTo(SESSION, "merge:a#1", NOON + 31 * MINUTE + 1)).toBeUndefined();
	});

	it("is one a line of theirs ended, with what was held beside it", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + MINUTE, true);
		noteWanted(SESSION, "close:a#1", "closing a#1", NOON + MINUTE);
		types("no, wait", NOON + 2 * MINUTE, false);
		types("yes", NOON + 3 * MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + 3 * MINUTE)).toBeUndefined();
		expect(yesTo(SESSION, "close:a#1", NOON + 3 * MINUTE)).toBeUndefined();
	});

	it("is one of a session that became another", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + MINUTE, true);
		forgetWanted(SESSION);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBeUndefined();
	});
});

/** Wants bound to a bus, every want said on it, and the row that stands. */
function rows() {
	const bus = createEventBus();
	const heard: WantEvent[] = [];
	onWants(bus, (want) => heard.push(want));
	const wants = createWants();
	wants.bind(bus);
	const standing = () => {
		const last = heard.at(-1);
		return last?.kind === "approval" && last.said !== null ? last : undefined;
	};
	const pick = (label: string) => {
		const row = standing();
		const choice = row?.ask?.choices.find((one) => one.label === label);
		if (row === undefined || choice === undefined) {
			throw new Error(`no row offers ${label}`);
		}
		return wants.answer?.(wantId("approval", row.since), {
			value: choice.value,
		});
	};
	return { heard, wants, standing, pick };
}

/** What the session was told of a pick. */
const heardOfPick: string[] = [];

describe("an act held for the person's word, as a row they answer anywhere", () => {
	/** The time a pick is taken at. */
	let pickedAt = NOON + MINUTE;

	beforeEach(() => {
		heardOfPick.length = 0;
		pickedAt = NOON + MINUTE;
		tellHeldThrough(SESSION, (text) => heardOfPick.push(text));
	});
	afterEach(() => forgetNoPerson());

	/** Hold `key` on a row of `wants`, its yes called `yes`, at noon. */
	const holds = (
		wants: ReturnType<typeof createWants>,
		key: string,
		what: string,
		yes: string,
		typed = true,
		at = NOON,
		more: string | undefined = undefined,
		session = SESSION,
	) =>
		noteWanted(session, key, what, at, {
			yes,
			typed,
			wants,
			now: () => pickedAt,
			...(more === undefined ? {} : { more }),
		});

	it("says the act, offers its yes by the act's own name, and stands alone", () => {
		const { wants, standing } = rows();

		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		expect(standing()).toMatchObject({
			said: "Held for your word: merging a#1",
			asked: expect.stringContaining("no line you typed asks for it"),
			ask: {
				choices: [
					{ value: expect.any(String), label: "Merge a#1" },
					{ value: expect.any(String), label: "Leave It" },
				],
			},
		});
	});

	it("is theirs to do once they pick its yes, and the session is told to do it now", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		pick("Merge a#1");

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toContain(
			"Merge a#1",
		);
		expect(heardOfPick).toEqual([
			expect.stringMatching(/merging a#1.*do it now/su),
		]);
		expect(standing(), "the row answered still stood").toBeUndefined();
	});

	it("takes a yes for the one act its row names, and leaves the rest held", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		holds(wants, "close:b#2", "closing b#2", "Close b#2");

		pick("Close b#2");

		expect(yesTo(SESSION, "close:b#2", NOON + 2 * MINUTE)).toBeDefined();
		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
		expect(standing()?.said).toBe("Held for your word: merging a#1");
	});

	it("stands half an hour from the pick, not from when the act was held", () => {
		const { wants, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		pickedAt = NOON + 20 * MINUTE;
		pick("Merge a#1");

		expect(
			yesTo(SESSION, "merge:a#1", NOON + 49 * MINUTE),
			"a yes picked 29 minutes ago had run out",
		).toBeDefined();
		expect(yesTo(SESSION, "merge:a#1", NOON + 51 * MINUTE)).toBeUndefined();
	});

	it("leaves the act undone on Leave It: no yes, typed after or not, and no row anew", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		pick("Leave It");
		types("yes", NOON + 2 * MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
		expect(heardOfPick).toEqual([
			expect.stringMatching(/merging a#1.*undone/su),
		]);
		expect(standing(), "the row left still stood").toBeUndefined();
	});

	it("is not raised again while the act they left still waits", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		pick("Leave It");

		expect(
			holds(wants, "merge:a#1", "merging a#1", "Merge a#1"),
			"asked again a minute on",
		).toBe(false);
		expect(standing(), "a row they had answered came back").toBeUndefined();
	});

	it("is lowered by the yes they type, which takes the act as it did", () => {
		const { wants, standing } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		types("go ahead", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBe("go ahead");
		expect(standing(), "a row stood for an act taken").toBeUndefined();
	});

	it("is lowered by any other line they type, which ends the wait", () => {
		const { wants, standing } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		types("what does it change?", NOON + MINUTE, false);

		expect(standing(), "a row stood for a wait that ended").toBeUndefined();
	});

	it("is the only way to an act held where no window stands: a typed yes neither takes nor lowers it", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1", false);

		types("yes", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBeUndefined();
		expect(standing()?.said).toBe("Held for your word: merging a#1");
		pick("Merge a#1");
		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeDefined();
	});

	it("stands, and gives no yes, where the session can't be told of the pick", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		tellHeldThrough(SESSION, () => {
			throw new Error("no session reached");
		});

		expect(() => pick("Merge a#1")).toThrow("no session reached");
		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
		expect(standing()?.said).toBe("Held for your word: merging a#1");
	});

	it("gives way to a new row where the act is asked anew after half a day", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		holds(
			wants,
			"merge:a#1",
			"merging a#1",
			"Merge a#1",
			true,
			NOON + 13 * HOUR,
		);

		pick("Merge a#1");

		expect(standing(), "the old row stood beneath the new").toBeUndefined();
	});

	it("goes with a session that becomes another", () => {
		const { wants, standing } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		forgetWanted(SESSION);

		expect(standing(), "a row outlived its session").toBeUndefined();
	});

	it("answers to values of its own, so a yes read on one row lands on no other", () => {
		const { wants, standing } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		const beneath = standing()?.ask?.choices[0]?.value ?? "";
		holds(wants, "close:b#2", "closing b#2", "Close b#2");
		const id = wantId("approval", standing()?.since ?? "");

		expect(standing()?.ask?.choices[0]?.value).not.toBe(beneath);
		expect(
			wants.answer?.(id, { value: beneath }),
			"the row on top took the yes of the one beneath",
		).toBe(false);
		expect(
			wants.answer?.(id, { value: "yes" }),
			"a row took a yes that names none",
		).toBe(false);
		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
		expect(yesTo(SESSION, "close:b#2", NOON + 2 * MINUTE)).toBeUndefined();
	});

	it("says its yes is for that act and nothing else, to them and to the session", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		const row = standing();

		pick("Merge a#1");

		expect(row?.ask?.choices[0]?.description).toContain("this one act");
		expect(heardOfPick).toEqual([expect.stringContaining("nothing else")]);
	});

	it("says what else its yes covers, where it covers more than its act", () => {
		const covers = "It covers anything else done to a#1 short of a merge.";
		const { wants, standing, pick } = rows();
		holds(
			wants,
			"tend:a#1",
			"marking ready a#1",
			"Mark Ready a#1",
			true,
			NOON,
			covers,
		);
		const row = standing();

		pick("Mark Ready a#1");

		expect(row?.asked).toContain(covers);
		expect(row?.ask?.choices[0]?.description).not.toContain("this one act");
		expect(heardOfPick).toEqual([expect.stringContaining(covers)]);
		expect(heardOfPick.join()).not.toContain("nothing else");
	});

	it("names its yes on one line, whatever the change is called", () => {
		const { wants, standing } = rows();

		holds(
			wants,
			"merge:a#1",
			"merging a#1",
			`Merge a#1\nLeave It ${"x".repeat(200)}`,
		);

		const label = standing()?.ask?.choices[0]?.label ?? "";
		expect(label).toMatch(/^Merge a#1 Leave It x+/u);
		expect(label).not.toContain("\n");
		expect(label.length).toBeLessThanOrEqual(120);
	});

	it("stands, and gives no yes, where no load tells the session of a pick", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		sessionCell("agentic-harness.held-row-teller", SESSION).clear();

		pick("Merge a#1");

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
		expect(standing()?.said).toBe("Held for your word: merging a#1");
	});

	// pi makes a tool call's context throw once a reload replaces it, and
	// a host finds a session's state by it.
	it("is answered after a reload, by a pick that reads nothing of the call that held it", () => {
		const host = installTestHost();
		try {
			let stale = false;
			const call = {
				ui: { notify: () => {} },
				sessionManager: {
					getSessionId() {
						if (stale) throw new Error("a context from before the reload");
						return "a";
					},
				},
			} as unknown as ExtensionContext;
			const { wants, pick } = rows();
			tellHeldThrough(call, (text) => heardOfPick.push(text));
			holds(
				wants,
				"merge:a#1",
				"merging a#1",
				"Merge a#1",
				true,
				NOON,
				undefined,
				call,
			);
			stale = true;

			pick("Merge a#1");

			expect(heardOfPick).toEqual([expect.stringContaining("do it now")]);
		} finally {
			host.dispose();
		}
	});

	it("is known as left, until a line of theirs ends the wait", () => {
		const { wants, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		expect(leftOnItsRow(SESSION, "merge:a#1"), "before it was").toBe(false);

		pick("Leave It");

		expect(leftOnItsRow(SESSION, "merge:a#1"), "once it was").toBe(true);
		types("carry on", NOON + 2 * MINUTE, false);
		expect(leftOnItsRow(SESSION, "merge:a#1"), "after their line").toBe(false);
	});

	describe("and a park of its session", () => {
		let clock = NOON + MINUTE;
		/** What a park asked of `session` is refused for, by its rows. */
		const park = (more: object = {}, session = "s-1") => {
			const ask = { session, refusals: [] as string[], ...more };
			rowsHoldPark(SESSION, () => clock)(ask);
			return ask.refusals;
		};
		beforeEach(() => {
			clock = NOON + MINUTE;
		});

		it("waits while the row stands, since its answer would wake a session that holds nothing", () => {
			const { wants } = rows();
			holds(wants, "merge:a#1", "merging a#1", "Merge a#1", false);

			expect(park()).toEqual(["an act waits on a row for the person's word"]);
		});

		it("goes ahead once the row is answered, either way", () => {
			const { wants, pick } = rows();
			holds(wants, "merge:a#1", "merging a#1", "Merge a#1", false);
			holds(wants, "close:b#2", "closing b#2", "Close b#2", false);

			pick("Close b#2");
			expect(park(), "one row still stood").toHaveLength(1);
			pick("Leave It");

			expect(park()).toEqual([]);
		});

		it("goes ahead where nothing is held, or what is held has no row", () => {
			expect(park()).toEqual([]);
			noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
			expect(park()).toEqual([]);
		});

		it("isn't held for another session, nor where the same session comes straight back", () => {
			const { wants } = rows();
			holds(wants, "merge:a#1", "merging a#1", "Merge a#1", false);

			expect(park({}, "s-2"), "another session's park").toEqual([]);
			expect(park({ restart: true }), "a restart").toEqual([]);
			expect(park({ goesOn: true }), "a park its wake follows").toEqual([]);
			expect(() => rowsHoldPark(SESSION)("not an ask")).not.toThrow();
		});

		it("lowers a row that waited half a day, and waits on it no longer", () => {
			const { wants, standing } = rows();
			holds(wants, "merge:a#1", "merging a#1", "Merge a#1", false);
			clock = NOON + 12 * HOUR;

			expect(park()).toEqual([]);

			expect(standing(), "a row half a day old stood").toBeUndefined();
			expect(
				holds(wants, "merge:a#1", "merging a#1", "Merge a#1", false, clock),
				"the act is asked anew",
			).toBe(true);
		});
	});

	// Held by the wants themselves, which say nothing there (wants.ts).
	it("is laid for nobody where the session was started with no person", async () => {
		await learnNoPerson(
			{ MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" },
			async () => true,
		);
		const { wants, heard } = rows();

		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		expect(heard).toEqual([]);
	});
});
