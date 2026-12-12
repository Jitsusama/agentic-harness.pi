/**
 * A look said as a want, for a session whose look list no launcher
 * reads: it stands as the person's approval with the look's choices,
 * and the person's pick from away is told to the session and lowers it.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	crossingRefusal,
	endLooksThrough,
	forgetLookEnder,
	forgetLookTeller,
	lowerLook,
	raiseLook,
	tellLooksThrough,
} from "../../../extensions/mesh-workflow/look-want.ts";
import {
	createWants,
	LOOK_PART_CHARS,
	lookFrom,
	onWants,
	SEEN,
	type WantEvent,
	wantId,
} from "../../../lib/internal/session/wants.ts";
import type { Look } from "../../../lib/mesh/looks/looks.ts";
import { wantFrom } from "../../../lib/mesh/want.ts";

/** A look at a page, with what it says set by `over`. */
function lookAt(target: string, over: Partial<Look> = {}): Look {
	return {
		v: 1,
		id: `look-${target}`,
		at: "2026-12-02T16:30:00.000Z",
		session: "s1",
		kind: "page",
		target,
		title: "The room's page",
		why: "",
		state: "waiting",
		happened: "The room drew its page.",
		matters: "You can see what it found.",
		...over,
	};
}

/** Wants bound to a bus, everything said on it, and what was told. */
function bound() {
	const bus = createEventBus();
	const heard: WantEvent[] = [];
	onWants(bus, (want) => heard.push(want));
	const wants = createWants();
	wants.bind(bus);
	const told: string[] = [];
	return { heard, wants, told, tell: (text: string) => told.push(text) };
}

/** The id of the newest approval said standing. */
function standingId(heard: readonly WantEvent[]): string {
	const said = [...heard]
		.reverse()
		.find((one) => one.kind === "approval" && one.said !== null);
	if (!(said && "since" in said)) throw new Error("none stands");
	return wantId("approval", said.since);
}

afterEach(() => {
	forgetLookTeller();
	forgetLookEnder();
});

describe("a look said as a want", () => {
	// Council 000014, A: a want outlives a reload, the pi that raised it not.
	it("tells a pick through the live load, and stands while it can't be told", () => {
		const { heard, wants, told, tell } = bound();
		const look = lookAt("https://example.test/r");
		raiseLook(look, tell, wants);
		const id = standingId(heard);
		tellLooksThrough(() => {
			throw new Error("no session reached");
		});

		expect(() => wants.answer?.(id, { value: SEEN })).toThrow();
		expect(heard.at(-1), "a pick nobody heard lowered the want").toMatchObject({
			said: "Look: The room's page",
		});

		const live: string[] = [];
		tellLooksThrough((text) => live.push(text));
		expect(
			wants.answer?.(id, { value: SEEN }),
			"the pick was taken once a session could hear it",
		).toBe(true);
		expect(told, "told through the load that raised it").toEqual([]);
		expect(live).toHaveLength(1);
		expect(heard.at(-1)).toEqual({ kind: "approval", said: null });
	});

	it("stands as an approval offering the look's choices and saying what opens", () => {
		const { heard, wants, told, tell } = bound();
		const look = lookAt("https://example.test/a", {
			choices: [
				{ value: "keep", label: "Keep It", follows: "It stays." },
				{ value: "back", label: "Roll It Back" },
			],
		});

		raiseLook(look, tell, wants);

		const said = heard.at(-1);
		expect(said).toMatchObject({
			kind: "approval",
			said: "Look: The room's page",
			ask: {
				choices: [
					{ value: "Keep It", label: "Keep It", description: "It stays." },
					{ value: "Roll It Back", label: "Roll It Back" },
				],
			},
		});
		expect(said && "asked" in said ? said.asked : "").toContain(
			"Open: https://example.test/a",
		);
		expect(told).toEqual([]);
		lowerLook(look.kind, look.target, wants);
	});

	it("tells the session the person's pick from away, and lowers the want", () => {
		const { heard, wants, told, tell } = bound();
		const look = lookAt("https://example.test/b", {
			choices: [{ value: "keep", label: "Keep It" }],
		});
		raiseLook(look, tell, wants);

		expect(
			wants.answer?.(standingId(heard), { value: "Keep It" }),
			"the pick from away was taken",
		).toBe(true);

		expect(told).toEqual([
			'The person picked "Keep It" on the look "The room\'s page" (https://example.test/b).',
		]);
		expect(heard.at(-1)).toEqual({ kind: "approval", said: null });
	});

	it("offers one choice saying it was seen, for a look that asks nothing back", () => {
		const { heard, wants, told, tell } = bound();
		const look = lookAt("https://example.test/c", { act: "Just See" });
		raiseLook(look, tell, wants);

		expect(heard.at(-1)).toMatchObject({
			ask: { choices: [{ value: SEEN, label: "Just See" }] },
		});
		expect(
			wants.answer?.(standingId(heard), { value: SEEN }),
			"the seen choice was taken",
		).toBe(true);
		expect(told).toEqual([
			'The person saw the look "The room\'s page" (https://example.test/c) from the launcher.',
		]);
	});

	// A launcher lists a look that asks nothing back among his looks and
	// its session as wanting nothing, so over a gate it hid the gate.
	it("stands beneath a gate's approval when it asks nothing back", () => {
		const { heard, wants, told, tell } = bound();
		const lowerGate = wants.raise("approval", "Send the draft?", new Date(), {
			choices: [{ value: "allow", label: "Allow" }],
			take: () => {},
		});
		const said = heard.length;

		const listed = raiseLook(lookAt("https://example.test/g"), tell, wants);

		expect(listed, "its raiser is told it waits").toBe(false);
		expect(heard.length, "the gate still says its line").toBe(said);
		expect(
			wants.answer?.(standingId(heard), { value: SEEN }),
			"the gate offers no such answer",
		).toBe(false);
		expect(told).toEqual([]);
		// Beneath, not lost: the gate lowered, the look is said and answered.
		lowerGate();
		expect(heard.at(-1)).toMatchObject({
			ask: { choices: [{ value: SEEN }] },
		});
		expect(
			wants.answer?.(standingId(heard), { value: SEEN }),
			"the look, once the gate is lowered",
		).toBe(true);
		expect(told).toHaveLength(1);
	});

	it("tells its raiser it is said where nothing stands over it", () => {
		const { wants, tell } = bound();

		expect(
			raiseLook(lookAt("https://example.test/i"), tell, wants),
			"said at once",
		).toBe(true);
	});

	it("stands over a gate's approval when it offers choices of its own", () => {
		const { heard, wants, tell } = bound();
		wants.raise("approval", "Send the draft?", new Date(), {
			choices: [{ value: "allow", label: "Allow" }],
			take: () => {},
		});

		raiseLook(
			lookAt("https://example.test/h", {
				choices: [{ value: "keep", label: "Keep It" }],
			}),
			tell,
			wants,
		);

		expect(heard.at(-1)).toMatchObject({
			ask: { choices: [{ value: "Keep It", label: "Keep It" }] },
		});
	});

	// Council 000024, E: a look that wants his words was told he saw it.
	it("takes the person's own words for a look that wants them", () => {
		const { heard, wants, told, tell } = bound();
		const look = lookAt("https://example.test/w", { wants: { words: true } });
		raiseLook(look, tell, wants);

		expect(heard.at(-1)).toMatchObject({ ask: { allowOther: true } });
		expect(
			wants.answer?.(standingId(heard), { other: "Shorter" }),
			"the person's own words were taken",
		).toBe(true);
		expect(told).toEqual([
			'The person answered the look "The room\'s page" (https://example.test/w) in their own words: Shorter',
		]);
	});

	it("is lowered when the look is taken back, and answers nothing after", () => {
		const { heard, wants, told, tell } = bound();
		const look = lookAt("https://example.test/d");
		raiseLook(look, tell, wants);
		const id = standingId(heard);

		lowerLook(look.kind, look.target, wants);

		expect(heard.at(-1)).toEqual({ kind: "approval", said: null });
		expect(
			wants.answer?.(id, { value: SEEN }),
			"a lowered look answers nothing",
		).toBe(false);
		expect(told).toEqual([]);
	});

	// A record pointed at again by a road that raises no want (a parked
	// question folds into a terminal look's place) is another showing.
	it("stands where the showing that ended is not the one it was raised for", () => {
		const { heard, wants, tell } = bound();
		const look = lookAt("https://example.test/s", { raised: 3 });
		raiseLook(look, tell, wants);

		lowerLook(look.kind, look.target, wants, 4);
		expect(heard.at(-1), "another showing's ending").toMatchObject({
			said: "Look: The room's page",
		});

		lowerLook(look.kind, look.target, wants, 3);
		expect(heard.at(-1), "its own showing's ending").toEqual({
			kind: "approval",
			said: null,
		});
	});

	it("is lowered by an ending that names no showing, as a taking back", () => {
		const { heard, wants, tell } = bound();
		const look = lookAt("https://example.test/s2", { raised: 3 });
		raiseLook(look, tell, wants);

		lowerLook(look.kind, look.target, wants);

		expect(heard.at(-1)).toEqual({ kind: "approval", said: null });
	});

	it("keeps one want standing when the same thing is pointed at again", () => {
		const { heard, wants, told, tell } = bound();
		const first = lookAt("https://example.test/e");
		const again = lookAt("https://example.test/e", { title: "Newer" });
		raiseLook(first, tell, wants);
		raiseLook(again, tell, wants);

		expect(heard.filter((one) => one.said === null)).toEqual([]);
		expect(heard.at(-1)).toMatchObject({ said: "Look: Newer" });
		expect(
			wants.answer?.(standingId(heard), { value: SEEN }),
			"the one standing want took the answer",
		).toBe(true);
		expect(told).toEqual([
			'The person saw the look "Newer" (https://example.test/e) from the launcher.',
		]);
		expect(heard.at(-1)).toEqual({ kind: "approval", said: null });
	});

	// Council 000035, D: the look list folds a thread whatever it opens.
	it("replaces the look on the same thread, though it opens something else", () => {
		const { heard, wants, tell } = bound();
		raiseLook(lookAt("https://example.test/f1", { thread: "t" }), tell, wants);
		raiseLook(
			lookAt("https://example.test/f2", { thread: "t", title: "Second" }),
			tell,
			wants,
		);

		lowerLook("page", "https://example.test/f2", wants);

		expect(heard.at(-1), "the replaced look's want stood").toEqual({
			kind: "approval",
			said: null,
		});
	});

	it("lowers only the looks raised on its own wants", () => {
		const one = bound();
		const other = bound();
		const look = lookAt("https://example.test/g");
		raiseLook(look, one.tell, one.wants);
		raiseLook(look, other.tell, other.wants);

		lowerLook(look.kind, look.target, one.wants);

		expect(one.heard.at(-1)).toEqual({ kind: "approval", said: null });
		expect(other.heard.at(-1), "another's look was lowered").toMatchObject({
			said: "Look: The room's page",
		});
	});
});

// Y2YBTS, 2 December: the launcher draws a room's look-want as a look,
// from the look itself rather than the want's words.
describe("the look a look's want carries", () => {
	it("is said on the want and read back from presence as it was raised", () => {
		const { heard, wants, tell } = bound();
		raiseLook(
			lookAt("https://example.test/h", { kind: "pr", thread: "t9" }),
			tell,
			wants,
		);
		const look = {
			kind: "pr",
			target: "https://example.test/h",
			title: "The room's page",
			thread: "t9",
		};

		expect(heard.at(-1), "the bus said no look").toMatchObject({
			ask: { look },
		});
		expect(wantFrom(heard.at(-1))?.ask?.look, "presence lost it").toEqual(look);
	});

	it("is left to the want's scrubbed words when a part holds a secret", () => {
		const { heard, wants, tell } = bound();
		const token = `ghp_${"Ab3".repeat(12)}`;
		raiseLook(lookAt(`https://example.test/i?t=${token}`), tell, wants);

		const said = heard.at(-1);
		expect(said && "ask" in said ? said.ask?.look : "none said").toBe(
			undefined,
		);
		expect(JSON.stringify(said), "the secret was said").not.toContain(token);
	});

	// Council 000043, A: the line was said as given, scrubbed only whole.
	it("scrubs a secret in the look's title out of the want's line", () => {
		const { heard, wants, tell } = bound();
		const token = `ghp_${"Cd4".repeat(12)}`;
		raiseLook(
			lookAt("https://example.test/j", { title: `Key ${token}` }),
			tell,
			wants,
		);

		const said = heard.at(-1);
		expect(said?.said ?? "none said", "the line kept the secret").not.toContain(
			token,
		);
		expect(JSON.stringify(said), "the secret was said").not.toContain(token);
	});

	// 48BD93D0, 3 December, R-room-look-target-unheld: a worker's presence
	// chose what the person's launcher opens, by any target for any kind.
	it.each([
		["pr", "ghx://open?cmd=calc", "a pull request by no web address"],
		["page", "javascript:alert(1)", "a page by no web address"],
		["file", "-c:!sh", "a file an editor reads as an option"],
		["file", "+:!sh", "a file an editor reads as a command"],
		["file", "notes.md", "a file by no absolute path"],
		["diff", "--cmd=x", "a diff by neither"],
		["terminal", "-e sh", "a terminal naming no session"],
	])("is not read from outside when a %s opens %s: %s", (kind, target) => {
		expect(lookFrom({ kind, target, title: "T" })).toBe(undefined);
	});

	it.each([
		["pr", "https://github.com/o/r/pull/1"],
		["page", "http://localhost:8080/"],
		["file", "/home/j/notes.md"],
		["diff", "https://github.com/o/r/pull/1/files"],
		["diff", "/home/j/change.diff"],
		["terminal", "01a2381c-ce53-7a89-b3b7-3ee548913f0e"],
	])("is read from outside when a %s opens %s", (kind, target) => {
		const look = { kind, target, title: "T" };
		expect(lookFrom(look)).toEqual(look);
	});

	// 48BD93D0, 3 December: the Arabic letter mark was left out of the
	// direction marks, so every format character is held off now.
	it.each([
		"\u061c",
		"\u200b",
		"\u200e",
		"\u200f",
		"\u202a",
		"\u202e",
		"\u2066",
		"\u2069",
		"\u2028",
		"\u2029",
		"\ufeff",
	])("is not read from outside with %j in a part", (mark) => {
		const whole = { kind: "page", target: "https://x.test/", title: "T" };
		expect(lookFrom({ ...whole, target: `${whole.target}${mark}a` })).toBe(
			undefined,
		);
		expect(lookFrom({ ...whole, title: `T${mark}` })).toBe(undefined);
	});

	it("is not read from outside unless its parts are strings in bounds", () => {
		const whole = { kind: "page", target: "https://x.test", title: "T" };

		expect(lookFrom(whole), "a whole look was refused").toEqual(whole);
		expect(lookFrom({ ...whole, title: "" }), "an empty title").toBe(undefined);
		expect(lookFrom({ ...whole, thread: 7 }), "a thread not words").toBe(
			undefined,
		);
		expect(lookFrom({ ...whole, kind: "shell" }), "a kind no look opens").toBe(
			undefined,
		);
		expect(
			lookFrom({ ...whole, target: "https://x.test/\u202egpj.exe" }),
			"a direction mark in the target",
		).toBe(undefined);
		expect(
			lookFrom({ ...whole, title: "T\u0007" }),
			"a control character in the title",
		).toBe(undefined);
		expect(
			lookFrom({
				...whole,
				target: `https://x.test/${"x".repeat(LOOK_PART_CHARS)}`,
			}),
			"a target past its bound",
		).toBe(undefined);
		expect(
			wantFrom({
				kind: "approval",
				since: "2026-12-02T20:00:00.000Z",
				said: "Gate",
				ask: { choices: [] },
			})?.ask,
			"a gate's want gained a look",
		).toEqual({ choices: [] });
	});
});

describe("a look refused because it would cross as words alone", () => {
	const own = "01a15f3a-2255-7463-9909-afa624b025fe";

	it("says the session's own id for a terminal, the one thing that names it", () => {
		expect(
			crossingRefusal({ kind: "terminal", target: "S9", title: "It" }, own),
		).toBe(
			`A terminal opens by its session's id. A look from this machine reaches the person only so. Call show_person again with target set to the session's id, or this session's own mesh address for its own terminal. This session's own id is ${own}.`,
		);
	});

	it("ends on the call that takes a diff", () => {
		expect(
			crossingRefusal({ kind: "diff", target: "lib/mesh", title: "It" }, own),
		).toBe(
			"A diff opens by its URL or its absolute path. A look from this machine reaches the person only so. Call show_person again with target set to the diff's URL, beginning https://, or its file's absolute path, beginning with a slash.",
		);
	});

	it("ends on the call that takes a look whose parts hold marks", () => {
		expect(
			crossingRefusal({
				kind: "page",
				target: "https://x.test/tour",
				title: "The bar \u200d narrowed",
			}),
		).toBe(
			`A look from this machine reaches the person only with its title, target and thread in plain characters, with no control or format marks (an emoji joined from several among them), each at most ${LOOK_PART_CHARS} characters. Call show_person again with title, target and thread so written.`,
		);
	});

	it("says no session's id for a look that is no terminal", () => {
		const refused = crossingRefusal(
			{ kind: "diff", target: "lib/mesh", title: "It" },
			own,
		);
		expect(refused, "a path that is not absolute is refused").toContain(
			"A look from this machine reaches the person only so.",
		);
		expect(refused).not.toContain(own);
	});
});

// 12 December: on a machine whose looks cross as wants, a pick lowered
// the want and left the look's own record waiting, so every reader of
// presences listed an answered look as one he still owed.
describe("a pick on a look said as a want", () => {
	const choosing = {
		choices: [{ value: "keep", label: "Keep It" }],
	};

	it("hands the look and the pick to the live load to end it, once told and lowered", () => {
		const { heard, wants, told, tell } = bound();
		const look = lookAt("https://example.test/e", choosing);
		raiseLook(look, tell, wants);
		const ended: unknown[] = [];
		endLooksThrough((one, given) =>
			ended.push([one.id, given, told.length, heard.at(-1)]),
		);

		wants.answer?.(standingId(heard), { value: "Keep It" });

		expect(ended).toEqual([
			[look.id, { value: "Keep It" }, 1, { kind: "approval", said: null }],
		]);
	});

	it("loses no pick to an ending that throws", () => {
		const { heard, wants, told, tell } = bound();
		raiseLook(lookAt("https://example.test/f"), tell, wants);
		endLooksThrough(() => {
			throw new Error("no folder of looks");
		});

		expect(
			wants.answer?.(standingId(heard), { value: SEEN }),
			"the pick was taken",
		).toBe(true);

		expect(told).toHaveLength(1);
		expect(heard.at(-1)).toEqual({ kind: "approval", said: null });
	});

	it("ends no look for a pick nobody heard", () => {
		const { heard, wants } = bound();
		const untold = () => {
			throw new Error("no session reached");
		};
		raiseLook(lookAt("https://example.test/g"), untold, wants);
		const ended: string[] = [];
		endLooksThrough((one) => ended.push(one.id));

		expect(() => wants.answer?.(standingId(heard), { value: SEEN })).toThrow();

		expect(ended).toEqual([]);
	});
});
