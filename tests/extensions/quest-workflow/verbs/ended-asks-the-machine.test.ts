/**
 * What a quest asks of the machine before it tells a tree's provider
 * that the tree's work has ended: whether anything else stands within
 * the tree, whoever's quest it is, since a provider that hears the
 * word may put the tree's work aside and take the folder from under
 * it. Where something does, or the machine can't say, the word is
 * withheld and a release that then fails says why.
 */

import {
	closeSync,
	mkdirSync,
	openSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { standsHere } from "../../../../extensions/quest-workflow/verbs/tree-ended.ts";
import { refused, succeeded } from "../_helpers.ts";
import { fixture, machine, questWithTrees } from "../support/sealed-trees.ts";

/** What the machine may say of a tree, and what a failed release then says of it. */
const SAID = [
	[
		"something else on this machine stands within it",
		true,
		"a process or a live session on this machine stands within it, whoever's quest it is",
	],
	[
		"this machine can't say what stands within it",
		undefined,
		"this machine couldn't say whether a process or a live session stands within it",
	],
] as const;

describe("a tree's provider as the quest is sealed, by what the machine says of the tree", () => {
	it.each(SAID)(
		"is not told the tree has ended where %s, and the sealing says so where the release then fails",
		async (_, stands, why) => {
			const { asked, path, seal } = await questWithTrees(() => {
				throw new Error("It holds work.");
			});
			machine.stands = () => stands;

			const sealed = succeeded(await seal("conclude"));

			expect(asked.map((input) => [input.ended, input.say])).toEqual([
				[undefined, undefined],
			]);
			expect(sealed.details).toMatchObject({
				blockedTrees: [
					{
						path,
						reason: `It holds work. Its provider wasn't told that the tree's work has ended, so it kept nothing of it aside: ${why}.`,
					},
				],
			});
		},
	);

	it("is asked to release such a tree all the same, and a tree that holds nothing goes", async () => {
		const { path, seal } = await questWithTrees();
		machine.stands = () => true;

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({
			prunedTrees: [path],
			blockedTrees: [],
		});
	});

	it("asks the machine of each tree as its turn comes, after the tree before it went", async () => {
		const order: string[] = [];
		const { seal } = await questWithTrees(
			(input) => order.push(`released ${input.path}`),
			["first", "second"],
		);
		machine.stands = (path) => {
			order.push(`asked of ${path}`);
			return false;
		};
		const [first, second] = ["first", "second"].map((name) =>
			join(fixture.root, name),
		);

		succeeded(await seal("conclude"));

		expect(order).toEqual([
			`asked of ${first}`,
			`released ${first}`,
			`asked of ${second}`,
			`released ${second}`,
		]);
	});

	it("tells the provider of the tree nothing stands in, and not of the one something does", async () => {
		const { asked, seal } = await questWithTrees(undefined, [
			"first",
			"second",
		]);
		const [first, second] = ["first", "second"].map((name) =>
			join(fixture.root, name),
		);
		machine.stands = (path) => path === second;

		succeeded(await seal("retire"));

		expect(asked.map((input) => [input.path, input.ended])).toEqual([
			[first, true],
			[second, undefined],
		]);
	});
});

describe("a sealed quest's tree given back with `tree-release`, by what the machine says of it", () => {
	it.each(SAID)(
		"is not said to have ended where %s, and the refusal says so where its provider then refuses",
		async (_, stands, why) => {
			const { asked, path, act, attach, seal } = await questWithTrees(() => {
				throw new Error("It holds work.");
			});
			await attach("sess-inside");
			succeeded(await seal("conclude"));
			succeeded(
				await act({ action: "session-detach", sessionId: "sess-inside" }),
			);
			machine.stands = () => stands;

			const blocked = refused(await act({ action: "tree-release", cwd: path }));

			expect(asked.map((input) => [input.ended, input.say])).toEqual([
				[undefined, undefined],
			]);
			expect(blocked.guidance).toContain(
				`Its provider wasn't told that the tree's work has ended, so it kept nothing of it aside: ${why}.`,
			);
		},
	);

	it("asks the machine nothing of a live quest's tree, whose provider is told nothing either way", async () => {
		const { path, act } = await questWithTrees();
		const askedOf: string[] = [];
		machine.stands = (tree) => {
			askedOf.push(tree);
			return true;
		};

		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(askedOf, "the trees the machine was asked of").toEqual([]);
	});
});

describe("what the machine itself says of who stands within a tree", () => {
	it.each([
		["something stands within it", ["TREE"], true],
		["only another folder is stood in", ["/elsewhere"], false],
		["nothing is stood in", [], false],
	] as const)("says %s", async (_, busy, stands) => {
		const tree = join(fixture.root, "tree");

		const said = await standsHere(
			tree,
			async () => new Set(busy.map((path) => (path === "TREE" ? tree : path))),
		);

		expect(said).toBe(stands);
	});

	it.each<[string, () => Promise<undefined>]>([
		["the machine can't say", async () => undefined],
		[
			"the asking fails",
			() => Promise.reject(new Error("EMFILE: too many open files")),
		],
	])("says nothing where %s", async (_, among) => {
		expect(await standsHere(join(fixture.root, "tree"), among)).toBeUndefined();
	});

	it("asks by the tree's real path, which is what the kernel names a folder by", async () => {
		const real = join(fixture.root, "real");
		const link = join(fixture.root, "link");
		mkdirSync(real);
		symlinkSync(real, link);
		const askedOf: string[][] = [];

		await standsHere(link, async (paths) => {
			askedOf.push([...paths]);
			return new Set();
		});

		expect(askedOf).toEqual([[real]]);
	});
});

describe("a quest whose state names no way to ask, so the machine itself is asked", () => {
	it("tells no provider a tree has ended while this very process holds a file of the tree open", async () => {
		const { state, asked, path, seal } = await questWithTrees();
		// Either the machine sees the open file, or, in a pid namespace
		// of its own, it can't say: the word is withheld both ways.
		Object.assign(state, { standsWithin: undefined });
		const held = join(path, "held-open");
		writeFileSync(held, "");
		const open = openSync(held, "r");
		try {
			succeeded(await seal("conclude"));
		} finally {
			closeSync(open);
		}

		expect(asked.map((input) => [input.path, input.ended])).toEqual([
			[path, undefined],
		]);
	});
});
