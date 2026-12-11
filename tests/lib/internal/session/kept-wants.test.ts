/**
 * The file a session's question and its `Blocked:` are kept in, as a
 * carry reads it where the session leaves and takes what a done file
 * names of it where the session lands.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	carriedWants,
	type KeptWant,
	readKept,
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

	it("is unsaid where what lies at its file can't be read as one", () => {
		mkdirSync(join(dir, "s-folder.json"));

		expect(standingWants("s-folder", dir)).toBeUndefined();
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

	it("folds a line that came on several, and cuts it as a listing shows it", () => {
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
