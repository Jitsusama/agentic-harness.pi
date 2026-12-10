/**
 * A session's tree on a room that an arrival would put aside, held to
 * the folder an arrival made and to a carry that hasn't arrived in it
 * before, through real git: a path outlives what stood at it, a carry
 * may be started again long after it arrived, and a done file may name
 * another session than the one asked.
 */

import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { doneFileOf } from "../../../../lib/internal/carry/handover.ts";
import { standsAs } from "../../../../lib/internal/carry/stands-as.ts";
import { git } from "../../../support/git-fixture.ts";
import { SESSION } from "./support/arriving.ts";
import { cloneAt, commit, folder, removeAll } from "./support/machines.ts";
import {
	arriveOn,
	carriedAgain,
	printOf,
	returningTo,
} from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** How the refusal of a tree that isn't as carried reads, before why it stays. */
const NOT_AS_CARRIED =
	"The tree that stands there isn't as it was carried: it is on another branch or commit, or holds work of its own, and in a room's shared trees an arrival only makes a tree, never writes into one.";

/** The same, for a tree that isn't the arriving session's own to put aside. */
const stays = (why: string) =>
	`${NOT_AS_CARRIED} Nor is it put aside for the carried one, so that no tree another may be working in is moved from under it: ${why}.`;

/** What is said of a carry that arrived in the folder before. */
const ARRIVED_BEFORE =
	"this carry arrived here before, so what stands there holds what the session did since";

/** What is said where no record says an arrival made the folder. */
const NOT_THE_FOLDER =
	"the work tool's records don't say an arrival made the folder that stands there, so it may be one put there since, which stays until a person moves it out of the place";

/** Rewrites each record in `records` as `changed` makes it. */
function rewritten(
	records: string,
	changed: (record: Record<string, unknown>) => Record<string, unknown>,
): void {
	for (const name of readdirSync(records)) {
		if (!name.endsWith(".json")) continue;
		const file = join(records, name);
		const record = JSON.parse(readFileSync(file, "utf8"));
		writeFileSync(file, JSON.stringify(changed(record)));
	}
}

/**
 * Commits a file in the tree at `tree`, as the session there would: a
 * tree a commit ahead isn't as it was carried, where one that only
 * holds a file never added still is.
 */
async function workedIn(tree: string): Promise<void> {
	await git(tree, "config", "user.email", "test@example.com");
	await git(tree, "config", "user.name", "Test");
	await git(tree, "config", "commit.gpgsign", "false");
	await commit(tree, "since-it-came-back.txt", "nowhere else\n");
}

/** A session back on its room, its carried tree in place, with work since. */
async function backWithWorkSince() {
	const back = await returningTo(made);
	const { room, records, from, tree } = back;
	await arriveOn(made, room, from, { records });
	await workedIn(tree);
	return { ...back, stood: printOf(tree) };
}

describe("a tree on a room whose carry arrived in it before", () => {
	// A mover may start an arrival again long after the first, when the
	// session has parked: no pi runs it and nothing stands in its tree.
	it("stays where that carry is started again once the session worked in it", async () => {
		const { room, records, from, tree, stood } = await backWithWorkSince();

		const { whole, why } = await arriveOn(made, room, from, { records });

		expect(why).toBe(stays(ARRIVED_BEFORE));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
		expect(readdirSync(room.aside), "what was put aside").toHaveLength(1);
		expect(readdirSync(room.making), "where trees are made").toEqual([]);
	});

	it("stays where an older carry the session has since moved on from is started again", async () => {
		const { room, records, first, tree, stood } = await backWithWorkSince();

		const { whole, why } = await arriveOn(made, room, first, { records });

		expect(why).toBe(stays(ARRIVED_BEFORE));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
		expect(readdirSync(room.aside), "what was put aside").toHaveLength(1);
	});

	// An arrival that finds its tree standing as carried made nothing,
	// and still arrived there.
	it("stays where the carry only found the tree standing as carried, and is started again once the session worked in it", async () => {
		const back = await returningTo(made);
		const { room, records, from, tree } = back;
		await arriveOn(made, room, from, { records });
		const again = carriedAgain(made, from, "2031-01-02T03:04:05.678Z");
		const found = await arriveOn(made, room, again, { records });
		await workedIn(tree);
		const stood = printOf(tree);

		const { whole, why } = await arriveOn(made, room, again, { records });

		expect(found.tree, "the arrival that found it").toMatchObject({
			did: "fetched",
		});
		expect(why).toBe(stays(ARRIVED_BEFORE));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
	});

	it("is put aside for a carry that hasn't arrived in it, however many did", async () => {
		const { room, records, from, tree, stood } = await backWithWorkSince();
		const later = carriedAgain(made, from, "2031-01-02T03:04:05.678Z");

		const { whole, tree: line } = await arriveOn(made, room, later, {
			records,
		});

		expect(line).toMatchObject({ did: "cloned", earlier: expect.any(String) });
		expect(whole, "it arrived whole").toBe(true);
		const aside = readdirSync(room.aside).map((name) =>
			printOf(join(room.aside, name)),
		);
		expect(aside, "the tree with the work since, kept whole").toContain(stood);
		expect(aside, "what was put aside").toHaveLength(2);
		expect(
			readdirSync(tree),
			"the carried tree holds none of it",
		).not.toContain("since-it-came-back.txt");
	});

	// Four whole round trips through git: each its own five seconds.
	it("stays where its done file says no time it was written, or says it as no text", {
		timeout: 4 * 5000,
	}, async () => {
		for (const at of [undefined, 1767225600000, "", "x".repeat(65)]) {
			const { room, records, from, tree, stood } = await returningTo(made);
			const file = doneFileOf(from, SESSION);
			const { at: _was, ...handover } = JSON.parse(readFileSync(file, "utf8"));
			writeFileSync(
				file,
				JSON.stringify(at === undefined ? handover : { ...handover, at }),
			);

			const { whole, why } = await arriveOn(made, room, from, { records });

			expect(why, `a time said as ${JSON.stringify(at)}`).toBe(
				stays(
					"its done file doesn't say when it was written, so this carry can't be told from one that arrived here before",
				),
			);
			expect(whole, "it arrived whole").toBe(false);
			expect(printOf(tree), "everything in the tree").toBe(stood);
		}
	});
});

describe("a tree on a room that isn't the folder an arrival made", () => {
	// The records name a path, and a path outlives what stood at it.
	it("stays where another tree was put at the place since", async () => {
		const { room, records, from, tree } = await returningTo(made);
		renameSync(tree, join(folder(made, "moved"), "src"));
		await cloneAt(room.origin, tree);
		writeFileSync(join(tree, "theirs.txt"), "another's\n");
		const stood = printOf(tree);

		const { whole, why } = await arriveOn(made, room, from, { records });

		expect(why).toBe(stays(NOT_THE_FOLDER));
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in what stands there").toBe(stood);
		expect(existsSync(room.aside), "a folder for trees put aside").toBe(false);
	});

	// Five whole round trips through git: each its own five seconds.
	it("stays where its record says no folder, or another, or says it as no text", {
		timeout: 5 * 5000,
	}, async () => {
		for (const arrived of [
			undefined,
			"no object",
			{ carries: [] },
			{ stood: 7, carries: [] },
			{ stood: "1:2:3", carries: [] },
		]) {
			const { room, records, from, tree, stood } = await returningTo(made);
			rewritten(records, ({ arrived: _was, ...record }) =>
				arrived === undefined ? record : { ...record, arrived },
			);

			const { whole, why } = await arriveOn(made, room, from, { records });

			expect(why, `a record that says ${JSON.stringify(arrived)}`).toBe(
				stays(NOT_THE_FOLDER),
			);
			expect(whole, "it arrived whole").toBe(false);
			expect(printOf(tree), "everything in the tree").toBe(stood);
		}
	});

	// One folder may be filed under two keys, and the work tool's own
	// record is told which folder an arrival made where its session
	// came back to a tree it cut: whichever record says so is believed.
	it("is put aside where only a record something else cut says the folder that stands there", async () => {
		const { room, records, from, tree, stood } = await returningTo(made);
		let said: unknown;
		rewritten(records, ({ arrived, ...record }) => {
			said = arrived;
			return record;
		});
		const twin = join(records, "a-twin.json");
		writeFileSync(
			twin,
			JSON.stringify({
				identity: { key: "a-twin", shareable: false },
				path: tree,
				providerId: "git-worktree",
				sessions: [SESSION],
				arrived: said,
			}),
		);

		const { whole, why } = await arriveOn(made, room, from, { records });

		expect(said, "what the carry's record said").toMatchObject({
			stood: expect.any(String),
		});
		expect(why, "why it was refused").toBeUndefined();
		expect(whole, "it arrived whole").toBe(true);
		const [kept, ...more] = readdirSync(room.aside);
		expect(more, "what else was put aside").toEqual([]);
		expect(
			printOf(join(room.aside, kept ?? "")),
			"everything in the tree put aside",
		).toBe(stood);
	});
});

describe("a tree on a room as an arrival is told nothing of who runs its session", () => {
	// A caller that forgot to say would move a running session's tree.
	it("stays, as where a pi here runs the session", async () => {
		const { room, records, from, tree, stood } = await returningTo(made);

		const { whole, why } = await arriveOn(made, room, from, {
			records,
			working: () => [],
			runsHere: null,
		});

		expect(why).toBe(
			stays(
				"a pi on this machine runs this session by now, or its record here can't say that none does, so the tree may be the one it works in",
			),
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
	});
});

describe("a tree on a room whose done file names another session than the one asked", () => {
	// A done file lies where a fenced command can write one, so the
	// session it names has no tree put aside on its say.
	it("stays, with nothing said of putting it aside, and the records as they were", async () => {
		const { room, records, from, tree, stood } = await returningTo(made);
		copyFileSync(doneFileOf(from, SESSION), doneFileOf(from, "s-asked"));
		const before = printOf(records);

		const { whole, why } = await arriveOn(made, room, from, {
			records,
			session: "s-asked",
		});

		expect(why).toBe(NOT_AS_CARRIED);
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
		expect(printOf(records), "everything in the records").toBe(before);
		expect(readdirSync(room.making), "where trees are made").toEqual([]);
		expect(existsSync(room.aside), "a folder for trees put aside").toBe(false);
	});
});

describe("the carried tree put in the place of one put aside", () => {
	it("stands at the carried commit, with the folder and both carries on its record", async () => {
		const { room, records, from, tree, head } = await returningTo(made);
		await arriveOn(made, room, from, { records });

		const [record, ...more] = readdirSync(records)
			.filter((name) => name.endsWith(".json"))
			.map((name) => JSON.parse(readFileSync(join(records, name), "utf8")));

		expect(more, "one record of the tree").toEqual([]);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(record.arrived.carries, "the carries that arrived").toHaveLength(2);
		expect(record.arrived.stood, "the folder that stands there").toBe(
			standsAs(tree),
		);
	});

	/** The one record in `records`, as it reads now. */
	const recordIn = (records: string) =>
		readdirSync(records)
			.filter((name) => name.endsWith(".json"))
			.map((name) => JSON.parse(readFileSync(join(records, name), "utf8")))[0];

	// Its record may fail to be written, or the arrival be killed as it
	// is: where the earlier tree lies is said before either.
	it("is told of with where the earlier one lies before its record is written or any line of it said", async () => {
		const { room, records, from } = await returningTo(made);
		const heard: unknown[] = [];

		const { tree: line, said } = await arriveOn(made, room, from, {
			records,
			moved: (told, lines) =>
				heard.push({
					told,
					lines,
					carries: recordIn(records).arrived.carries.length,
				}),
		});

		expect(line).toMatchObject({ did: "cloned", earlier: expect.any(String) });
		expect(heard).toEqual([
			{
				told: line,
				lines: said.findIndex((one) => one === line),
				carries: 1,
			},
		]);
		expect(recordIn(records).arrived.carries, "the carries after").toHaveLength(
			2,
		);
	});

	// A session told of a folder moved where none was would look for
	// work put aside that nothing put there.
	it("is told of nowhere where no folder was moved for it", async () => {
		const { room, records, first } = await returningTo(made);
		const heard: unknown[] = [];

		const { tree: line } = await arriveOn(made, room, first, {
			records,
			moved: (told) => heard.push(told),
		});

		expect(line, "the line of its tree").toMatchObject({ kind: "tree" });
		expect(line, "no folder put aside").not.toHaveProperty("earlier");
		expect(heard, "what was told of as moved").toEqual([]);
	});

	// What was made is looked at where it was made, which no fenced
	// command writes: the place is anyone's a moment after.
	it("is recorded as the folder the arrival made, whatever stands at its place by the time its record is written", async () => {
		const { room, records, from, tree } = await returningTo(made);
		let madeAs: string | undefined;

		const { tree: line } = await arriveOn(made, room, from, {
			records,
			moved: () => {
				madeAs = standsAs(tree);
				renameSync(tree, `${tree}.made`);
				mkdirSync(tree);
			},
		});

		expect(madeAs, "the folder it made").toEqual(expect.any(String));
		expect(recordIn(records).arrived.stood).toBe(madeAs);
		expect(standsAs(tree), "what stands there by then").not.toBe(madeAs);
		expect(line, "the line of its tree").not.toHaveProperty("stood");
	});
});
