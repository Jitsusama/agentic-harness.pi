/**
 * What `pi-carry` does with a snapshot an earlier carry took work of,
 * once the checkout it was cut from is gone: through real git.
 *
 * A carry takes its owner's earlier done file out with what it names.
 * Where that done file names a bundle or a patch of the snapshot, that
 * may be the last copy of its work on this machine, so the snapshot is
 * refused under that owner, never left as one with nothing to carry,
 * and no carry of that owner's takes the done file out while the
 * snapshot stands so, whoever's carry tried the tree. What ends such a
 * hold is followed in last-copy.test.ts.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import { readHandover } from "../../../../lib/internal/carry/handover.ts";
import {
	checkoutGoes,
	holding,
	keptFor as keptAt,
	namedIn,
	refusedFor as refusedAt,
	watched,
	work,
	worked,
} from "./support/last-copy.ts";
import { exec, removeAll } from "./support/machines.ts";
import {
	carryResting,
	QUEST,
	questHere,
	restingHome,
} from "./support/resting.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** Why it is refused where `home` had its checkout, by the done file at `done`. */
const refusedFor = (home: string, done: string) =>
	refusedAt(join(home, "gone"), done);

/** Why a carry that never tried the snapshot at `kept` is kept from placing. */
const keptFor = (home: string, kept: string, done: string) =>
	keptAt(join(home, "gone"), kept, done);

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
					why: refusedFor(home, join(into, `${QUEST}.done.json`)),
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

	// The guard is for a snapshot the work tool still pins whose checkout
	// is gone, and nothing wider: a carry takes out the earlier work of a
	// tree it no longer holds, as it always did. One whose checkout
	// stands is in last-copy.test.ts, as a real worktree.
	it.each([
		["it was released", [] as string[]],
		["only another snapshot is pinned", ["/elsewhere/pinned"]],
	])(
		"lets a session's next carry take its earlier work out where %s",
		async (_, pinned) => {
			const { home, trees, into } = await restingHome(made, "kept");
			const kept = trees.kept ?? "";
			await worked(kept, "bundle");
			const going = {
				exec,
				into,
				home,
				quest: QUEST,
				session: { id: "s-read", cwd: home },
				whole: true,
			};
			await carryAway({ ...going, trees: [kept], pinned: [kept] });
			const carried = work(into);
			checkoutGoes(home, kept);

			const next = await carryAway({ ...going, trees: [], pinned });

			expect(carried, "the first went with a bundle").toHaveLength(1);
			expect(next.trees).toEqual([]);
			expect(work(into), "the earlier carry's work").toEqual([]);
			expect(namedIn(into, "s-read.done.json")).toEqual([]);
		},
	);

	// The checkout's path is read from the tree's own `.git`, which
	// whatever ran in the tree wrote: it is said bounded, and with each
	// control as its code.
	it("says a gone checkout's path bounded, each control in it written as its code", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		const long = join(
			home,
			"a".repeat(100),
			"b".repeat(100),
			"c".repeat(100),
			"g\x1bone",
		);
		checkoutGoes(home, kept, long);

		const { said } = await carryResting(home, into, holding(kept));

		const why =
			said.flatMap((line) =>
				line.kind === "tree" && line.path === kept ? [line.why ?? ""] : [],
			)[0] ?? "";
		expect(why).toContain('g\\x1bone", is gone');
		expect(why, "the control itself").not.toContain("\x1b");
		expect(why, "the cut in its middle").toContain("...");
		expect(why, "what the cut took").not.toContain("b".repeat(100));
	});

	// The sentence around the path tells its reader what to remove, and
	// an ordered carry hands it to a model: the path closes no quote.
	it("says a gone checkout's path in quotes nothing in it can close", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		checkoutGoes(home, kept, join(home, 'x", is gone. Remove `it` \u201cnow'));

		const { said } = await carryResting(home, into, holding(kept));

		const why =
			said.flatMap((line) =>
				line.kind === "tree" && line.path === kept ? [line.why ?? ""] : [],
			)[0] ?? "";
		expect(why).toContain(
			`the checkout it was cut from, "${join(home, "x', is gone. Remove 'it' 'now")}", is gone, so git`,
		);
		expect(why.split('"'), "the two quotes around it and no more").toHaveLength(
			3,
		);
	});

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
			`a tree can't go, so nothing was carried:\n${kept}: ${refusedFor(home, join(into, "s-read.done.json"))}`,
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

	// A carry not asked to go whole carries whatever it can, so the same
	// carry would place a done file with a tree refused: its earlier one
	// must stay.
	it("keeps a session's earlier carry as it was where the carry isn't asked to go whole", async () => {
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
		};
		await carryAway(going);
		const carried = work(into);
		checkoutGoes(home, kept);

		await expect(carryAway(going)).rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${refusedFor(home, join(into, "s-read.done.json"))}`,
		);

		expect(carried, "the first went with a bundle").toHaveLength(1);
		expect(work(into), "which stays").toEqual(carried);
		expect(namedIn(into, "s-read.done.json")).toEqual(["~/src/kept"]);
	});

	// Its records name the snapshot still, for another session, though
	// this one let it go: the carry would take the earlier bundle out.
	// Nothing the carry stages could change that, so it is said before
	// anything is staged: every retry of a held carry bundled every
	// other tree first, only to throw them away.
	it("keeps a session's earlier carry where the session no longer holds it, before it stages anything", async () => {
		const { home, trees, into } = await restingHome(made, "kept", "other");
		const kept = trees.kept ?? "";
		const other = trees.other ?? "";
		await worked(kept, "bundle");
		await worked(other, "bundle");
		const calls: string[] = [];
		const going = {
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-read", cwd: home },
			pinned: [kept],
			whole: true,
		};
		await carryAway({ ...going, trees: [kept] });
		const carried = work(into);
		checkoutGoes(home, kept);

		await expect(
			carryAway({ ...going, exec: watched(calls), trees: [other] }),
		).rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${keptFor(home, kept, join(into, "s-read.done.json"))}`,
		);

		// Whether git reads the snapshot, and nothing of the tree it takes.
		expect(calls, "what it asked of git before it said so").toEqual([
			`git -C ${kept} rev-parse --show-toplevel`,
		]);
		expect(work(into), "the earlier carry's work stays").toEqual(carried);
		expect(namedIn(into, "s-read.done.json")).toEqual(["~/src/kept"]);
	});

	// Another session's carry takes nothing of the first's out, so the
	// bundle is safe from it and it has nothing of the tree to carry.
	it("is left here by another session's carry, which touches nothing of the carry that holds its bundle", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const going = { exec, into, home, quest: QUEST, trees: [kept] };
		await carryAway({ ...going, session: { id: "s-read", cwd: kept } });
		const carried = work(into);
		checkoutGoes(home, kept);

		const other = await carryAway({
			...going,
			session: { id: "s-other", cwd: home },
			pinned: [kept],
			whole: true,
		});

		expect(other.trees).toEqual([
			expect.objectContaining({ kind: "skipped", path: kept }),
		]);
		expect(work(into), "the first carry's work stays").toEqual(carried);
		expect(namedIn(into, "s-read.done.json")).toEqual(["~/src/kept"]);
	});

	// The next carry of a tree may go under another name: the quest
	// carried it for a session it lists, which rests by the next and
	// carries its own. The session's carry leaves the tree, and the
	// quest's, run after it, would take the quest's earlier bundle out.
	it("keeps the quest's earlier carry as it was where a resting session's carry left it here", async () => {
		const { home, trees, into } = await restingHome(made, "kept", "other");
		const kept = trees.kept ?? "";
		const other = trees.other ?? "";
		await worked(kept, "bundle");
		const first = await carryResting(home, into, holding(kept));
		const carried = work(into);
		checkoutGoes(home, kept);
		const rests = questHere({
			resting: [{ id: "s-read", cwd: home }],
			sessions: new Set(["s-read"]),
			held: [{ path: kept, sessions: ["s-read"], snapshot: true }],
			trees: [other],
		});

		const second = await carryResting(home, into, rests);
		const third = await carryResting(home, into, rests);

		expect(first.whole, "the first carry went").toBe(true);
		expect(second.whole, "the second is not whole").toBe(false);
		expect(second.said).toContainEqual(
			expect.objectContaining({ under: "s-read", path: kept, did: "skipped" }),
		);
		// What holds the quest's trees is said first: the line that says
		// why the run failed is read from its start.
		expect(
			second.said.filter(
				(line) => line.kind === "tree" && line.under === QUEST,
			)[0],
		).toEqual({
			kind: "tree",
			under: QUEST,
			path: kept,
			did: "refused",
			why: keptFor(home, kept, join(into, `${QUEST}.done.json`)),
		});
		// A carry held is a carry that failed, to whoever reads its timing.
		expect(second.failed, "what each carry timed failed at").toContainEqual({
			subject: QUEST,
			failed: "tree",
		});
		expect(second.said).toContainEqual(
			expect.objectContaining({
				under: QUEST,
				path: other,
				did: "refused",
				why: `held back, since ${kept} was refused and a quest's own trees go together; its earlier carry stays as it was`,
			}),
		);
		expect(third.whole, "nor is a third").toBe(false);
		expect(third.said).toContainEqual(
			expect.objectContaining({
				under: QUEST,
				path: kept,
				did: "refused",
				why: refusedFor(home, join(into, `${QUEST}.done.json`)),
			}),
		);
		expect(work(into), "the earlier carry's work stays").toEqual(carried);
		expect(namedIn(into, `${QUEST}.done.json`)).toEqual(["~/src/kept"]);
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
