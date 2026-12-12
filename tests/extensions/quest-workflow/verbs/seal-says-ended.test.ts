import { existsSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	askedWhoElse,
	atItsEnd,
	type Within,
} from "../../../../extensions/quest-workflow/verbs/tree-ended.ts";
import type { ReleaseTreeInput } from "../../../../lib/core/tree/index.ts";
import { refused, succeeded } from "../_helpers.ts";
import {
	fixture,
	KEPT,
	machine,
	noting,
	questWithTrees,
	times,
} from "../support/sealed-trees.ts";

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
			join(fixture.root, name),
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
		const sentence = `Pruning the tree at ${join(fixture.root, "first")}: ${KEPT}.`;

		const stopped = refused(await seal("conclude", stop.signal));

		expect(stopped.guidance).toContain("Stopped while pruning trees");
		expect(stopped.guidance).toContain(sentence);
		expect(asked.map((input) => input.path)).toEqual([
			join(fixture.root, "first"),
		]);
		expect(
			existsSync(join(fixture.root, "second")),
			"the second tree stands",
		).toBe(true);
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
			[join(fixture.root, "first"), true, expect.any(Function)],
			[join(fixture.root, "second"), undefined, undefined],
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
					path: join(fixture.root, "first"),
					line: `said of ${join(fixture.root, "first")}`,
				},
			],
		});
		expect(journey()).not.toContain(`said of ${join(fixture.root, "second")}`);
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

		const askedOf: string[] = [];
		machine.stands = (path) => {
			askedOf.push(path);
			return undefined;
		};

		const asked = await askedWhoElse(state, tree, provider, within);
		const { told, withheld } = atItsEnd(
			state,
			tree,
			provider,
			within,
			[],
			asked,
		);

		expect(told).toEqual({});
		expect(withheld).toBe(why);
		expect(asked, "what the machine was asked").toBeUndefined();
		expect(askedOf, "the trees the machine was asked of").toEqual([]);
	});

	it("says a tree its quest cut has ended, to the provider that cut it, where nobody is attached within", async () => {
		const { state, provider } = await questWithTrees();
		const tree = {
			path: "/trees/a",
			providerId: "recording",
			origin: "scaffolded" as const,
		};

		const asked = await askedWhoElse(state, tree, provider, NOBODY);
		const { told, withheld } = atItsEnd(
			state,
			tree,
			provider,
			NOBODY,
			[],
			asked,
		);

		expect(asked).toEqual({ stoodIn: undefined });
		expect(told).toMatchObject({ ended: true });
		expect(withheld).toBeUndefined();
	});

	it.each([
		[
			"what the machine said stands within it",
			{ stoodIn: { why: "session sess-cell stands within it", live: false } },
			"session sess-cell stands within it",
		],
		[
			"that the machine wasn't asked, where the quest's record withheld the word as it would have been",
			undefined,
			"the quest's own record withheld the word a moment before, so the machine wasn't asked who else stands within it",
		],
	])(
		"says nothing of a tree nobody of the quest stands in, for %s",
		async (_, asked, why) => {
			const { state, provider } = await questWithTrees();
			const tree = {
				path: "/trees/a",
				providerId: "recording",
				origin: "scaffolded" as const,
			};

			const { told, withheld } = atItsEnd(
				state,
				tree,
				provider,
				NOBODY,
				[],
				asked,
			);

			expect(told).toEqual({});
			expect(withheld).toBe(why);
		},
	);

	it("says the machine couldn't say, where asking it fails", async () => {
		const { state, provider } = await questWithTrees();
		const tree = {
			path: "/trees/a",
			providerId: "recording",
			origin: "scaffolded" as const,
		};
		machine.stands = () => {
			throw new Error("EMFILE: too many open files");
		};

		expect(await askedWhoElse(state, tree, provider, NOBODY)).toEqual({
			stoodIn: {
				why: "this machine couldn't say who else stands within it: EMFILE: too many open files",
				live: false,
			},
		});
	});
});
