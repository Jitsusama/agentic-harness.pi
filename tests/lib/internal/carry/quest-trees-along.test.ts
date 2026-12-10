/**
 * Which of a quest's trees go with a session's own carry: those its
 * README lists on this machine, only for the last of its sessions
 * here, and only where no session still here holds one.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import {
	type AlongPlaces,
	questTreesAlong,
} from "../../../../lib/internal/carry/quest-trees-along.ts";
import { serializeQuestFrontMatter } from "../../../../lib/internal/quest/documents/frontmatter.ts";
import type { SessionRecord } from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const QUEST = "QEST-20261210-ALONGL";
const OTHER = "QEST-20261210-OTHERL";

/** A machine's stores, each a folder of its own, and a home. */
function machine(): AlongPlaces {
	return {
		quests: folder(made, "quests"),
		registry: folder(made, "registry"),
		records: folder(made, "records"),
		home: folder(made, "home"),
		// No process is asked of: a record's pi is gone unless a test says.
		runs: () => "gone",
		parked: () => false,
	};
}

/** Writes `quest`'s README in `at`, listing `trees`, this machine's unless `host` names another. */
function lists(
	at: AlongPlaces,
	quest: string,
	trees: readonly string[],
	host: string = hostname(),
): void {
	mkdirSync(join(at.quests, quest), { recursive: true });
	writeFileSync(
		join(at.quests, quest, "README.md"),
		`${serializeQuestFrontMatter({
			id: quest,
			kind: "quest",
			parent: null,
			status: "active",
			priority: "active",
			rank: 1,
			started: "2026-12-10",
			updated: "2026-12-10",
			aliases: [],
			sessions: [],
			trees: trees.map((path) => ({ path, providerId: "git", host })),
		})}\n# Along\n`,
	);
}

/** A folder under `at`'s home, made, as a tree stands. */
function tree(at: AlongPlaces, name: string): string {
	const path = join(at.home, "src", name);
	mkdirSync(path, { recursive: true });
	return path;
}

/** The quest workflow's record of `id` on `quest` in `at`, with `more` laid over it. */
function recorded(
	at: AlongPlaces,
	id: string,
	quest: string,
	more: Partial<SessionRecord> = {},
): void {
	writeFileSync(
		join(at.registry, `${id}.json`),
		JSON.stringify({
			sessionId: id,
			instanceId: "i-1",
			cwd: "/home/joel",
			quest,
			openedAt: "2026-12-09T20:00:00.000Z",
			...more,
		}),
	);
}

/** Record in `at` that the sessions `ids` hold `path`. */
function holds(at: AlongPlaces, path: string, ids: readonly string[]): void {
	createTreeMemory(at.records).remember({
		identity: { key: `held-${ids.join("-")}`, shareable: false },
		path,
		providerId: "git",
		sessions: [...ids],
	});
}

describe("the trees of a quest that go with a session's own carry", () => {
	it("are those its README lists here that no record names a holder of", async () => {
		const at = machine();
		const listed = tree(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([listed]);
	});

	it("are none of those its README lists on another machine", async () => {
		const at = machine();
		lists(at, QUEST, [tree(at, "elsewhere")], `${hostname()}-elsewhere`);
		recorded(at, "s-last", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([]);
	});

	it("are none where the quest has no README here", async () => {
		const at = machine();
		recorded(at, "s-last", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([]);
	});

	it("leave out one the session holds itself, however its done file spells it", async () => {
		const at = machine();
		const own = tree(at, "own");
		const listed = tree(at, "listed");
		lists(at, QUEST, [own, listed]);
		recorded(at, "s-last", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", ["~/src/own"], at)).toEqual([
			listed,
		]);
	});

	it("name a World tree by the folder its checkout stands in, as the broker's record does", async () => {
		const at = machine();
		const named = tree(at, "world-tree");
		mkdirSync(join(named, "src", ".git"), { recursive: true });
		lists(at, QUEST, [named]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-holder", OTHER);
		holds(at, join(named, "src"), ["s-holder"]);

		expect(
			await questTreesAlong(QUEST, "s-last", [], at),
			"while its holder's pi is gone",
		).toEqual([join(named, "src")]);
		expect(
			await questTreesAlong(QUEST, "s-last", [], {
				...at,
				runs: () => "runs",
			}),
			"while its holder's pi runs",
		).toEqual([]);
	});

	it.each([
		["runs here", { runs: () => "runs" as const }],
		["can't be told to have gone", { runs: () => "unknown" as const }],
		["is parked here", { parked: (id: string) => id === "s-other" }],
	])("are none while another session of the quest %s", async (_, sight) => {
		const at = { ...machine(), ...sight };
		lists(at, QUEST, [tree(at, "listed")]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-other", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([]);
	});

	it("are none while another session of the quest was closed as parked, whatever this boot's markers say", async () => {
		const at = machine();
		lists(at, QUEST, [tree(at, "listed")]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-other", QUEST, {
			closedAt: "2026-12-09T21:00:00.000Z",
			endReason: "parked",
		});

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([]);
	});

	it("go where the quest's other sessions are gone: one whose pi died, and one closed on purpose though the process its record names runs on", async () => {
		const at: AlongPlaces = {
			...machine(),
			// A host that held the closed one runs on with other conversations.
			runs: (record) => (record.sessionId === "s-closed" ? "runs" : "gone"),
		};
		const listed = tree(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-died", QUEST);
		recorded(at, "s-closed", QUEST, {
			closedAt: "2026-12-09T21:00:00.000Z",
			endReason: "quit",
		});

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([listed]);
	});

	it("are not kept back by a session on another quest that runs here and holds none of them", async () => {
		const at: AlongPlaces = { ...machine(), runs: () => "runs" };
		const listed = tree(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-elsewhere", OTHER);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([listed]);
	});

	it("leave one a session still here holds and take the rest, whichever quest that session is on", async () => {
		const at: AlongPlaces = {
			...machine(),
			runs: (record) => (record.sessionId === "s-holder" ? "runs" : "gone"),
		};
		const held = tree(at, "held");
		const free = tree(at, "free");
		lists(at, QUEST, [held, free]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-holder", OTHER);
		holds(at, held, ["s-holder"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([free]);
	});

	it("leave one held by a session with no record here, which nothing says went", async () => {
		const at = machine();
		const held = tree(at, "held");
		lists(at, QUEST, [held]);
		recorded(at, "s-last", QUEST);
		holds(at, held, ["s-unrecorded"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([]);
	});

	it("take one whose every holder is gone, and leave one where any of them is still here", async () => {
		const at: AlongPlaces = {
			...machine(),
			runs: (record) => (record.sessionId === "s-here" ? "runs" : "gone"),
		};
		const gone = tree(at, "gone-holders");
		const mixed = tree(at, "mixed-holders");
		lists(at, QUEST, [gone, mixed]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-went", OTHER);
		recorded(at, "s-went-too", OTHER);
		recorded(at, "s-here", OTHER);
		holds(at, gone, ["s-went", "s-went-too"]);
		holds(at, mixed, ["s-went", "s-here"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual([gone]);
	});

	it("reject, saying what can't be told, where the broker's records aren't read within their time", async () => {
		const at: AlongPlaces = {
			...machine(),
			within: 5,
			// A reading that never lands, as a hung disk leaves one.
			read: () => new Promise(() => {}),
		};
		lists(at, QUEST, [tree(at, "listed")]);
		recorded(at, "s-last", QUEST);

		await expect(questTreesAlong(QUEST, "s-last", [], at)).rejects.toThrow(
			`the tree records in ${at.records} weren't read in 5 ms, so which of its quest's trees no session holds can't be told`,
		);
	});

	it("read no record of the broker's where the quest lists nothing the session lacks, or another of its sessions is still here", async () => {
		const at: AlongPlaces = {
			...machine(),
			runs: () => "runs",
			read: () => Promise.reject(new Error("read")),
		};
		const own = tree(at, "own");
		lists(at, QUEST, [own]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-other", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", [own], at)).toEqual([]);
		lists(at, QUEST, [own, tree(at, "listed")]);
		expect(await questTreesAlong(QUEST, "s-last", [own], at)).toEqual([]);
	});
});
