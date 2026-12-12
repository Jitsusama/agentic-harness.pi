/**
 * Which session records keep a quest's tree from being pruned at its
 * sealing and from a `tree-release`: those still attached within it,
 * and a detached one only where its session still runs on this
 * machine, is held parked there or can't be told of; and what the
 * refusal then says.
 */

import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	forgetRecord,
	saveRecord,
} from "../../../../extensions/quest-workflow/sessions/records.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { sessionsWithin } from "../../../../extensions/quest-workflow/verbs/tree-ended.ts";
import { parseQuestFrontMatter } from "../../../../lib/internal/quest/documents/frontmatter.ts";
import { currentProcessIdentity } from "../../../../lib/internal/quest/sessions/process-liveness.ts";
import {
	closeRecord,
	openRecord,
	type SessionRecord,
} from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { parkedPath } from "../../../../lib/internal/session/park.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { fakeCtx, refused, succeeded } from "../_helpers.ts";
import {
	fixture,
	questWithTrees,
	running,
	sessionState,
} from "../support/sealed-trees.ts";

/** Whether this runner hides the pid namespace its processes are counted in. */
const HIDES_ITS_PID_SPACE =
	process.platform === "linux" && !existsSync("/proc/self/ns/pid");

describe("the session records that keep a quest's tree from being pruned", () => {
	it("prunes a tree at the sealing where the only record within it is detached, and says its work ended", async () => {
		const { asked, path, act, seal, attach } = await questWithTrees();
		await attach("sess-gone");
		succeeded(await act({ action: "session-detach", sessionId: "sess-gone" }));

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({
			prunedTrees: [path],
			blockedTrees: [],
		});
		expect(asked.map((input) => [input.path, input.ended])).toEqual([
			[path, true],
		]);
	});

	it("leaves a tree standing at the sealing where another session is attached under it, and says the road that takes it", async () => {
		const { asked, path, seal, attach } = await questWithTrees();
		mkdirSync(join(path, "src"));
		await attach("sess-inside", join(path, "src"));

		const sealed = succeeded(await seal("conclude"));

		expect(asked).toEqual([]);
		expect(existsSync(path), "the tree stands").toBe(true);
		expect(sealed.details).toMatchObject({
			prunedTrees: [],
			blockedTrees: [
				{
					path,
					reason:
						"session attached within it: sess-inside. Once it has ended, run `tree-release` on the tree from a session outside it; `session-detach` with its id takes off the record of an attached one that is already gone",
				},
			],
		});
	});

	it("leaves a tree standing where the sealing session itself stands in it", async () => {
		const { state, asked, path } = await questWithTrees();
		const inside = fakeCtx(path, "sess-sealer");
		succeeded(
			await handle(state, fakePi(), inside, {
				action: "session-attach",
				cwd: path,
			}),
		);

		const sealed = succeeded(
			await handle(state, fakePi(), inside, {
				action: "conclude",
				id: state.questId ?? "",
			}),
		);

		expect(asked).toEqual([]);
		expect(existsSync(path), "the tree stands").toBe(true);
		expect(sealed.message).toContain(
			"session attached within it: sess-sealer. Once it has ended, run `tree-release`",
		);
	});

	it("gives that tree back, its work said to have ended, by the road its sealing named: the sealing session ended, and `tree-release` from a session outside", async () => {
		const { state, asked, path, act } = await questWithTrees();
		const inside = fakeCtx(path, "sess-sealer");
		succeeded(
			await handle(state, fakePi(), inside, {
				action: "session-attach",
				cwd: path,
			}),
		);
		succeeded(
			await handle(state, fakePi(), inside, {
				action: "conclude",
				id: state.questId ?? "",
			}),
		);
		// Detached and still running, as one that put the quest down.
		succeeded(
			await act({ action: "session-detach", sessionId: "sess-sealer" }),
		);
		running.add("sess-sealer");
		const held = refused(await act({ action: "tree-release", cwd: path }));
		// No record of it is left to take off, so the road names none.
		expect(held.guidance).toContain(
			"is kept by the session that left the quest and may still run within it: sess-sealer, since a pi here runs it. Once it has ended, run `tree-release` on the tree from a session outside it. Passing force:true",
		);

		// Ended.
		running.delete("sess-sealer");
		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(asked.map((input) => [input.path, input.ended])).toEqual([
			[path, true],
		]);
	});

	/**
	 * A quest with a tree in which the session sess-moved loaded it and
	 * then loaded another quest, so its record here reads detached by
	 * nobody's hand.
	 */
	async function questASessionMovedOffOf() {
		const made = await questWithTrees();
		const follow = sessionState();
		succeeded(
			await handle(follow, fakePi(), fakeCtx(fixture.root, "sess-follow"), {
				action: "create",
				title: "A Follow-Up",
			}),
		);
		const moved = sessionState();
		const within = fakeCtx(made.path, "sess-moved");
		for (const id of [made.state.questId, follow.questId]) {
			succeeded(
				await handle(moved, fakePi(), within, { action: "load", id: id ?? "" }),
			);
		}
		const readme = readFileSync(
			join(made.state.questDir ?? "", "README.md"),
			"utf8",
		);
		const record = parseQuestFrontMatter(readme)?.frontMatter.sessions.find(
			(session) => session.id === "sess-moved",
		);
		return { ...made, record };
	}

	it("leaves a tree standing where a session that loaded another quest, and so reads detached, still runs within it", async () => {
		const { asked, path, seal, record } = await questASessionMovedOffOf();
		expect(record, "its record on the first quest").toMatchObject({
			status: "detached",
			cwd: path,
		});
		running.add("sess-moved");

		const sealed = succeeded(await seal("conclude"));

		expect(asked).toEqual([]);
		expect(sealed.details).toMatchObject({
			prunedTrees: [],
			blockedTrees: [
				{
					path,
					reason:
						"session that left the quest and may still run within it: sess-moved, since a pi here runs it. Once it has ended, run `tree-release` on the tree from a session outside it",
				},
			],
		});
	});

	it("prunes that tree once no pi runs the session that loaded another quest", async () => {
		const { path, seal, record } = await questASessionMovedOffOf();
		expect(record?.status, "its record on the first quest").toBe("detached");

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({ prunedTrees: [path] });
	});

	it("prunes a tree beside which a session stands in a folder that only opens with its name", async () => {
		const { path, seal, attach } = await questWithTrees();
		mkdirSync(`${path}-beside`);
		await attach("sess-beside", `${path}-beside`);

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({ prunedTrees: [path] });
	});

	it("says, where a provider refuses a tree at the sealing, why it wasn't told the tree's work had ended", async () => {
		const { path, seal } = await questWithTrees(() => {
			throw new Error("It holds work.");
		});
		// Adopting asks for a git tree.
		execFileSync("git", ["init", "--quiet", path]);
		const other = sessionState();
		const elsewhere = fakeCtx(fixture.root, "sess-other");
		for (const params of [
			{ action: "create", title: "Another Quest on the Tree" },
			{ action: "tree-adopt", cwd: path, force: true },
		] as const) {
			succeeded(await handle(other, fakePi(), elsewhere, params));
		}

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({
			blockedTrees: [
				{
					path,
					reason: `It holds work. Its provider wasn't told that the tree's work has ended, so it kept nothing of it aside: another live quest, ${other.questId}, tracks the tree.`,
				},
			],
		});
	});

	it("releases a tree as it always was, its work not said to have ended, where another live quest tracks it too", async () => {
		const { asked, path, seal } = await questWithTrees();
		// Adopting asks for a git tree.
		execFileSync("git", ["init", "--quiet", path]);
		const other = sessionState();
		const elsewhere = fakeCtx(fixture.root, "sess-other");
		succeeded(
			await handle(other, fakePi(), elsewhere, {
				action: "create",
				title: "Another Quest on the Tree",
			}),
		);
		succeeded(
			await handle(other, fakePi(), elsewhere, {
				action: "tree-adopt",
				cwd: path,
				force: true,
			}),
		);

		succeeded(await seal("conclude"));

		expect(asked.map((input) => [input.path, input.ended, input.say])).toEqual([
			[path, undefined, undefined],
		]);
	});

	it("says of several sessions within a tree which are attached and which left the quest, each by its name and id, and why each that left still counts", async () => {
		const { state, path, act, attach } = await questWithTrees();
		for (const id of ["sess-inside", "sess-moved", "sess-parked"]) {
			await attach(id);
		}
		succeeded(
			await handle(state, fakePi(), fakeCtx(path, "sess-inside"), {
				action: "session-rename",
				name: "the builder",
			}),
		);
		for (const sessionId of ["sess-moved", "sess-parked"]) {
			succeeded(await act({ action: "session-detach", sessionId }));
			running.add(sessionId);
		}

		const held = refused(await act({ action: "tree-release", cwd: path }));

		expect(held.guidance).toContain(
			"is kept by the session attached within it: the builder (sess-inside); sessions that left the quest and may still run within it: sess-moved, since a pi here runs it; sess-parked, since a pi here runs it. Once each has ended, run `tree-release` on the tree from a session outside it; `session-detach` with its id takes off the record of an attached one that is already gone. Passing force:true",
		);
	});

	it("gives a tree back at `tree-release` once the session within it is detached, as its refusal says", async () => {
		const { asked, path, act, attach } = await questWithTrees();
		await attach("sess-inside");
		const held = refused(await act({ action: "tree-release", cwd: path }));
		expect(held.guidance).toContain(
			"is kept by the session attached within it: sess-inside. Once it has ended, run `tree-release` on the tree from a session outside it; `session-detach` with its id takes off the record of an attached one that is already gone. Passing force:true",
		);

		succeeded(
			await act({ action: "session-detach", sessionId: "sess-inside" }),
		);
		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(asked.map((input) => input.path)).toEqual([path]);
	});
});

describe("who stands within a quest's tree", () => {
	it("is each session whose folder is the tree or under it, read whole: the attached, and of the detached only one whose process still runs", async () => {
		const { state, path, act, attach } = await questWithTrees();
		await attach("sess-inside");
		await attach("sess-gone");
		await attach("sess-moved");
		for (const sessionId of ["sess-gone", "sess-moved"]) {
			succeeded(await act({ action: "session-detach", sessionId }));
		}
		running.add("sess-moved");

		const within = sessionsWithin(state, path, () => []);

		expect(within.attached.map((session) => session.id)).toEqual([
			"sess-inside",
			"sess-moved",
		]);
		expect(within.whole, "whether they were read whole").toBe(true);
	});

	it("is whoever a failed read still shows, by the same rule, said as not read whole, where the quest's record can't be read", async () => {
		const { state, path } = await questWithTrees();
		writeFileSync(join(state.questDir ?? "", "README.md"), "no record\n");
		const shown = [
			{ id: "sess-shown", cwd: path },
			{ id: "sess-gone", cwd: path, status: "detached" as const },
			{ id: "sess-elsewhere", cwd: fixture.root },
		];

		const within = sessionsWithin(state, path, () => shown);

		expect(within.attached.map((session) => session.id)).toEqual([
			"sess-shown",
		]);
		expect(within.whole, "whether they were read whole").toBe(false);
		expect(within.sealed, "whether the quest reads sealed").toBe(false);
	});
});

describe("whether a session that left a quest still stands in its tree, asked of the machine", () => {
	/** This process, as a session's record names the pi that runs it. */
	const here = () => {
		const identity = currentProcessIdentity();
		if (!identity) throw new Error("This process can't be named.");
		return identity;
	};

	/** A process of this machine, counted here, that is gone. */
	const gone = () => ({ ...here(), pid: 4_194_000, startTicks: 1 });

	/** The machine's record of the session sess-left, opened by the process `ran`. */
	const opened = (ran = here()) =>
		openRecord({
			sessionId: "sess-left",
			instanceId: "sess-left",
			cwd: fixture.root,
			process: ran,
			now: new Date(),
		});

	/**
	 * Why sess-left, detached from a quest within its tree, stands in
	 * that tree by the machine's own word, or nothing where it doesn't.
	 * The quest's record of it names a process that is gone, as of a
	 * session started again since, unless `questNamesThisProcess`; the
	 * machine keeps `record` of it, or none.
	 */
	async function standing(
		record?: SessionRecord,
		questNamesThisProcess = false,
	): Promise<string | undefined> {
		const { state, path, act, attach } = await questWithTrees();
		await attach("sess-left");
		succeeded(await act({ action: "session-detach", sessionId: "sess-left" }));
		if (!questNamesThisProcess) {
			const readme = join(state.questDir ?? "", "README.md");
			const named = readFileSync(readme, "utf8");
			const pid = `pid: ${process.pid}\n`;
			expect(named, "a record naming this process").toContain(pid);
			writeFileSync(readme, named.replaceAll(pid, "pid: 4194000\n"));
		}
		if (record) saveRecord(record);
		const asking = createQuestState({
			questsRoot: join(fixture.root, "quests"),
		});
		asking.questDir = state.questDir;
		asking.questId = state.questId;
		const within = sessionsWithin(asking, path, () => []);
		expect(within.whole, "whether the quest's sessions were read").toBe(true);
		expect(within.attached.map((session) => session.id)).toEqual(
			within.why.has("sess-left") ? ["sess-left"] : [],
		);
		return within.why.get("sess-left");
	}

	afterEach(() => {
		forgetRecord("sess-left");
		rmSync(parkedPath("sess-left"), { force: true });
	});

	it.each([
		[
			"the machine keeps no record of it, as of a pi that only prints",
			undefined,
		],
		[
			"its record says it was swapped for another session, which the same pi runs on",
			() => closeRecord(opened(), "swapped", new Date()),
		],
	])(
		"stands by the process the quest's record of it names, which runs, where %s",
		async (_, record) => {
			expect(await standing(record?.(), true)).toBe(
				"the process its record names still runs on this machine",
			);
		},
	);

	it("stands where it was started again since it left: the quest's record names a process that is gone, and its record on the machine one that runs", async () => {
		expect(await standing(opened())).toBe(
			"a pi here runs this session and writes its log by name",
		);
	});

	it("stands where its record names a process this machine can't be asked after, since that can't be told", async () => {
		expect(await standing(opened({ ...here(), hostId: "kestrel" }))).toMatch(
			/^its record here names a process on kestrel and this machine is /,
		);
	});

	it("stands where it is held parked, since its holder starts it again in the tree", async () => {
		mkdirSync(dirname(parkedPath("sess-left")), { recursive: true });
		writeFileSync(parkedPath("sess-left"), "");

		expect(await standing()).toBe(
			"this session is held parked here, and its holder starts it again by its log's path",
		);
	});

	it.each([
		["the machine keeps no record of it", () => undefined],
		[
			"its own pi wrote that it ended, of a process this machine can't be asked after",
			() =>
				closeRecord(
					opened({ ...here(), hostId: "kestrel" }),
					"quit",
					new Date(),
				),
		],
	])(
		"stands nowhere where the process the quest's record names is gone and %s",
		async (_, record) => {
			expect(await standing(record())).toBeUndefined();
		},
	);

	// What this machine says of a pid is believed gone only from the
	// namespace it was counted in, which such a runner doesn't show.
	it.skipIf(HIDES_ITS_PID_SPACE)(
		"stands nowhere where its record on the machine is open and names a process of this machine, counted here, that is gone",
		async () => {
			expect(await standing(opened(gone()))).toBeUndefined();
		},
	);

	it("stands, asked after nowhere, where its id is no file's name", () => {
		const state = createQuestState({
			questsRoot: join(fixture.root, "quests"),
		});
		const shown = [
			{ id: "../../elsewhere", cwd: fixture.root, status: "detached" as const },
		];

		const within = sessionsWithin(state, fixture.root, () => shown);

		expect([...within.why]).toEqual([
			[
				"../../elsewhere",
				"its id names no record this machine could ask after",
			],
		]);
	});
});
