/**
 * A quest's trees at its last session's carry, by what the hosts'
 * rosters here say and what the tree records name: none goes while a
 * roster can't be read, since a conversation only it would name may
 * still be kept; and each doubt a record leaves is held whichever
 * way the records are read.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rosterDir, rosterPath } from "../../../../lib/core/session/roster.ts";
import { recordsOff } from "../../../../lib/core/work/memory.ts";
import {
	type AlongPlaces,
	questTreesAlong,
} from "../../../../lib/internal/carry/quest-trees-along.ts";
import {
	alongMachine,
	cutByOneThatQuit,
	holds,
	lists,
	machineOfOwnRosters,
	OTHER,
	QUEST,
	QUIT,
	recorded,
	rostersKeep,
	tree,
	writeRecord,
} from "./support/along.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
let savedStateHome: string | undefined;
beforeEach(() => {
	// What this machine's hosts keep on their rosters, read by the default.
	savedStateHome = process.env.XDG_STATE_HOME;
	process.env.XDG_STATE_HOME = folder(made, "state");
});
afterEach(() => {
	if (savedStateHome !== undefined) process.env.XDG_STATE_HOME = savedStateHome;
	else delete process.env.XDG_STATE_HOME;
	removeAll(made);
});

/** A conversation a host keeps, by an id a roster takes. */
const KEPT = "01a1be5c-fff0-70a1-9301-f505d5634bf6";

/** Closed by a signal three days before the cases' time: lost long ago. */
const LOST_LONG_AGO = {
	closedAt: "2026-12-07T11:00:00.000Z",
	endReason: "signalled",
} as const;

/** Writes the roster of the host `key` here, keeping `sessions`. */
function keeps(key: string, sessions: readonly string[]): void {
	mkdirSync(rosterDir(), { recursive: true });
	writeFileSync(
		rosterPath(key),
		JSON.stringify({
			v: 1,
			key,
			sessions: sessions.map((sessionId) => ({
				sessionId,
				file: `/store/${sessionId}.jsonl`,
				cwd: "/work",
				attended: false,
				since: "2026-12-07T10:00:00.000Z",
			})),
		}),
	);
}

/** A machine whose one listed tree would go, were no roster in doubt. */
function wouldGo(at: AlongPlaces): string {
	const listed = cutByOneThatQuit(at, "listed");
	lists(at, QUEST, [listed]);
	recorded(at, "s-last", QUEST);
	return listed;
}

describe("the trees of a quest at its last session's carry, by the hosts' rosters here", () => {
	it("go where every roster here was read and keeps no session of the quest or holder of them", async () => {
		const at = machineOfOwnRosters(made);
		const listed = wouldGo(at);
		keeps("work-background", [KEPT]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [listed],
			left: [],
		});
	});

	// A host keeps a conversation on its roster while it is parked or
	// its process ended, for a wake to take up: its record's stamp is
	// older.
	it("are all left while a roster here keeps another session of the quest, however long ago its record was closed", async () => {
		const at = machineOfOwnRosters(made);
		const listed = wouldGo(at);
		recorded(at, KEPT, QUEST, LOST_LONG_AGO);
		keeps("work-background", [KEPT]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: `session ${KEPT} of its quest isn't known to have left this machine`,
				},
			],
		});
	});

	// A roster from a newer host, a torn one or one out of reach keeps
	// nothing that can be read, and may keep any conversation.
	it("are all left while a roster here can't be read, which it names", async () => {
		const at = machineOfOwnRosters(made);
		const listed = wouldGo(at);
		keeps("work-attended", []);
		mkdirSync(rosterDir(), { recursive: true });
		writeFileSync(rosterPath("work-background"), "{ half a ros");

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: "a host's roster here couldn't be read (work-background.json), so which sessions a host still keeps on this machine can't be told",
				},
			],
		});
	});

	it("are all left where the rosters' folder is there and can't be listed", async () => {
		const at = machineOfOwnRosters(made);
		const listed = wouldGo(at);
		// A file where the folder should stand: listing it fails, and not
		// as a machine no host has kept anything on does.
		mkdirSync(dirname(rosterDir()), { recursive: true });
		writeFileSync(rosterDir(), "");

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: `a host's roster here couldn't be read (${rosterDir()}), so which sessions a host still keeps on this machine can't be told`,
				},
			],
		});
	});

	it("are all left, the carry not refused, where reading the rosters throws", async () => {
		const at: AlongPlaces = {
			...alongMachine(made),
			rosters: () => {
				throw new Error("EMFILE: too many open files");
			},
		};
		const listed = wouldGo(at);

		await expect(questTreesAlong(QUEST, "s-last", [], at)).resolves.toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: "the hosts' rosters here couldn't be read, so which sessions a host still keeps on this machine can't be told: EMFILE: too many open files",
				},
			],
		});
	});

	it("leave one whose holder on another quest a roster keeps, though its record says it quit, and take the rest", async () => {
		const at: AlongPlaces = {
			...alongMachine(made),
			rosters: () => rostersKeep([KEPT, "work-attended"]),
		};
		const held = tree(at, "held-by-kept");
		const free = cutByOneThatQuit(at, "free");
		lists(at, QUEST, [held, free]);
		recorded(at, "s-last", QUEST);
		recorded(at, KEPT, OTHER, QUIT);
		holds(at, held, [KEPT]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [free],
			left: [
				{
					path: held,
					why: `session ${KEPT} holds it and isn't known to have left this machine`,
				},
			],
		});
	});
});

describe("a quest's tree whose records leave a doubt", () => {
	// Two records of one folder are read in the order the disk lists
	// them, which no carry chooses.
	it.each<[string, boolean]>([
		["after", false],
		["before", true],
	])(
		"is left where a record naming no session is read %s one whose every holder quit",
		async (_, turned) => {
			const at: AlongPlaces = {
				...alongMachine(made),
				read: async (dir) => {
					const { trees } = await recordsOff(dir);
					return { trees: turned ? [...trees].reverse() : trees };
				},
			};
			const twice = cutByOneThatQuit(at, "recorded-twice");
			lists(at, QUEST, [twice]);
			recorded(at, "s-last", QUEST);
			writeRecord(at, "held-twice", twice, undefined);

			expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
				go: [],
				left: [
					{
						path: twice,
						why: "a tree record of this machine names it and no session that holds it, so who holds it can't be told",
					},
				],
			});
		},
	);

	it("is left where its record names a session that quit beside what is no session's name", async () => {
		const at = alongMachine(made);
		const mixed = tree(at, "mixed-names");
		lists(at, QUEST, [mixed]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-cut-mixed", QUEST, QUIT);
		writeRecord(at, "held-mixed", mixed, ["s-cut-mixed", 5]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: mixed,
					why: "a tree record of this machine names it and no session that holds it, so who holds it can't be told",
				},
			],
		});
	});

	it("is left where its first holder quit on this quest and its second on another", async () => {
		const at = alongMachine(made);
		const shared = tree(at, "two-quests");
		lists(at, QUEST, [shared]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-ours", QUEST, QUIT);
		recorded(at, "s-theirs", OTHER, QUIT);
		holds(at, shared, ["s-ours", "s-theirs"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: shared,
					why: `session s-theirs, which held it, was on another quest, ${OTHER}`,
				},
			],
		});
	});
});
