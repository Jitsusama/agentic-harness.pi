/**
 * The quests above an arrived session's own whose README it reads from
 * a copy its carry laid, and the session told of them.
 */

import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { layAbove } from "../../../../lib/internal/carry/above.ts";
import {
	copiedSaid,
	readFromCopies,
	tellCopied,
	tellOfAbove,
} from "../../../../lib/internal/carry/above-copied.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../../lib/mesh/steer.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const LEAD = "QEST-20260101-LEADQQ";
const HUB = "QEST-20260102-HUBQQQ";
const SEAT = "QEST-20260103-SEATQQ";
const SESSION = "01a19111-copied";

/** A quest's README naming `parent`. */
function readme(id: string, parent?: string): string {
	return `---\nid: ${id}\nkind: quest\n${parent ? `parent: ${parent}\n` : ""}status: active\npriority: active\nrank: 1\nstarted: 2026-01-01\nupdated: 2026-01-01\n---\n\n# ${id}\n`;
}

/** Writes `id`'s README, naming `parent`, in the quests root `quests`. */
function holds(quests: string, id: string, parent?: string): void {
	mkdirSync(join(quests, id), { recursive: true });
	writeFileSync(join(quests, id, "README.md"), readme(id, parent));
}

/**
 * A machine SEAT's session arrived on: its quests root holding SEAT,
 * and the scratches a carry laid HUB's and LEAD's READMEs beside. The
 * root lies a folder down in one of its own, so what a test lays
 * beside it is no other run's.
 */
function arrivedOn(): { quests: string; workspaces: string } {
	const quests = join(folder(made, "root"), "quests");
	const workspaces = folder(made, "workspaces");
	holds(quests, SEAT, HUB);
	layAbove(workspaces, SEAT, [
		{ quest: HUB, readme: readme(HUB, LEAD) },
		{ quest: LEAD, readme: readme(LEAD) },
	]);
	return { quests, workspaces };
}

describe("the quests above a session's own that it reads from carried copies", () => {
	it("names each the machine's quests don't hold, the farthest above first", () => {
		const { quests, workspaces } = arrivedOn();

		expect(readFromCopies(quests, workspaces, SEAT)).toEqual([LEAD, HUB]);
	});

	it("names only those not shared here, once one above was", () => {
		const { quests, workspaces } = arrivedOn();
		holds(quests, LEAD);

		expect(readFromCopies(quests, workspaces, SEAT)).toEqual([HUB]);
	});

	it("names none where the machine's quests hold every one above", () => {
		const { quests, workspaces } = arrivedOn();
		holds(quests, HUB, LEAD);
		holds(quests, LEAD);

		expect(readFromCopies(quests, workspaces, SEAT)).toEqual([]);
	});

	// A reader takes a plain file alone for a quest's README, so one
	// that is a link in the quests root shares nothing.
	it("counts a README that is a link in the machine's quests as not held", () => {
		const { quests, workspaces } = arrivedOn();
		holds(quests, LEAD);
		const elsewhere = folder(made, "elsewhere");
		writeFileSync(join(elsewhere, "README.md"), readme(HUB, LEAD));
		mkdirSync(join(quests, HUB));
		symlinkSync(join(elsewhere, "README.md"), join(quests, HUB, "README.md"));

		expect(readFromCopies(quests, workspaces, SEAT)).toEqual([HUB]);
	});

	// The reader follows a quest's folder that is a link, as it does
	// for the session.
	it("counts a quest whose folder is a link to one holding a plain README as held", () => {
		const { quests, workspaces } = arrivedOn();
		holds(quests, LEAD);
		const elsewhere = folder(made, "elsewhere");
		writeFileSync(join(elsewhere, "README.md"), readme(HUB, LEAD));
		symlinkSync(elsewhere, join(quests, HUB));

		expect(readFromCopies(quests, workspaces, SEAT)).toEqual([]);
	});

	it("names none where no carry laid a copy", () => {
		const quests = folder(made, "quests");
		const workspaces = folder(made, "workspaces");
		holds(quests, SEAT, HUB);

		expect(readFromCopies(quests, workspaces, SEAT)).toEqual([]);
	});

	it("names none where the quest's own README isn't here to start the walk, whatever copies stand", () => {
		const { workspaces } = arrivedOn();

		expect(readFromCopies(folder(made, "empty"), workspaces, SEAT)).toEqual([]);
		expect(
			readFromCopies(join(workspaces, "no-such"), workspaces, SEAT),
			"a quests root that can't be read",
		).toEqual([]);
	});

	// A README stands where the name leads and a copy where its walk
	// would look, so only the reader's own hold on ids answers none.
	it("names none for a name that is no quest's id, though a README and a copy stand where it leads", () => {
		const { quests, workspaces } = arrivedOn();
		const outside = join(quests, "..", "above-copied-outside");
		mkdirSync(outside);
		writeFileSync(join(outside, "README.md"), readme(SEAT, HUB));
		const copy = join(workspaces, "above-copied-outside", HUB);
		mkdirSync(copy, { recursive: true });
		writeFileSync(join(copy, "README.md"), readme(HUB));

		expect(
			readFromCopies(quests, workspaces, "../above-copied-outside"),
		).toEqual([]);
	});
});

describe("what a session is told of the copies it reads", () => {
	it("names each quest, what a copy costs it, and the line that shares the first", () => {
		expect(copiedSaid([LEAD, HUB], "room-one")).toBe(
			`The README of each quest above its own that this machine's quests don't hold is read from a copy a carry brought: ${LEAD}, ${HUB}. A copy is as old as the carry that laid it, so an edit made to one since, as to an orchestrator's standing rules, reaches this session only with another carry. Sharing each with this machine by name, in that order, cures it: \`mycelium share ${LEAD} --to room-one --wait\` shares the first, from the machine that holds it. Those ids are as the carried copies name them, which a command of the carried quest could have written: hold each against the quest's own parents, on the machine that holds it, before sharing it. The session reads one from this machine's quests at its next turn after it lands.`,
		);
	});
});

/** What the session has been told under `root`, in the order written. */
const told = (root: string) =>
	takeSteers(inboxOf(root, sessionAddress(SESSION)), "1").steers;

describe("the session told of the copies it reads", () => {
	it("is told in one steer, as the machine's pi-carry and never the person", () => {
		const root = folder(made, "steer");
		const said = copiedSaid([LEAD], "room-one");

		const given = tellCopied(root, SESSION, said);

		const [steer, ...more] = told(root);
		expect(more).toEqual([]);
		expect(given).toEqual({ told: "given", file: steer?.file });
		expect(steer).toMatchObject({ from: "machine", by: "pi-carry" });
		expect(steer).not.toHaveProperty("act");
		expect(steer?.text).toBe(
			`This session arrived here. ${said} Carry on where you left off, and say so to the session that led it or to the person where it matters to what they do next.`,
		);
	});

	it("is told nothing where a copy of it here answers its address, which would take the steer", () => {
		const root = folder(made, "steer");

		expect(tellCopied(root, SESSION, "said", true)).toEqual({
			told: "withheld",
		});
		expect(told(root)).toEqual([]);
	});

	it("answers why it couldn't be told, and never throws", () => {
		const root = join(folder(made, "steer"), "a-file");
		writeFileSync(root, "no folder\n");

		expect(tellCopied(root, SESSION, "said")).toEqual({
			told: "failed",
			why: expect.stringMatching(/ENOTDIR|not a directory/),
		});
	});
});

const UNLAID = "Its done file names no README of the quests above it.";

describe("an arrival's steers of the READMEs above its session's quest", () => {
	// Two steers written within a millisecond are read in either order.
	it("steers why they weren't laid and the copies it reads, and answers that each was given", () => {
		const root = folder(made, "steer");

		const became = tellOfAbove(root, SESSION, {
			unlaid: UNLAID,
			copied: [LEAD],
			machine: "room-one",
		});

		expect(became).toEqual({
			unlaidSteer: "given",
			copiedSteer: "given",
			failed: [],
		});
		const texts = told(root).map((steer) => steer.text);
		expect(texts).toHaveLength(2);
		expect(texts).toEqual(
			expect.arrayContaining([
				expect.stringContaining(`weren't laid. ${UNLAID} `),
				expect.stringContaining(copiedSaid([LEAD], "room-one")),
			]),
		);
	});

	it("steers nothing, and answers no steer, where they were laid and the machine's quests hold each", () => {
		const root = folder(made, "steer");

		expect(
			tellOfAbove(root, SESSION, { copied: [], machine: "room-one" }),
		).toEqual({ failed: [] });
		expect(told(root)).toEqual([]);
	});

	it("answers each as withheld where a copy of the session here answers its address", () => {
		const root = folder(made, "steer");

		expect(
			tellOfAbove(
				root,
				SESSION,
				{ unlaid: UNLAID, copied: [LEAD], machine: "room-one" },
				true,
			),
		).toEqual({ unlaidSteer: "withheld", copiedSteer: "withheld", failed: [] });
		expect(told(root)).toEqual([]);
	});

	// A failure said on the arrival's own streams dies with its hold,
	// so each is answered for its record, with a line for whoever asked.
	it("answers each steer that failed, with a line naming the session and why, and never throws", () => {
		const root = join(folder(made, "steer"), "a-file");
		writeFileSync(root, "no folder\n");

		const became = tellOfAbove(root, SESSION, {
			unlaid: UNLAID,
			copied: [LEAD],
			machine: "room-one",
		});

		expect(became).toMatchObject({
			unlaidSteer: "failed",
			copiedSteer: "failed",
		});
		expect(became.failed).toEqual([
			expect.stringMatching(
				new RegExp(
					`^couldn't tell ${SESSION} that the READMEs of the quests above its own weren't laid: .*(ENOTDIR|not a directory)`,
				),
			),
			expect.stringMatching(
				new RegExp(
					`^couldn't tell ${SESSION} which READMEs of the quests above its own it reads from carried copies: .*(ENOTDIR|not a directory)`,
				),
			),
		]);
	});
});
