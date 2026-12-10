/**
 * A steered session's carry and the trees its quest lists on this
 * machine that no session holds: they go with the last of the quest's
 * sessions here, under that session's own done file, and stay while
 * another of its sessions, or a session holding one, is still here.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	carryThisSession,
	untakenBy,
} from "../../../extensions/mesh-workflow/carrying.ts";
import { orderedHolds } from "../../../extensions/mesh-workflow/ordered-carry.ts";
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
	for (const id of ["s-last", "s-after", "s-twice", "s-beside", "s-shares"])
		closeLanded(id);
	vi.unstubAllEnvs();
	// Each case's records say who is still here, so none outlives it.
	for (const kept of [sessionRegistryDir(), treeRecordDir(), questsDir()])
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
	it("takes one no session holds with the last of its quest's sessions here, under that session's done file", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "quests-own"),
		);
		lists(QUEST, [tree]);
		loaded("s-last", QUEST);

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

	it("leaves it while another session of its quest is still here, whose own carry takes it once it is the last", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "quests-own"),
		);
		lists(QUEST, [tree]);
		loaded("s-beside", QUEST);
		// Its record is open and names no process, so nothing says it went.
		loaded("s-stays", QUEST);

		await carryThisSession(
			session("s-beside", home, fileOf("s-beside")),
			"penelope",
			{ home },
		);

		expect(carried("s-beside")).toEqual([]);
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

	it("is refused before its run is touched where a room wouldn't take such a tree, saying which and why", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "world", "trees", "app", "src"),
		);
		lists(QUEST, [tree]);
		loaded("s-asked", QUEST);

		const why = await untakenBy(
			"s-asked",
			{ to: ROOM, takes: UNSAID },
			{ home, trees: join(home, "state", "trees") },
		);

		expect(why).toContain(
			`it holds ~/world/trees/app/src, which ${ROOM} makes in the trees its sessions share only with a pi-carry that says so`,
		);
		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		expect(
			existsSync(join(into, "s-asked.done.json")),
			"a done file says it left",
		).toBe(false);
	});

	// An ordered carry asks what holds its session before it ends the
	// run: a tree found only after would leave a session ended that
	// then can't go.
	it("is held from an ordered carry where a room wouldn't take such a tree, as it is for one the session holds", async () => {
		const home = folder(made, "home");
		vi.stubEnv("HOME", home);
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "world", "trees", "app", "src"),
		);
		lists(QUEST, [tree]);
		loaded("s-ordered", QUEST);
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
				board: createBoard(mkdtempSync(join(tmpdir(), "along-board-"))),
				session: "s-ordered",
				going: { to: ROOM, takes: UNSAID },
			},
			true,
		);

		expect(why).toContain(
			`it holds ~/world/trees/app/src, which ${ROOM} makes in the trees its sessions share only with a pi-carry that says so`,
		);
	});
});
