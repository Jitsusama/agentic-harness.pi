/**
 * What a sealed quest's `tree-release` tells the provider of a tree
 * the sealing left standing: that its work has ended, by the same
 * read as finds nobody within it; and the same on a room, where a
 * quest's sessions lie in a file beside its README.
 */

import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { seatSessionsPath } from "../../../../lib/internal/quest/sessions/seat-sessions.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { fakeCtx, refused, succeeded } from "../_helpers.ts";
import {
	fixture,
	KEPT,
	machine,
	questWithTrees,
	type Releasing,
	sessionState,
	times,
} from "../support/sealed-trees.ts";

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
		const elsewhere = fakeCtx(fixture.root, "sess-other");
		for (const params of [
			{ action: "create", title: "Another Quest on the Tree" },
			{ action: "tree-adopt", cwd: path, force: true },
		] as const) {
			succeeded(await handle(other, fakePi(), elsewhere, params));
		}
		const askedOf: string[] = [];
		machine.stands = (tree) => {
			askedOf.push(tree);
			return undefined;
		};

		const blocked = refused(await act({ action: "tree-release", cwd: path }));

		expect(blocked.guidance).toContain(
			`Tree release blocked: It holds work. Resolve the conflict and retry, or pass force:true after confirming with the person. Its provider wasn't told that the tree's work has ended, so it kept nothing of it aside: another live quest, ${other.questId}, tracks the tree.`,
		);
		expect(askedOf, "the trees the machine was asked of").toEqual([]);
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

// What the room's file of a quest's sessions decides. The suite answers
// for the machine that nobody else stands in the tree; a real room's pi
// counts its processes in a namespace of its own and can't say, so
// there the word is withheld whatever this file holds
// (ended-asks-the-machine.test.ts).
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
