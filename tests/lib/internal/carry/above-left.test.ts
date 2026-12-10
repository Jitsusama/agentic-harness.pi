/**
 * The quests above a carried one whose READMEs a carry leaves: each
 * named with why as the chain is gathered, and what the session is
 * told of them before it goes.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	ABOVE_LARGEST,
	aboveGathered,
	aboveGatheredHere,
} from "../../../../lib/internal/carry/above.ts";
import {
	saidOfAboveLeft,
	tellAboveLeft,
} from "../../../../lib/internal/carry/above-left.ts";

const LEAD = "QEST-20260101-LEADQQ";
const HUB = "QEST-20260102-HUBQQQ";
const SEAT = "QEST-20260103-SEATQQ";
const OUTSIDE = "QEST-20260104-OUTSDE";

/** A quest's README naming `parent`, with whatever else `fields` say. */
function readme(id: string, parent?: string, fields = "", body = ""): string {
	return `---\nid: ${id}\nkind: quest\n${parent ? `parent: ${parent}\n` : ""}status: active\npriority: active\nrank: 1\nstarted: 2026-01-01\nupdated: 2026-01-01\n${fields}---\n\n# ${id}\n${body}`;
}

const reader = (store: Record<string, string>) => (id: string) => store[id];

describe("the quests above a carried one whose READMEs a carry leaves", () => {
	it("leaves none where each README up the chain goes", () => {
		const store = {
			[LEAD]: readme(LEAD),
			[HUB]: readme(HUB, LEAD),
			[SEAT]: readme(SEAT, HUB),
		};

		expect(aboveGathered(SEAT, reader(store))).toEqual({
			above: [
				{ quest: HUB, readme: store[HUB] },
				{ quest: LEAD, readme: store[LEAD] },
			],
			left: [],
		});
	});

	it("leaves none for a quest that names none above it", () => {
		expect(aboveGathered(LEAD, reader({ [LEAD]: readme(LEAD) }))).toEqual({
			above: [],
			left: [],
		});
	});

	it("names a quest whose README this machine doesn't hold, below which it stops", () => {
		const store = { [HUB]: readme(HUB, LEAD), [SEAT]: readme(SEAT, HUB) };

		expect(aboveGathered(SEAT, reader(store))).toEqual({
			above: [{ quest: HUB, readme: store[HUB] }],
			left: [{ quest: LEAD, why: "this machine holds no README of it" }],
		});
	});

	it("names a quest that keeps its documents home, and none above it", () => {
		const store = {
			[LEAD]: readme(LEAD),
			[HUB]: readme(HUB, LEAD, "documents: home\n"),
			[SEAT]: readme(SEAT, HUB),
		};

		expect(aboveGathered(SEAT, reader(store))).toEqual({
			above: [],
			left: [{ quest: HUB, why: "it keeps its documents home" }],
		});
	});

	it("names a quest whose README is longer than a carry takes", () => {
		const store = {
			[HUB]: readme(HUB, undefined, "", "x".repeat(ABOVE_LARGEST)),
			[SEAT]: readme(SEAT, HUB),
		};

		expect(aboveGathered(SEAT, reader(store)).left).toEqual([
			{
				quest: HUB,
				why: "its README is longer than the 1048576 characters a carry takes",
			},
		]);
	});

	it("names a quest whose README names another as its id", () => {
		const store = { [HUB]: readme(LEAD), [SEAT]: readme(SEAT, HUB) };

		expect(aboveGathered(SEAT, reader(store)).left).toEqual([
			{ quest: HUB, why: "its README doesn't name it as its id" },
		]);
	});

	it("names a quest whose README names what is above it by no quest's id", () => {
		const store = {
			[HUB]: readme(HUB, "the-lead"),
			[SEAT]: readme(SEAT, HUB),
		};

		expect(aboveGathered(SEAT, reader(store)).left).toEqual([
			{
				quest: HUB,
				why: "its README names a parent or an orchestrator by what is no quest's id",
			},
		]);
	});

	// The parent's chain goes on where the orchestrator's stops.
	it("names the orchestrator left and takes the parents all the same", () => {
		const store = {
			[HUB]: readme(HUB),
			[SEAT]: readme(SEAT, HUB, `orchestratedBy: ${OUTSIDE}\n`),
		};

		expect(aboveGathered(SEAT, reader(store))).toEqual({
			above: [{ quest: HUB, readme: store[HUB] }],
			left: [{ quest: OUTSIDE, why: "this machine holds no README of it" }],
		});
	});

	it("names the ninth quest up as past what a carry takes, and none above it", () => {
		const ids = Array.from(
			{ length: 12 },
			(_, at) => `QEST-20260201-CHAIN${String.fromCharCode(65 + at)}`,
		);
		const store = Object.fromEntries(
			ids.map((id, at) => [id, readme(id, ids[at + 1])]),
		);

		const gathered = aboveGathered(ids[0] ?? "", reader(store));

		expect(gathered.above.map((one) => one.quest)).toEqual(ids.slice(1, 9));
		expect(gathered.left).toEqual([
			{
				quest: ids[9],
				why: "a carry takes the READMEs of 8 quests above one and no more",
			},
		]);
	});

	it("names no quest twice where two name each other", () => {
		const store = { [HUB]: readme(HUB, SEAT), [SEAT]: readme(SEAT, HUB) };

		expect(aboveGathered(SEAT, reader(store)).left).toEqual([]);
	});
});

describe("the quests left, read on the machine a carry leaves", () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "carry-above-left-"));
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	/** Writes `text` as the README in `folder`, made first. */
	const put = (folder: string, text: string) => {
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, "README.md"), text);
	};

	it("names a quest whose README in the quests root keeps its documents home", () => {
		const quests = join(root, "quests");
		put(join(quests, SEAT), readme(SEAT, HUB));
		put(join(quests, HUB), readme(HUB, LEAD, "documents: home\n"));

		expect(aboveGatheredHere(quests, join(root, "scratches"), SEAT)).toEqual({
			above: [],
			left: [{ quest: HUB, why: "it keeps its documents home" }],
		});
	});

	// A machine a carry brought the quest to holds only what that carry
	// laid, so the quest its chain stopped at is named again from there.
	it("names a quest no earlier carry brought a copy of, where it is carried on", () => {
		const quests = join(root, "quests");
		const scratches = join(root, "scratches");
		put(join(quests, SEAT), readme(SEAT, HUB));
		put(join(scratches, ".above", SEAT, HUB), readme(HUB, LEAD));

		expect(aboveGatheredHere(quests, scratches, SEAT)).toEqual({
			above: [{ quest: HUB, readme: readme(HUB, LEAD) }],
			left: [{ quest: LEAD, why: "this machine holds no README of it" }],
		});
	});
});

describe("what a session is told of the READMEs above its quest a carry leaves", () => {
	it("says nothing where none is left", () => {
		expect(saidOfAboveLeft([], "penelope")).toBeUndefined();
	});

	it("names the one quest left with why, and what that costs where it arrives", () => {
		expect(
			saidOfAboveLeft(
				[{ quest: HUB, why: "it keeps its documents home" }],
				"penelope",
			),
		).toBe(
			[
				"A carry to penelope takes the README of each quest above this one, since what a session is told of its place, its lead's standing rules and the groups above it is read from them. It takes none of 1 quest, and reads no further up from it:",
				`- ${HUB}: it keeps its documents home`,
				"Where penelope holds a README of its own for it, that one is read there. Where it holds none, this session is told nothing there of that quest's standing rules or of any quest above it: ask its lead there for what it needs of them.",
			].join("\n"),
		);
	});

	it("names each of several, a line a quest", () => {
		expect(
			saidOfAboveLeft(
				[
					{ quest: OUTSIDE, why: "this machine holds no README of it" },
					{ quest: HUB, why: "it keeps its documents home" },
				],
				"penelope",
			),
		).toBe(
			[
				"A carry to penelope takes the README of each quest above this one, since what a session is told of its place, its lead's standing rules and the groups above it is read from them. It takes none of 2 quests, and reads no further up from them:",
				`- ${OUTSIDE}: this machine holds no README of it`,
				`- ${HUB}: it keeps its documents home`,
				"Where penelope holds a README of its own for one of them, that one is read there. Where it holds none, this session is told nothing there of that quest's standing rules or of any quest above it: ask its lead there for what it needs of them.",
			].join("\n"),
		);
	});

	// A machine's name is whatever a carry was asked to go to.
	it("writes a machine's name on one line", () => {
		const said = saidOfAboveLeft(
			[{ quest: HUB, why: "it keeps its documents home" }],
			"pen\nelope",
		);

		expect(said?.split("\n")).toHaveLength(3);
	});

	it("tells the session through its note, marked as no person's words", async () => {
		const noted: string[] = [];

		await tellAboveLeft(
			[{ quest: HUB, why: "it keeps its documents home" }],
			"penelope",
			(text) => {
				noted.push(text);
			},
		);

		expect(noted).toHaveLength(1);
		expect(noted[0]).toMatch(
			/^\[Automated message, no human input: a carry leaves these READMEs\.\] A carry to penelope takes /,
		);
	});

	it("notes nothing where none is left", async () => {
		const noted: string[] = [];

		await tellAboveLeft([], "penelope", (text) => {
			noted.push(text);
		});

		expect(noted).toEqual([]);
	});

	// A carry never stops for what it says.
	it("goes on where the note throws, or none is given", async () => {
		const left = [{ quest: HUB, why: "it keeps its documents home" }];

		await expect(
			tellAboveLeft(left, "penelope", () => {
				throw new Error("the conversation is gone");
			}),
		).resolves.toBeUndefined();
		await expect(
			tellAboveLeft(left, "penelope", undefined),
		).resolves.toBeUndefined();
	});
});
