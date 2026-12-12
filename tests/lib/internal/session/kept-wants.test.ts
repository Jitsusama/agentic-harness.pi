/**
 * The file a session's question and its `Blocked:` are kept in, as a
 * carry reads it where the session leaves and takes what a done file
 * names of it where the session lands.
 */

import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	carriedWants,
	type KeptWant,
	readKept,
	readTaken,
	standingWants,
	writeKept,
} from "../../../../lib/internal/session/kept-wants.ts";

const SINCE = "2026-12-11T05:06:55.000Z";
const NOW = Date.parse("2026-12-11T06:00:00.000Z");

/** As long as a kept file lies untouched before it is swept. */
const KEPT_FOR_MS = 30 * 24 * 60 * 60 * 1000;

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "carried-kept-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("what a running session waits on, for its carry to name", () => {
	it("is what its file says stands", () => {
		const question: KeptWant = {
			kind: "question",
			said: "Which?",
			since: SINCE,
		};
		writeKept("s-1", [question], dir);

		expect(standingWants("s-1", dir)).toEqual([question]);
	});

	it("is none where its file says none stands", () => {
		writeKept("s-settled", [], dir);

		expect(standingWants("s-settled", dir)).toEqual([]);
	});

	it("is none where it kept no file, though reading it says nothing is known", () => {
		expect(readKept("s-none", dir), "nothing is known").toBeUndefined();
		expect(standingWants("s-none", dir)).toEqual([]);
	});

	it("is unsaid where its file is there and can't be read, since a want may stand", () => {
		writeFileSync(join(dir, "s-cut.json"), '{"wants":[{"kind":"quest');

		expect(standingWants("s-cut", dir)).toBeUndefined();
	});

	it("is unsaid where its file holds what is no kept file", () => {
		writeFileSync(join(dir, "s-list.json"), "[]");

		expect(standingWants("s-list", dir)).toBeUndefined();
	});

	it("is unsaid where its file names a list in which nothing reads as a want", () => {
		writeFileSync(
			join(dir, "s-odd.json"),
			'{"wants":[{"kind":"question","said":7}]}',
		);

		expect(standingWants("s-odd", dir)).toBeUndefined();
	});

	it("is none where a file stands where its folder would be", () => {
		const file = join(dir, "no-folder");
		writeFileSync(file, "");

		expect(standingWants("s-1", file)).toEqual([]);
	});

	it("is unsaid where what lies at its file can't be read as one", () => {
		mkdirSync(join(dir, "s-folder.json"));

		expect(standingWants("s-folder", dir)).toBeUndefined();
	});
});

describe("the question a session took back, kept beside what stands", () => {
	const taken = {
		said: "Which?",
		since: SINCE,
		at: "2026-12-11T05:30:00.000Z",
	};
	const question: KeptWant = { kind: "question", said: "Or?", since: SINCE };

	it("is read back as it was written, and what stands beside it", () => {
		writeKept("s-1", [question], dir, taken);

		expect(readTaken("s-1", dir)).toEqual(taken);
		expect(readKept("s-1", dir)).toEqual([question]);
		expect(standingWants("s-1", dir)).toEqual([question]);
	});

	it("is kept for its owner alone to read", () => {
		writeKept("s-1", [], dir, taken);

		expect(statSync(join(dir, "s-1.json")).mode & 0o777).toBe(0o600);
	});

	it("is none once the file is written with none", () => {
		writeKept("s-1", [], dir, taken);
		writeKept("s-1", [question], dir);

		expect(readTaken("s-1", dir)).toBeUndefined();
		expect(readFileSync(join(dir, "s-1.json"), "utf8")).not.toContain("taken");
	});

	it("is none where no file is, or one that can't be read", () => {
		writeFileSync(join(dir, "s-cut.json"), '{"wants":[],"taken":{"said":"Wh');

		expect(readTaken("s-none", dir)).toBeUndefined();
		expect(readTaken("s-cut", dir)).toBeUndefined();
	});

	it("is none where what the file holds is no ask taken back", () => {
		const read = (held: unknown) => {
			writeFileSync(
				join(dir, "s-1.json"),
				JSON.stringify({ wants: [], taken: held }),
			);
			return readTaken("s-1", dir);
		};

		expect(read(taken), "one that reads").toEqual(taken);
		expect(read({ ...taken, more: "left out" })).toEqual(taken);
		expect(read("Which?")).toBeUndefined();
		expect(read([taken])).toBeUndefined();
		expect(read({ ...taken, said: "" })).toBeUndefined();
		expect(read({ ...taken, said: 7 })).toBeUndefined();
		expect(read({ ...taken, since: "then" })).toBeUndefined();
		expect(read({ ...taken, since: 7 })).toBeUndefined();
		expect(read({ ...taken, at: "later" })).toBeUndefined();
		expect(read({ said: taken.said, since: SINCE })).toBeUndefined();
	});

	it("leaves what stands read as it was, whatever is beside it", () => {
		writeFileSync(
			join(dir, "s-1.json"),
			JSON.stringify({ wants: [question], taken: "no ask" }),
		);

		expect(readKept("s-1", dir)).toEqual([question]);
	});
});

describe("the wants a done file names, as where it lands keeps them", () => {
	it("keeps a want within its bounds as it was said", () => {
		const wants = [
			{
				kind: "question",
				said: "Which of the two?",
				asked: "There are two.\n\nWhich of the two?",
				since: SINCE,
			},
			{ kind: "blocked", said: "its sign-in ran out", since: SINCE },
		];

		expect(carriedWants(wants, NOW)).toEqual(wants);
	});

	it("keeps that a question is an answer nobody read, and never that a block is", () => {
		const kept = carriedWants(
			[
				{ kind: "question", said: "Done.", since: SINCE, answered: true },
				{ kind: "blocked", said: "stuck", since: SINCE, answered: true },
			],
			NOW,
		);

		expect(kept).toEqual([
			{ kind: "question", said: "Done.", since: SINCE, answered: true },
			{ kind: "blocked", said: "stuck", since: SINCE },
		]);
	});

	it("takes one want a kind, the last named", () => {
		const kept = carriedWants(
			[
				{ kind: "question", said: "the first", since: SINCE },
				{ kind: "question", said: "the second", since: SINCE },
			],
			NOW,
		);

		expect(kept.map((want) => want.said)).toEqual(["the second"]);
	});

	it("takes nothing from what is no list", () => {
		expect(
			carriedWants({ kind: "question", said: "one", since: SINCE }),
		).toEqual([]);
		expect(carriedWants("question")).toEqual([]);
	});

	it("keeps a credential out of its line and out of its ask", () => {
		const key = `sk-ant-api03-${"a1B2".repeat(24)}`;

		const [kept] = carriedWants(
			[
				{
					kind: "question",
					said: `Is ${key} the one?`,
					asked: `I found a key.\n\nIs ${key} the one?`,
					since: SINCE,
				},
			],
			NOW,
		);

		expect(kept?.said).not.toContain(key);
		expect(kept?.asked).not.toContain(key);
	});

	it("leaves out an ask that says no more than its line", () => {
		const [kept] = carriedWants(
			[{ kind: "question", said: "Which?", asked: "Which?", since: SINCE }],
			NOW,
		);

		expect(kept).toEqual({ kind: "question", said: "Which?", since: SINCE });
	});

	it("keeps a long line whole where it is one line, as the session's own file keeps it", () => {
		const line = `Should ${"the old bar ".repeat(16)}come back tonight?`;

		const [kept] = carriedWants(
			[{ kind: "question", said: line, since: SINCE }],
			NOW,
		);

		expect(line.length, "longer than a listing shows").toBeGreaterThan(120);
		expect(kept?.said).toBe(line);
	});

	it("keeps the ask of a long one-line want, which says more than the line as shown", () => {
		const line = `Should ${"the old bar ".repeat(16)}come back tonight?`;

		const [kept] = carriedWants(
			[{ kind: "question", said: line, asked: line, since: SINCE }],
			NOW,
		);

		expect(kept?.asked).toBe(line);
	});

	it("keeps a one-line want whole at a whole ask's length, and cuts one a character longer", () => {
		const atBound = `${"word ".repeat(799)}words`;

		const [whole] = carriedWants(
			[{ kind: "question", said: atBound, since: SINCE }],
			NOW,
		);
		const [cut] = carriedWants(
			[{ kind: "question", said: `${atBound}s`, since: SINCE }],
			NOW,
		);

		expect(atBound).toHaveLength(4000);
		expect(whole?.said).toBe(atBound);
		expect(cut?.said).toHaveLength(120);
	});

	it("cuts a one-line want that its scrubbing made longer than a whole ask", () => {
		// A shape a mark stands for in more characters than it had.
		const token = ["xoxb", "0".repeat(10)].join("-");
		const said = Array.from({ length: 250 }, () => token).join(" ");

		const [kept] = carriedWants(
			[{ kind: "question", said, since: SINCE }],
			NOW,
		);

		expect(said.length, "within the bound as it came").toBeLessThan(4001);
		expect(kept?.said).not.toContain(token);
		expect(kept?.said.length, "cut as a listing shows it").toBeLessThan(121);
	});

	it("reads an ask no further than a whole ask's length", () => {
		const atBound = `${"word ".repeat(799)}words`;

		const [kept] = carriedWants(
			[
				{
					kind: "question",
					said: "Which?",
					asked: `${atBound} and what came after`,
					since: SINCE,
				},
			],
			NOW,
		);

		expect(kept?.asked, "none of what lay past it, and no cut said").toBe(
			atBound,
		);
	});

	it("keeps no one-line want whole that could redraw a screen or hide in a line", () => {
		const kept = carriedWants(
			[
				{ kind: "question", said: "Which\u001b[2J one?", since: SINCE },
				{ kind: "blocked", said: "a\u202eb\u200bc", since: SINCE },
			],
			NOW,
		);

		expect(kept.map((want) => want.said)).toEqual(["Which [2J one?", "a b c"]);
	});

	it("keeps no lone half of a pair in a line, which a strict reader refuses whole", () => {
		const [crafted] = carriedWants(
			[{ kind: "question", said: "Which?\ud83d", since: SINCE }],
			NOW,
		);
		// The pair lies across where a listing's cut falls.
		const [cut] = carriedWants(
			[
				{
					kind: "blocked",
					said: `${"x".repeat(118)}\u{1F600} and more\nand a second line`,
					since: SINCE,
				},
			],
			NOW,
		);

		expect(crafted?.said).not.toMatch(/\p{Cs}/u);
		expect(crafted?.said.startsWith("Which?"), "the rest is kept").toBe(true);
		expect(cut?.said).not.toMatch(/\p{Cs}/u);
		expect(cut?.said.startsWith("x".repeat(118)), "the rest is kept").toBe(
			true,
		);
	});

	it("folds a line that came on several into one", () => {
		const [kept] = carriedWants(
			[{ kind: "blocked", said: "stuck\nat the door", since: SINCE }],
			NOW,
		);

		expect(kept?.said).toBe("stuck at the door");
	});

	it("leaves out a want whose line says nothing", () => {
		const kept = carriedWants(
			[{ kind: "blocked", said: "\u200b\n", since: SINCE }],
			NOW,
		);

		expect(kept).toEqual([]);
	});

	it("reads no further into a line than a kept file could hold", () => {
		// A shape a credential's pattern walks again from every start: read
		// whole, it takes seconds here and never ends at a done file's size.
		const said = "://a:xxxxxxxxxxxxxxxx".repeat(10000);
		const began = Date.now();

		const [kept] = carriedWants(
			[{ kind: "question", said, asked: said, since: SINCE }],
			NOW,
		);

		expect(Date.now() - began, "milliseconds it took").toBeLessThan(1000);
		expect(kept?.said.length, "cut as a listing shows it").toBeLessThan(121);
		expect(kept?.asked?.length, "cut as a long ask is").toBeLessThan(4001);
	}, 60_000);

	it("spells when a want first stood as a time, whatever else its text held", () => {
		const [kept] = carriedWants(
			[
				{
					kind: "blocked",
					said: "stuck",
					since: `Dec 11 2026 05:06:55 GMT+0000 (${"y".repeat(1000)})`,
				},
			],
			NOW,
		);

		expect(kept?.since).toBe(SINCE);
	});

	it("dates a want said to stand from long ago as standing no longer than a kept file lies", () => {
		const [kept] = carriedWants(
			[{ kind: "blocked", said: "stuck", since: "0001-01-01T00:00:00Z" }],
			NOW,
		);

		expect(kept?.since).toBe(new Date(NOW - KEPT_FOR_MS).toISOString());
	});

	it("dates a want said to stand from after now as standing from now", () => {
		const [kept] = carriedWants(
			[{ kind: "blocked", said: "stuck", since: "2999-01-01T00:00:00.000Z" }],
			NOW,
		);

		expect(kept?.since).toBe(new Date(NOW).toISOString());
	});
});
