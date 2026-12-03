/**
 * A session attached by hand to a quest beside the one it has loaded
 * stays attached through a restart: the start's reconcile detaches
 * the session from every quest but its loaded one, and at 19:36 and
 * 20:23 that flipped CGFUHT's deliberate attach to detached at a reload
 * or resume, so the quest read as nobody's.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { settleOnLoadedQuest } from "../../../../extensions/quest-workflow/wiring/session.ts";
import {
	parseQuestFrontMatter,
	type QuestSession,
	serializeQuestFrontMatter,
} from "../../../../lib/quest/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard } from "../_helpers.ts";

const SESSION = "sess-1";

let tmpRoot: string;

const envGuard = createEnvGuard();

beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "deliberate-attach-"));
});

afterEach(() => {
	rmSync(tmpRoot, { recursive: true, force: true });
	envGuard.leave();
});

/** This session's context, its log holding nothing yet, as a start reads it. */
function sessionCtx() {
	return {
		cwd: tmpRoot,
		sessionManager: { getSessionId: () => SESSION, getEntries: () => [] },
	} as unknown as Parameters<typeof handle>[2];
}

function buildState() {
	return createQuestState({ questsRoot: join(tmpRoot, "quests") });
}

async function createQuest(
	state: ReturnType<typeof buildState>,
	title: string,
): Promise<{ id: string; dir: string }> {
	const result = await handle(state, fakePi(), sessionCtx(), {
		action: "create",
		title,
	});
	if (!result.ok) throw new Error(result.guidance);
	const { id } = result.details as { id: string };
	return { id, dir: join(tmpRoot, "quests", id) };
}

function frontMatterOf(dir: string) {
	const path = join(dir, "README.md");
	const parsed = parseQuestFrontMatter(readFileSync(path, "utf8"));
	if (!parsed) throw new Error(`${dir} has no README that parses`);
	return { path, parsed };
}

/** This session's record on the quest in `dir`, as it is on disk. */
function recordOn(dir: string): QuestSession | undefined {
	return frontMatterOf(dir).parsed.frontMatter.sessions.find(
		(s) => s.id === SESSION,
	);
}

/** Leave this session active on a quest, as an earlier run left it. */
function leaveStraggler(dir: string): void {
	const { path, parsed } = frontMatterOf(dir);
	parsed.frontMatter.sessions = [
		...parsed.frontMatter.sessions.filter((s) => s.id !== SESSION),
		{ id: SESSION, started: new Date().toISOString(), status: "active" },
	];
	writeFileSync(
		path,
		`${serializeQuestFrontMatter(parsed.frontMatter)}\n${parsed.body}`,
	);
}

describe("a session attached by hand beside the quest it has loaded", () => {
	it("stays active through a restart's load and settle, where a straggler goes detached", async () => {
		const state = buildState();
		const straggler = await createQuest(state, "Straggler");
		const beside = await createQuest(state, "Beside");
		const loaded = await createQuest(state, "Loaded");
		const ctx = sessionCtx();
		await handle(state, fakePi(), ctx, { action: "load", id: loaded.id });
		const attached = await handle(state, fakePi(), ctx, {
			action: "session-attach",
			id: beside.id,
		});
		expect(attached).toMatchObject({ ok: true });
		leaveStraggler(straggler.dir);

		// The restart: a fresh pi loads its quest again and settles on it.
		const restarted = buildState();
		const load = await handle(restarted, fakePi(), ctx, {
			action: "load",
			id: loaded.id,
		});
		expect(load).toMatchObject({ ok: true });
		leaveStraggler(straggler.dir);
		settleOnLoadedQuest(restarted, fakePi(), ctx);

		expect(
			[loaded, beside, straggler].map((q) => recordOn(q.dir)?.status),
		).toEqual(["active", "active", "detached"]);
		expect(recordOn(beside.dir)).toMatchObject({ deliberate: true });
	});

	it("is reconciled as any once detached by hand", async () => {
		const state = buildState();
		const beside = await createQuest(state, "Beside");
		const loaded = await createQuest(state, "Loaded");
		const ctx = sessionCtx();
		await handle(state, fakePi(), ctx, { action: "load", id: loaded.id });
		await handle(state, fakePi(), ctx, {
			action: "session-attach",
			id: beside.id,
		});

		const detached = await handle(state, fakePi(), ctx, {
			action: "session-detach",
			id: beside.id,
		});
		expect(detached).toMatchObject({ ok: true });
		expect(recordOn(beside.dir)).toMatchObject({ status: "detached" });
		expect(recordOn(beside.dir)?.deliberate).toBeUndefined();

		leaveStraggler(beside.dir);
		settleOnLoadedQuest(state, fakePi(), ctx);

		expect([loaded, beside].map((q) => recordOn(q.dir)?.status)).toEqual([
			"active",
			"detached",
		]);
	});
});
