/**
 * Arriving on a room with a tree placed in the trees folder its
 * sessions share, through real git: the tree is made as a repository
 * of its own that borrows the room's store, in the room's folder for
 * arriving trees, and put in its place whole or not at all; what
 * stands there already is read and never written. What the store must
 * hold is in room-tree-store.test.ts.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { NOT_HELD } from "../../../../lib/internal/carry/held-folder.ts";
import {
	readingRoomTree,
	roomTree,
} from "../../../../lib/internal/carry/room-tree.ts";
import { cloningAt } from "../../../../lib/internal/carry/twin.ts";
import { git } from "../../../support/git-fixture.ts";
import { SESSION } from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import {
	arriveOn,
	askedOrigin,
	carriedFrom,
	PLACE,
	printOf,
	roomOf,
	TREES,
	visibleIn,
} from "./support/room.ts";

const made: string[] = [];
afterEach(() => {
	vi.restoreAllMocks();
	removeAll(made);
});

/** How every refusal of what stands at a tree's place ends. */
const NEVER_WRITTEN =
	"and in a room's shared trees an arrival only makes a tree, never writes into one.";

/** A room, and a tree of its origin carried to `place` on it. */
async function carriedToRoom(place: readonly string[] = PLACE) {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const carried = await carriedFrom(made, origin, place);
	return { room, ...carried, tree: join(room.trees, "app", "src") };
}

/** A program that leaves `marker` where it is started, named as git would start it. */
function programLeaving(marker: string): string {
	const program = join(folder(made, "program"), "run.sh");
	writeFileSync(program, `#!/bin/sh\ntouch ${marker}\n`);
	chmodSync(program, 0o755);
	return program;
}

describe("a tree arriving in a room's shared trees", () => {
	it("is made a repository of its own that borrows the store, on its branch at its head with its changes", async () => {
		const { room, from, head, tree } = await carriedToRoom();
		const before = printOf(room.store);

		const { whole, tree: line, ran } = await arriveOn(made, room, from);

		expect(line, "what it said of the tree").toMatchObject({
			did: "cloned",
			path: join(room.home, ...PLACE),
		});
		expect(whole, "it arrived whole").toBe(true);
		expect(
			statSync(join(tree, ".git")).isDirectory(),
			"its git folder is its own, no worktree's file",
		).toBe(true);
		expect(
			readFileSync(join(tree, ".git", "objects", "info", "alternates"), "utf8"),
		).toBe(`${join(room.store, "objects")}\n`);
		expect(await git(tree, "symbolic-ref", "--short", "HEAD")).toBe("topic");
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(readFileSync(join(tree, "README.md"), "utf8")).toBe(
			"changed, never committed\n",
		);
		expect(readFileSync(join(tree, "draft.txt"), "utf8")).toBe("never added\n");
		expect(await git(tree, "remote", "get-url", "origin")).toBe(room.origin);
		expect(printOf(room.store), "everything in the store").toBe(before);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
		expect(visibleIn(room.trees)).toEqual(["app"]);
		expect(readdirSync(join(room.trees, "app"))).toEqual(["src"]);
		expect(readdirSync(room.making), "left where it was made").toEqual([]);
	});

	// As a room's own trees are set, which borrow the same store.
	it("is told to pack and prune nothing by itself, and to fetch origin's branches as its view of them", async () => {
		const { room, from, tree } = await carriedToRoom();

		await arriveOn(made, room, from);

		const said = (key: string) => git(tree, "config", "--local", "--get", key);
		expect(await said("gc.auto")).toBe("0");
		expect(await said("maintenance.auto")).toBe("false");
		expect(await said("remote.origin.fetch")).toBe(
			"+refs/heads/*:refs/remotes/origin/*",
		);
	});

	it("is taken directly within the trees too", async () => {
		const { room, from, head } = await carriedToRoom(["world", "trees", "app"]);

		const { whole } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(await git(join(room.trees, "app"), "rev-parse", "HEAD")).toBe(head);
	});

	// Every fenced command on a room writes its shared trees, and the
	// arrival's git runs outside any fence.
	it("lies nowhere in the shared trees while git works in it, only in the room's folder for arriving trees", async () => {
		const { room, from } = await carriedToRoom();
		const seen: { shared: string[]; making: string[] }[] = [];

		const { whole } = await arriveOn(made, room, from, {
			before: (args) => {
				if (!args.includes("checkout")) return;
				seen.push({
					shared: visibleIn(room.trees),
					making: readdirSync(room.making),
				});
			},
		});

		expect(whole, "it arrived whole").toBe(true);
		expect(seen.length, "times it was looked at").toBeGreaterThan(0);
		for (const { shared, making } of seen) {
			expect(shared, "in the shared trees meanwhile").toEqual([]);
			expect(making).toEqual([expect.stringMatching(/^src\.cloning-\d+-\d+$/)]);
		}
	});

	it("stands in the sparse checkout it left in", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, PLACE, async (tree) => {
			mkdirSync(join(tree, "zone"));
			mkdirSync(join(tree, "elsewhere"));
			await commit(tree, "zone/kept.txt", "kept\n");
			await commit(tree, "elsewhere/left.txt", "left\n");
			await git(tree, "push", "-q", "origin", "main");
			await git(room.store, "fetch", "-q", "upstream", "main:main");
			await git(tree, "sparse-checkout", "set", "--cone", "zone");
		});

		const { whole } = await arriveOn(made, room, from);

		const tree = join(room.trees, "app", "src");
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "sparse-checkout", "list")).toBe("zone");
		expect(existsSync(join(tree, "zone", "kept.txt")), "its zone is here").toBe(
			true,
		);
		expect(
			existsSync(join(tree, "elsewhere")),
			"a folder outside its zones",
		).toBe(false);
	});

	it("is left as it is where it already stands as carried, so arriving again does no harm", async () => {
		const { room, from, head, tree } = await carriedToRoom();
		await arriveOn(made, room, from);
		const stood = printOf(tree);
		const before = printOf(room.store);

		const { whole, tree: line, ran } = await arriveOn(made, room, from);

		expect(line).toMatchObject({ did: "fetched" });
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(printOf(tree), "everything in the tree").toBe(stood);
		expect(printOf(room.store), "everything in the store").toBe(before);
		expect(readdirSync(room.making), "what it made meanwhile").toEqual([]);
		expect(askedOrigin(ran, from), "what it asked a remote for").toEqual([]);
	});

	it("is left as it is where it stands as carried with no change of its own", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from, head } = await carriedFrom(
			made,
			origin,
			PLACE,
			async () => {},
			{ clean: true },
		);
		await arriveOn(made, room, from);

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(line).toMatchObject({ did: "fetched" });
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(join(room.trees, "app", "src"), "rev-parse", "HEAD")).toBe(
			head,
		);
	});

	// Only arrivals write there, and one that is killed leaves its clone.
	it("takes out a clone an arrival left in the room's folder over a day ago, and leaves a younger one and any other name", async () => {
		const { room, from } = await carriedToRoom();
		const hour = 60 * 60 * 1000;
		const old = `src.cloning-7-${Date.now() - 25 * hour}`;
		const young = `src.cloning-7-${Date.now() - 23 * hour}`;
		for (const name of [old, young, "src.cloning-mine"]) {
			mkdirSync(join(room.making, name, ".git"), { recursive: true });
		}

		const { whole } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(true);
		expect(readdirSync(room.making).sort()).toEqual(
			[young, "src.cloning-mine"].sort(),
		);
	});
});

describe("a tree arriving on a room in the work tool's own trees", () => {
	it("is cloned from its origin as on any machine, borrowing nothing of the store", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from, head } = await carriedFrom(made, origin, [TREES, "app"]);

		const { whole, ran } = await arriveOn(made, room, from, {
			reaches: "origin",
		});

		const tree = join(room.home, TREES, "app");
		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(
			existsSync(join(tree, ".git", "objects", "info", "alternates")),
			"it borrows a store",
		).toBe(false);
		expect(
			askedOrigin(ran, from).length,
			"what it asked a remote for",
		).toBeGreaterThan(0);
		expect(existsSync(room.making), "a folder for arriving trees").toBe(false);
	});
});

describe("what stands at a tree's place in a room's shared trees", () => {
	// The folder is every session's on the room, so a tree there is only
	// ever made by its arrival, never written into.
	it("is refused and left as it was where it is another tree of the same origin", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const theirs = await cloneAt(origin, join(room.trees, "app", "src"));
		const { from } = await carriedFrom(made, origin, PLACE);
		const stood = printOf(theirs);

		const { whole, why } = await arriveOn(made, room, from);

		expect(why).toBe(
			`The tree that stands there isn't as it was carried: it is on another branch or commit, or holds work of its own, ${NEVER_WRITTEN} Nor is it put aside for the carried one, so that no tree another may be working in is moved from under it: the work tool's records name no tree there, as of one an arrival made before arrivals wrote any, which stays until a person moves it out of the place.`,
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(printOf(theirs), "everything in what stood there").toBe(stood);
	});

	it("is refused where it is no git tree of its own: a plain folder, an empty one, a worktree or one that shares another's git folder", async () => {
		const { room, from, tree } = await carriedToRoom();
		const none = `What stands there is no git tree of its own, ${NEVER_WRITTEN}`;
		mkdirSync(tree, { recursive: true });

		expect((await arriveOn(made, room, from)).why, "an empty folder").toBe(
			none,
		);

		writeFileSync(join(tree, "theirs.txt"), "another's\n");

		expect((await arriveOn(made, room, from)).why, "a plain folder").toBe(none);
		expect(readdirSync(tree), "what the folder holds").toEqual(["theirs.txt"]);

		writeFileSync(join(tree, ".git"), `gitdir: ${room.store}\n`);

		expect((await arriveOn(made, room, from)).why, "a worktree's file").toBe(
			none,
		);

		rmSync(tree, { recursive: true });
		await arriveOn(made, room, from);
		writeFileSync(join(tree, ".git", "commondir"), `${room.store}\n`);

		const shared = await arriveOn(made, room, from);

		expect(shared.why, "sharing another's git folder").toBe(none);
		expect(shared.whole, "it arrived whole").toBe(false);
	});

	it("is refused where it stands as carried but of another origin", async () => {
		const { room, from, tree } = await carriedToRoom();
		await arriveOn(made, room, from);
		await git(tree, "config", "remote.origin.url", "https://example.com/x.git");

		const { whole, why } = await arriveOn(made, room, from);

		expect(why).toBe(
			`The tree that stands there has another origin, ${NEVER_WRITTEN}`,
		);
		expect(whole, "it arrived whole").toBe(false);
	});

	// A fenced command on the room can write its settings, and the
	// arrival's git reads it outside any fence.
	it("is read without starting the program its settings name to watch its files", async () => {
		const { room, from, tree } = await carriedToRoom();
		await arriveOn(made, room, from);
		const marker = join(folder(made, "started"), "ran");
		await git(tree, "config", "core.fsmonitor", programLeaving(marker));

		const { whole, tree: line } = await arriveOn(made, room, from);

		expect(line).toMatchObject({ did: "fetched" });
		expect(whole, "it arrived whole").toBe(true);
		expect(existsSync(marker), "the program was started").toBe(false);
	});

	it("is refused unread where its settings name a program git would run on its files", async () => {
		const { room, from, tree } = await carriedToRoom();
		await arriveOn(made, room, from);
		const marker = join(folder(made, "started"), "ran");
		await git(tree, "config", "filter.theirs.clean", programLeaving(marker));
		writeFileSync(
			join(tree, ".git", "info", "attributes"),
			"* filter=theirs\n",
		);

		const { whole, why } = await arriveOn(made, room, from);

		expect(why).toMatch(/filter\.theirs\.clean/);
		expect(why).toMatch(
			new RegExp(` So what stands there isn't read, ${NEVER_WRITTEN}$`),
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(existsSync(marker), "the program was started").toBe(false);
	});
});

// What an arrival reads of a tree once it stands, such as the code it
// brought, is read outside any fence too.
describe("a tree in a room's shared trees read once it stands", () => {
	it("is read by git without starting the program its settings name, or writing its index", async () => {
		const { room, from, tree } = await carriedToRoom();
		await arriveOn(made, room, from);
		const marker = join(folder(made, "started"), "ran");
		await git(tree, "config", "core.fsmonitor", programLeaving(marker));
		// Touched, so a plain status would write the index afresh.
		const touched = new Date(Date.now() + 5_000);
		utimesSync(join(tree, "work.txt"), touched, touched);
		const stood = printOf(join(tree, ".git"));

		const reading = readingRoomTree(exec, tree, room);
		const read = await reading("git", ["-C", tree, "status", "--porcelain"]);
		// Any other program is run with its own words alone.
		const other = await reading("printf", ["%s", "as given"]);

		expect(read).toMatchObject({
			code: 0,
			stdout: " M README.md\n?? draft.txt\n",
		});
		expect(other.stdout, "what another program was given").toBe("as given");
		expect(existsSync(marker), "the program was started").toBe(false);
		expect(printOf(join(tree, ".git")), "its git folder").toBe(stood);
	});

	it("runs no git where its settings name a program git would run on its files, and says which", async () => {
		const { room, from, tree } = await carriedToRoom();
		await arriveOn(made, room, from);
		await git(tree, "config", "filter.theirs.clean", "/bin/true");
		const ran: string[] = [];
		const reading = readingRoomTree(
			async (command, args) => {
				ran.push(command);
				return exec(command, args);
			},
			tree,
			room,
		);

		const read = await reading("git", ["-C", tree, "status"]);
		await reading("true", []);

		expect(read).toMatchObject({
			code: 1,
			stdout: "",
			stderr: expect.stringMatching(/filter\.theirs\.clean/u),
		});
		expect(ran, "what was run").toEqual(["true"]);
	});

	it("runs no git where it is no git tree of its own", async () => {
		const { room, tree } = await carriedToRoom();
		mkdirSync(tree, { recursive: true });
		writeFileSync(join(tree, ".git"), `gitdir: ${room.store}\n`);
		const ran: string[] = [];

		const read = await readingRoomTree(
			async (command, args) => {
				ran.push(command);
				return exec(command, args);
			},
			tree,
			room,
		)("git", ["-C", tree, "status"]);

		expect(read).toEqual({
			code: 1,
			stdout: "",
			stderr: "What stands there is no git tree of its own.",
		});
		expect(ran, "what was run").toEqual([]);
	});
});

describe("a tree a room's shared trees don't take", () => {
	// Whatever a link there led to would take the arrival's writes.
	it.each([
		[".pi-work", (trees: string) => join(trees, ".pi-work")],
		[".arriving", (trees: string) => join(trees, ".pi-work", ".arriving")],
	])(
		"is refused where the room's %s is a link, writing nothing through it",
		async (_name, at) => {
			const { room, from } = await carriedToRoom();
			const elsewhere = folder(made, "elsewhere");
			const link = at(room.trees);
			mkdirSync(join(link, ".."), { recursive: true });
			symlinkSync(elsewhere, link);

			const { whole, why } = await arriveOn(made, room, from);

			expect(why).toBe(
				`The room's folder for arriving trees lies past a link at ${link}, which would send what an arrival writes wherever it leads, so no tree is made through it.`,
			);
			expect(whole, "it arrived whole").toBe(false);
			expect(readdirSync(elsewhere), "what the link leads to").toEqual([]);
			expect(visibleIn(room.trees), "in the shared trees").toEqual([]);
		},
	);

	it("is refused where the room's folder for arriving trees can't be made, saying where and why", async () => {
		const { room, from } = await carriedToRoom();
		const under = join(room.trees, "none", "deeper");

		const { whole, why } = await arriveOn(
			made,
			{ ...room, making: join(under, ".arriving") },
			from,
		);

		expect(why).toContain(
			`The room's folder for arriving trees couldn't be made at ${under}: `,
		);
		expect(why).toContain("ENOENT");
		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "in the shared trees").toEqual([]);
	});

	it("is taken out again where its place comes to lead out of the room's trees while it is made", async () => {
		const { room, from } = await carriedToRoom();
		const link = join(room.home, "world", "trees");
		const elsewhere = folder(made, "elsewhere");

		const { whole, why } = await arriveOn(made, room, from, {
			before: (args) => {
				if (!args.includes("checkout")) return;
				rmSync(link);
				symlinkSync(elsewhere, link);
			},
		});

		expect(why).toMatch(/outside the work broker's trees/);
		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "what is left in the trees").toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
		expect(readdirSync(elsewhere), "what its place now leads to").toEqual([]);
	});

	// What stands where a moved link leads is no arrival of this carry:
	// git is never run in it to see.
	it("reads nothing of a folder its place came to lead to outside the room's trees while it was made", async () => {
		const { room, from } = await carriedToRoom();
		const link = join(room.home, "world", "trees");
		const elsewhere = folder(made, "elsewhere");
		mkdirSync(join(elsewhere, "app", "src"), { recursive: true });

		const { whole, why } = await arriveOn(made, room, from, {
			before: (args) => {
				if (!args.includes("checkout")) return;
				rmSync(link);
				symlinkSync(elsewhere, link);
			},
		});

		expect(why).toMatch(/outside the work broker's trees/);
		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "what is left in the trees").toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
		expect(
			readdirSync(join(elsewhere, "app", "src")),
			"what its place now leads to",
		).toEqual([]);
	});

	it("is taken out again where its place comes to lead to another the room would take", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, ["world", "trees", "src"]);
		const link = join(room.home, "world", "trees");

		const { whole, why } = await arriveOn(made, room, from, {
			before: (args) => {
				if (!args.includes("checkout")) return;
				mkdirSync(join(room.trees, "other"));
				rmSync(link);
				symlinkSync(join(room.trees, "other"), link);
			},
		});

		expect(why).toBe(
			"Its place came to lead elsewhere while it was made, so it isn't put there.",
		);
		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "what is left in the trees").toEqual([
			"other",
		]);
		expect(readdirSync(join(room.trees, "other"))).toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});

	it("is taken out again where the folder its src goes in became a link, or came to hold another's work, while it was made", async () => {
		const { room, from } = await carriedToRoom();
		const elsewhere = folder(made, "elsewhere");

		const linked = await arriveOn(made, room, from, {
			before: (args) => {
				if (!args.includes("checkout")) return;
				symlinkSync(elsewhere, join(room.trees, "app"));
			},
		});

		expect(linked.why, "its folder a link").toMatch(
			/outside the work broker's trees/,
		);
		expect(readdirSync(elsewhere), "what the link leads to").toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);

		rmSync(join(room.trees, "app"));
		const filled = await arriveOn(made, room, from, {
			before: (args) => {
				if (!args.includes("checkout")) return;
				mkdirSync(join(room.trees, "app", "other"), { recursive: true });
			},
		});

		expect(filled.why, "its folder filled").toMatch(
			/in a folder that already holds other, which may be another session's/,
		);
		expect(readdirSync(join(room.trees, "app"))).toEqual(["other"]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});

	it.each([
		["a folder holding another's file", ["theirs.txt"]],
		["an empty folder", []],
	])(
		"leaves %s that came to stand at its place while it was made, taking only its own clone out",
		async (_what, held) => {
			const { room, from, tree } = await carriedToRoom();

			const { whole, why } = await arriveOn(made, room, from, {
				before: (args) => {
					if (!args.includes("checkout")) return;
					mkdirSync(tree, { recursive: true });
					for (const name of held) {
						writeFileSync(join(tree, name), "another's\n");
					}
				},
			});

			expect(why).toBe("Something arrived there while it was made.");
			expect(whole, "it arrived whole").toBe(false);
			expect(readdirSync(join(room.trees, "app"))).toEqual(["src"]);
			expect(readdirSync(tree)).toEqual(held);
			expect(readdirSync(room.making), "where it was made").toEqual([]);
		},
	);

	// Two arrivals of one carry, as a mover that asks twice starts.
	it("takes the tree a second arrival of its carry put there while it was made, and lets its own clone go", async () => {
		const { room, from, head, tree } = await carriedToRoom();
		let second: Awaited<ReturnType<typeof arriveOn>> | undefined;

		const first = await arriveOn(made, room, from, {
			before: async (args) => {
				if (!args.includes("checkout") || second !== undefined) return;
				second = await arriveOn(made, room, from, { reaches: "origin" });
			},
		});

		expect(second?.tree, "the one that got there").toMatchObject({
			did: "cloned",
		});
		expect(first.tree, "the one that found it there").toMatchObject({
			did: "fetched",
		});
		expect(first.whole, "it arrived whole").toBe(true);
		expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
		expect(readdirSync(room.making), "where both were made").toEqual([]);
	});

	// Between the last look at its place and the rename into it, where
	// only the look itself can be made to change the room.
	describe("as it is put in place", () => {
		/** Makes the carried tree at its place, `astray` judging the place. */
		async function put(
			carried: Awaited<ReturnType<typeof carriedToRoom>>,
			astray: () => string | undefined,
		) {
			const { room, from, tree } = carried;
			const [handed] = readHandover(doneFileOf(from, SESSION))?.trees ?? [];
			if (handed === undefined) throw new Error("no tree was carried");
			return roomTree(exec, handed, from, tree, room, astray);
		}

		// Two arrivals of one process in one millisecond, or a folder
		// planted under that name: git never works in what it didn't make.
		it("is refused where something stands at the name its clone would take, which is left as it was", async () => {
			const carried = await carriedToRoom();
			const { room } = carried;
			vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
			const theirs = cloningAt(join(room.making, "src"), Date.now());
			mkdirSync(theirs, { recursive: true });
			writeFileSync(join(theirs, "theirs.txt"), "another's\n");

			const unmade = await put(carried, () => undefined);

			expect(unmade).toMatchObject({
				did: "refused",
				why: expect.stringContaining(
					`Its clone couldn't be made at ${theirs}: `,
				),
			});
			expect(readdirSync(theirs)).toEqual(["theirs.txt"]);
			expect(visibleIn(room.trees), "in the shared trees").toEqual([]);
		});

		// Another arrival of the same carry won the rename.
		it("takes the tree as carried that came to stand at its place after the last look, letting its own clone go", async () => {
			const carried = await carriedToRoom();
			const { room, from, tree, head } = carried;
			await arriveOn(made, room, from);
			const aside = join(folder(made, "aside"), "src");
			renameSync(tree, aside);

			const found = await put(carried, () => {
				renameSync(aside, tree);
				return undefined;
			});

			expect(found).toEqual({ did: "fetched" });
			expect(await git(tree, "rev-parse", "HEAD")).toBe(head);
			expect(readdirSync(room.making), "where it was made").toEqual([]);
		});

		it("goes nowhere a link leads that was put at its folder after the last look", async () => {
			const carried = await carriedToRoom();
			const elsewhere = folder(made, "elsewhere");
			const app = join(carried.room.trees, "app");
			let looks = 0;

			const put1 = await put(carried, () => {
				looks += 1;
				if (looks > 1) return "Its place came to lead elsewhere.";
				symlinkSync(elsewhere, app);
				return undefined;
			});

			expect(put1).toEqual({
				did: "refused",
				why: `It couldn't be put in place: ${app} ${NOT_HELD}`,
			});
			expect(looks, "it was put nowhere, so no look follows").toBe(1);
			expect(readdirSync(elsewhere), "what the link leads to").toEqual([]);
			expect(readdirSync(carried.room.making), "where it was made").toEqual([]);
		});

		it("takes out the folder it made for its src where it couldn't be put there", async () => {
			const carried = await carriedToRoom();
			const { room } = carried;

			const unput = await put(carried, () => {
				for (const clone of readdirSync(room.making)) {
					rmSync(join(room.making, clone), { recursive: true });
				}
				return undefined;
			});

			expect(unput).toMatchObject({
				did: "refused",
				why: expect.stringMatching(/^It couldn't be put in place: .*ENOENT/),
			});
			expect(visibleIn(room.trees), "in the shared trees").toEqual([]);
		});

		it("leaves the folder for its src where another's work came to lie in it as it failed", async () => {
			const carried = await carriedToRoom();
			const { room } = carried;

			const unput = await put(carried, () => {
				for (const clone of readdirSync(room.making)) {
					rmSync(join(room.making, clone), { recursive: true });
				}
				mkdirSync(join(room.trees, "app", "other"), { recursive: true });
				return undefined;
			});

			expect(unput).toMatchObject({ did: "refused" });
			expect(readdirSync(join(room.trees, "app"))).toEqual(["other"]);
		});

		// Only a folder it made itself is its to take out.
		it("leaves the folder for its src where that stood before it, empty though it is", async () => {
			const carried = await carriedToRoom();
			const { room } = carried;

			const unput = await put(carried, () => {
				for (const clone of readdirSync(room.making)) {
					rmSync(join(room.making, clone), { recursive: true });
				}
				mkdirSync(join(room.trees, "app"));
				return undefined;
			});

			expect(unput).toMatchObject({ did: "refused" });
			expect(visibleIn(room.trees), "in the shared trees").toEqual(["app"]);
			expect(readdirSync(join(room.trees, "app"))).toEqual([]);
		});
	});

	it("makes no folder in the shared trees for a tree it refuses", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, PLACE, async (tree) => {
			await commit(tree, "newer.txt", "pushed after the store's fetch\n");
			await git(tree, "push", "-q", "origin", "main");
		});

		const { whole } = await arriveOn(made, room, from);

		expect(whole, "it arrived whole").toBe(false);
		expect(visibleIn(room.trees), "in the shared trees").toEqual([]);
		expect(readdirSync(room.making), "where it was made").toEqual([]);
	});
});
