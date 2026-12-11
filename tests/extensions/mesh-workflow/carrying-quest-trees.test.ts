/**
 * A steered session's carry and the trees its quest lists on this
 * machine that no session still here holds: they go with the last of
 * the quest's sessions here, under that session's own done file; one
 * that can't go is left and said, and keeps no session from leaving.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	carryThisSession,
	untakenBy,
} from "../../../extensions/mesh-workflow/carrying.ts";
import { orderedHolds } from "../../../extensions/mesh-workflow/peer/ordered-holds.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import { UNSAID } from "../../../lib/internal/carry/arrival-takes.ts";
import {
	handoverOf,
	readHandover,
} from "../../../lib/internal/carry/handover.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { questsDir } from "../../../lib/internal/paths.ts";
import { serializeQuestFrontMatter } from "../../../lib/internal/quest/documents/frontmatter.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import { treeRecordDir } from "../../../lib/internal/work-records.ts";
import { createBoard } from "../../../lib/mesh/lease.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { loaded, session } from "./support/carrying.ts";

const made: string[] = [];
afterEach(() => {
	// A carried hold stays until its session's close lands, so each
	// test's lets go here.
	for (const id of [
		"s-last",
		"s-after",
		"s-twice",
		"s-beside",
		"s-shares",
		"s-second",
		"s-plain",
		"s-roomed",
	])
		closeLanded(id);
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	// Each case's records and done files say who is still here and what
	// went, so none outlives it.
	for (const kept of [
		sessionRegistryDir(),
		treeRecordDir(),
		questsDir(),
		questWorkspacesRoot(),
	])
		rmSync(kept, { recursive: true, force: true });
	removeAll(made);
});

const ROOM = "v2s-gcp-provider-lane-1";
const QUEST = "QEST-20261210-ALONGQ";

/** Another quest, whose session may hold a tree this one lists. */
const OTHER = "QEST-20261210-OTHERQ";

/** Writes `quest`'s README here, listing `trees` as this machine's. */
function lists(quest: string, trees: readonly string[]): void {
	const dir = join(questsDir(), quest);
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, "README.md"),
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
			trees: trees.map((path) => ({
				path,
				providerId: "git",
				host: hostname(),
			})),
		})}\n# Along\n`,
	);
}

/** Record `tree` as one the session `id` holds. */
function holds(id: string, tree: string): void {
	createTreeMemory(treeRecordDir()).remember({
		identity: { key: `app-${id}`, shareable: false },
		path: tree,
		providerId: "git",
		sessions: [id],
	});
}

/** The quest workflow's record of `id`, on `quest`, closed on purpose. */
function ended(id: string, quest: string): void {
	mkdirSync(sessionRegistryDir(), { recursive: true });
	writeFileSync(
		join(sessionRegistryDir(), `${id}.json`),
		JSON.stringify({
			sessionId: id,
			instanceId: "i-1",
			cwd: "/home/joel",
			quest,
			openedAt: "2026-12-09T20:00:00.000Z",
			closedAt: "2026-12-09T21:00:00.000Z",
			endReason: "quit",
		}),
	);
}

/** Standard error, kept from the test's own output, as what was written. */
function standardError(): () => string[] {
	const said = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
	return () =>
		said.mock.calls
			.map(([text]) => String(text))
			.filter((text) => text.includes("stays here"));
}

/** The session `id`'s file, as pi keeps one. */
function fileOf(id: string): string {
	const file = join(folder(made, "sessions"), `2026-12-10_${id}.jsonl`);
	writeFileSync(file, `{"type":"session","id":"${id}"}\n`);
	return file;
}

/** The trees the done file of `id`'s carry names, each as it names it. */
function carried(id: string): string[] | undefined {
	const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
	return readHandover(join(into, `${id}.done.json`))?.trees.map(
		(tree) => tree.path,
	);
}

describe("a steered session's carry and the trees its quest lists here", () => {
	it("takes one a session that then quit had cut with the last of its quest's sessions here, under that session's done file", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "quests-own"),
		);
		lists(QUEST, [tree]);
		loaded("s-last", QUEST);
		ended("s-cut", QUEST);
		holds("s-cut", tree);

		await carryThisSession(
			session("s-last", home, fileOf("s-last")),
			"penelope",
			{ home },
		);

		expect(carried("s-last")).toEqual(["~/src/quests-own"]);
	});

	it("takes one a session of its quest that was closed had cut, beside the one it holds itself", async () => {
		const home = folder(made, "home");
		const origin = await bareOrigin(made);
		const own = await cloneAt(origin, join(home, "src", "own"));
		const cut = await cloneAt(origin, join(home, "src", "cut-before"));
		lists(QUEST, [own, cut]);
		loaded("s-after", QUEST);
		holds("s-after", own);
		ended("s-before", QUEST);
		holds("s-before", cut);

		await carryThisSession(
			session("s-after", own, fileOf("s-after")),
			"penelope",
			{ home },
		);

		expect(carried("s-after")).toEqual(["~/src/own", "~/src/cut-before"]);
	});

	it("names a tree once that its quest lists and the session holds itself", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "app"),
		);
		lists(QUEST, [tree]);
		loaded("s-twice", QUEST);
		holds("s-twice", tree);

		await carryThisSession(
			session("s-twice", tree, fileOf("s-twice")),
			"penelope",
			{ home },
		);

		expect(carried("s-twice")).toEqual(["~/src/app"]);
	});

	it("leaves it while another session of its quest is still here, and tells the session which it left and why", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "quests-own"),
		);
		lists(QUEST, [tree]);
		loaded("s-beside", QUEST);
		ended("s-cut", QUEST);
		holds("s-cut", tree);
		// Its record is open, so nothing says it went.
		loaded("s-stays", QUEST);
		const told: string[] = [];

		await carryThisSession(
			session("s-beside", home, fileOf("s-beside")),
			"penelope",
			{ home, note: (text) => void told.push(text) },
		);

		expect(carried("s-beside")).toEqual([]);
		expect(told.join("\n")).toContain(
			`- ${tree}: session s-stays of its quest isn't known to have left this machine`,
		);
	});

	it("takes none an earlier session's done file here already names, which went with that session", async () => {
		const home = folder(made, "home");
		const origin = await bareOrigin(made);
		const own = await cloneAt(origin, join(home, "src", "own"));
		const went = await cloneAt(origin, join(home, "src", "went-first"));
		lists(QUEST, [own, went]);
		loaded("s-second", QUEST);
		holds("s-second", own);
		ended("s-first", QUEST);
		holds("s-first", went);
		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		mkdirSync(into, { recursive: true });
		writeFileSync(
			join(into, "s-first.done.json"),
			JSON.stringify({
				session: "s-first",
				quest: QUEST,
				cwd: "~",
				trees: [
					{
						path: "~/src/went-first",
						origin: "git@example.com:made/up.git",
						branch: "main",
						head: "a".repeat(40),
						needs: [],
					},
				],
			}),
		);

		await carryThisSession(
			session("s-second", own, fileOf("s-second")),
			"penelope",
			{ home },
		);

		expect(carried("s-second")).toEqual(["~/src/own"]);
	});

	it("goes without one of its quest's that can't be carried, which stays and keeps no session here", async () => {
		const home = folder(made, "home");
		// A folder git reads no tree in, as one a hand left half made.
		const plain = join(home, "src", "no-tree");
		mkdirSync(plain, { recursive: true });
		lists(QUEST, [plain]);
		loaded("s-plain", QUEST);
		ended("s-cut", QUEST);
		holds("s-cut", plain);
		const written = standardError();

		await carryThisSession(
			session("s-plain", home, fileOf("s-plain")),
			"penelope",
			{ home },
		);

		expect(carried("s-plain")).toEqual([]);
		expect(written(), "said where it outlasts the session").toEqual([
			`carry: s-plain: Carried to penelope, but this tree stays here: ${plain}: git couldn't read it as a tree.\n`,
		]);
	});

	// A room takes a tree only from where the work tool cuts one: one of
	// the quest's that lies elsewhere is asked of the room, left and said.
	it("goes to a room without one of its quest's the room wouldn't take, which is left and said", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "quests-own"),
		);
		lists(QUEST, [tree]);
		loaded("s-roomed", QUEST);
		ended("s-cut", QUEST);
		holds("s-cut", tree);
		const told: string[] = [];
		const written = standardError();

		await carryThisSession(
			session("s-roomed", home, fileOf("s-roomed")),
			ROOM,
			{
				home,
				trees: join(home, "state", "trees"),
				notes: async () => [],
				note: (text) => void told.push(text),
			},
		);

		expect(carried("s-roomed")).toEqual([]);
		expect(told.join("\n")).toContain(
			`- ${tree}: it holds ~/src/quests-own, which ${ROOM} doesn't take`,
		);
		expect(written()).toEqual([
			`carry: s-roomed: Carried to ${ROOM}, but this tree stays here: ${tree}: it holds ~/src/quests-own, which ${ROOM} doesn't take\n`,
		]);
	});

	it("leaves one a session still here holds, though that session is on another quest", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "quests-own"),
		);
		lists(QUEST, [tree]);
		loaded("s-shares", QUEST);
		loaded("s-holder", OTHER);
		holds("s-holder", tree);

		await carryThisSession(
			session("s-shares", home, fileOf("s-shares")),
			"penelope",
			{ home },
		);

		expect(carried("s-shares")).toEqual([]);
	});

	// Only a tree the session holds itself keeps it from a room: one of
	// its quest's that the room wouldn't take is left, and said.
	it("is not kept from a room by a tree of its quest's the room wouldn't take", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "world", "trees", "app", "src"),
		);
		lists(QUEST, [tree]);
		loaded("s-asked", QUEST);
		ended("s-cut", QUEST);
		holds("s-cut", tree);

		const why = await untakenBy(
			"s-asked",
			{ to: ROOM, takes: UNSAID },
			{ home, trees: join(home, "state", "trees") },
		);

		expect(why).toBeUndefined();
	});

	it("is not held from an ordered carry by a tree of its quest's the room wouldn't take", async () => {
		const home = folder(made, "home");
		vi.stubEnv("HOME", home);
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "world", "trees", "app", "src"),
		);
		lists(QUEST, [tree]);
		loaded("s-ordered", QUEST);
		ended("s-cut", QUEST);
		holds("s-cut", tree);
		const idle = {
			hasUI: false,
			isIdle: () => true,
			hasPendingMessages: () => false,
			sessionManager: { getSessionId: () => "s-ordered" },
		} as unknown as ExtensionContext;

		const why = await orderedHolds(
			{
				ctx: idle,
				events: undefined,
				prompts: 0,
				board: createBoard(folder(made, "board")),
				session: "s-ordered",
				going: { to: ROOM, takes: UNSAID },
			},
			false,
		);

		expect(why ?? "").not.toContain("world/trees/app/src");
	});
});
