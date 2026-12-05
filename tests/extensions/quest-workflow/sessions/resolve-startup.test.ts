import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	loadQuest,
	persist,
	questsAStartKnows,
	resolveStartup,
} from "../../../../extensions/quest-workflow/lifecycle.ts";
import {
	recordSessionEnd,
	saveRecord,
} from "../../../../extensions/quest-workflow/sessions/records.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { openRecord } from "../../../../lib/internal/quest/sessions/session-registry.ts";
import {
	parseQuestFrontMatter,
	serializeQuestFrontMatter,
} from "../../../../lib/quest/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard } from "../_helpers.ts";

function addTree(
	id: string,
	treePath: string,
	origin: "scaffolded" | "adopted",
): void {
	mkdirSync(treePath, { recursive: true });
	const readme = join(tmpRoot, "quests", id, "README.md");
	const parsed = parseQuestFrontMatter(readFileSync(readme, "utf8"));
	if (!parsed) throw new Error("unreadable quest");
	parsed.frontMatter.trees = [
		...(parsed.frontMatter.trees ?? []),
		{ path: treePath, providerId: "git-worktree", origin },
	];
	writeFileSync(
		readme,
		`${serializeQuestFrontMatter(parsed.frontMatter)}\n${parsed.body}`,
	);
}

/** Record session `id` on quest `questId`'s README, as attach writes it. */
function addSession(
	questId: string,
	id: string,
	status: "active" | "detached",
	started = "2026-11-08T03:50:51.938Z",
): void {
	const readme = join(tmpRoot, "quests", questId, "README.md");
	const parsed = parseQuestFrontMatter(readFileSync(readme, "utf8"));
	if (!parsed) throw new Error("unreadable quest");
	parsed.frontMatter.sessions = [
		...parsed.frontMatter.sessions,
		{ id, started, status, instanceId: "00dee25f-first-pi" },
	];
	writeFileSync(
		readme,
		`${serializeQuestFrontMatter(parsed.frontMatter)}\n${parsed.body}`,
	);
}

let tmpRoot: string;

// A ctx whose session history carries a persisted loaded-quest slice,
// the shape restore() reads on a /reload.
function ctxWith(opts: {
	cwd: string;
	sessionId?: string;
	persistedQuestId?: string;
}) {
	const entries = opts.persistedQuestId
		? [
				{
					type: "custom",
					customType: "quest-workflow",
					data: { questId: opts.persistedQuestId },
				},
			]
		: [];
	return {
		cwd: opts.cwd,
		sessionManager: {
			getSessionId: () => opts.sessionId ?? "sess-1",
			isPersisted: () => true,
			getEntries: () => entries,
		},
	} as unknown as Parameters<typeof resolveStartup>[2];
}

/**
 * A session standing in `cwd` whose log keeps what the workflow writes
 * to it, as pi's does, with `said` to write the state down as each
 * tool call's end does.
 */
function logging(cwd: string, sessionId = "sess-1") {
	const entries: unknown[] = [];
	const pi = fakePi({
		appendEntry: (customType: string, data?: unknown) => {
			entries.push({ type: "custom", customType, data });
		},
	});
	const ctx = {
		cwd,
		sessionManager: {
			getSessionId: () => sessionId,
			isPersisted: () => true,
			getEntries: () => entries,
		},
	} as unknown as Parameters<typeof resolveStartup>[2];
	return {
		pi,
		ctx,
		said: (state: ReturnType<typeof buildState>) => persist(state, pi, ctx),
	};
}

/** A session in `cwd` that loaded `id` and then detached itself from it. */
async function leftBy(cwd: string, id: string) {
	const session = logging(cwd);
	const state = buildState();
	await handle(state, session.pi, session.ctx, { action: "load", id });
	session.said(state);
	const detach = await handle(state, session.pi, session.ctx, {
		action: "session-detach",
	});
	if (!detach.ok) throw new Error(detach.guidance);
	session.said(state);
	return session;
}

function buildState(opts?: { autoloadFromCwd?: boolean }) {
	return createQuestState({
		questsRoot: join(tmpRoot, "quests"),
		autoloadFromCwd: opts?.autoloadFromCwd,
	});
}

async function createQuest(title: string): Promise<string> {
	const state = buildState();
	// Created by a session of its own, which create lists on the quest,
	// so the session each test starts is a stranger to it.
	const creator = ctxWith({ cwd: tmpRoot, sessionId: "creator" });
	const result = await handle(state, fakePi(), creator, {
		action: "create",
		title,
	});
	if (!result.ok) throw new Error(result.guidance);
	return (result.details as { id: string }).id;
}

const envGuard = createEnvGuard();
let savedHome: string | undefined;
beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "resolve-startup-"));
	savedHome = process.env.HOME;
	process.env.HOME = tmpRoot;
	delete process.env.QUEST_WORKFLOW_AUTOLOAD_ID;
	delete process.env.QUEST_WORKFLOW_ORCHESTRATE;
});
afterEach(() => {
	if (savedHome !== undefined) process.env.HOME = savedHome;
	else delete process.env.HOME;
	delete process.env.QUEST_WORKFLOW_AUTOLOAD_ID;
	delete process.env.QUEST_WORKFLOW_ORCHESTRATE;
	rmSync(tmpRoot, { recursive: true, force: true });
	envGuard.leave();
});

describe("resolveStartup precedence", () => {
	it("lets an explicit spawn request win over persisted history", async () => {
		const requested = await createQuest("Requested");
		const persisted = await createQuest("Persisted");
		process.env.QUEST_WORKFLOW_AUTOLOAD_ID = requested;

		const state = buildState();
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: tmpRoot, persistedQuestId: persisted }),
		);

		expect(resolution.source).toBe("explicit");
		expect(resolution.questId).toBe(requested);
		// The env var is consumed so it never carries across a restart.
		expect(process.env.QUEST_WORKFLOW_AUTOLOAD_ID).toBeUndefined();
	});

	// A host reads these again before a start, rather than its whole tree.
	it("knows the quest it had, its log's and its spawn's before it resolves", () => {
		const state = buildState();
		state.questId = "QEST-20260101-HADONE";
		expect(
			questsAStartKnows(
				state,
				ctxWith({ cwd: tmpRoot, persistedQuestId: "QEST-20260101-LOGGED" }),
				{ questId: "QEST-20260101-ASKED", orchestrate: false },
			),
		).toEqual([
			"QEST-20260101-HADONE",
			"QEST-20260101-LOGGED",
			"QEST-20260101-ASKED",
		]);
	});

	it("resolves from the hints a start took already, reading no others", async () => {
		const requested = await createQuest("Requested");
		const other = await createQuest("Other");
		process.env.QUEST_WORKFLOW_AUTOLOAD_ID = other;
		const resolution = resolveStartup(
			buildState(),
			fakePi(),
			ctxWith({ cwd: tmpRoot }),
			{ questId: requested, orchestrate: false },
		);
		expect(resolution.source).toBe("explicit");
		expect(resolution.questId).toBe(requested);
		expect(process.env.QUEST_WORKFLOW_AUTOLOAD_ID).toBe(other);
	});

	it("falls back to persisted history when there is no explicit request", async () => {
		const persisted = await createQuest("Persisted");
		const state = buildState();
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: tmpRoot, persistedQuestId: persisted }),
		);

		expect(resolution.source).toBe("persisted");
		expect(resolution.questId).toBe(persisted);
	});

	it("reports none when nothing resolves", () => {
		const state = buildState();
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: tmpRoot }),
		);
		expect(resolution.source).toBe("none");
		expect(resolution.questId).toBeNull();
	});

	it("resolves from the cwd when nothing else matches and cwd autoload is on", async () => {
		const id = await createQuest("Cwd Match");
		const questDir = join(tmpRoot, "quests", id);
		const state = buildState();
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: questDir }),
		);
		expect(resolution.source).toBe("cwd");
		expect(resolution.questId).toBe(id);
	});

	it("waits for the log's quest rather than taking the cwd's while it can't load", async () => {
		const id = await createQuest("Cwd Match");
		const questDir = join(tmpRoot, "quests", id);
		const state = buildState();
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: questDir, persistedQuestId: "QEST-20260101-NOTYET" }),
		);
		expect(resolution.source).toBe("none");
		expect(state.pendingQuest?.questId).toBe("QEST-20260101-NOTYET");
	});

	it("stays idle on a fresh session in a quest dir when cwd autoload is off", async () => {
		const id = await createQuest("Cwd Match Off");
		const questDir = join(tmpRoot, "quests", id);
		const state = buildState({ autoloadFromCwd: false });
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: questDir }),
		);
		expect(resolution.source).toBe("none");
		expect(resolution.questId).toBeNull();
	});

	it("still honours persisted history when cwd autoload is off", async () => {
		const persisted = await createQuest("Persisted Off");
		const state = buildState({ autoloadFromCwd: false });
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: tmpRoot, persistedQuestId: persisted }),
		);
		expect(resolution.source).toBe("persisted");
		expect(resolution.questId).toBe(persisted);
	});

	// 11-07 22:50: a spawned pi was killed before it wrote any history, and
	// the pi resumed on its log at 23:15 loaded no quest, so its end never
	// let go of the quest's entry and cadence started it again (80ECO2).
	it("resumes onto the quest whose README lists the session, when its log never said", async () => {
		const drill = await createQuest("Drill");
		const other = await createQuest("Other");
		addSession(drill, "01a1b947", "active");
		addSession(other, "01a1b947", "detached", "2026-11-08T04:00:00.000Z");
		const state = buildState({ autoloadFromCwd: false });
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: tmpRoot, sessionId: "01a1b947" }),
		);
		expect(resolution.source).toBe("record");
		expect(resolution.questId).toBe(drill);
	});

	// 28 November: RTOIMQ's session, attached at 18:20 to a quest it
	// carried, resumed at 20:14 onto that quest, the newest listing, and
	// signed as its address until a reload.
	it("resumes onto the quest its record says it had, not one it was attached to since", async () => {
		const own = await createQuest("Own");
		const carried = await createQuest("Carried");
		const session = "01a1ecc1-3fca-76e8-8e98-0c4cca748fc7";
		addSession(own, session, "active");
		addSession(carried, session, "active", "2026-11-28T23:20:24.475Z");
		saveRecord(
			openRecord({
				sessionId: session,
				instanceId: "00dee25f-first-pi",
				cwd: tmpRoot,
				questId: own,
				now: new Date("2026-11-28T20:00:00.000Z"),
			}),
		);
		const state = buildState({ autoloadFromCwd: false });
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: tmpRoot, sessionId: session }),
		);
		expect(resolution.source, "it resumed from the records").toBe("record");
		expect(resolution.questId, "the quest it had loaded").toBe(own);
	});

	// A clean end stamps the record closed and leaves every README
	// listing as it was, so the record's quest still wins on resume.
	it("resumes onto the quest its record says it had after a clean end", async () => {
		const own = await createQuest("Own Ended");
		const carried = await createQuest("Carried Ended");
		const session = "01a1ecc1-3fca-76e8-8e98-0c4cca748fc8";
		addSession(own, session, "active");
		addSession(carried, session, "active", "2026-11-28T23:20:24.475Z");
		saveRecord(
			openRecord({
				sessionId: session,
				instanceId: "00dee25f-first-pi",
				cwd: tmpRoot,
				questId: own,
				now: new Date("2026-11-28T20:00:00.000Z"),
			}),
		);
		recordSessionEnd(session, "quit", new Date("2026-11-28T23:30:00.000Z"));
		const resolution = resolveStartup(
			buildState({ autoloadFromCwd: false }),
			fakePi(),
			ctxWith({ cwd: tmpRoot, sessionId: session }),
		);
		expect(resolution.questId, "the quest it had loaded").toBe(own);
	});

	it("never loads the record's quest once the session was detached from it", async () => {
		const left = await createQuest("Left");
		const kept = await createQuest("Kept");
		const session = "01a1ecc1-3fca-76e8-8e98-0c4cca748fc9";
		addSession(left, session, "detached", "2026-11-28T23:20:24.475Z");
		addSession(kept, session, "active");
		saveRecord(
			openRecord({
				sessionId: session,
				instanceId: "00dee25f-first-pi",
				cwd: tmpRoot,
				questId: left,
				now: new Date("2026-11-28T20:00:00.000Z"),
			}),
		);
		const resolution = resolveStartup(
			buildState({ autoloadFromCwd: false }),
			fakePi(),
			ctxWith({ cwd: tmpRoot, sessionId: session }),
		);
		expect(resolution.questId, "the one still listing it").toBe(kept);
	});

	it("takes the newest listing when no record says which it had", async () => {
		const older = await createQuest("Older");
		const newer = await createQuest("Newer");
		const session = "01a1ecc1-3fca-76e8-8e98-0c4cca748fca";
		addSession(older, session, "active", "2026-11-28T20:00:00.000Z");
		addSession(newer, session, "active", "2026-11-28T21:00:00.000Z");
		const resolution = resolveStartup(
			buildState({ autoloadFromCwd: false }),
			fakePi(),
			ctxWith({ cwd: tmpRoot, sessionId: session }),
		);
		expect(resolution.questId).toBe(newer);
	});

	it("waits for the log's quest rather than taking one whose README lists the session", async () => {
		const listed = await createQuest("Listed While Waiting");
		addSession(listed, "01a1b948", "active");
		const state = buildState({ autoloadFromCwd: false });
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({
				cwd: tmpRoot,
				sessionId: "01a1b948",
				persistedQuestId: "QEST-20260101-NOTYET",
			}),
		);
		expect(resolution.source).toBe("none");
		expect(state.pendingQuest?.questId).toBe("QEST-20260101-NOTYET");
	});

	// The state lives as long as the pi, and a new conversation in it
	// starts again through here.
	it("forgets what an earlier conversation waited for when another starts", async () => {
		const cwdQuest = await createQuest("Cwd After Waiting");
		const state = buildState();
		resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: tmpRoot, persistedQuestId: "QEST-20260101-NOTYET" }),
		);
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: join(tmpRoot, "quests", cwdQuest) }),
		);
		expect(state.pendingQuest).toBeUndefined();
		expect(resolution.source).toBe("cwd");
	});

	it("lets the log's own history win over the README's", async () => {
		const listed = await createQuest("Listed");
		const persisted = await createQuest("Persisted Over Listed");
		addSession(listed, "sess-1", "active");
		const state = buildState();
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: tmpRoot, persistedQuestId: persisted }),
		);
		expect(resolution.questId).toBe(persisted);
	});

	// Keep loadQuest referenced so the import contract is exercised.
	it("loadQuest resolves a known id", async () => {
		const id = await createQuest("Known");
		const state = buildState();
		expect(loadQuest(state, fakePi(), id)).toMatchObject({ ok: true });
	});

	it("resolves from a scaffolded tree the quest owns", async () => {
		const id = await createQuest("Scaffolded Tree");
		const treePath = join(tmpRoot, "work", "scaffolded");
		addTree(id, treePath, "scaffolded");
		const state = buildState();
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: treePath }),
		);
		expect(resolution.source).toBe("cwd");
		expect(resolution.questId).toBe(id);
	});

	// On 5 December a session detached itself twice from a quest whose
	// work had moved on, and each install reload attached it again.
	it("leaves down the quest a session detached itself from, start after start, though it stands in its folder", async () => {
		const id = await createQuest("Left Behind");
		const session = await leftBy(join(tmpRoot, "quests", id), id);

		const first = buildState();
		const once = resolveStartup(first, session.pi, session.ctx);
		session.said(first);
		const twice = resolveStartup(buildState(), session.pi, session.ctx);

		expect(once).toEqual({ source: "none", questId: null });
		expect(twice).toEqual({ source: "none", questId: null });
	});

	it("leaves it down in a tree the quest scaffolded, too", async () => {
		const id = await createQuest("Left Behind");
		const treePath = join(tmpRoot, "work", "scaffolded");
		addTree(id, treePath, "scaffolded");
		const session = await leftBy(treePath, id);

		const resolution = resolveStartup(buildState(), session.pi, session.ctx);

		expect(resolution).toEqual({ source: "none", questId: null });
	});

	it("still takes up another quest whose folder the session stands in", async () => {
		const left = await createQuest("Left Behind");
		const other = await createQuest("Stood In");
		const session = await leftBy(join(tmpRoot, "quests", other), left);

		const resolution = resolveStartup(buildState(), session.pi, session.ctx);

		expect(resolution).toEqual({ source: "cwd", questId: other });
	});

	it("takes the quest up again when the session is spawned for it", async () => {
		const id = await createQuest("Left Behind");
		const session = await leftBy(join(tmpRoot, "quests", id), id);
		process.env.QUEST_WORKFLOW_AUTOLOAD_ID = id;

		const resolution = resolveStartup(buildState(), session.pi, session.ctx);

		expect(resolution).toEqual({ source: "explicit", questId: id });
	});

	it("forgets the leaving once the session loads the quest again", async () => {
		const id = await createQuest("Left Behind");
		const session = await leftBy(join(tmpRoot, "quests", id), id);
		const state = buildState();
		resolveStartup(state, session.pi, session.ctx);
		await handle(state, session.pi, session.ctx, { action: "load", id });
		session.said(state);
		// Put down, and taken off the quest's list by another session's
		// tidy, neither of which is this session leaving the quest.
		await handle(state, session.pi, session.ctx, { action: "unload" });
		await handle(
			buildState(),
			fakePi(),
			ctxWith({ cwd: tmpRoot, sessionId: "sess-tidy" }),
			{ action: "session-detach", id, sessionId: "sess-1" },
		);
		session.said(state);

		const resolution = resolveStartup(buildState(), session.pi, session.ctx);

		expect(resolution).toEqual({ source: "cwd", questId: id });
	});

	it("never auto-loads from an adopted tree", async () => {
		const id = await createQuest("Adopted Tree");
		const treePath = join(tmpRoot, "work", "adopted");
		addTree(id, treePath, "adopted");
		const state = buildState();
		const resolution = resolveStartup(
			state,
			fakePi(),
			ctxWith({ cwd: treePath }),
		);
		expect(resolution.source).toBe("none");
		expect(resolution.questId).toBeNull();
	});
});

describe("a session the launcher starts to orchestrate", () => {
	const marked = (id: string) =>
		parseQuestFrontMatter(
			readFileSync(join(tmpRoot, "quests", id, "README.md"), "utf8"),
		)?.frontMatter.orchestrator === true;

	it("marks the quest it autoloads as orchestrating, once, and forgets the ask", async () => {
		const id = await createQuest("Never Orchestrated");
		process.env.QUEST_WORKFLOW_AUTOLOAD_ID = id;
		process.env.QUEST_WORKFLOW_ORCHESTRATE = "1";

		resolveStartup(buildState(), fakePi(), ctxWith({ cwd: tmpRoot }));

		expect(
			marked(id),
			`the autoloaded quest ${id} is marked as orchestrating`,
		).toBe(true);
		expect(process.env.QUEST_WORKFLOW_ORCHESTRATE).toBeUndefined();
	});

	it("marks nothing when the autoload fails, nor a quest it resolves another way", async () => {
		const persisted = await createQuest("Persisted");
		process.env.QUEST_WORKFLOW_AUTOLOAD_ID = "QEST-20260101-NOSUCH";
		process.env.QUEST_WORKFLOW_ORCHESTRATE = "1";

		const resolution = resolveStartup(
			buildState(),
			fakePi(),
			ctxWith({ cwd: tmpRoot, persistedQuestId: persisted }),
		);

		expect(resolution.questId).toBe(persisted);
		expect(
			marked(persisted),
			"a quest resolved another way is not marked",
		).toBe(false);
		expect(process.env.QUEST_WORKFLOW_ORCHESTRATE).toBeUndefined();
	});

	it("marks nothing without the ask", async () => {
		const id = await createQuest("Plain");
		process.env.QUEST_WORKFLOW_AUTOLOAD_ID = id;

		resolveStartup(buildState(), fakePi(), ctxWith({ cwd: tmpRoot }));

		expect(marked(id), "without the ask nothing is marked").toBe(false);
	});
});
