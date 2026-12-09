/**
 * A seat's asking of the launcher's own program where a start made
 * again begins its session: an answer is taken by a launcher's rule
 * and no looser, and kept between looks.
 */

import { describe, expect, it } from "vitest";
import {
	askBegins,
	askedWithin,
	type Ran,
} from "../../../../lib/internal/reload/begins-asked.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";

/** A program that ends as `ran`, saying how it was run. */
const program = (ran: Ran) => {
	const runs: { program: string; words: readonly string[] }[] = [];
	return {
		runs,
		asked: () =>
			askBegins(SESSION, (name, words) => {
				runs.push({ program: name, words });
				return ran;
			}),
	};
};

describe("what the launcher's program answers a seat of where its start begins", () => {
	it("is the folder it printed, asked as the launcher asks it", () => {
		const { runs, asked } = program({ status: 0, stdout: "/trees/a-tree\n" });

		expect(asked()).toBe("/trees/a-tree");
		expect(runs).toEqual([
			{ program: "pi-carry", words: ["begins", "--session", SESSION] },
		]);
	});

	it.each([
		["printed nothing", { status: 0, stdout: "" }],
		["printed a folder by no whole path", { status: 0, stdout: "trees/a\n" }],
		["printed two lines", { status: 0, stdout: "/trees/a\n/trees/b\n" }],
		["printed a line it didn't end", { status: 0, stdout: "/trees/a" }],
		[
			"said it was asked wrongly, as an older one does",
			{ status: 64, stdout: '{"kind":"failed","why":"Say what to carry."}\n' },
		],
		[
			"ended badly having printed a folder",
			{ status: 1, stdout: "/trees/a\n" },
		],
		["was stopped before it ended", { status: null, stdout: "/trees/a\n" }],
	])("is nothing where it %s", (_what, ran) => {
		expect(program(ran).asked()).toBeUndefined();
	});

	it("is nothing where it can't be run at all", () => {
		const asked = askBegins(SESSION, () => {
			throw new Error("spawn pi-carry ENOENT");
		});

		expect(asked).toBeUndefined();
	});

	it("is nothing where no such program is on this process's path", () => {
		const path = process.env.PATH;
		process.env.PATH = "/nowhere-that-is";
		try {
			expect(askBegins(SESSION)).toBeUndefined();
		} finally {
			process.env.PATH = path;
		}
	});
});

describe("an answer kept between looks", () => {
	/** Asks counted, each answered with its own number. */
	const counted = () => {
		const clock = { at: 1_000 };
		let asks = 0;
		const kept = askedWithin(
			() => {
				asks += 1;
				return `/answer-${asks}`;
			},
			60_000,
			() => clock.at,
		);
		return { clock, kept, asks: () => asks };
	};

	it("is given again without asking, until its time is up", () => {
		const { clock, kept, asks } = counted();

		const first = kept(SESSION);
		clock.at += 59_999;
		const second = kept(SESSION);
		clock.at += 1;
		const third = kept(SESSION);

		expect([first, second, third]).toEqual([
			"/answer-1",
			"/answer-1",
			"/answer-2",
		]);
		expect(asks()).toBe(2);
	});

	it("is kept though it is no folder: an older program isn't asked at every look", () => {
		let asks = 0;
		const kept = askedWithin(
			() => {
				asks += 1;
				return undefined;
			},
			60_000,
			() => 1_000,
		);

		expect([kept(SESSION), kept(SESSION)]).toEqual([undefined, undefined]);
		expect(asks).toBe(1);
	});

	it("is never given for another session than it answered", () => {
		const { kept, asks } = counted();

		kept(SESSION);
		const other = kept("another-session");

		expect(other).toBe("/answer-2");
		expect(asks()).toBe(2);
	});
});
