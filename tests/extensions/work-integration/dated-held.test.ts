/**
 * Which trees the work tool holds as it names them: only this session's
 * own, since holding one keeps it and the broker lists every tree
 * recorded on the machine; and none of them dated, since naming a tree
 * isn't asking for it.
 */

import { describe, expect, it } from "vitest";
import { datedHeld } from "../../../extensions/work-integration/tools/listing.ts";
import type { HeldTree } from "../../../lib/core/work/broker.ts";

/** A held tree at `path`, cut by the test's provider. */
function tree(path: string): HeldTree {
	return {
		identity: { key: path.split("/").pop() ?? path, shareable: true },
		path,
		providerId: "copying",
	};
}

/**
 * A broker whose session holds `ours`, answering `taken` as gone and
 * refusing to date while `refused` is set, keeping what it dated.
 */
function brokerHolding(
	ours: readonly string[],
	taken: readonly string[] = [],
	refused = false,
	already: readonly string[] = [],
) {
	const dated: string[] = [];
	const asked: (boolean | undefined)[] = [];
	const settling: string[][] = [];
	return {
		dated,
		asked,
		settling,
		heldHere: (trees: readonly HeldTree[]) =>
			Promise.resolve(
				new Set(
					trees.map((one) => one.path).filter((path) => ours.includes(path)),
				),
			),
		heldAlready: (trees: readonly HeldTree[]) => {
			settling.push(trees.map((one) => one.path));
			if (refused) return Promise.reject(new Error("the records won't read"));
			return Promise.resolve(
				new Set(
					trees.map((one) => one.path).filter((path) => already.includes(path)),
				),
			);
		},
		used: (held: HeldTree, how?: { asked?: boolean }) => {
			if (refused) return Promise.reject(new Error("the lock is held"));
			dated.push(held.path);
			asked.push(how?.asked);
			return Promise.resolve(!taken.includes(held.path));
		},
	};
}

describe("dating the trees it names", () => {
	it("dates this session's own and lists another's undated", async () => {
		const broker = brokerHolding(["/trees/ours"]);

		const listed = await datedHeld(broker, [
			tree("/trees/ours"),
			tree("/trees/theirs"),
		]);

		expect(broker.dated, "another session's tree was dated, so held").toEqual([
			"/trees/ours",
		]);
		expect(broker.asked, "a named tree's use wasn't dated").toEqual([true]);
		expect(
			listed.map((one) => one.path),
			"a tree that stands wasn't listed",
		).toEqual(["/trees/ours", "/trees/theirs"]);
	});

	it("holds this session's own undated when only listing them", async () => {
		const broker = brokerHolding(["/trees/ours"]);

		await datedHeld(broker, [tree("/trees/ours")], false);

		expect(broker.dated, "its own tree wasn't held").toEqual(["/trees/ours"]);
		expect(broker.asked, "the listing dated a use").toEqual([false]);
	});

	// 5 December: holding each of 2,100 trees read 2,600 records three
	// times over, and a listing on that Mac took half an hour.
	it("holds one at a time only those a listing's one reading didn't settle", async () => {
		const broker = brokerHolding(
			["/trees/named", "/trees/unnamed"],
			[],
			false,
			["/trees/named"],
		);

		const listed = await datedHeld(
			broker,
			[tree("/trees/named"), tree("/trees/unnamed"), tree("/trees/theirs")],
			false,
		);

		expect(broker.dated, "held one at a time").toEqual(["/trees/unnamed"]);
		expect(broker.settling, "asked of this session's own alone").toEqual([
			["/trees/named", "/trees/unnamed"],
		]);
		expect(listed.map((one) => one.path)).toEqual([
			"/trees/named",
			"/trees/unnamed",
			"/trees/theirs",
		]);
	});

	it("asks for no reading of them all when a tree is named, not listed", async () => {
		const broker = brokerHolding(["/trees/ours"], [], false, ["/trees/ours"]);

		await datedHeld(broker, [tree("/trees/ours")]);

		expect(broker.dated, "a named tree's use is dated").toEqual([
			"/trees/ours",
		]);
		expect(broker.settling, "no reading of them all").toEqual([]);
	});

	it("lists every tree still when the one reading fails", async () => {
		const broker = brokerHolding(["/trees/ours"], [], true);

		const listed = await datedHeld(broker, [tree("/trees/ours")], false);

		expect(listed.map((one) => one.path)).toEqual(["/trees/ours"]);
	});

	it("leaves out one of ours a sweep took", async () => {
		const broker = brokerHolding(["/trees/ours"], ["/trees/ours"]);

		const listed = await datedHeld(broker, [tree("/trees/ours")]);

		expect(listed, "a taken tree was still listed").toEqual([]);
	});

	it("still lists one of ours whose dating is refused", async () => {
		const broker = brokerHolding(["/trees/ours"], [], true);

		const listed = await datedHeld(broker, [tree("/trees/ours")]);

		expect(
			listed.map((one) => one.path),
			"a refused dating dropped a held tree",
		).toEqual(["/trees/ours"]);
	});
});
