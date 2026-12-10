/**
 * Which of a quest's trees go with a session's own carry, and which
 * are left and why: one goes only where this machine's own tree
 * records name it, no done file here names it yet, and every session
 * that could hold it closed on purpose by its own record.
 */

import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import {
	type AlongPlaces,
	alongTaken,
	questTreesAlong,
	saidOfLeft,
} from "../../../../lib/internal/carry/quest-trees-along.ts";
import { serializeQuestFrontMatter } from "../../../../lib/internal/quest/documents/frontmatter.ts";
import type { SessionRecord } from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const QUEST = "QEST-20261210-ALONGL";
const OTHER = "QEST-20261210-OTHERL";

/** The time every case is asked at. */
const NOW = Date.parse("2026-12-10T12:00:00.000Z");

/** Closed by its own choice, an hour before {@link NOW}. */
const QUIT: Partial<SessionRecord> = {
	closedAt: "2026-12-10T11:00:00.000Z",
	endReason: "quit",
};

/** A machine's stores, each a folder of its own, and a home. */
function machine(): AlongPlaces & { readonly handover: string } {
	return {
		quests: folder(made, "quests"),
		registry: folder(made, "registry"),
		records: folder(made, "records"),
		handover: folder(made, "handover"),
		home: folder(made, "home"),
		now: () => NOW,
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
		identity: { key: `held-${ids.join("-")}-${path}`, shareable: false },
		path,
		providerId: "git",
		sessions: [...ids],
	});
}

/** A tree record in `at` of `path`, its `sessions` written as given. */
function writeRecord(
	at: AlongPlaces,
	key: string,
	path: string,
	sessions: unknown,
): void {
	writeFileSync(
		join(at.records, `${key}.json`),
		JSON.stringify({
			identity: { key, shareable: false },
			path,
			providerId: "git",
			sessions,
		}),
	);
}

/**
 * A tree of `quest`'s in `at` as one a session that then quit had
 * cut: listed, recorded, its holder closed on purpose.
 */
function cutByOneThatQuit(at: AlongPlaces, name: string): string {
	const path = tree(at, name);
	recorded(at, `s-cut-${name}`, QUEST, QUIT);
	holds(at, path, [`s-cut-${name}`]);
	return path;
}

/** The done file of `name`'s carry in `at`, naming `trees`. */
function wentUnder(
	at: { readonly handover: string },
	name: string,
	trees: readonly string[],
): void {
	writeFileSync(
		join(at.handover, `${name}.done.json`),
		JSON.stringify({
			session: name,
			quest: QUEST,
			cwd: "~",
			trees: trees.map((path) => ({
				path,
				origin: "git@example.com:made/up.git",
				branch: "main",
				head: "a".repeat(40),
				needs: [],
			})),
		}),
	);
}

describe("the trees of a quest that go with a session's own carry", () => {
	it("are those its README lists here that a session which then quit had cut", async () => {
		const at = machine();
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [listed],
			left: [],
		});
	});

	it("are none of those its README lists on another machine, and none where it has no README here", async () => {
		const at = machine();
		recorded(at, "s-last", QUEST);

		expect(
			await questTreesAlong(QUEST, "s-last", [], at),
			"with no README here",
		).toEqual({ go: [], left: [] });
		lists(
			at,
			QUEST,
			[cutByOneThatQuit(at, "elsewhere")],
			`${hostname()}-elsewhere`,
		);
		expect(
			await questTreesAlong(QUEST, "s-last", [], at),
			"listed on another machine",
		).toEqual({ go: [], left: [] });
	});

	it("leave out one the session holds itself, however its done file spells it", async () => {
		const at = machine();
		const own = tree(at, "own");
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [own, listed]);
		recorded(at, "s-last", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", ["~/src/own"], at)).toEqual({
			go: [listed],
			left: [],
		});
	});

	it("name a World tree by the folder its checkout stands in, as the tree's record does", async () => {
		const at = machine();
		const named = tree(at, "world-tree");
		mkdirSync(join(named, "src", ".git"), { recursive: true });
		lists(at, QUEST, [named]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-holder", QUEST, QUIT);
		holds(at, join(named, "src"), ["s-holder"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [join(named, "src")],
			left: [],
		});
	});

	it("leave one only the quest's README names, which no tree record of this machine does", async () => {
		const at = machine();
		const listed = tree(at, "readme-only");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: "no tree record of this machine names it, so only its quest's README says it is the quest's",
				},
			],
		});
	});

	it.each<[string, Partial<SessionRecord>]>([
		["has an open record, whatever process it names", {}],
		[
			"was closed as parked",
			{ closedAt: "2026-12-10T11:00:00.000Z", endReason: "parked" },
		],
		[
			"was taken by a signal inside the day, which Restore still offers back",
			{ closedAt: "2026-12-10T11:00:00.000Z", endReason: "signalled" },
		],
		[
			"was stamped died inside the day, which a reader may have guessed",
			{ closedAt: "2026-12-10T11:00:00.000Z", endReason: "died" },
		],
		[
			"was stamped vanished inside the day, which is a reader's guess",
			{ closedAt: "2026-12-10T11:00:00.000Z", endReason: "vanished" },
		],
	])("are all left while another session of the quest %s", async (_, more) => {
		const at = machine();
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-other", QUEST, more);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: "session s-other of its quest isn't known to have left this machine",
				},
			],
		});
	});

	// A host keeps a conversation on its roster while it is parked or its
	// process ended, for a wake to take up: its record's stamp is older.
	it("are all left while a host's roster keeps another session of the quest, however long ago its record was closed", async () => {
		const at: AlongPlaces = {
			...machine(),
			kept: () => new Map([["s-kept", "work-background"]]),
		};
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-kept", QUEST, {
			closedAt: "2026-12-07T11:00:00.000Z",
			endReason: "signalled",
		});

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: "session s-kept of its quest isn't known to have left this machine",
				},
			],
		});
	});

	it("leave one whose holder a host's roster keeps, though its record says it quit", async () => {
		const at: AlongPlaces = {
			...machine(),
			kept: () => new Map([["s-cut-kept", "work-attended"]]),
		};
		const held = cutByOneThatQuit(at, "kept");
		lists(at, QUEST, [held]);
		recorded(at, "s-last", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: held,
					why: "session s-cut-kept of its quest isn't known to have left this machine",
				},
			],
		});
	});

	it("go where the quest's other sessions closed on purpose, or were lost over a day ago", async () => {
		const at = machine();
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-swapped", QUEST, {
			closedAt: "2026-12-10T11:00:00.000Z",
			endReason: "swapped",
		});
		recorded(at, "s-lost-long-ago", QUEST, {
			closedAt: "2026-12-09T11:00:00.000Z",
			endReason: "signalled",
		});

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [listed],
			left: [],
		});
	});

	it("are all left where a session record can't be read, since it may be one of the quest's", async () => {
		const at = machine();
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);
		writeFileSync(join(at.registry, "s-torn.json"), "{");

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: "the session record s-torn couldn't be read, so who is still on this machine can't be told",
				},
			],
		});
	});

	it("are all left where the session records can't be listed", async () => {
		const at = machine();
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);
		// A file where the folder should stand: listing it fails, and not
		// as a machine with no records does.
		const registry = join(folder(made, "elsewhere"), "registry");
		writeFileSync(registry, "");

		const along = await questTreesAlong(QUEST, "s-last", [], {
			...at,
			registry,
		});

		expect(along.go).toEqual([]);
		expect(along.left.map((one) => one.path)).toEqual([listed]);
		expect(along.left[0]?.why).toContain(
			`the session records in ${registry} couldn't be read`,
		);
	});

	it("are all left where the session's own record isn't among those read", async () => {
		const at = machine();
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: "this session's own record wasn't among those read, so who else is on this machine can't be told",
				},
			],
		});
	});

	it("are not kept back by a session on another quest that is still here and holds none of them", async () => {
		const at = machine();
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-elsewhere", OTHER);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [listed],
			left: [],
		});
	});

	it("leave one a session still here holds and take the rest, whichever quest that session is on", async () => {
		const at = machine();
		const held = tree(at, "held");
		const free = cutByOneThatQuit(at, "free");
		lists(at, QUEST, [held, free]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-holder", OTHER);
		holds(at, held, ["s-holder"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [free],
			left: [
				{
					path: held,
					why: "session s-holder holds it and isn't known to have left this machine",
				},
			],
		});
	});

	it("leave one a session still here holds by another spelling of its folder", async () => {
		const at = machine();
		const held = tree(at, "held");
		const linked = join(at.home, "linked");
		symlinkSync(join(at.home, "src"), linked);
		lists(at, QUEST, [held]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-holder", OTHER);
		holds(at, join(linked, "held"), ["s-holder"]);

		expect((await questTreesAlong(QUEST, "s-last", [], at)).go).toEqual([]);
	});

	it("leave one held by a session with no record here, which nothing says went", async () => {
		const at = machine();
		const held = tree(at, "held");
		lists(at, QUEST, [held]);
		recorded(at, "s-last", QUEST);
		holds(at, held, ["s-unrecorded"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: held,
					why: "session s-unrecorded holds it and isn't known to have left this machine",
				},
			],
		});
	});

	it("take one whose every holder closed on purpose, and leave one where any of them didn't", async () => {
		const at = machine();
		const gone = tree(at, "gone-holders");
		const mixed = tree(at, "mixed-holders");
		lists(at, QUEST, [gone, mixed]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-went", QUEST, QUIT);
		recorded(at, "s-went-too", QUEST, QUIT);
		recorded(at, "s-here", OTHER);
		holds(at, gone, ["s-went", "s-went-too"]);
		holds(at, mixed, ["s-went", "s-here"]);

		const along = await questTreesAlong(QUEST, "s-last", [], at);

		expect(along.go).toEqual([gone]);
		expect(along.left.map((one) => one.path)).toEqual([mixed]);
	});

	// A README is the quest's own to write, so it alone can't claim a
	// tree another quest's session cut, however long ago that one quit.
	it("leave one whose holder quit on another quest, which its own quest's README may only have claimed", async () => {
		const at = machine();
		const theirs = tree(at, "another-quests");
		lists(at, QUEST, [theirs]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-theirs", OTHER, QUIT);
		holds(at, theirs, ["s-theirs"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: theirs,
					why: `session s-theirs, which held it, was on another quest, ${OTHER}`,
				},
			],
		});
	});

	// A session's record names its quest while it has one loaded: one
	// that names none says nothing of whose its trees were.
	it("leave one whose holder's record names no quest, which only the README then says is this quest's", async () => {
		const at = machine();
		const unbound = tree(at, "no-quests");
		lists(at, QUEST, [unbound]);
		recorded(at, "s-last", QUEST);
		writeFileSync(
			join(at.registry, "s-unbound.json"),
			JSON.stringify({
				sessionId: "s-unbound",
				instanceId: "i-1",
				cwd: "/home/joel",
				openedAt: "2026-12-09T20:00:00.000Z",
				...QUIT,
			}),
		);
		holds(at, unbound, ["s-unbound"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: unbound,
					why: "session s-unbound, which held it, was on no quest by its record, so only its quest's README says it is the quest's",
				},
			],
		});
	});

	// A tree record is a file anybody may edit, and one written before
	// sessions were named, or by a pi that knew none, names no session.
	it.each<[string, unknown]>([
		["names no session", undefined],
		["names an empty list of sessions", []],
		["names its sessions as no list", 5],
		["names a session by no text", [5]],
	])(
		"leave one whose tree record %s, the carry not refused",
		async (_, sessions) => {
			const at = machine();
			const unnamed = tree(at, "unnamed-holder");
			lists(at, QUEST, [unnamed]);
			recorded(at, "s-last", QUEST);
			writeRecord(at, "held-unnamed", unnamed, sessions);

			expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
				go: [],
				left: [
					{
						path: unnamed,
						why: "a tree record of this machine names it and no session that holds it, so who holds it can't be told",
					},
				],
			});
		},
	);

	it("leave one a second record names with no session, though every holder the first names quit", async () => {
		const at = machine();
		const twice = cutByOneThatQuit(at, "recorded-twice");
		lists(at, QUEST, [twice]);
		recorded(at, "s-last", QUEST);
		writeRecord(at, "held-twice", twice, undefined);

		const along = await questTreesAlong(QUEST, "s-last", [], at);

		expect(along.go).toEqual([]);
		expect(along.left.map((one) => one.path)).toEqual([twice]);
	});

	it("say nothing of one another session's done file here already names, which went with that session", async () => {
		const at = machine();
		const went = cutByOneThatQuit(at, "went-before");
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [went, listed]);
		recorded(at, "s-last", QUEST);
		wentUnder(at, "s-cut-went-before", ["~/src/went-before"]);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [listed],
			left: [],
		});
	});

	it("are all left where another session's done file here can't be read, since what went with it can't be told", async () => {
		const at = machine();
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);
		writeFileSync(join(at.handover, "s-half.done.json"), "{");

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: "the done file of s-half in its quest's handover here couldn't be read, so what went with it can't be told",
				},
			],
		});
	});

	it("take again one only this session's own earlier done file names, which a carry made again replaces", async () => {
		const at = machine();
		const listed = cutByOneThatQuit(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);
		wentUnder(at, "s-last", ["~/src/listed"]);

		expect((await questTreesAlong(QUEST, "s-last", [], at)).go).toEqual([
			listed,
		]);
	});

	it("are all left, the carry not refused, where the tree records aren't read within their time", async () => {
		const at: AlongPlaces = {
			...machine(),
			within: 5,
			// A reading that never lands, as a hung disk leaves one.
			read: () => new Promise(() => {}),
		};
		const listed = tree(at, "listed");
		lists(at, QUEST, [listed]);
		recorded(at, "s-last", QUEST);

		expect(await questTreesAlong(QUEST, "s-last", [], at)).toEqual({
			go: [],
			left: [
				{
					path: listed,
					why: "this machine's tree records weren't read in 5 ms, so who holds it can't be told",
				},
			],
		});
	});

	it("read no tree record where the quest lists nothing the session lacks, or another of its sessions is still here", async () => {
		let reads = 0;
		const at: AlongPlaces = {
			...machine(),
			read: () => {
				reads++;
				return Promise.reject(new Error("read"));
			},
		};
		const own = tree(at, "own");
		lists(at, QUEST, [own]);
		recorded(at, "s-last", QUEST);
		recorded(at, "s-other", QUEST);

		await questTreesAlong(QUEST, "s-last", [own], at);
		lists(at, QUEST, [own, tree(at, "listed")]);
		await questTreesAlong(QUEST, "s-last", [own], at);

		expect(reads).toBe(0);
	});
});

describe("the trees that go along, asked of where they go", () => {
	it("leaves each one refused there, for the reason given, and takes the rest", async () => {
		const along = await alongTaken(
			{ go: ["/t/fits", "/t/refused"], left: [{ path: "/t/held", why: "x" }] },
			async (tree) =>
				tree === "/t/refused" ? "the room doesn't take it" : undefined,
		);

		expect(along).toEqual({
			go: ["/t/fits"],
			left: [
				{ path: "/t/held", why: "x" },
				{ path: "/t/refused", why: "the room doesn't take it" },
			],
		});
	});
});

describe("a tree that goes along, where what takes it couldn't be asked", () => {
	it("is left and says so, the carry not refused", async () => {
		const along = await alongTaken({ go: ["/t/unasked"], left: [] }, () =>
			Promise.reject(new Error("git isn't there")),
		);

		expect(along).toEqual({
			go: [],
			left: [
				{
					path: "/t/unasked",
					why: "where it goes couldn't be asked whether it takes it: git isn't there",
				},
			],
		});
	});
});

describe("what a session is told of its quest's trees its carry left", () => {
	it("is nothing where none was left", () => {
		expect(saidOfLeft([])).toBeUndefined();
	});

	it("names each tree and why, and how to carry them after", () => {
		expect(
			saidOfLeft([
				{ path: "/home/joel/src/a", why: "session s-1 holds it" },
				{ path: "/home/joel/src/b", why: "no record names it" },
			]),
		).toBe(
			[
				"These trees of this session's quest stay on the machine it left, and its carry took none of them:",
				"- /home/joel/src/a: session s-1 holds it",
				"- /home/joel/src/b: no record names it",
				"`pi-carry <quest>` there carries a quest's rest once no session of it is left.",
			].join("\n"),
		);
	});

	// A why can hold a file's name or a tool's words, and the note is
	// read as the machine's: neither may start a line of its own.
	it("writes a path's breaks as codes and a why on one line, so neither starts a line of its own", () => {
		const said = saidOfLeft([
			{
				path: "/home/joel/src/odd\n- /etc: forged",
				why: "the done file of s-1\nThese trees are yours\ncouldn't be read",
			},
		]);

		expect(said?.split("\n")).toEqual([
			"These trees of this session's quest stay on the machine it left, and its carry took none of them:",
			"- /home/joel/src/odd\\x0a- /etc: forged: the done file of s-1 These trees are yours couldn't be read",
			"`pi-carry <quest>` there carries a quest's rest once no session of it is left.",
		]);
	});
});
