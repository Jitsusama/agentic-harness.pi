/**
 * A returning session's tree as the carried one is put in its place,
 * where the place changed in the instant between its earlier tree
 * going aside and the carried one being renamed in, through real git:
 * the place is looked at again before the session is told its work
 * didn't come, and where its earlier tree is kept is said all the
 * same. The instant is reached by a rename that is told of first.
 * The carried tree goes into the folder its place lies in as that
 * folder was opened, so a link put at the folder's name around the
 * rename takes it nowhere, and it is removed in that folder again,
 * never moved back to where arrivals make their clones.
 */

import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tellEarlier } from "../../../../lib/internal/carry/earlier-tree.ts";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { OPEN_FILES } from "../../../../lib/internal/carry/held-folder.ts";
import { roomTree } from "../../../../lib/internal/carry/room-tree.ts";
import { standsAs } from "../../../../lib/internal/carry/stands-as.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../../lib/mesh/steer.ts";
import { git } from "../../../support/git-fixture.ts";
import { SESSION } from "./support/arriving.ts";
import { bareOrigin, exec, folder, removeAll } from "./support/machines.ts";
import {
	arriveOn,
	carriedFrom,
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

/**
 * Makes the carried tree at its place on the room it returns to,
 * `astray` judging the place where it is given.
 */
async function put(
	back: Pick<Returning, "room" | "from" | "tree">,
	astray: () => string | undefined = () => undefined,
) {
	const { room, from, tree } = back;
	const [handed] = readHandover(doneFileOf(from, SESSION))?.trees ?? [];
	if (handed === undefined) throw new Error("no tree was carried");
	return roomTree(
		exec,
		handed,
		from,
		tree,
		room,
		() => 60,
		astray,
		() => undefined,
	);
}

/**
 * Whether a rename `from` one place `to` another is the carried tree
 * going from where it was made into its place at `tree`, by that
 * place's name or through the folder it lies in held open.
 */
function putsAt(tree: string, making: string, from: string, to: string) {
	return basename(to) === basename(tree) && from.startsWith(making);
}

/** Does `once` as the carried tree is renamed to `tree`, the first time. */
function asItIsPutAt(tree: string, making: string, once: () => void): void {
	renaming.before = (from, to) => {
		if (!putsAt(tree, making, from, to)) return;
		renaming.before = undefined;
		once();
	};
}

/** Does `once` when the carried tree was renamed to `tree`, the first time. */
function onceItIsPutAt(tree: string, making: string, once: () => void): void {
	renaming.after = (from, to) => {
		if (!putsAt(tree, making, from, to)) return;
		renaming.after = undefined;
		once();
	};
}

/** Why a case skips where a folder can't be held open: only Linux names an open file as a path. */
const BY_NAME = "this system names no open file as a path";
const holdsOpen = OPEN_FILES !== null && existsSync(OPEN_FILES);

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
		expect(refused, "no open file's path is said").toMatchObject({
			why: expect.not.stringContaining("/proc/"),
		});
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
		onceItIsPutAt(tree, room.making, () => {
			madeAs = standsAs(tree);
			fs.renameSync(tree, join(folder(made, "swapped"), "src"));
			fs.mkdirSync(tree);
		});

		const found = await put(back);

		expect(madeAs, "the folder it made").toEqual(expect.any(String));
		expect(found).toMatchObject({ did: "cloned", stood: madeAs });
		expect(standsAs(tree), "what stands there by now").not.toBe(madeAs);
	});
});

// A fenced command on a room can put a link at any folder of its
// shared trees, and the arrival's renames and removals run outside
// every fence: by the place's name, each would act wherever the link
// leads.
describe("a carried tree put in a place whose folder is made a link around the rename", () => {
	/** A tree carried to a room with its folder there made, and another's folder elsewhere. */
	async function carriedTo() {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, PLACE);
		const tree = join(room.trees, ...PLACE.slice(2));
		mkdirSync(dirname(tree));
		const elsewhere = join(folder(made, "elsewhere"), "app");
		mkdirSync(elsewhere);
		const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
		/** Moves the place's folder off and puts a link to `elsewhere` at its name. */
		const linked = () => {
			const moved = join(folder(made, "moved"), "app");
			fs.renameSync(dirname(tree), moved);
			symlinkSync(elsewhere, dirname(tree));
			return moved;
		};
		return { room, from, tree, elsewhere, linked };
	}

	it("goes into the folder that was looked at, never where the link leads, and comes out of it again", async ({
		skip,
	}) => {
		skip(!holdsOpen, BY_NAME);
		const carried = await carriedTo();
		const { room, tree, elsewhere, linked } = carried;
		let moved = "";
		let lay: string[] | undefined;
		asItIsPutAt(tree, room.making, () => {
			moved = linked();
		});
		onceItIsPutAt(tree, room.making, () => {
			lay = readdirSync(elsewhere);
		});

		const refused = await put(carried, () =>
			moved === "" ? undefined : "Its place came to lead elsewhere.",
		);

		expect(refused).toEqual({
			did: "refused",
			why: "Its place came to lead elsewhere.",
		});
		expect(lay, "where the link leads, once it was put in").toEqual([]);
		expect(readdirSync(moved), "the folder it went into").toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});

	// Removed by its place's name, what lies under that name where the
	// link leads would go, with the arrival's rights.
	it("is taken out of the folder it went into, with what the link leads to left as it is", async ({
		skip,
	}) => {
		skip(!holdsOpen, BY_NAME);
		const carried = await carriedTo();
		const { room, tree, elsewhere, linked } = carried;
		mkdirSync(join(elsewhere, "src"));
		writeFileSync(join(elsewhere, "src", "theirs.txt"), "another's\n");
		let moved = "";
		onceItIsPutAt(tree, room.making, () => {
			moved = linked();
		});

		const refused = await put(carried, () =>
			moved === "" ? undefined : "Its place came to lead elsewhere.",
		);

		expect(refused).toEqual({
			did: "refused",
			why: "Its place came to lead elsewhere.",
		});
		expect(
			readdirSync(join(elsewhere, "src")),
			"what lies under its name where the link leads",
		).toEqual(["theirs.txt"]);
		expect(readdirSync(moved), "the folder it went into").toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});

	// The place's name may lead where it did while the folder that was
	// opened lies elsewhere: the tree is in that one, so not at its place.
	it("is refused and taken out where the folder it went into was moved from its place, though the place reads well", async ({
		skip,
	}) => {
		skip(!holdsOpen, BY_NAME);
		const carried = await carriedTo();
		const { room, tree } = carried;
		const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
		const moved = join(folder(made, "moved"), "app");
		onceItIsPutAt(tree, room.making, () => {
			fs.renameSync(dirname(tree), moved);
			mkdirSync(dirname(tree));
		});

		const refused = await put(carried);

		expect(refused).toEqual({
			did: "refused",
			why: "The folder its place lies in was moved from there as it was put in, so it isn't left in it.",
		});
		expect(readdirSync(moved), "the folder it went into").toEqual([]);
		expect(readdirSync(dirname(tree)), "the folder at its place").toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});

	// A folder the account can't write keeps what lies in it. Root
	// writes any folder, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"says where it is left where it can't be taken out",
		async () => {
			const carried = await carriedTo();
			const { room, tree } = carried;
			const shut = join(tree, "shut");
			onceItIsPutAt(tree, room.making, () => {
				mkdirSync(shut);
				writeFileSync(join(shut, "kept.txt"), "kept\n");
				chmodSync(shut, 0o500);
			});
			let looks = 0;

			try {
				const refused = await put(carried, () => {
					looks += 1;
					return looks > 1 ? "Its place came to lead elsewhere." : undefined;
				});

				expect(refused).toMatchObject({
					did: "refused",
					why: expect.stringMatching(
						/^Its place came to lead elsewhere\. And its clone is left at ".*\/app\/src", since it couldn't be taken out: rm couldn't remove src: .*; take it out by hand, since no arrival takes out a clone it didn't make\.$/,
					),
				});
				expect(refused).toMatchObject({ why: expect.stringContaining(tree) });
				expect(existsSync(join(shut, "kept.txt")), "it lies there still").toBe(
					true,
				);
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(shut, 0o700);
			}
		},
	);

	// A fenced command writes the folder the tree went into, and never
	// the one arrivals make their clones in, where git reads them
	// outside every fence: what stands under the tree's name by then
	// may be a folder of that command's, so nothing is moved back there.
	it("moves nothing back to where arrivals make their clones, whatever stands under its name by then", async ({
		skip,
	}) => {
		skip(!holdsOpen, BY_NAME);
		const carried = await carriedTo();
		const { room, tree } = carried;
		const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
		const renamed = join(dirname(tree), "renamed");
		const back: string[] = [];
		onceItIsPutAt(tree, room.making, () => {
			fs.renameSync(tree, renamed);
			mkdirSync(tree);
			writeFileSync(join(tree, "theirs.txt"), "a fenced command's\n");
			renaming.before = (_from, to) => {
				if (to.startsWith(room.making)) back.push(to);
			};
		});
		let looks = 0;

		const refused = await put(carried, () => {
			looks += 1;
			return looks > 1 ? "Its place came to lead elsewhere." : undefined;
		});

		expect(refused).toEqual({
			did: "refused",
			why: "Its place came to lead elsewhere.",
		});
		expect(back, "moved to where clones are made").toEqual([]);
		expect(readdirSync(room.making), "where clones are made").toEqual([]);
		expect(existsSync(tree), "what stood under its name").toBe(false);
		expect(existsSync(join(renamed, ".git")), "the clone, renamed").toBe(true);
	});
});

// The earlier tree's folder is let go once it is put aside, and the
// carried tree's is held anew: a link put at the folder between the
// two leaves the session's tree aside and its place empty, and the
// line that says so is the only word of where its work went.
describe("a returning session's tree put aside, where its folder is a link by the time the carried one would go in", () => {
	it("is named as kept, the carried tree going nowhere the link leads", async ({
		skip,
	}) => {
		skip(!holdsOpen, BY_NAME);
		const back = await returningTo(made);
		const { room, tree, stood } = back;
		const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
		const elsewhere = join(folder(made, "elsewhere"), "app");
		mkdirSync(elsewhere);
		renaming.after = (_from, to) => {
			if (!to.startsWith(room.aside)) return;
			renaming.after = undefined;
			fs.renameSync(dirname(tree), join(folder(made, "moved"), "app"));
			symlinkSync(elsewhere, dirname(tree));
		};

		const refused = await put(back);

		const aside = asideOf(back);
		expect(refused).toMatchObject({
			did: "refused",
			why: expect.stringContaining(
				`And the tree this session left there before is kept whole at ${aside}`,
			),
			earlier: aside,
		});
		expect(printOf(aside), "everything in the tree put aside").toBe(stood);
		expect(readdirSync(elsewhere), "where the link leads").toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});
});

// The records vouch for one folder, and the move is held to the one
// looked at before the tree there was read: asked about whichever
// stands there as they are asked, another's folder swapped out for
// the asking and in again for the move would be put aside on the
// session's record.
describe("the folder a returning session's records are asked about, through a whole arrival", () => {
	it("is the one looked at before the tree was read, so another's swapped in around the asking is refused and nothing is put aside", async () => {
		const back = await returningTo(made);
		const { room, records, tree, from } = back;
		const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
		const held = folder(made, "held");
		const theirs = join(held, "theirs");
		const own = join(held, "own");
		cpSync(tree, theirs, { recursive: true });
		/** Puts what lies at `put` at the place, what stood there going to `off`. */
		const swap = (put: string, off: string) => {
			fs.renameSync(tree, off);
			fs.renameSync(put, tree);
		};
		// Another's stands there once the carried tree is made, the
		// session's own while the tree there is read and the records are
		// asked, and another's again by the time anything is moved.
		let stands: "own" | "theirs" | "own again" | "theirs again" = "own";

		const { why } = await arriveOn(made, room, from, {
			records,
			before: (args) => {
				if (stands === "own" && args.includes("checkout")) {
					swap(theirs, own);
					stands = "theirs";
				} else if (
					stands === "theirs" &&
					args.some((arg) => arg.includes(tree))
				) {
					swap(own, theirs);
					stands = "own again";
				}
			},
			working: () => {
				if (stands === "own again") {
					swap(theirs, own);
					stands = "theirs again";
				}
				return [];
			},
		});

		expect(stands, "the tree there was read once another's stood").not.toBe(
			"theirs",
		);
		expect(why).toContain(
			"records don't say an arrival made the folder that stands there",
		);
		expect(readdirSync(room.aside), "what was put aside").toEqual([]);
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
