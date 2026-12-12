/**
 * What a quest tells the provider of a tree it cut once the tree's
 * work has ended, as the quest is concluded or retired and at a
 * sealed quest's `tree-release`: that it has, and a way to say what
 * the release did beyond removing the tree, which the Journey keeps
 * as it is said and the answer repeats. And which session records keep
 * a tree from being pruned at all: those still attached within it,
 * and none that is detached.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import {
	atItsEnd,
	sessionsWithin,
} from "../../../../extensions/quest-workflow/verbs/tree-ended.ts";
import {
	clearTreeProviders,
	type ReleaseTreeInput,
	registerTreeProvider,
	type TreeProvider,
} from "../../../../lib/core/tree/index.ts";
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
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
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
		["longer than the record keeps", "x".repeat(900), "x".repeat(400)],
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
	])("hears no line %s, and prunes the tree all the same", async (_, line) => {
		const { path, seal } = await questWithTrees((input) =>
			(input.say as ((line: unknown) => void) | undefined)?.(line),
		);

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({
			prunesSaid: [],
			prunedTrees: [path],
		});
	});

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

	it("leaves a tree standing at the sealing where another session is attached within it, and says a road that works", async () => {
		const { asked, path, seal, attach } = await questWithTrees();
		await attach("sess-inside");

		const sealed = succeeded(await seal("conclude"));

		expect(asked).toEqual([]);
		expect(existsSync(path), "the tree stands").toBe(true);
		expect(sealed.details).toMatchObject({
			prunedTrees: [],
			blockedTrees: [
				{
					path,
					reason:
						"attached session: sess-inside. Detach it with `session-detach`, or seal the quest from a session outside the tree",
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
			"attached session: sess-sealer. Detach it with `session-detach`, or seal the quest from a session outside the tree",
		);
	});

	it("gives a tree back at `tree-release` once the session within it is detached, as its refusal says", async () => {
		const { asked, path, act, attach } = await questWithTrees();
		await attach("sess-inside");
		const held = refused(await act({ action: "tree-release", cwd: path }));
		expect(held.guidance).toContain("session-detach");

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

	it("is not said to have ended beside force, though its quest is sealed", async () => {
		const { asked, path, act } = await sealedWithATreeLeft();

		succeeded(await act({ action: "tree-release", cwd: path, force: true }));

		expect(asked.map((input) => [input.ended, input.say, input.force])).toEqual(
			[[undefined, undefined, true]],
		);
	});
});

describe("what a release is told of a tree whose work has ended", () => {
	/** Nobody attached within, read whole. */
	const NOBODY = { attached: [], whole: true };

	it.each([
		["the quest adopted", { origin: "adopted" as const }, NOBODY],
		["no record marks as scaffolded", { origin: undefined }, NOBODY],
		["another provider cut", { providerId: "another" }, NOBODY],
		[
			"a session is attached within",
			{},
			{ attached: [{ id: "sess-inside", cwd: "/trees/a/src" }], whole: true },
		],
		[
			"nobody could be read to be within or not",
			{},
			{ attached: [], whole: false },
		],
	])("says nothing of a tree %s", async (_, over, within) => {
		const { state, provider } = await questWithTrees();
		const tree = {
			path: "/trees/a",
			providerId: "recording",
			origin: "scaffolded" as const,
			...over,
		};

		const { told } = atItsEnd(state, tree, provider, within, []);

		expect(told).toEqual({});
	});

	it("says a tree its quest cut has ended, to the provider that cut it, where nobody is attached within", async () => {
		const { state, provider } = await questWithTrees();
		const tree = {
			path: "/trees/a",
			providerId: "recording",
			origin: "scaffolded" as const,
		};

		const { told } = atItsEnd(state, tree, provider, NOBODY, []);

		expect(told.ended).toBe(true);
	});
});

describe("who is attached within a quest's tree", () => {
	it("is each session whose folder is the tree or under it, read whole, but for the detached", async () => {
		const { state, path, act, attach } = await questWithTrees();
		await attach("sess-inside");
		await attach("sess-gone");
		succeeded(await act({ action: "session-detach", sessionId: "sess-gone" }));

		const within = sessionsWithin(state, path, () => []);

		expect(within.attached.map((session) => session.id)).toEqual([
			"sess-inside",
		]);
		expect(within.whole, "whether they were read whole").toBe(true);
	});

	it("is whoever a failed read still shows, said as not read whole, where the quest's record can't be read", async () => {
		const { state, path } = await questWithTrees();
		writeFileSync(join(state.questDir ?? "", "README.md"), "no record\n");
		const shown = [
			{ id: "sess-shown", cwd: path },
			{ id: "sess-elsewhere", cwd: tmpRoot },
		];

		const within = sessionsWithin(state, path, () => shown);

		expect(within.attached.map((session) => session.id)).toEqual([
			"sess-shown",
		]);
		expect(within.whole, "whether they were read whole").toBe(false);
	});
});
