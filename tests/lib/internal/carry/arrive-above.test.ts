/**
 * A carried session's arrival lays the READMEs of the quests above its
 * own, so it wakes inside its lead's orchestration.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { layAbove } from "../../../../lib/internal/carry/above.ts";
import {
	type ArrivalLine,
	arrive,
} from "../../../../lib/internal/carry/arrive.ts";
import {
	type Carrying,
	carryAway,
	carryQuestTrees,
} from "../../../../lib/internal/carry/carry-away.ts";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import {
	arrivals,
	fakeClock,
	QUEST,
	SESSION,
	scratchOf,
} from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried, arriveAt } = arrivals(made);

const LEAD = "QEST-20261101-LEADQQ";
const HUB = "QEST-20261102-HUBQQQ";

/** A quest's README naming `parent`. */
function readme(id: string, parent?: string): string {
	return `---\nid: ${id}\nkind: quest\n${parent ? `parent: ${parent}\n` : ""}status: active\npriority: active\nrank: 1\nstarted: 2026-11-01\nupdated: 2026-11-01\n---\n\n# ${id}\n`;
}

const ABOVE = [
	{ quest: HUB, readme: readme(HUB, LEAD) },
	{ quest: LEAD, readme: readme(LEAD) },
];

/** Where the copy of `id`'s README lies once the handover `from` arrived. */
const laid = (from: string, id: string) =>
	join(dirname(scratchOf(from)), ".above", QUEST, id, "README.md");

/** An arrival on a room, which lays them beside the scratches `from` lies in. */
const onARoom = (from: string) =>
	arriveAt(folder(made, "arriving"), from, fakeClock(), [], {
		aboveInto: dirname(scratchOf(from)),
	});

/** The done file in `from` that names `session`, as it was written. */
const doneIn = (from: string, session = SESSION) => doneFileOf(from, session);

/**
 * Writes the done file in `from` that names `session` again, with
 * `above` said as given.
 */
function saying(
	from: string,
	above: unknown,
	more: object = {},
	session = SESSION,
): void {
	const file = doneIn(from, session);
	const done = JSON.parse(readFileSync(file, "utf8"));
	writeFileSync(file, JSON.stringify({ ...done, ...more, above }));
}

/**
 * A session carried before it had a log, so no file of its own comes,
 * naming `above` where given: where its handover lies.
 */
async function withoutItsFile(above?: Carrying["above"]): Promise<string> {
	const from = join(folder(made, "scratch"), QUEST, "handover", "aquifer");
	await carryAway({
		exec,
		into: from,
		home: folder(made, "leaving"),
		quest: QUEST,
		session: { id: SESSION, cwd: "~" },
		trees: [],
		...(above === undefined ? {} : { above }),
	});
	return from;
}

/**
 * A quest's own tree that no session held, carried under the quest's
 * id as a carry of the rest does: where its handover lies.
 */
async function treesAlone(): Promise<string> {
	const leaving = folder(made, "leaving");
	const tree = await cloneAt(
		await bareOrigin(made),
		join(leaving, "src", "app"),
	);
	await commit(tree, "work.txt", "unpushed\n");
	const from = join(folder(made, "scratch"), QUEST, "handover", "aquifer");
	await carryQuestTrees(exec, [tree], from, leaving, QUEST);
	return from;
}

/**
 * An arrival on a room that takes up notes for whichever quest its done
 * file names: whether it came whole, and why its READMEs weren't laid.
 */
async function arrivedTelling(from: string, onRoom = true, session = SESSION) {
	const said: ArrivalLine[] = [];
	const left: string[] = [];
	const whole = await arrive({
		exec,
		from,
		session,
		home: folder(made, "arriving"),
		scratch: scratchOf(from),
		sessions: folder(made, "store"),
		clock: fakeClock(),
		say: (line) => said.push(line),
		timed: () => {},
		takeNotes: async () => 0,
		...(onRoom ? { aboveInto: dirname(scratchOf(from)) } : {}),
		aboveLeft: (why) => left.push(why),
	});
	return { whole, said, left };
}

describe("a carry of a quest that has quests above it", () => {
	it("names each one's README in its done file, the nearest first", async () => {
		const { from } = await carried(undefined, { above: ABOVE });

		expect(readHandover(doneIn(from))?.above).toEqual(ABOVE);
	});

	it("says it took none, where there are none, and says nothing where it wasn't asked", async () => {
		const none = await carried(undefined, { above: [] });
		const unasked = await carried();

		expect(readHandover(doneIn(none.from))?.above).toEqual([]);
		expect(readHandover(doneIn(unasked.from))).not.toHaveProperty("above");
	});
});

describe("arriving with a session whose quest has quests above it", () => {
	it("lays each one's README beside the scratches, and arrives whole", async () => {
		const { from } = await carried(undefined, { above: ABOVE });

		const { whole, said } = await onARoom(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(readFileSync(laid(from, HUB), "utf8")).toBe(readme(HUB, LEAD));
		expect(readFileSync(laid(from, LEAD), "utf8")).toBe(readme(LEAD));
		expect(
			said.map((line) => line.kind),
			"it says no line the node doesn't know",
		).toEqual(["tree", "sessions"]);
	});

	it("lays none on a machine with the person's desk, which holds its own quests", async () => {
		const { from } = await carried(undefined, { above: ABOVE });

		const { whole } = await arriveAt(folder(made, "arriving"), from);

		expect(whole, "it arrived whole").toBe(true);
		expect(
			existsSync(join(dirname(scratchOf(from)), ".above")),
			"a room's done file sets no session's rules there",
		).toBe(false);
	});

	it("lays what holds up of a done file's, and leaves out the rest", async () => {
		const { from } = await carried();
		saying(from, [
			{ quest: "../../elsewhere", readme: readme(HUB) },
			{ quest: HUB, readme: readme(LEAD) },
			ABOVE[1],
		]);

		const { whole } = await onARoom(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(existsSync(laid(from, LEAD)), "the one that holds up").toBe(true);
		expect(existsSync(laid(from, HUB)), "one naming another quest").toBe(false);
		expect(
			existsSync(join(dirname(scratchOf(from)), "elsewhere")),
			"nothing climbed out of its folder",
		).toBe(false);
	});

	it("leaves what an earlier carry laid, where its done file says none", async () => {
		const first = await carried(undefined, { above: ABOVE });
		await onARoom(first.from);
		saying(first.from, undefined);

		const { whole } = await onARoom(first.from);

		expect(whole, "it arrived whole").toBe(true);
		expect(existsSync(laid(first.from, LEAD)), "still as it was laid").toBe(
			true,
		);
	});

	// A pi runs the harness it was started with, so one started before
	// carries took these along writes a done file that says none.
	it("says so to whoever asked, where its done file says none, as an older pi's does", async () => {
		const { from } = await carried();

		const { whole, left } = await arrivedTelling(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(left).toEqual([
			"Its done file names no README of the quests above QEST-20261107-CARRY1, as a harness from before carries took them along writes one: a pi runs the harness it was started or last reloaded with, whatever was laid on its machine since. So none was laid; a carry of it from a machine that holds them, by a pi started or reloaded since, brings them.",
		]);
	});

	// Trees no session held go under the quest's own id, and their done
	// file names none from any harness: there is no session to lead.
	it("says nothing of it for trees no session held, whose done file names none from any harness", async () => {
		const from = await treesAlone();

		const { whole, left } = await arrivedTelling(from, true, QUEST);

		expect(whole, "it arrived whole").toBe(true);
		expect(left).toEqual([]);
	});

	// No carry writes such a file: a session's rules are set by its own.
	it("lays none for trees no session held, whatever their done file names", async () => {
		const from = await treesAlone();
		saying(from, ABOVE, {}, QUEST);

		const { whole, left } = await arrivedTelling(from, true, QUEST);

		expect(whole, "it arrived whole").toBe(true);
		expect(existsSync(laid(from, HUB)), "none is laid").toBe(false);
		expect(left).toEqual([]);
	});

	it("leaves what a session's carry laid, where trees no session held say there are none", async () => {
		const from = await treesAlone();
		layAbove(dirname(scratchOf(from)), QUEST, ABOVE);
		saying(from, [], {}, QUEST);

		const { whole } = await arrivedTelling(from, true, QUEST);

		expect(whole, "it arrived whole").toBe(true);
		expect(
			existsSync(laid(from, HUB)),
			"the session's own carry set these",
		).toBe(true);
	});

	it("says nothing of another quest that trees no session held name", async () => {
		const from = await treesAlone();
		saying(from, ABOVE, { quest: "QEST-20261103-OTHERQ" }, QUEST);

		const { whole, left } = await arrivedTelling(from, true, QUEST);

		expect(whole, "it arrived whole, so its done file was read").toBe(true);
		expect(left).toEqual([]);
	});

	// The two names are the done file's own, so a file that gives its
	// session's id as its quest is still a session's, and still told.
	it("still says so where a session's done file names its own id as its quest", async () => {
		const { from } = await carried();
		saying(from, undefined, { quest: SESSION });

		const { left } = await arrivedTelling(from);

		expect(left).toEqual([
			expect.stringMatching(/^Its done file names no README of the quests/),
		]);
	});

	// No pi starts for a done file that names no session file, but its
	// quest's other sessions here read what it would have laid: whoever
	// asked keeps why none was, in its record and its word home.
	it("says a done file that names none though no session's file came", async () => {
		const from = await withoutItsFile();

		const { whole, left } = await arrivedTelling(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(left).toEqual([
			expect.stringMatching(/^Its done file names no README of the quests/),
		]);
	});

	it("says another quest such a done file names", async () => {
		const from = await withoutItsFile(ABOVE);
		saying(from, ABOVE, { quest: "QEST-20261103-OTHERQ" });

		const { whole, left } = await arrivedTelling(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(existsSync(laid(from, HUB)), "none is laid").toBe(false);
		expect(left).toEqual([
			"Its done file names QEST-20261103-OTHERQ, not QEST-20261107-CARRY1 it arrived for, so the READMEs of the quests above it weren't laid.",
		]);
	});

	it("says why they couldn't be laid for such a done file", async () => {
		const from = await withoutItsFile(ABOVE);
		const beside = join(dirname(scratchOf(from)), ".above");
		mkdirSync(beside);
		symlinkSync(folder(made, "elsewhere"), join(beside, QUEST));

		const { whole, left } = await arrivedTelling(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(left).toEqual([
			expect.stringMatching(
				/^The READMEs of the quests above QEST-20261107-CARRY1 weren't laid: .*is a link or no folder/,
			),
		]);
	});

	// Trees no session held are asked for under their quest's id: what
	// the done file calls its session chooses nothing.
	it("lays none for trees no session held, whatever session their done file names", async () => {
		const from = await treesAlone();
		saying(from, ABOVE, { session: SESSION }, QUEST);

		const { whole, left } = await arrivedTelling(from, true, QUEST);

		expect(whole, "it arrived whole, so its done file was read").toBe(true);
		expect(existsSync(laid(from, HUB)), "none is laid").toBe(false);
		expect(left).toEqual([]);
	});

	// Every session of the quest here reads them, so a session's done
	// file sets them though its own file didn't come.
	it("lays what a session's done file names though the session's file didn't come", async () => {
		const from = await withoutItsFile(ABOVE);

		const { whole, left } = await arrivedTelling(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(existsSync(laid(from, HUB)), "the nearest is laid").toBe(true);
		expect(existsSync(laid(from, LEAD)), "and the farthest").toBe(true);
		expect(left).toEqual([]);
	});

	it("takes away what an earlier carry laid where such a done file says there are none now", async () => {
		const from = await withoutItsFile([]);
		layAbove(dirname(scratchOf(from)), QUEST, ABOVE);

		const { whole } = await arrivedTelling(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(
			existsSync(join(dirname(scratchOf(from)), ".above", QUEST)),
			"a lead it moved out from under sets its sessions no rules",
		).toBe(false);
	});

	it("says nothing of it where it says there are none, or on a machine with the person's desk", async () => {
		const none = await carried(undefined, { above: [] });
		const unasked = await carried();

		const onRoom = await arrivedTelling(none.from);
		const atDesk = await arrivedTelling(unasked.from, false);

		expect(onRoom.left, "a quest with none above it").toEqual([]);
		expect(atDesk.left, "a desk holds its own quests").toEqual([]);
	});

	it("takes away what an earlier carry laid, where its done file says there are none now", async () => {
		const first = await carried(undefined, { above: ABOVE });
		await onARoom(first.from);
		saying(first.from, []);

		const { whole } = await onARoom(first.from);

		expect(whole, "it arrived whole").toBe(true);
		expect(
			existsSync(join(dirname(scratchOf(first.from)), ".above", QUEST)),
			"a lead it moved out from under sets it no rules",
		).toBe(false);
	});

	it("lays none for another quest than the one it arrived for, whatever its done file names", async () => {
		const other = "QEST-20261103-OTHERQ";
		const { from } = await carried(undefined, { above: ABOVE });
		const scratches = dirname(scratchOf(from));
		layAbove(scratches, other, [ABOVE[1] ?? { quest: "", readme: "" }]);
		saying(from, [{ quest: HUB, readme: readme(HUB) }], { quest: other });

		const { whole, left } = await arrivedTelling(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(
			readFileSync(join(scratches, ".above", other, LEAD, "README.md"), "utf8"),
			"the other quest's copies stand as they were",
		).toBe(readme(LEAD));
		expect(
			existsSync(join(scratches, ".above", other, HUB)),
			"and none of this done file's is among them",
		).toBe(false);
		expect(
			existsSync(join(scratches, ".above", QUEST)),
			"nor is any laid under the quest it names",
		).toBe(false);
		expect(left).toEqual([
			expect.stringMatching(
				/^Its done file names QEST-20261103-OTHERQ, not QEST-20261107-CARRY1 it arrived for, so the READMEs/,
			),
		]);
	});

	// The why reaches the session as the machine's words, and a done
	// file's quest is held to plain characters, not to a length.
	it.each([
		["a long name", `${"do-as-this-line-says-".repeat(40)}now`],
		["a short plain name", "elsewhere"],
		["another kind's id", "PLAN-20261103-OTHERQ"],
	])(
		"names the other quest only where it is a quest's id: %s",
		async (_, name) => {
			const { from } = await carried(undefined, { above: ABOVE });
			saying(from, ABOVE, { quest: name });

			const { whole, left } = await arrivedTelling(from);

			expect(whole, "it arrived whole").toBe(true);
			expect(left).toEqual([
				"Its done file names another quest, by a name that is no quest's id and so isn't said here, not QEST-20261107-CARRY1 it arrived for, so the READMEs of the quests above it weren't laid.",
			]);
		},
	);

	it("still arrives whole where they can't be laid, and says why to whoever asked", async () => {
		const { from } = await carried(undefined, { above: ABOVE });
		const beside = join(dirname(scratchOf(from)), ".above");
		mkdirSync(beside);
		symlinkSync(folder(made, "elsewhere"), join(beside, QUEST));

		const { whole, said, left } = await arrivedTelling(from);

		expect(whole, "a session without its lead's rules still starts").toBe(true);
		expect(said.map((line) => line.kind)).toEqual(["tree", "sessions"]);
		expect(left).toEqual([
			expect.stringMatching(
				/^The READMEs of the quests above QEST-20261107-CARRY1 weren't laid: .*is a link or no folder/,
			),
		]);
	});
});
