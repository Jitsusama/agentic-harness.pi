/**
 * What a quest tells the provider of a tree it cut once the tree's
 * work has ended, as the quest is concluded or retired and at a
 * sealed quest's `tree-release`: that it has, and a way to say what
 * the release did beyond removing the tree, which the Journey keeps
 * as it is said and the answer repeats. And which session records keep
 * a tree from being pruned at all: those still attached within it,
 * and a detached one only where its process still runs.
 */

import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	forgetRecord,
	saveRecord,
} from "../../../../extensions/quest-workflow/sessions/records.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import {
	atItsEnd,
	sessionsWithin,
	type Within,
} from "../../../../extensions/quest-workflow/verbs/tree-ended.ts";
import {
	clearTreeProviders,
	type ReleaseTreeInput,
	registerTreeProvider,
	type TreeProvider,
} from "../../../../lib/core/tree/index.ts";
import { parseQuestFrontMatter } from "../../../../lib/internal/quest/documents/frontmatter.ts";
import { currentProcessIdentity } from "../../../../lib/internal/quest/sessions/process-liveness.ts";
import { seatSessionsPath } from "../../../../lib/internal/quest/sessions/seat-sessions.ts";
import {
	closeRecord,
	openRecord,
	type SessionRecord,
} from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { parkedPath } from "../../../../lib/internal/session/park.ts";
import { clearUrlFetchers } from "../../../../lib/quest/index.ts";
import {
	clearRefTypes,
	registerBuiltinRefTypes,
} from "../../../../lib/refs/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import {
	createEnvGuard,
	fakeCtx,
	journeyOf,
	refused,
	succeeded,
} from "../_helpers.ts";

let tmpRoot: string;
const envGuard = createEnvGuard();

/** Whether this runner hides the pid namespace its processes are counted in. */
const HIDES_ITS_PID_SPACE =
	process.platform === "linux" && !existsSync("/proc/self/ns/pid");

/**
 * The sessions whose processes still run, by id: none unless a case
 * says so, in place of asking the machine, where every session of
 * these cases is this one process.
 */
const running = new Set<string>();

/** A session's own state over the cases' quests. */
const sessionState = () =>
	createQuestState({
		questsRoot: join(tmpRoot, "quests"),
		sessionRuns: (session) =>
			running.has(session.id) ? "a pi here runs it" : undefined,
	});

beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "seal-says-ended-"));
	clearRefTypes();
	registerBuiltinRefTypes();
	clearUrlFetchers();
	clearTreeProviders();
});

afterEach(() => {
	rmSync(tmpRoot, { recursive: true, force: true });
	clearRefTypes();
	clearUrlFetchers();
	clearTreeProviders();
	running.clear();
	vi.unstubAllEnvs();
	envGuard.leave();
});

/** What a provider does as it is asked to release a tree. */
type Releasing = (input: ReleaseTreeInput) => void;

/** A provider under `id` that only notes what it was asked to release. */
function noting(id: string, priority: number): ReleaseTreeInput[] {
	const asked: ReleaseTreeInput[] = [];
	registerTreeProvider({
		id,
		priority,
		appliesTo: () => true,
		create: async () => ({ path: "", providerId: id }),
		release: async (input) => {
			asked.push(input);
		},
	});
	return asked;
}

/**
 * A quest holding a tree it cut for each of `names`, by a provider
 * that makes a folder for each, notes each release it is asked for
 * and then does `releasing`, removing the folder unless that throws.
 * The session that made the quest stands outside every tree.
 */
async function questWithTrees(
	releasing: Releasing = () => undefined,
	names: readonly string[] = ["its-tree"],
) {
	const state = sessionState();
	const asked: ReleaseTreeInput[] = [];
	const provider: TreeProvider = {
		id: "recording",
		priority: 10,
		appliesTo: () => true,
		create: async (input) => {
			const path = join(tmpRoot, input.name);
			mkdirSync(path);
			return { path, providerId: "recording" };
		},
		release: async (input) => {
			asked.push(input);
			releasing(input);
			rmSync(input.path, { recursive: true });
		},
	};
	registerTreeProvider(provider);
	const ctx = fakeCtx(tmpRoot);
	const act = (params: Parameters<typeof handle>[3], signal?: AbortSignal) =>
		handle(state, fakePi(), ctx, params, signal);
	succeeded(await act({ action: "create", title: "Sealed With a Tree" }));
	for (const name of names) {
		succeeded(await act({ action: "tree-add", name, cwd: tmpRoot }));
	}
	const [path = ""] = names.map((name) => join(tmpRoot, name));
	const seal = (action: "conclude" | "retire", signal?: AbortSignal) =>
		act(
			{ action, id: state.questId ?? "", reason: "its work is over" },
			signal,
		);
	/** Another session, attached to the quest from inside the tree at `within`. */
	const attach = async (id: string, within = path) =>
		succeeded(
			await handle(state, fakePi(), fakeCtx(within, id), {
				action: "session-attach",
				cwd: within,
			}),
		);
	const journey = () => journeyOf(state.questDir ?? "");
	return { state, asked, path, provider, act, seal, attach, journey };
}

/** What a provider says it did with a tree's work. */
const KEPT = "put what the tree held by hand aside in /state/aside/its-tree";

/** How often `text` holds `part`. */
const times = (text: string, part: string): number =>
	text.split(part).length - 1;

describe("a quest's tree as the quest is sealed", () => {
	it.each(["conclude", "retire"] as const)(
		"is said to have ended, on %s, with a way to say what its release did",
		async (action) => {
			const { asked, path, seal } = await questWithTrees();

			succeeded(await seal(action));

			expect(
				asked.map((input) => [input.path, input.ended, input.force]),
			).toEqual([[path, true, undefined]]);
			expect(typeof asked[0]?.say, "what it may say a line by").toBe(
				"function",
			);
		},
	);

	it("has what its provider said in the answer and its details, and once in the Journey, each naming the tree", async () => {
		const { path, seal, journey } = await questWithTrees((input) =>
			input.say?.(KEPT),
		);
		const sentence = `Pruning the tree at ${path}: ${KEPT}.`;

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.message).toContain(sentence);
		expect(sealed.details).toMatchObject({
			prunesSaid: [{ path, line: KEPT }],
		});
		expect(times(journey(), sentence), "times the Journey says it").toBe(1);
	});

	it("says nothing of a tree's pruning where no provider said anything", async () => {
		const { seal, journey } = await questWithTrees();

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.message).not.toContain("Pruning the tree");
		expect(sealed.details).toMatchObject({ prunesSaid: [] });
		expect(journey()).not.toContain("Pruning the tree");
	});

	it("keeps each tree's line apart, in the order its trees went", async () => {
		const { seal } = await questWithTrees(
			(input) => input.say?.(`kept the work of ${input.path}`),
			["first", "second"],
		);
		const [first, second] = ["first", "second"].map((name) =>
			join(tmpRoot, name),
		);

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.message).toContain(
			`Pruning the tree at ${first}: kept the work of ${first}. Pruning the tree at ${second}: kept the work of ${second}.`,
		);
	});

	it("has what its provider said before its release failed, beside why the tree stands, and once in the Journey", async () => {
		const { path, seal, journey } = await questWithTrees((input) => {
			input.say?.(KEPT);
			throw new Error("the tree is there still");
		});
		const sentence = `Pruning the tree at ${path}: ${KEPT}.`;

		const sealed = succeeded(await seal("retire"));

		expect(sealed.message).toContain(sentence);
		expect(sealed.details).toMatchObject({
			prunesSaid: [{ path, line: KEPT }],
			blockedTrees: [{ path, reason: "the tree is there still" }],
		});
		expect(times(journey(), sentence), "times the Journey says it").toBe(1);
	});

	it("has what a provider said where the sealing was stopped as it pruned, and asks nothing of the trees after the stop", async () => {
		const stop = new AbortController();
		const { asked, seal, journey } = await questWithTrees(
			(input) => {
				input.say?.(KEPT);
				stop.abort();
			},
			["first", "second"],
		);
		const sentence = `Pruning the tree at ${join(tmpRoot, "first")}: ${KEPT}.`;

		const stopped = refused(await seal("conclude", stop.signal));

		expect(stopped.guidance).toContain("Stopped while pruning trees");
		expect(stopped.guidance).toContain(sentence);
		expect(asked.map((input) => input.path)).toEqual([join(tmpRoot, "first")]);
		expect(existsSync(join(tmpRoot, "second")), "the second tree stands").toBe(
			true,
		);
		expect(times(journey(), sentence), "times the Journey says it").toBe(1);
	});

	it("has what a provider said in the refusal where the quest's record can't be sealed once its trees went", async () => {
		const { state, path, seal } = await questWithTrees((input) => {
			input.say?.(KEPT);
			// The record breaks under the sealing, once the line is kept.
			writeFileSync(join(state.questDir ?? "", "README.md"), "no record\n");
		});

		const unsealed = refused(await seal("conclude"));

		expect(unsealed.guidance).toContain(
			`Pruning the tree at ${path}: ${KEPT}.`,
		);
	});

	it.each([
		[
			"with line breaks and a closing full stop",
			"kept it\nin a folder.",
			"kept it in a folder",
		],
		[
			"longer than the record keeps, marked as cut",
			"x".repeat(900),
			`${"x".repeat(400)}... (cut)`,
		],
	])("keeps a line %s as one bounded line", async (_, line, kept) => {
		const { path, seal } = await questWithTrees((input) => input.say?.(line));

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({
			prunesSaid: [{ path, line: kept }],
		});
	});

	it.each([
		["that is no text", 7],
		["that says nothing", " \n "],
	])(
		"fails the saying of a line %s, which would be kept nowhere",
		async (_, line) => {
			const { path, seal } = await questWithTrees((input) =>
				(input.say as ((line: unknown) => void) | undefined)?.(line),
			);

			const sealed = succeeded(await seal("conclude"));

			expect(sealed.details).toMatchObject({
				prunesSaid: [],
				blockedTrees: [
					{
						path,
						reason: `What was said of the tree at ${path} is no text, or says nothing, so nothing of it is kept.`,
					},
				],
			});
		},
	);

	it("releases a tree as it always was, its work not said to have ended, where the quest's sessions can't be read by then", async () => {
		const { state, asked, seal } = await questWithTrees(() => {
			// The record breaks as the first tree goes.
			writeFileSync(join(state.questDir ?? "", "README.md"), "no record\n");
		}, ["first", "second"]);

		refused(await seal("conclude"));

		expect(asked.map((input) => [input.path, input.ended, input.say])).toEqual([
			[join(tmpRoot, "first"), true, expect.any(Function)],
			[join(tmpRoot, "second"), undefined, undefined],
		]);
	});

	it("hears a line the Journey already took of the release no second time, whatever was said between", async () => {
		const { seal, journey } = await questWithTrees((input) => {
			for (const line of [KEPT, KEPT, "another line", KEPT]) input.say?.(line);
		});

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({
			prunesSaid: [{ line: KEPT }, { line: "another line" }],
		});
		expect(times(journey(), KEPT), "times the Journey says it").toBe(1);
	});

	it("fails the saying of a ninth line of one tree's release, which would be kept nowhere", async () => {
		const { path, seal } = await questWithTrees((input) => {
			for (let nth = 1; nth <= 9; nth += 1) input.say?.(`line ${nth}`);
		});

		const sealed = succeeded(await seal("conclude"));

		expect(existsSync(path), "the tree stands").toBe(true);
		expect(sealed.details).toMatchObject({
			blockedTrees: [
				{
					path,
					reason: `Only 8 lines are kept of one tree's release, so what more was said of the tree at ${path} is kept nowhere.`,
				},
			],
		});
		expect(
			(sealed.details as { prunesSaid: unknown[] }).prunesSaid,
		).toHaveLength(8);
	});

	it("writes a line said again once the Journey that refused it can take it, and has it in the answer once", async () => {
		const failures: unknown[] = [];
		const { state, seal, journey } = await questWithTrees((input) => {
			const readme = join(state.questDir ?? "", "README.md");
			// No README for a moment, so no Journey takes a line.
			renameSync(readme, `${readme}.aside`);
			try {
				input.say?.(KEPT);
			} catch (error) {
				failures.push(error);
			}
			renameSync(`${readme}.aside`, readme);
			input.say?.(KEPT);
		});

		const sealed = succeeded(await seal("conclude"));

		expect(failures).toHaveLength(1);
		expect(times(journey(), KEPT), "times the Journey says it").toBe(1);
		expect(
			(sealed.details as { prunesSaid: unknown[] }).prunesSaid,
		).toHaveLength(1);
	});

	it("fails the saying again where the Journey still can't take a line said again", async () => {
		const failures: unknown[] = [];
		const { state, seal } = await questWithTrees((input) => {
			rmSync(join(state.questDir ?? "", "README.md"));
			for (const _ of [1, 2]) {
				try {
					input.say?.(KEPT);
				} catch (error) {
					failures.push(error);
				}
			}
		});

		refused(await seal("conclude"));

		expect(failures).toHaveLength(2);
	});

	it("fails the saying, the line still in the answer, where the Journey can't take it", async () => {
		let failure: unknown;
		const { state, path, seal } = await questWithTrees((input) => {
			// No README, so no Journey takes a line.
			rmSync(join(state.questDir ?? "", "README.md"));
			try {
				input.say?.(KEPT);
			} catch (error) {
				failure = error;
				throw error;
			}
		});

		const unsealed = refused(await seal("conclude"));

		expect(String(failure)).toContain(
			`didn't take what was said of the tree at ${path}`,
		);
		expect(existsSync(path), "the tree stands").toBe(true);
		expect(unsealed.guidance).toContain(
			`Pruning the tree at ${path}: ${KEPT}.`,
		);
	});

	it("hears no line said once the tree's release has settled", async () => {
		let late: ReleaseTreeInput["say"];
		const { seal, journey } = await questWithTrees(
			(input) => {
				late ??= input.say;
				late?.(`said of ${input.path}`);
			},
			["first", "second"],
		);

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({
			prunesSaid: [
				{
					path: join(tmpRoot, "first"),
					line: `said of ${join(tmpRoot, "first")}`,
				},
			],
		});
		expect(journey()).not.toContain(`said of ${join(tmpRoot, "second")}`);
	});

	it("asks the provider the tree's record names, whichever applies first by now", async () => {
		const { asked, path, seal } = await questWithTrees();
		const sooner = noting("sooner", 1);

		succeeded(await seal("conclude"));

		expect(sooner).toEqual([]);
		expect(asked.map((input) => [input.path, input.ended])).toEqual([
			[path, true],
		]);
	});
});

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
			await handle(follow, fakePi(), fakeCtx(tmpRoot, "sess-follow"), {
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
		const elsewhere = fakeCtx(tmpRoot, "sess-other");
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
		const elsewhere = fakeCtx(tmpRoot, "sess-other");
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

describe("a quest's tree given back with `tree-release`", () => {
	it("is not said to have ended, nor given a way to say anything, while the quest is live", async () => {
		const { asked, path, act } = await questWithTrees();

		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(asked.map((input) => [input.path, input.ended, input.say])).toEqual([
			[path, undefined, undefined],
		]);
	});

	/** A sealed quest whose one tree its sealing left standing, for a session attached within it since detached. */
	async function sealedWithATreeLeft(releasing?: Releasing) {
		const made = await questWithTrees(releasing);
		await made.attach("sess-inside");
		succeeded(await made.seal("conclude"));
		succeeded(
			await made.act({ action: "session-detach", sessionId: "sess-inside" }),
		);
		return made;
	}

	it("is said to have ended once its quest is sealed, and what its provider said is in the answer and the Journey", async () => {
		const { asked, path, act, journey } = await sealedWithATreeLeft((input) =>
			input.say?.(KEPT),
		);
		const sentence = `Pruning the tree at ${path}: ${KEPT}.`;

		const released = succeeded(
			await act({ action: "tree-release", cwd: path }),
		);

		expect(
			asked.map((input) => [input.path, input.ended, input.force]),
		).toEqual([[path, true, false]]);
		expect(released.message).toContain(sentence);
		expect(times(journey(), sentence), "times the Journey says it").toBe(1);
	});

	it("has what its provider said in the refusal where the release of a sealed quest's tree fails", async () => {
		const { path, act } = await sealedWithATreeLeft((input) => {
			input.say?.(KEPT);
			throw new Error("the tree is there still");
		});

		const held = refused(await act({ action: "tree-release", cwd: path }));

		expect(held.guidance).toContain("the tree is there still");
		expect(held.guidance).toContain(`Pruning the tree at ${path}: ${KEPT}.`);
	});

	it("says, where a sealed quest's tree is refused by its provider, why that provider wasn't told the tree's work had ended", async () => {
		const { path, act } = await sealedWithATreeLeft(() => {
			throw new Error("It holds work.");
		});
		// Adopting asks for a git tree.
		execFileSync("git", ["init", "--quiet", path]);
		const other = sessionState();
		const elsewhere = fakeCtx(tmpRoot, "sess-other");
		for (const params of [
			{ action: "create", title: "Another Quest on the Tree" },
			{ action: "tree-adopt", cwd: path, force: true },
		] as const) {
			succeeded(await handle(other, fakePi(), elsewhere, params));
		}

		const blocked = refused(await act({ action: "tree-release", cwd: path }));

		expect(blocked.guidance).toContain(
			`Tree release blocked: It holds work. Resolve the conflict and retry, or pass force:true after confirming with the person. Its provider wasn't told that the tree's work has ended, so it kept nothing of it aside: another live quest, ${other.questId}, tracks the tree.`,
		);
	});

	it("says no such thing where a sealed quest's tree is refused by a provider that was told", async () => {
		const { path, act } = await sealedWithATreeLeft(() => {
			throw new Error("It holds work.");
		});

		const blocked = refused(await act({ action: "tree-release", cwd: path }));

		expect(blocked.guidance).not.toContain("wasn't told");
	});

	it("is not said to have ended where another session has reopened its quest since this one last looked", async () => {
		const { state, asked, path, act } = await sealedWithATreeLeft();
		const readme = join(state.questDir ?? "", "README.md");
		const sealed = readFileSync(readme, "utf8");
		expect(sealed).toContain("status: concluded");
		writeFileSync(
			readme,
			sealed.replace("status: concluded", "status: active"),
		);

		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(asked.map((input) => [input.ended, input.say])).toEqual([
			[undefined, undefined],
		]);
	});

	it("is said to have ended where another session sealed its quest since this one last looked", async () => {
		const { state, asked, path, act } = await questWithTrees();
		const readme = join(state.questDir ?? "", "README.md");
		const live = readFileSync(readme, "utf8");
		expect(live).toContain("status: active");
		writeFileSync(readme, live.replace("status: active", "status: concluded"));

		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(asked.map((input) => input.ended)).toEqual([true]);
	});

	it("has what its provider said in the answer where the tree's folder had gone and only its record is dropped", async () => {
		const { path, act } = await sealedWithATreeLeft((input) => {
			input.say?.(KEPT);
			throw new Error("nothing there to remove");
		});
		rmSync(path, { recursive: true });

		const dropped = succeeded(await act({ action: "tree-release", cwd: path }));

		expect(dropped.message).toContain("only its record was dropped");
		expect(dropped.message).toContain(`Pruning the tree at ${path}: ${KEPT}.`);
	});

	it("is not said to have ended beside force, though its quest is sealed", async () => {
		const { asked, path, act } = await sealedWithATreeLeft();

		succeeded(await act({ action: "tree-release", cwd: path, force: true }));

		expect(asked.map((input) => [input.ended, input.say, input.force])).toEqual(
			[[undefined, undefined, true]],
		);
	});
});

describe("what a release is told of a tree whose work has ended", () => {
	/** Nobody standing within, read whole, of a quest being sealed. */
	const NOBODY: Within = {
		attached: [],
		why: new Map(),
		whole: true,
		sealed: false,
	};

	it.each([
		[
			"the quest adopted",
			{ origin: "adopted" as const },
			NOBODY,
			"the quest didn't cut the tree",
		],
		[
			"no record marks as scaffolded",
			{ origin: undefined },
			NOBODY,
			"the quest didn't cut the tree",
		],
		[
			"another provider cut",
			{ providerId: "another" },
			NOBODY,
			"the tree's record doesn't name the provider asked, recording",
		],
		[
			"a session is attached within",
			{},
			{ ...NOBODY, attached: [{ id: "sess-inside", cwd: "/trees/a/src" }] },
			"a session stands within it",
		],
		[
			"nobody could be read to be within or not",
			{},
			{ ...NOBODY, whole: false },
			"the quest's sessions couldn't be read whole",
		],
	])("says nothing of a tree %s, and why", async (_, over, within, why) => {
		const { state, provider } = await questWithTrees();
		const tree = {
			path: "/trees/a",
			providerId: "recording",
			origin: "scaffolded" as const,
			...over,
		};

		const { told, withheld } = atItsEnd(state, tree, provider, within, []);

		expect(told).toEqual({});
		expect(withheld).toBe(why);
	});

	it("says a tree its quest cut has ended, to the provider that cut it, where nobody is attached within", async () => {
		const { state, provider } = await questWithTrees();
		const tree = {
			path: "/trees/a",
			providerId: "recording",
			origin: "scaffolded" as const,
		};

		const { told, withheld } = atItsEnd(state, tree, provider, NOBODY, []);

		expect(told.ended).toBe(true);
		expect(withheld).toBeUndefined();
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
			{ id: "sess-elsewhere", cwd: tmpRoot },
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
			cwd: tmpRoot,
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
		const asking = createQuestState({ questsRoot: join(tmpRoot, "quests") });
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
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const shown = [
			{ id: "../../elsewhere", cwd: tmpRoot, status: "detached" as const },
		];

		const within = sessionsWithin(state, tmpRoot, () => shown);

		expect([...within.why]).toEqual([
			[
				"../../elsewhere",
				"its id names no record this machine could ask after",
			],
		]);
	});
});

describe("a quest's tree on a room, where its sessions lie in a file beside its README", () => {
	beforeEach(() => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/mycelium/worker.sock");
	});

	it("is pruned, its work said to have ended, where the only session the room holds within it is detached", async () => {
		const { asked, path, act, seal, attach } = await questWithTrees();
		await attach("sess-gone");
		succeeded(await act({ action: "session-detach", sessionId: "sess-gone" }));

		succeeded(await seal("conclude"));

		expect(asked.map((input) => [input.path, input.ended])).toEqual([
			[path, true],
		]);
	});

	it("stands where a session the room holds is attached within it", async () => {
		const { asked, seal, attach } = await questWithTrees();
		await attach("sess-inside");

		succeeded(await seal("conclude"));

		expect(asked).toEqual([]);
	});

	it("is pruned, its work said to have ended, where the room keeps no file of the quest's sessions at all", async () => {
		const { state, asked, path, seal } = await questWithTrees();
		rmSync(seatSessionsPath(state.questDir ?? ""), { force: true });

		succeeded(await seal("conclude"));

		expect(asked.map((input) => [input.path, input.ended])).toEqual([
			[path, true],
		]);
	});

	it("is released as it always was, its work not said to have ended, where the room's file lies there and holds no record of its sessions", async () => {
		const { state, asked, path, seal } = await questWithTrees();
		writeFileSync(seatSessionsPath(state.questDir ?? ""), "cut sho");

		succeeded(await seal("conclude"));

		expect(asked.map((input) => [input.path, input.ended, input.say])).toEqual([
			[path, undefined, undefined],
		]);
	});
});
