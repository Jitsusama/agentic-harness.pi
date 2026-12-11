/**
 * The looks a presence holds: every look that still stands, as its
 * session says it and as whoever reads presences reads it back.
 */
import { describe, expect, it } from "vitest";
import type { Look } from "../../../lib/mesh/looks/looks.ts";
import {
	looksSaid,
	looksToSay,
	MOST_LOOKS_SAID,
} from "../../../lib/mesh/presence-looks.ts";

const LAID = "2026-12-05T17:00:00.000Z";

/** A look as the looks folder keeps it, only to see unless `over` says. */
function look(over: Partial<Look> = {}): Look {
	return {
		v: 1,
		id: "look-1",
		at: LAID,
		session: "0193-session",
		kind: "page",
		target: "https://example.test/tour",
		title: "The Tour",
		why: "The tour is up. It shows the new bar.",
		asks: false,
		state: "waiting",
		...over,
	};
}

describe("the looks a session says in its presence", () => {
	it("says each by its own id, when it was laid, where it stands and what opens", () => {
		const said = looksToSay([
			look({
				thread: "q-41",
				raised: 2,
				happened: "The tour is up.",
				matters: "It shows the new bar.",
				act: "Just See",
			}),
		]);

		expect(said).toEqual([
			{
				id: "look-1",
				at: LAID,
				state: "waiting",
				asks: false,
				kind: "page",
				target: "https://example.test/tour",
				title: "The Tour",
				thread: "q-41",
				raised: 2,
				happened: "The tour is up.",
				matters: "It shows the new bar.",
				act: "Just See",
			},
		]);
	});

	it("says the answers a look offers as a want says them, and whether his own words are taken", () => {
		const said = looksToSay([
			look({
				choices: [
					{ value: "keep", label: "Keep It", follows: "It stays." },
					{ value: "back", label: "Roll It Back" },
				],
				wants: { words: true },
				asks: true,
			}),
		]);

		expect(said?.[0]).toMatchObject({
			asks: true,
			choices: [
				{ value: "Keep It", label: "Keep It", description: "It stays." },
				{ value: "Roll It Back", label: "Roll It Back" },
			],
			words: true,
		});
	});

	it("says one he has opened as opened, and none he is done with or that ended without him", () => {
		const said = looksToSay([
			look({ id: "a", state: "opened" }),
			look({ id: "b", state: "cleared" }),
			look({ id: "c", state: "resolved" }),
			look({ id: "d", state: "expired" }),
		]);

		expect(said).toEqual([
			expect.objectContaining({ id: "a", state: "opened" }),
		]);
	});

	it("takes one that doesn't say whether it asks as asking, as its record reads", () => {
		const { asks: _unsaid, ...kept } = look();

		expect(looksToSay([kept])?.[0]?.asks, "it asks").toBe(true);
	});

	it("says its why as what happened, for one kept before looks said what happened", () => {
		expect(looksToSay([look()])?.[0]?.happened).toBe(
			"The tour is up. It shows the new bar.",
		);
	});

	it("says none whose id or target runs over a line or past its bound, since a cut one names something else", () => {
		const said = looksToSay([
			look({ id: "a", target: `https://example.test/${"x".repeat(2100)}` }),
			look({ id: "b\nc" }),
			look({ id: "d" }),
		]);

		expect(said?.map((one) => one.id)).toEqual(["d"]);
	});

	it("says none whose target holds a credential, since a scrubbed one names something else", () => {
		const said = looksToSay([
			look({
				id: "a",
				target:
					"https://example.test/?key=ghp_abcdefghijklmnopqrstuvwxyz0123456789",
			}),
			look({ id: "d" }),
		]);

		expect(said?.map((one) => one.id)).toEqual(["d"]);
	});

	it("says the rest where one look's file holds what no look does", () => {
		const odd = { ...look({ id: "odd" }), choices: "keep" } as unknown as Look;
		const worse = { ...look({ id: "worse" }), wants: 5 } as unknown as Look;

		const said = looksToSay([odd, worse, look({ id: "d" })]);

		expect(said?.map((one) => one.id)).toContain("d");
	});

	it("says nothing where none stands", () => {
		expect(looksToSay([])).toBeUndefined();
		expect(looksToSay([look({ state: "cleared" })])).toBeUndefined();
	});

	it("says them longest standing first, and the newest where more stand than a presence holds", () => {
		const minute = (at: number) =>
			new Date(Date.parse(LAID) + at * 60_000).toISOString();
		const many = Array.from({ length: MOST_LOOKS_SAID + 2 }, (_, at) =>
			look({ id: `look-${at}`, at: minute(at) }),
		).reverse();

		const said = looksToSay(many) ?? [];

		expect(said.map((one) => one.id)).toEqual(
			Array.from({ length: MOST_LOOKS_SAID }, (_, at) => `look-${at + 2}`),
		);
	});

	it("holds its words to one line each, with a credential a line quoted out of sight", () => {
		const said = looksToSay([
			look({
				title: "The\nTour",
				happened: "The key is ghp_abcdefghijklmnopqrstuvwxyz0123456789 now.",
			}),
		]);

		expect(said?.[0]?.title).toBe("The Tour");
		expect(said?.[0]?.happened).not.toContain("ghp_abcdefghijklmnop");
	});
});

describe("the looks a presence read from disk says", () => {
	it("reads back what a session said, whole", () => {
		const said = looksToSay([
			look({
				thread: "q-41",
				raised: 2,
				happened: "The tour is up.",
				choices: [{ value: "keep", label: "Keep It", follows: "It stays." }],
				wants: { words: true },
			}),
			look({ id: "look-2", kind: "file", target: "/tmp/notes.md" }),
		]);

		expect(looksSaid(JSON.parse(JSON.stringify(said)))).toEqual({
			looks: said,
		});
	});

	it("leaves out one that names no id, no time two machines place alike, or a kind or state it doesn't know", () => {
		const good = looksToSay([look()])?.[0];
		const read = looksSaid([
			good,
			{ ...good, id: "" },
			{ ...good, id: "b", at: "yesterday" },
			{ ...good, id: "c", kind: "door" },
			{ ...good, id: "d", state: "cleared" },
			"a look",
		]);

		expect(read.looks?.map((one) => one.id)).toEqual(["look-1"]);
	});

	// A presence is whatever another machine's session wrote, and a
	// launcher opens what it lists: a look read from one is held to
	// what a look that crosses as a want is held to.
	it("leaves out one whose target its kind doesn't open, or that holds a mark a list would draw unlike what it opens", () => {
		const good = looksToSay([look()])?.[0];
		const read = looksSaid([
			{ ...good, id: "a", kind: "page", target: "javascript:alert(1)" },
			{ ...good, id: "b", kind: "page", target: "file:///etc/passwd" },
			{ ...good, id: "c", kind: "file", target: "-c:!sh" },
			{ ...good, id: "e", kind: "terminal", target: "anything at all" },
			{ ...good, id: "f", kind: "diff", target: "relative/path" },
			{ ...good, id: "g", target: "https://example.test/\u202etxt.exe" },
			{ ...good, id: "h\u001b[31m" },
			{ ...good, id: "i", target: "https://example.test/a\tb" },
			{ ...good, id: "kept" },
		]);

		expect(read.looks?.map((one) => one.id)).toEqual(["kept"]);
	});

	it("reads one look for one id, the first that says it", () => {
		const good = looksToSay([look()])?.[0];
		const read = looksSaid([
			{ ...good, title: "First" },
			{ ...good, title: "Second" },
		]);

		expect(read.looks?.map((one) => one.title)).toEqual(["First"]);
	});

	it("reads no entry past four times what a presence holds, however many it is handed", () => {
		const good = looksToSay([look()])?.[0];
		const minute = (at: number) =>
			new Date(Date.parse(LAID) + at * 60_000).toISOString();
		const many = Array.from({ length: MOST_LOOKS_SAID * 4 + 6 }, (_, at) => ({
			...good,
			id: `look-${at}`,
			at: minute(at),
		}));

		const read = looksSaid(many).looks ?? [];

		expect(read.at(-1)?.id).toBe(`look-${MOST_LOOKS_SAID * 4 - 1}`);
		expect(read).toHaveLength(MOST_LOOKS_SAID);
	});

	it("reads none from what is no list, or a list of none", () => {
		expect(looksSaid(undefined)).toEqual({});
		expect(looksSaid({ id: "look-1" })).toEqual({});
		expect(looksSaid([])).toEqual({});
	});

	it("reads no more than a presence holds", () => {
		const good = looksToSay([look()])?.[0];
		const many = Array.from({ length: MOST_LOOKS_SAID + 5 }, (_, at) => ({
			...good,
			id: `look-${at}`,
		}));

		expect(looksSaid(many).looks).toHaveLength(MOST_LOOKS_SAID);
	});
});

describe("a file's look whose whole file a quest's record keeps", () => {
	const copy = {
		quest: "QEST-20261211-AB12CD",
		path: "attachments/looks/0123456789ab-plan.md",
		sha256: "a".repeat(64),
	};

	it("says where the whole file lies, as its want would", () => {
		const said = looksToSay([
			look({ kind: "file", target: "/work/plan.md", ...{ copy } }),
		]);

		expect(said?.[0]).toMatchObject({ kind: "file", copy });
	});

	it("says no place for a look that names no file, as its want holds none", () => {
		const said = looksToSay([
			look({ kind: "page", target: "https://example.test/plan", ...{ copy } }),
			look({
				id: "look-2",
				kind: "diff",
				target: "/work/plan.diff",
				...{ copy },
			}),
		]);

		expect(said?.map((one) => ("copy" in one ? one.copy : undefined))).toEqual([
			undefined,
			copy,
		]);
	});

	it("says no place whose path reads as a secret", () => {
		const path = `attachments/looks/0123456789ab-ghp_${"Ab3".repeat(12)}.md`;
		const said = looksToSay([
			look({
				kind: "file",
				target: "/work/plan.md",
				...{ copy: { ...copy, path } },
			}),
		]);

		expect(said?.[0], "the look is said").toMatchObject({ kind: "file" });
		expect(said?.[0], "its place").not.toHaveProperty("copy");
	});

	it("reads the place back, and none that leaves its quest's folder", () => {
		const one = {
			id: "look-1",
			at: LAID,
			state: "waiting",
			asks: false,
			kind: "file",
			target: "/work/plan.md",
			title: "The plan",
		};

		const read = looksSaid([
			{ ...one, copy },
			{ ...one, id: "look-2", copy: { ...copy, path: "../other/plan.md" } },
			{ ...one, id: "look-3", copy: "attachments/looks/plan.md" },
			{ ...one, id: "look-4", kind: "page", target: "https://x.test/p", copy },
		]).looks;

		expect(read?.map((said) => said.id)).toEqual([
			"look-1",
			"look-2",
			"look-3",
			"look-4",
		]);
		expect(
			read?.map((said) => ("copy" in said ? said.copy : undefined)),
		).toEqual([copy, undefined, undefined, undefined]);
	});
});
