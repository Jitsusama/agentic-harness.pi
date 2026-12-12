/**
 * What a quest tells the provider of each tree it cut as it is
 * concluded or retired: that the tree's work has ended, and a way to
 * say what the release did beyond removing the tree, which goes to the
 * answer and to the quest's Journey. A tree a live session gives back
 * itself is told neither.
 */

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import {
	clearTreeProviders,
	type ReleaseTreeInput,
	registerTreeProvider,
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

/**
 * A quest holding one tree it cut, by a provider that makes a folder
 * for it, notes each release it is asked for and then does
 * `releasing`, removing the folder unless that throws.
 */
async function questWithATree(releasing: Releasing = () => undefined) {
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	const asked: ReleaseTreeInput[] = [];
	const path = join(tmpRoot, "tree");
	registerTreeProvider({
		id: "recording",
		priority: 1,
		appliesTo: () => true,
		create: async () => {
			mkdirSync(path);
			return { path, providerId: "recording" };
		},
		release: async (input) => {
			asked.push(input);
			releasing(input);
			rmSync(input.path, { recursive: true });
		},
	});
	const ctx = fakeCtx(tmpRoot);
	const act = (params: Parameters<typeof handle>[3], signal?: AbortSignal) =>
		handle(state, fakePi(), ctx, params, signal);
	succeeded(await act({ action: "create", title: "Sealed With a Tree" }));
	succeeded(await act({ action: "tree-add", name: "its-tree", cwd: tmpRoot }));
	const seal = (action: "conclude" | "retire", signal?: AbortSignal) =>
		act(
			{ action, id: state.questId ?? "", reason: "its work is over" },
			signal,
		);
	return { state, asked, path, act, seal };
}

/** What a provider says it did with a tree's work. */
const KEPT = "put what the tree held by hand aside in a folder of its own";

describe("a quest's tree as the quest is sealed", () => {
	it.each(["conclude", "retire"] as const)(
		"is said to have ended, on %s, with a way to say what its release did",
		async (action) => {
			const { asked, path, seal } = await questWithATree();

			succeeded(await seal(action));

			expect(
				asked.map((input) => [input.path, input.ended, input.force]),
			).toEqual([[path, true, undefined]]);
			expect(typeof asked[0]?.say, "what it may say a line by").toBe(
				"function",
			);
		},
	);

	it("has what its provider said in the answer, its details and the quest's Journey", async () => {
		const { state, seal } = await questWithATree((input) => input.say?.(KEPT));

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.message).toContain(`Pruning its trees: ${KEPT}.`);
		expect(sealed.details).toMatchObject({ prunesSaid: [KEPT] });
		expect(journeyOf(state.questDir ?? "")).toContain(
			`Pruning its trees: ${KEPT}.`,
		);
	});

	it("says nothing of its trees' pruning where no provider said anything", async () => {
		const { state, seal } = await questWithATree();

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.message).not.toContain("Pruning its trees");
		expect(sealed.details).toMatchObject({ prunesSaid: [] });
		expect(journeyOf(state.questDir ?? "")).not.toContain("Pruning its trees");
	});

	it("has what its provider said before its release failed, beside why the tree stands", async () => {
		const { seal } = await questWithATree((input) => {
			input.say?.(KEPT);
			throw new Error("the tree is there still");
		});

		const sealed = succeeded(await seal("retire"));

		expect(sealed.message).toContain(`Pruning its trees: ${KEPT}.`);
		expect(sealed.message).toContain("the tree is there still");
	});

	it("has what its provider said where the sealing was stopped as it pruned, in the refusal and the Journey", async () => {
		const stop = new AbortController();
		const { state, seal } = await questWithATree((input) => {
			input.say?.(KEPT);
			stop.abort();
		});

		const stopped = refused(await seal("conclude", stop.signal));

		expect(stopped.guidance).toContain("Stopped while pruning trees");
		expect(stopped.guidance).toContain(`Pruning its trees: ${KEPT}.`);
		expect(journeyOf(state.questDir ?? "")).toContain(
			`Pruning its trees: ${KEPT}.`,
		);
	});
});

describe("a quest's tree a live session gives back itself", () => {
	it("is not said to have ended, nor given a way to say anything", async () => {
		const { asked, path, act } = await questWithATree();

		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(asked.map((input) => [input.path, input.ended, input.say])).toEqual([
			[path, undefined, undefined],
		]);
	});
});
