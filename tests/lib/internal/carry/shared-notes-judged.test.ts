/**
 * How long a look at the other machines' notes may take: each note is
 * judged once by a reader that keeps what it judged, and a look judges
 * new notes for a bounded time, leaving the rest to the next. The files
 * are any machine's to write, and the drop rule is slow on words
 * written to make it so (#2632's round, B).
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Judged,
	nothingJudged,
	SHARED_JUDGING_MS,
} from "../../../../lib/internal/carry/judged-notes.ts";
import {
	readSharedNotes,
	sharedNotesPath,
} from "../../../../lib/internal/carry/shared-notes.ts";
import type { KnownSecret } from "../../../../lib/internal/secrets/secrets.ts";
import type { MemoryStore } from "../../../../lib/memory/index.ts";
import { openMemoryStore } from "../../../../lib/memory/store.ts";

const QUEST = "QEST-20261203-JUDGE1";
const WRITTEN = new Date("2026-12-03T09:00:00.000Z");
const READ = new Date(WRITTEN.getTime() + 60_000);
/** A value this machine may hold as a credential, made here so no file holds one. */
const VALUE = `pk${"4tR".repeat(8)}`;

let root: string;
let questDir: string;
let room: MemoryStore;
beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "shared-judged-"));
	questDir = join(root, QUEST);
	mkdirSync(questDir);
	room = await openMemoryStore(":memory:");
});
afterEach(async () => {
	await room.close();
	rmSync(root, { recursive: true, force: true });
});

/** Puts `texts` where `machine`'s notes are kept, as that machine would. */
function plant(machine: string, texts: readonly string[]): void {
	const path = sharedNotesPath(questDir, machine);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(
		path,
		JSON.stringify({
			quest: QUEST,
			machine,
			written: WRITTEN.toISOString(),
			notes: texts.map((text) => ({ text, tags: [] })),
			held: [],
		}),
	);
}

/** A clock each look at which finds `step` milliseconds gone by. */
function ticking(step: number): () => number {
	let at = 0;
	return () => {
		at += step;
		return at;
	};
}

/** What room-4 reads, judging by `elapsed`'s clock and keeping it in `judged`. */
async function look(
	judged: Judged | undefined,
	elapsed: () => number,
	known: readonly KnownSecret[] = [],
) {
	const view = await readSharedNotes({
		store: room,
		quest: QUEST,
		questDir,
		machine: "room-4",
		now: () => READ,
		known,
		elapsed,
		...(judged === undefined ? {} : { judged }),
	});
	return {
		shown: view.from.flatMap((notes) => notes.notes.map((note) => note.text)),
		heldHere: view.from.map((notes) => notes.heldHere),
		more: view.more,
		holds: view.holds,
	};
}

const UNREAD = (count: number) =>
	`${count} of the other machines' notes were not read this time: judging them took past the ${SHARED_JUDGING_MS} ms a look gives it, and a later look goes on from there`;

describe("a look at what a quest's other machines keep", () => {
	it("judges new notes for a bounded time, leaves the rest out and says how many", async () => {
		plant("optimus", ["one", "two", "three", "four", "five"]);

		// The look begins at 100 ms, so its time is up at 350: the notes
		// met at 200 and 300 are judged, those met later are not.
		const first = await look(undefined, ticking(100));

		expect(first.shown).toEqual(["one", "two"]);
		expect(first.more).toEqual([UNREAD(3)]);
	});

	it("goes on from where the last look stopped, for a reader that keeps what it judged", async () => {
		plant("optimus", ["one", "two", "three", "four", "five"]);
		const judged = nothingJudged();
		await look(judged, ticking(100));

		const second = await look(judged, ticking(100));
		const third = await look(judged, ticking(100));

		expect(second.shown).toEqual(["one", "two", "three", "four"]);
		expect(second.more).toEqual([UNREAD(1)]);
		expect(third.shown).toEqual(["one", "two", "three", "four", "five"]);
		expect(third.more).toEqual([]);
	});

	// The round on #2723: a machine read first that wrote its file anew
	// before each look took every look's time, for good.
	it("judges last the machine whose notes took the last look's time, so one that rewrites its file doesn't keep the others unread", async () => {
		// Written at the same moment, "busy" is read before "optimus".
		plant("busy", ["b1", "b2", "b3"]);
		plant("optimus", ["one", "two"]);
		const judged = nothingJudged();

		const first = await look(judged, ticking(100));
		plant("busy", ["c1", "c2", "c3"]);
		const second = await look(judged, ticking(100));
		plant("busy", ["d1", "d2", "d3"]);
		const third = await look(judged, ticking(100));

		expect(first.shown).toEqual(["b1", "b2"]);
		expect(first.more).toEqual([UNREAD(3)]);
		expect(second.shown, "the rewritten file took the look again").toEqual([
			"one",
			"two",
		]);
		expect(second.more).toEqual([UNREAD(3)]);
		expect(third.shown).toEqual(["d1", "d2", "one", "two"]);
		expect(third.more).toEqual([UNREAD(1)]);
	});

	// The round on #2735, B: a machine never met took nothing yet, so
	// one written under a new name before each look was judged first
	// every time.
	it("judges a machine it met before ahead of one it meets first, so a file under a new name each look doesn't keep the others unread", async () => {
		// Written at the same moment, each "a" is read before "optimus".
		plant("a1", ["x1", "x2", "x3"]);
		plant("optimus", ["one", "two", "three"]);
		const judged = nothingJudged();

		const first = await look(judged, ticking(100));
		rmSync(sharedNotesPath(questDir, "a1"));
		plant("a2", ["y1", "y2", "y3"]);
		const second = await look(judged, ticking(100));
		rmSync(sharedNotesPath(questDir, "a2"));
		plant("a3", ["z1", "z2", "z3"]);
		const third = await look(judged, ticking(100));

		expect(first.shown).toEqual(["x1", "x2"]);
		expect(second.shown, "optimus was met, though none of it judged").toEqual([
			"one",
			"two",
		]);
		expect(third.shown).toEqual(["z1", "one", "two", "three"]);
	});

	// A reader tells whose file a hold came from by where it stands, so
	// the holds follow the machines as they are shown, whichever was
	// judged first.
	it("says its holds in the order it shows the machines, whichever it judged first", async () => {
		plant("busy", ["b1", "the ticket 881234 was closed"]);
		plant("optimus", ["one", `a token ${VALUE}`]);
		const judged = nothingJudged();
		// Busy took the last look's time, so it is judged after optimus.
		judged.took.set("busy", 200);
		judged.met = new Set(["busy", "optimus"]);

		const view = await look(judged, ticking(1), [
			{ name: "TOKEN", value: VALUE },
		]);

		expect(view.shown, "busy is shown first").toEqual(["b1", "one"]);
		expect(view.heldHere).toEqual([1, 1]);
		expect(view.holds.map((hold) => hold.reason)).toEqual([
			"support-case",
			"credential",
		]);
	});

	it("keeps what a machine's notes took where a look reached none of them, and forgets it once they cost nothing", async () => {
		plant("busy", ["b1", "b2", "b3"]);
		plant("optimus", ["one", "two"]);
		const judged = nothingJudged();

		await look(judged, ticking(100));
		const afterFirst = new Map(judged.took);
		plant("busy", ["c1", "c2", "c3"]);
		await look(judged, ticking(100));
		const afterSecond = new Map(judged.took);
		plant("busy", ["b1", "b2"]);
		await look(judged, ticking(1));

		expect(afterFirst).toEqual(new Map([["busy", 200]]));
		expect(afterSecond).toEqual(
			new Map([
				["optimus", 200],
				["busy", 200],
			]),
		);
		expect(judged.took).toEqual(new Map([["busy", 2]]));
	});

	it("judges no note twice, so a look at files it has judged takes none of its time", async () => {
		plant("optimus", ["one", "two"]);
		plant("penelope", ["three"]);
		const judged = nothingJudged();
		await look(judged, ticking(1));

		// A clock on which any judging at all would be out of time.
		const again = await look(judged, ticking(SHARED_JUDGING_MS));

		expect(again.shown.sort()).toEqual(["one", "three", "two"]);
		expect(again.more).toEqual([]);
	});

	it("holds a note it judged held on every look, telling the hold each time", async () => {
		plant("optimus", ["kept", "the shop in support case #881234 paid twice"]);
		const judged = nothingJudged();
		const first = await look(judged, ticking(1));

		const again = await look(judged, ticking(SHARED_JUDGING_MS));

		const held = [{ quest: QUEST, way: "arriving", reason: "support-case" }];
		expect(first).toMatchObject({ shown: ["kept"], heldHere: [1] });
		expect(first.holds).toEqual(held);
		expect(again).toMatchObject({ shown: ["kept"], heldHere: [1], more: [] });
		expect(again.holds).toEqual(held);
	});

	it("judges every note anew once this machine holds other credentials", async () => {
		plant("optimus", ["kept", `the proxy answers to ${VALUE}`]);
		const judged = nothingJudged();
		const before = await look(judged, ticking(1));

		const after = await look(judged, ticking(1), [
			{ name: "PROXY_TOKEN", value: VALUE },
		]);

		expect(before.shown).toEqual(["kept", `the proxy answers to ${VALUE}`]);
		expect(after).toMatchObject({ shown: ["kept"], heldHere: [1] });
	});

	it("judges a note again once its words change, and forgets what the files no longer hold", async () => {
		plant("optimus", ["one", "two"]);
		const judged = nothingJudged();
		await look(judged, ticking(1));
		plant("optimus", ["one", "the shop in support case #881234 paid twice"]);

		const after = await look(judged, ticking(1));

		expect(after).toMatchObject({ shown: ["one"], heldHere: [1] });
		expect(judged.notes.size).toBe(2);
	});

	it("tells apart two notes whose words run together the same", async () => {
		const path = sharedNotesPath(questDir, "optimus");
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(
			path,
			JSON.stringify({
				quest: QUEST,
				machine: "optimus",
				written: WRITTEN.toISOString(),
				notes: [
					{ text: "the ticket", tags: [" 881234 was closed"] },
					{ text: "the ticket 881234 was closed", tags: [] },
				],
				held: [],
			}),
		);
		const judged = nothingJudged();

		const first = await look(judged, ticking(1));

		expect(first).toMatchObject({ shown: ["the ticket"], heldHere: [1] });
		expect(judged.notes.size).toBe(2);
	});

	it("tells apart two notes of the same words where a tag of one is held", async () => {
		// The rule reads a note's tags and source as it reads its words.
		const notes = (tags: readonly string[]) => ({
			quest: QUEST,
			written: WRITTEN.toISOString(),
			notes: [{ text: "the deploy was slow", tags }],
			held: [],
		});
		for (const [machine, tags] of [
			["optimus", []],
			["room-9", ["ticket 881234"]],
		] as const) {
			const path = sharedNotesPath(questDir, machine);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, JSON.stringify({ ...notes(tags), machine }));
		}

		const judged = nothingJudged();

		const first = await look(judged, ticking(1));
		const again = await look(judged, ticking(1));

		expect(first.shown).toEqual(["the deploy was slow"]);
		expect([...first.heldHere].sort()).toEqual([0, 1]);
		expect(again).toEqual(first);
	});

	it("judges a note two machines keep once in a look", async () => {
		plant("optimus", ["shared", "one"]);
		plant("room-9", ["shared", "two"]);

		// Time for two judgings: the note both keep takes one of them.
		const first = await look(undefined, ticking(100));

		expect(first.shown.filter((text) => text === "shared")).toHaveLength(2);
		expect(first.shown).toHaveLength(3);
		expect(first.more).toEqual([UNREAD(1)]);
	});
});
