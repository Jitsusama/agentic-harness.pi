/**
 * A carry away from a cloud room takes the tree its work tool cut
 * there (lib/internal/carry/held-once.ts). A room's work tool cuts a
 * tree in the trees its sessions share and records it by where it lies
 * on the room's disk, outside home, which no done file names a place
 * by: so the carry spells it as home's link reaches it, and another
 * room makes it in its own shared trees. Through real git, by both of
 * the carry's doors, and from one room to another.
 */

import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import {
	type Handover,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { heldOnce } from "../../../../lib/internal/carry/held-once.ts";
import { pinsOf } from "../../../../lib/internal/carry/last-copy.ts";
import {
	carryRest,
	type RestLine,
} from "../../../../lib/internal/carry/rest.ts";
import { git } from "../../../support/git-fixture.ts";
import { QUEST, SESSION } from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import { questHere } from "./support/resting.ts";
import { arriveOn, fromHome, roomOf } from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** The tree as a done file names it. */
const NAMED = "~/world/trees/app/src";

/**
 * A tree a room's work tool cut in its shared trees, on a branch with
 * a commit no remote has: `led`, where it lies on the room's disk,
 * which is all its record names; `named`, as home's link reaches it;
 * and the handover a carry from the room goes into.
 */
async function treeTheRoomCut() {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const led = await cloneAt(origin, join(room.trees, "app", "src"));
	await git(led, "checkout", "-q", "-b", "topic");
	const head = await commit(led, "work.txt", "unpushed\n");
	const named = join(room.home, "world", "trees", "app", "src");
	const into = join(folder(made, "scratch"), QUEST, "handover", "room");
	return { origin, room, led, named, into, head };
}

/** The trees the done file `file` names. */
const namedIn = (file: string) =>
	readHandover(file)?.trees.map((tree) => tree.path);

describe("a session's carry away from a room, of a tree its record spells only where it lies on the room's disk", () => {
	it("takes the tree, named under home as home's link reaches it", async () => {
		const { room, led, named, into } = await treeTheRoomCut();

		const away = await carryAway({
			exec,
			into,
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: led },
			trees: [led],
			room,
			whole: true,
		});

		expect(away.trees.map((tree) => [tree.path, tree.kind])).toEqual([
			[named, "carried"],
		]);
		expect(namedIn(away.file)).toEqual([NAMED]);
		expect(away.handover.cwd, "and the session's folder lies in it").toBe(
			NAMED,
		);
	});

	it("names the folder the session ran in within it, under home too", async () => {
		const { room, led, into } = await treeTheRoomCut();
		mkdirSync(join(led, "pkg"));

		const away = await carryAway({
			exec,
			into,
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: join(led, "pkg") },
			trees: [led],
			room,
			whole: true,
		});

		expect(away.handover.cwd).toBe(`${NAMED}/pkg`);
	});

	it("arrives on another room in its shared trees, on its branch with what was committed and what wasn't", async () => {
		const { origin, room, led, into, head } = await treeTheRoomCut();
		writeFileSync(join(led, "README.md"), "changed, never committed\n");
		writeFileSync(join(led, "draft.txt"), "never added\n");
		await carryAway({
			exec,
			into,
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: led },
			trees: [led],
			room,
			whole: true,
		});
		const far = await roomOf(made, origin);

		const arrived = await arriveOn(made, far, into);

		const tree = join(far.trees, "app", "src");
		expect(arrived.why, "no tree is refused").toBeUndefined();
		expect(arrived.whole, "the arrival is whole").toBe(true);
		expect(await git(tree, "rev-parse", "--abbrev-ref", "HEAD")).toBe("topic");
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(readFileSync(join(tree, "README.md"), "utf8")).toBe(
			"changed, never committed\n",
		);
		expect(readFileSync(join(tree, "draft.txt"), "utf8")).toBe("never added\n");
	});
});

// A carry asks of each tree by the spelling it took it under, so the
// snapshots it must not place for are spelled the same way: one read
// by another spelling would be left here as merely gone, and the carry
// would take its last copy out.
describe("the snapshots a carry from a room weighs, which its records spell only where they lie on the room's disk", () => {
	it("are spelled as the carry spells its trees: the pinned, and those an earlier done file names either way", async () => {
		const room = await roomOf(made, await bareOrigin(made));
		const led = join(room.trees, "kept", "src");
		mkdirSync(led, { recursive: true });
		const named = fromHome(room, led);

		const pins = pinsOf([led], "/into", room.home, SESSION, {
			read: () =>
				({
					trees: [
						{ path: led, bundle: "kept.bundle" },
						{ path: "~/world/trees/kept/src", patch: "kept.patch" },
					],
				}) as unknown as Handover,
		});

		expect(pins.pinned(named), "the pin, as the carry asks of it").toBe(true);
		expect(pins.worked(), "what the earlier carry took work of").toEqual([
			named,
		]);
	});

	// The records may spell one snapshot twice, and a session's own may
	// hold the spelling the fold let go: read as no pin, its last copy
	// would be placed over.
	it("stay pinned by every spelling the records gave them", async () => {
		const room = await roomOf(made, await bareOrigin(made));
		const lies = join(folder(made, "volume"), "kept");
		mkdirSync(lies);
		const linked = join(room.home, "kept");
		symlinkSync(lies, linked);

		const pins = pinsOf([lies, linked], "/into", room.home, SESSION, {
			read: () => undefined,
		});

		expect(pins.pinned(lies), "by where it lies").toBe(true);
		expect(pins.pinned(linked), "by home's link to it").toBe(true);
	});

	// A carry asks by the fold of the trees it was handed, not of all
	// the records hold: handed the disk's spelling alone, it asks by
	// home's link to the shared trees, which no record gave.
	it("stay pinned by the spelling a carry handed any one of them asks by", async () => {
		const room = await roomOf(made, await bareOrigin(made));
		const led = join(room.trees, "kept", "src");
		mkdirSync(led, { recursive: true });
		const mine = join(room.home, "mine");
		symlinkSync(led, mine);
		const records = [led, mine];

		const pins = pinsOf(records, "/into", room.home, SESSION, {
			read: () => undefined,
		});

		for (const handed of [[led], [mine], [led, mine], [mine, led]]) {
			const [asked] = heldOnce(handed, room.home);
			expect(
				pins.pinned(asked ?? ""),
				`handed ${handed.length} of them, ${handed[0] === led ? "the disk's" : "home's"} first`,
			).toBe(true);
		}
		expect(
			pins.pinned(led),
			"by the disk's spelling, which a carry asks by once the folder is gone",
		).toBe(true);
		expect(heldOnce([led], room.home), "by home's link").toEqual([
			fromHome(room, led),
		]);
	});
});

describe("what is left of a quest carried away from a room, of a tree its record spells only where it lies on the room's disk", () => {
	it("takes a tree of the quest's own, named under home", async () => {
		const { room, led, named, into } = await treeTheRoomCut();
		const said: RestLine[] = [];

		await carryRest({
			exec,
			into,
			home: room.home,
			here: questHere({ trees: [led] }),
			room,
			say: (line) => said.push(line),
			clock: { now: () => 0 },
			timed: () => undefined,
		});

		expect(
			said.flatMap((line) =>
				line.kind === "tree" ? [[line.under, line.path, line.did]] : [],
			),
		).toEqual([[QUEST, named, "carried"]]);
		expect(namedIn(join(into, `${QUEST}.done.json`))).toEqual([NAMED]);
	});
});
