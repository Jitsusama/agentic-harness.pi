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
import {
	answerWanted,
	forgetWanted,
	noteWanted,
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

const told: string[] = [];
const SESSION = {
	ui: { notify: (text: string) => told.push(text) },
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
	const pick = (value: string) => {
		const row = standing();
		if (row === undefined) throw new Error("no row stands");
		return wants.answer?.(wantId("approval", row.since), { value });
	};
	return { heard, wants, standing, pick };
}

/** What the session was told of a pick. */
const heardOfPick: string[] = [];

describe("an act held for the person's word, as a row they answer anywhere", () => {
	beforeEach(() => {
		heardOfPick.length = 0;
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
	) =>
		noteWanted(SESSION, key, what, at, {
			yes,
			typed,
			wants,
			now: () => NOON + MINUTE,
		});

	it("says the act, offers its yes by the act's own name, and stands alone", () => {
		const { wants, standing } = rows();

		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		expect(standing()).toMatchObject({
			said: "Held for your word: merging a#1",
			asked: expect.stringContaining("no line you typed asks for it"),
			ask: {
				choices: [
					{ value: "yes", label: "Merge a#1" },
					{ value: "leave", label: "Leave It" },
				],
			},
		});
	});

	it("is theirs to do once they pick its yes, and the session is told to do it now", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		pick("yes");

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

		pick("yes");

		expect(yesTo(SESSION, "close:b#2", NOON + 2 * MINUTE)).toBeDefined();
		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
		expect(standing()?.said).toBe("Held for your word: merging a#1");
	});

	it("stands half an hour from the pick, as a typed yes does", () => {
		const { wants, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		pick("yes");

		expect(
			yesTo(SESSION, "merge:a#1", NOON + MINUTE + 31 * MINUTE),
		).toBeUndefined();
	});

	it("leaves the act undone on Leave It: no yes, typed after or not, and no row anew", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		pick("leave");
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
		pick("leave");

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
		pick("yes");
		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeDefined();
	});

	it("stands, and gives no yes, where the session can't be told of the pick", () => {
		const { wants, standing, pick } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");
		tellHeldThrough(SESSION, () => {
			throw new Error("no session reached");
		});

		expect(() => pick("yes")).toThrow("no session reached");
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

		pick("yes");

		expect(standing(), "the old row stood beneath the new").toBeUndefined();
	});

	it("goes with a session that becomes another", () => {
		const { wants, standing } = rows();
		holds(wants, "merge:a#1", "merging a#1", "Merge a#1");

		forgetWanted(SESSION);

		expect(standing(), "a row outlived its session").toBeUndefined();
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
