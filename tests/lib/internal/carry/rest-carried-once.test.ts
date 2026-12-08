/**
 * What `pi-carry` does with a snapshot an earlier carry took work of,
 * once the checkout it was cut from is gone: through real git.
 *
 * A carry takes its owner's earlier done file out with what it names.
 * Where a done file names a bundle or a patch of the snapshot, that may
 * be the last copy of its work on this machine, so the snapshot is
 * refused as any tree git can't read, never left as one with nothing
 * to carry.
 */

import { readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import { readHandover } from "../../../../lib/internal/carry/handover.ts";
import { git } from "../../../support/git-fixture.ts";
import { commit, exec, removeAll } from "./support/machines.ts";
import {
	carryResting,
	QUEST,
	questHere,
	restingHome,
} from "./support/resting.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** What a tree's work is carried in: a bundle, or a patch. */
const work = (into: string) =>
	readdirSync(into).filter((name) => /\.(bundle|patch)$/.test(name));

/** The clone at `kept` made a worktree whose checkout is gone. */
function checkoutGoes(home: string, kept: string): void {
	rmSync(join(kept, ".git"), { recursive: true });
	writeFileSync(
		join(kept, ".git"),
		`gitdir: ${join(home, "gone", ".git", "worktrees", "kept")}\n`,
	);
}

/** The quest holding the snapshot at `kept`. */
const holding = (kept: string) =>
	questHere({
		sessions: new Set(["s-read"]),
		held: [{ path: kept, sessions: ["s-read"], snapshot: true }],
	});

/** The clone at `kept` given work of `kind` nothing else has. */
async function worked(kept: string, kind: string): Promise<void> {
	if (kind === "patch") {
		writeFileSync(join(kept, "kept.txt"), "never committed\n");
		return;
	}
	await git(kept, "checkout", "-q", "-b", "wide");
	await commit(kept, "kept.txt", "unpushed\n");
}

/** Why it is refused where `home` had its checkout and `done` names its work. */
const refusedFor = (home: string, done: string) =>
	`git couldn't read it as a tree: the checkout it was cut from, ${join(home, "gone")}, is gone. It is refused rather than left here, since ${done} in the handover names work of it from an earlier carry, which may be the last copy on this machine.`;

describe("a snapshot carried once, whose checkout has gone since", () => {
	it.each(["bundle", "patch"])(
		"is still refused where the quest's earlier carry holds a %s of it, saying which done file names it",
		async (kind) => {
			const { home, trees, into } = await restingHome(made, "kept");
			const kept = trees.kept ?? "";
			await worked(kept, kind);
			const first = await carryResting(home, into, holding(kept));
			const carried = work(into);
			checkoutGoes(home, kept);

			const { whole, said } = await carryResting(home, into, holding(kept));

			expect(first.whole, "the first carry went").toBe(true);
			expect(carried, `with a ${kind} alone`).toEqual([
				expect.stringMatching(new RegExp(`\\.${kind}$`)),
			]);
			expect(whole, "the second is not whole").toBe(false);
			expect(said).toContainEqual(
				expect.objectContaining({
					path: kept,
					did: "refused",
					why: refusedFor(home, `${QUEST}.done.json`),
				}),
			);
			expect(work(into), "the earlier carry's work stays").toEqual(carried);
			expect(
				readHandover(join(into, `${QUEST}.done.json`))?.trees.map(
					(tree) => tree.path,
				),
				"and its done file still names the tree",
			).toEqual(["~/src/kept"]);
		},
	);

	// A session carries itself again once it has started here again, as
	// after a carry that closed it and then failed.
	it("keeps a session that carries itself again here, where its own earlier carry holds a bundle of it", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const going = {
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-read", cwd: kept },
			trees: [kept],
			pinned: [kept],
			whole: true,
		};
		await carryAway(going);
		const carried = work(into);
		checkoutGoes(home, kept);

		await expect(carryAway(going)).rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${refusedFor(home, "s-read.done.json")}`,
		);

		expect(carried, "the first went with a bundle").toHaveLength(1);
		expect(work(into), "which stays").toEqual(carried);
		expect(
			readHandover(join(into, "s-read.done.json"))?.trees.map(
				(tree) => tree.path,
			),
			"and its done file still names the tree",
		).toEqual(["~/src/kept"]);
	});

	// The next carry of a tree may go under another name: the quest
	// carried it for a session it lists, which rests by the next and
	// carries its own. Whichever done file names its work is weighed.
	it("is still refused under a resting session, where the quest's earlier carry holds a bundle of it", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const first = await carryResting(home, into, holding(kept));
		checkoutGoes(home, kept);

		const { whole, said } = await carryResting(
			home,
			into,
			questHere({
				resting: [{ id: "s-read", cwd: home }],
				sessions: new Set(["s-read"]),
				held: [{ path: kept, sessions: ["s-read"], snapshot: true }],
			}),
		);

		expect(first.whole, "the first carry went").toBe(true);
		expect(whole, "the second is not whole").toBe(false);
		expect(said).toContainEqual(
			expect.objectContaining({
				under: "s-read",
				path: kept,
				did: "refused",
				why: refusedFor(home, `${QUEST}.done.json`),
			}),
		);
	});

	// Its head is on the remote and nothing in it was changed, so the
	// earlier carry holds no work of it that could be lost.
	it("is left here where the earlier carry holds no work of it", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		const here = holding(kept);
		const first = await carryResting(home, into, here);
		const carried = work(into);
		checkoutGoes(home, kept);

		const { whole, said } = await carryResting(home, into, here);

		expect(first.whole, "the first carry went").toBe(true);
		expect(carried, "with no bundle and no patch").toEqual([]);
		expect(said).toContainEqual(
			expect.objectContaining({ path: kept, did: "skipped" }),
		);
		expect(whole, "the second is whole").toBe(true);
	});
});
