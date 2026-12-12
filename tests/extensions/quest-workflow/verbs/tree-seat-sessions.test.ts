/**
 * A tree a session is attached inside, on a room, where a quest's
 * sessions lie in a file beside its README rather than in it: the tree
 * verbs read them from there, so such a tree is neither released nor
 * pruned.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import {
	clearTreeProviders,
	registerBuiltinTreeProviders,
} from "../../../../lib/core/tree/index.ts";
import { parseQuestFrontMatter } from "../../../../lib/internal/quest/documents/frontmatter.ts";
import { clearUrlFetchers } from "../../../../lib/quest/index.ts";
import {
	clearRefTypes,
	registerBuiltinRefTypes,
} from "../../../../lib/refs/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { disposeRepo, freshRepo } from "../../../support/git-fixture.ts";
import { createEnvGuard, fakeCtx, succeeded } from "../_helpers.ts";

let tmpRoot: string;
let repoRoot: string;

function buildState() {
	return createQuestState({ questsRoot: join(tmpRoot, "quests") });
}

const envGuard = createEnvGuard();

beforeEach(async () => {
	envGuard.enter();
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/mycelium/worker.sock");
	tmpRoot = mkdtempSync(join(tmpdir(), "tree-seat-state-"));
	repoRoot = await freshRepo("tree-seat-repo");
	clearRefTypes();
	registerBuiltinRefTypes();
	clearUrlFetchers();
	clearTreeProviders();
	registerBuiltinTreeProviders();
});

afterEach(() => {
	rmSync(tmpRoot, { recursive: true, force: true });
	disposeRepo(repoRoot);
	clearRefTypes();
	clearUrlFetchers();
	clearTreeProviders();
	vi.unstubAllEnvs();
	envGuard.leave();
});

/** A quest made through the tool, with where its README lies. */
async function createQuest(
	state: ReturnType<typeof buildState>,
	title: string,
): Promise<{ id: string; path: string }> {
	const result = await handle(state, fakePi(), fakeCtx(tmpRoot), {
		action: "create",
		title,
	});
	if (!result.ok) throw new Error(result.guidance);
	return result.details as { id: string; path: string };
}

/** A tree cut for the loaded quest, with a session attached inside it. */
async function treeWithSession(
	state: ReturnType<typeof buildState>,
	name: string,
): Promise<string> {
	const added = await handle(state, fakePi(), fakeCtx(repoRoot), {
		action: "tree-add",
		name,
		cwd: repoRoot,
	});
	const treePath = (succeeded(added).details as { tree: { path: string } }).tree
		.path;
	const attached = await handle(
		state,
		fakePi(),
		fakeCtx(treePath, "sess-on-room"),
		{ action: "session-attach", cwd: treePath },
	);
	expect(attached).toMatchObject({ ok: true });
	return treePath;
}

describe("on a room, where a quest's sessions lie beside its README", () => {
	it("refuses to release a tree a session is attached inside", async () => {
		const state = buildState();
		const q = await createQuest(state, "Room Release");
		const treePath = await treeWithSession(state, "room-release");
		// The README names no such session: only the file beside it does.
		expect(readFileSync(q.path, "utf8")).not.toContain("sess-on-room");

		const pruned = await handle(state, fakePi(), fakeCtx(repoRoot), {
			action: "tree-release",
			target: treePath,
		});

		expect(pruned).toMatchObject({ ok: false });
		if (!pruned.ok) expect(pruned.guidance).toMatch(/standing within it/);
	});

	it("leaves a tree a session is attached inside standing at a retire", async () => {
		const state = buildState();
		const q = await createQuest(state, "Room Retire");
		const treePath = await treeWithSession(state, "room-retire");

		const retired = await handle(state, fakePi(), fakeCtx(repoRoot), {
			action: "retire",
			id: state.questId ?? "",
			reason: "see you later",
		});

		expect(retired).toMatchObject({ ok: true });
		expect(existsSync(treePath), `${treePath} is kept`).toBe(true);
		const fm = parseQuestFrontMatter(readFileSync(q.path, "utf8"))?.frontMatter;
		expect(
			(fm?.pendingPrune ?? []).find((e) => e.path === treePath)?.reason,
		).toMatch(/session standing within it/);
	});
});
