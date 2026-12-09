/**
 * A returning session's tree as the carried one is put in its place,
 * where the place changed in the instant between its earlier tree
 * going aside and the carried one being renamed in, through real git:
 * the place is looked at again before the session is told its work
 * didn't come, and where its earlier tree is kept is said all the
 * same. The instant is reached by a rename that is told of first.
 */

import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tellEarlier } from "../../../../lib/internal/carry/earlier-tree.ts";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { roomTree } from "../../../../lib/internal/carry/room-tree.ts";
import { standsAs } from "../../../../lib/internal/carry/stands-as.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../../lib/mesh/steer.ts";
import { git } from "../../../support/git-fixture.ts";
import { SESSION } from "./support/arriving.ts";
import { exec, folder, removeAll } from "./support/machines.ts";
import {
	arriveOn,
	PLACE,
	printOf,
	returningTo,
	roomOf,
} from "./support/room.ts";

/**
 * What is done as a rename is asked, before it is made, which may
 * throw, and what is done once it is made.
 */
const renaming = vi.hoisted(
	(): {
		before?: (from: string, to: string) => void;
		after?: (from: string, to: string) => void;
	} => ({}),
);
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return {
		...fs,
		renameSync: ((from, to) => {
			renaming.before?.(String(from), String(to));
			fs.renameSync(from, to);
			renaming.after?.(String(from), String(to));
		}) as typeof fs.renameSync,
	};
});

const made: string[] = [];
afterEach(() => {
	renaming.before = undefined;
	renaming.after = undefined;
	removeAll(made);
});

/** What {@link returningTo} answers. */
type Returning = Awaited<ReturnType<typeof returningTo>>;

/** Makes the carried tree at its place on the room it returns to. */
async function put(back: Returning) {
	const { room, from, tree } = back;
	const [handed] = readHandover(doneFileOf(from, SESSION))?.trees ?? [];
	if (handed === undefined) throw new Error("no tree was carried");
	return roomTree(
		exec,
		handed,
		from,
		tree,
		room,
		() => undefined,
		() => undefined,
	);
}

/** Does `once` as the carried tree is renamed to `tree`, the first time. */
function asItIsPutAt(tree: string, making: string, once: () => void): void {
	renaming.before = (from, to) => {
		if (to !== tree || !from.startsWith(making)) return;
		renaming.before = undefined;
		once();
	};
}

/** Where the one tree put aside on `back`'s room lies. */
function asideOf(back: Returning): string {
	const [kept, ...more] = readdirSync(back.room.aside);
	expect(more, "one tree alone is put aside").toEqual([]);
	return join(back.room.aside, kept ?? "");
}

describe("a returning session's tree whose place was taken as the carried one was put there", () => {
	it("stays put aside and is named, with the carried tree another arrival of its carry put there left as it is", async () => {
		const back = await returningTo(made);
		const { room, from, tree, stood, head } = back;
		const twin = await roomOf(made, room.origin);
		await arriveOn(made, twin, from, {
			records: join(folder(made, "records"), "cut"),
		});
		const carried = join(twin.trees, ...PLACE.slice(2));
		const { renameSync } =
			await vi.importActual<typeof import("node:fs")>("node:fs");
		asItIsPutAt(tree, room.making, () => renameSync(carried, tree));

		const found = await put(back);

		const aside = asideOf(back);
		expect(found).toEqual({ did: "fetched", earlier: aside });
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(printOf(aside), "everything in the tree put aside").toBe(stood);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});

	it("stays put aside and is named, where what took the place is no tree as carried", async () => {
		const back = await returningTo(made);
		const { room, tree, stood } = back;
		asItIsPutAt(tree, room.making, () => {
			mkdirSync(tree);
			writeFileSync(join(tree, "theirs.txt"), "another's\n");
		});

		const refused = await put(back);

		const aside = asideOf(back);
		expect(refused).toEqual({
			did: "refused",
			why: `What stands there is no git tree of its own, and in a room's shared trees an arrival only makes a tree, never writes into one. And the tree this session left there before is kept whole at ${aside}.`,
			earlier: aside,
		});
		expect(readdirSync(tree), "what took its place").toEqual(["theirs.txt"]);
		expect(printOf(aside), "everything in the tree put aside").toBe(stood);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});

	it("is named where it couldn't be put back once the carried one couldn't be put there", async () => {
		const back = await returningTo(made);
		const { room, tree, stood } = back;
		asItIsPutAt(tree, room.making, () => {
			for (const clone of readdirSync(room.making)) {
				rmSync(join(room.making, clone), { recursive: true });
			}
			// Only the move back comes out of the folder for trees put aside.
			renaming.before = (from) => {
				if (!from.startsWith(room.aside)) return;
				throw new Error("EACCES: the disk won't have it back");
			};
		});

		const refused = await put(back);

		const aside = asideOf(back);
		expect(refused).toMatchObject({
			did: "refused",
			why: expect.stringMatching(
				/^It couldn't be put in place: .*ENOENT.* And the tree this session left there before is kept whole at .*, since it couldn't be put back: EACCES: the disk won't have it back\.$/,
			),
			earlier: aside,
		});
		expect(refused).toMatchObject({ why: expect.stringContaining(aside) });
		expect(printOf(aside), "everything in the tree put aside").toBe(stood);
	});
});

describe("the folder an arrival says it made", () => {
	// A fenced command on the room writes the shared trees, and never
	// the folder arrivals make theirs in: looked at once it is in place,
	// a folder swapped in there would be written down as the one made.
	it("is the one it made, looked at before it was put in place, whatever stands there the moment after", async () => {
		const back = await returningTo(made);
		const { room, tree } = back;
		const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
		let madeAs: string | undefined;
		renaming.after = (from, to) => {
			if (to !== tree || !from.startsWith(room.making)) return;
			renaming.after = undefined;
			madeAs = standsAs(tree);
			fs.renameSync(tree, join(folder(made, "swapped"), "src"));
			fs.mkdirSync(tree);
		};

		const found = await put(back);

		expect(madeAs, "the folder it made").toEqual(expect.any(String));
		expect(found).toMatchObject({ did: "cloned", stood: madeAs });
		expect(standsAs(tree), "what stands there by now").not.toBe(madeAs);
	});
});

describe("telling a returning session of a tree another arrival's took the place of", () => {
	it("names where it is kept, with the carried one in its place", () => {
		const root = folder(made, "steer");

		tellEarlier(root, SESSION, [
			{
				kind: "tree",
				path: "/home/w/world/trees/app/src",
				did: "fetched",
				earlier: "/kept/app+src.earlier-1",
			},
		]);

		const [steer] = takeSteers(
			inboxOf(root, sessionAddress(SESSION)),
			"1",
		).steers;
		expect(steer?.text).toContain(
			'the one that stood at "/home/w/world/trees/app/src" is kept at "/kept/app+src.earlier-1", with the carried one in its place.',
		);
	});
});
