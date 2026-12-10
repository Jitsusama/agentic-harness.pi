/**
 * What a session holds that a room wouldn't take, judged where it
 * stands, before a carry there ends it: a room takes a tree directly
 * within the work broker's trees, or at the place under home that on
 * a room leads into the trees its sessions share, so any other keeps
 * its session here, named, and a carry to a machine that is no room
 * is never held by it.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	takesSaid,
	UNREAD,
	UNSAID,
} from "../../../../lib/internal/carry/arrival-takes.ts";
import {
	type LeavingFrom,
	refusesRooms,
	roomRefuses,
	roomRefusesCarry,
	roomRefusesOrdered,
	toThePerson,
} from "../../../../lib/internal/carry/room-takes.ts";
import { git } from "../../../support/git-fixture.ts";
import { bareOrigin, cloneAt, exec, removeAll } from "./support/machines.ts";

const ROOM = "v2s-gcp-provider-lane-1";

let root: string;
let here: LeavingFrom;
/** A tree the broker cut, which a room takes. */
let cut: string;
/** A checkout under home's src, which no room takes. */
let checkout: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "room-takes-"));
	const home = join(root, "home");
	const trees = join(home, ".local", "state", "pi", "work", "trees");
	here = { home, trees };
	cut = join(trees, "cut");
	checkout = join(home, "src", "app");
	mkdirSync(cut, { recursive: true });
	mkdirSync(checkout, { recursive: true });
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A folder standing at `path`, as a tree a carry would take does. */
function standing(path: string): string {
	mkdirSync(path, { recursive: true });
	return path;
}

describe("a carry to a room", () => {
	it("isn't refused for a session holding no tree, or only trees the broker cut", () => {
		expect(roomRefuses(ROOM, [], here), "no tree").toBeUndefined();
		expect(roomRefuses(ROOM, [cut], here), "a cut tree").toBeUndefined();
	});

	it("is refused for a tree under home's src, named as it lies under home", () => {
		expect(roomRefuses(ROOM, [cut, checkout], here)).toBe(
			`it holds ~/src/app, which ${ROOM} doesn't take`,
		);
	});

	it("isn't refused for a tree at home's world/trees, by its name or as its src, which a room makes in its shared trees", () => {
		const whole = standing(join(here.home, "world", "trees", "root"));
		const src = standing(join(here.home, "world", "trees", "app", "src"));

		expect(roomRefuses(ROOM, [whole], here), "by its name").toBeUndefined();
		expect(roomRefuses(ROOM, [src], here), "as its src").toBeUndefined();
		expect(
			roomRefuses(ROOM, [cut, whole, src], here),
			"beside a cut tree",
		).toBeUndefined();
	});

	it("is refused for a place under home's world that a room's shared trees don't take", () => {
		const trees = join(here.home, "world", "trees");
		const refused = (path: string) => roomRefuses(ROOM, [standing(path)], here);

		expect(refused(join(trees, ".app", "src")), "a hidden name").toBe(
			`it holds ~/world/trees/.app/src, which ${ROOM} doesn't take`,
		);
		expect(refused(join(trees, ".app")), "a hidden tree").toBe(
			`it holds ~/world/trees/.app, which ${ROOM} doesn't take`,
		);
		expect(refused(join(trees, "app", "lib")), "no src").toBe(
			`it holds ~/world/trees/app/lib, which ${ROOM} doesn't take`,
		);
		expect(refused(join(trees, "app", "src", "lib")), "deeper").toBe(
			`it holds ~/world/trees/app/src/lib, which ${ROOM} doesn't take`,
		);
		expect(refused(trees), "the trees folder itself").toBe(
			`it holds ~/world/trees, which ${ROOM} doesn't take`,
		);
		expect(refused(join(here.home, "world", "app", "src")), "beside").toBe(
			`it holds ~/world/app/src, which ${ROOM} doesn't take`,
		);
		expect(
			refused(join(here.home, "src", "world", "trees", "app")),
			"under another folder of home",
		).toBe(`it holds ~/src/world/trees/app, which ${ROOM} doesn't take`);
	});

	// A done file names a tree as it is written under home, and a room
	// puts it at that name under its own, whatever it led to here.
	it("judges a place at home's world/trees by its name, though a link here leads it elsewhere", () => {
		mkdirSync(join(here.home, "world", "trees"), { recursive: true });
		symlinkSync(checkout, join(here.home, "world", "trees", "linked"));

		expect(
			roomRefuses(ROOM, [join(here.home, "world", "trees", "linked")], here),
		).toBeUndefined();
	});

	// A room's home reaches its shared trees through a link, and a pi
	// there files the tree it takes up as the link leads: one folder
	// under two records, which is one tree, and one a room takes.
	it("isn't refused for a tree its records also spell as home's link leads, whichever comes first", () => {
		const disk = join(root, "disk", "trees");
		const led = standing(join(disk, "app", "src"));
		mkdirSync(join(here.home, "world"), { recursive: true });
		symlinkSync(disk, join(here.home, "world", "trees"));
		const named = join(here.home, "world", "trees", "app", "src");

		expect(roomRefuses(ROOM, [named, led], here)).toBeUndefined();
		expect(roomRefuses(ROOM, [led, named], here)).toBeUndefined();
	});

	// A room's work tool cuts a tree in the shared trees and records it
	// by where it lies on the room's disk alone: each session working in
	// such a repository holds one, which a room makes all the same.
	it("isn't refused for a tree its records spell only as home's link leads, by its name or as its src", () => {
		const disk = join(root, "disk", "trees");
		const led = standing(join(disk, "app", "src"));
		const whole = standing(join(disk, "whole"));
		mkdirSync(join(here.home, "world"), { recursive: true });
		symlinkSync(disk, join(here.home, "world", "trees"));

		expect(roomRefuses(ROOM, [led], here), "as its src").toBeUndefined();
		expect(roomRefuses(ROOM, [whole], here), "by its name").toBeUndefined();
		expect(refusesRooms([led, whole], here), "from afar").toBeUndefined();
	});

	it("is refused for one lying deeper there, named as home's link reaches it, and for one under a hidden name, named as it stands", () => {
		const disk = join(root, "disk", "trees");
		const deeper = standing(join(disk, "app", "src", "lib"));
		const hidden = standing(join(disk, ".app", "src"));
		mkdirSync(join(here.home, "world"), { recursive: true });
		symlinkSync(disk, join(here.home, "world", "trees"));

		expect(roomRefuses(ROOM, [deeper], here), "deeper").toBe(
			`it holds ~/world/trees/app/src/lib, which ${ROOM} doesn't take`,
		);
		expect(roomRefuses(ROOM, [hidden], here), "hidden").toBe(
			`it holds ${hidden}, which ${ROOM} doesn't take`,
		);
	});

	it("is refused for a tree outside home that no link of home's trees leads to", () => {
		const disk = join(root, "disk", "trees");
		const beside = standing(join(root, "disk", "other", "app", "src"));
		mkdirSync(join(here.home, "world"), { recursive: true });
		mkdirSync(disk, { recursive: true });
		symlinkSync(disk, join(here.home, "world", "trees"));

		expect(roomRefuses(ROOM, [beside], here)).toBe(
			`it holds ${beside}, which ${ROOM} doesn't take`,
		);
	});

	it("names the first it wouldn't take and counts the rest", () => {
		const other = standing(join(here.home, "src", "other"));
		const outside = standing(join(root, "elsewhere"));

		expect(roomRefuses(ROOM, [checkout, cut, other, outside], here)).toBe(
			`it holds ~/src/app and 2 more, which ${ROOM} doesn't take`,
		);
	});

	it("is refused for what the room would refuse within the broker's trees too", () => {
		const hidden = standing(join(here.trees, ".cut"));
		const within = standing(join(cut, "lib"));
		symlinkSync(checkout, join(here.trees, "out"));

		expect(roomRefuses(ROOM, [hidden], here), "a hidden name").toMatch(
			/^it holds ~\/\.local\/state\/pi\/work\/trees\/\.cut, which /,
		);
		expect(roomRefuses(ROOM, [within], here), "inside another tree").toMatch(
			/^it holds .*\/cut\/lib, which /,
		);
		expect(
			roomRefuses(ROOM, [join(here.trees, "out")], here),
			"a link out of the trees",
		).toMatch(/^it holds .*\/trees\/out, which /);
	});

	it("says a tree's name on one line, whatever its folder is called", () => {
		const odd = standing(join(here.home, "src", "an\nodd\tname"));

		expect(roomRefuses(ROOM, [odd], here)).toBe(
			`it holds ~/src/an odd name, which ${ROOM} doesn't take`,
		);
	});

	// A room is known by how its name opens, so the rest of one a
	// caller never checked may hold anything.
	it("says the room's name on one line too", () => {
		expect(roomRefuses(`${ROOM}\nand more`, [checkout], here)).toBe(
			`it holds ~/src/app, which ${ROOM} and more doesn't take`,
		);
	});
});

describe("a carry to a machine that is no room", () => {
	it("is never refused for where its trees lie", () => {
		expect(roomRefuses("laptop", [checkout], here)).toBeUndefined();
	});

	it("asks git nothing of them", async () => {
		const asked: string[] = [];
		const counting: typeof exec = (command, args) => {
			asked.push(command);
			return exec(command, args);
		};

		expect(
			await roomRefusesCarry("laptop", [checkout], counting, here),
		).toBeUndefined();
		expect(asked).toEqual([]);
	});
});

// A carry names a room only the trees it takes, and it leaves here a
// tree gone from this machine or on no branch (carry-away.ts), so
// neither keeps a session from a room.
describe("a tree a carry leaves here", () => {
	const made: string[] = [];
	afterEach(() => removeAll(made));

	it("is no reason to refuse a room where it is gone from this machine", () => {
		const gone = join(here.home, "src", "gone");

		expect(roomRefuses(ROOM, [gone], here), "a carry").toBeUndefined();
		expect(refusesRooms([gone], here), "said from afar").toBeUndefined();
	});

	it("is no reason to refuse a room where it is on no branch, and is one once it is on a branch", async () => {
		const tree = await cloneAt(await bareOrigin(made), checkout);
		await git(tree, "checkout", "-q", "--detach");
		const detached = await roomRefusesCarry(ROOM, [tree], exec, here);
		await git(tree, "checkout", "-q", "main");

		expect(detached, "on no branch").toBeUndefined();
		expect(await roomRefusesCarry(ROOM, [tree], exec, here), "on main").toBe(
			`it holds ~/src/app, which ${ROOM} doesn't take`,
		);
	});

	it("still counts the trees that go beside it", async () => {
		const tree = await cloneAt(await bareOrigin(made), checkout);
		await git(tree, "checkout", "-q", "--detach");
		const other = join(here.home, "src", "lib");
		mkdirSync(other, { recursive: true });

		expect(await roomRefusesCarry(ROOM, [tree, other], exec, here)).toBe(
			`it holds ~/src/lib, which ${ROOM} doesn't take`,
		);
	});
});

// A leaving machine can't see a room, and a room whose pi-carry is
// older than its harness refuses a tree bound for its shared trees
// once the session has ended here. So the room says what its
// pi-carry takes, its node's order carries that word, and the session
// is kept here, running, where the word doesn't say such a tree is
// made.
describe("a carry whose order holds the room's word on what its arrival takes", () => {
	const made: string[] = [];
	afterEach(() => removeAll(made));

	/** What every refusal by the word says of such a tree. */
	const ONLY_SAID = `which ${ROOM} makes in the trees its sessions share only with a pi-carry that says so`;

	/** A disk whose marks are a room's, or not. */
	const said = (room: boolean) => takesSaid({ isFolder: () => room });

	/** A tree on a branch at home's world/trees, as a room's own lies. */
	const shared = async (name = "app") =>
		cloneAt(
			await bareOrigin(made),
			join(here.home, "world", "trees", name, "src"),
		);

	it("is refused for a tree bound for the room's shared trees where the room said nothing", async () => {
		const tree = await shared();

		expect(
			await roomRefusesOrdered(
				{ to: ROOM, takes: UNSAID },
				[cut, tree],
				exec,
				here,
			),
		).toBe(
			`it holds ~/world/trees/app/src, ${ONLY_SAID}, and the room declared nothing of its pi-carry: \`pi-carry takes\`, run there, prints what to declare`,
		);
	});

	// An empty word is one the node wrote, so it is no order from a
	// node that writes none, which would go as before.
	it("is refused the same for an empty word", async () => {
		const tree = await shared();

		expect(
			await roomRefusesOrdered({ to: ROOM, takes: "" }, [tree], exec, here),
		).toMatch(/and the room declared nothing of its pi-carry: /);
	});

	// What mends it lies with whatever wrote the word, a node or a
	// later pi-carry, so it isn't said as a room that declared none.
	it.each([
		["one its order couldn't keep", UNREAD],
		["one of a later shape", '{"takes":2,"roomTrees":true}'],
	])(
		"is refused for it where the word that came is %s, saying it can't be read",
		async (_, takes) => {
			const tree = await shared();

			expect(
				await roomRefusesOrdered({ to: ROOM, takes }, [tree], exec, here),
			).toBe(
				`it holds ~/world/trees/app/src, ${ONLY_SAID}, and what came as the room's word is no line this harness reads, which lies with the node's copy of the word or with a pi-carry there of another making than this harness: \`pi-carry takes\`, run there, prints the line to hold it against`,
			);
		},
	);

	// A room's own work tool records such a tree by where it lies on
	// the room's disk alone, which home's link leads to: the tree a
	// session leaving one room for another holds.
	it("is refused for a tree its records spell as home's link leads, once, however often it is recorded", async () => {
		const disk = join(root, "disk", "trees");
		const led = await cloneAt(await bareOrigin(made), join(disk, "app", "src"));
		mkdirSync(join(here.home, "world"), { recursive: true });
		symlinkSync(disk, join(here.home, "world", "trees"));
		const named = join(here.home, "world", "trees", "app", "src");
		const going = { to: ROOM, takes: UNSAID };
		const refused = `it holds ~/world/trees/app/src, ${ONLY_SAID}, and the room declared nothing of its pi-carry: \`pi-carry takes\`, run there, prints what to declare`;

		expect(await roomRefusesOrdered(going, [led], exec, here)).toBe(refused);
		expect(
			await roomRefusesOrdered(going, [led, named], exec, here),
			"by both spellings",
		).toBe(refused);
		expect(
			await roomRefusesOrdered(
				{ to: ROOM, takes: said(true) },
				[led],
				exec,
				here,
			),
			"where the room says it makes one",
		).toBeUndefined();
	});

	it("is refused for it where the room's pi-carry says it makes no such tree", async () => {
		const tree = await shared();

		expect(
			await roomRefusesOrdered(
				{ to: ROOM, takes: said(false) },
				[tree],
				exec,
				here,
			),
		).toBe(
			`it holds ~/world/trees/app/src, ${ONLY_SAID}, and the room's pi-carry says it makes none, as a line printed before the room's shared trees stood does: \`pi-carry takes\`, run there again, prints what holds now`,
		);
	});

	it("goes where the room's pi-carry says it makes such a tree", async () => {
		const tree = await shared();

		expect(
			await roomRefusesOrdered(
				{ to: ROOM, takes: said(true) },
				[cut, tree],
				exec,
				here,
			),
		).toBeUndefined();
	});

	// A node from before the word wrote none: judged as it always was.
	it("goes as before where its order holds no word", async () => {
		const tree = await shared();

		expect(
			await roomRefusesOrdered({ to: ROOM }, [cut, tree], exec, here),
		).toBeUndefined();
	});

	// Every pi-carry puts a tree in the work broker's trees.
	it("is never refused by the word for a tree the broker cut", async () => {
		expect(
			await roomRefusesOrdered({ to: ROOM, takes: UNSAID }, [cut], exec, here),
		).toBeUndefined();
	});

	it("isn't refused for a tree the carry leaves here, on no branch or gone", async () => {
		const tree = await shared();
		await git(tree, "checkout", "-q", "--detach");
		const gone = join(here.home, "world", "trees", "gone", "src");

		expect(
			await roomRefusesOrdered(
				{ to: ROOM, takes: UNSAID },
				[tree, gone],
				exec,
				here,
			),
		).toBeUndefined();
	});

	it("says the first such tree and counts the rest", async () => {
		const one = await shared();
		const other = await shared("lib");

		expect(
			await roomRefusesOrdered(
				{ to: ROOM, takes: UNSAID },
				[one, other],
				exec,
				here,
			),
		).toMatch(/^it holds ~\/world\/trees\/app\/src and 1 more, which /);
	});

	// What no room takes is said first, as it always was: the word
	// changes nothing a room's name alone already refuses.
	it("says a tree no room takes before the room's word", async () => {
		const tree = await shared();

		expect(
			await roomRefusesOrdered(
				{ to: ROOM, takes: UNSAID },
				[tree, checkout],
				exec,
				here,
			),
		).toBe(`it holds ~/src/app, which ${ROOM} doesn't take`);
	});

	it("asks nothing of a machine that is no room, whatever word came", async () => {
		const tree = await shared();

		expect(
			await roomRefusesOrdered(
				{ to: "laptop", takes: UNSAID },
				[tree],
				exec,
				here,
			),
		).toBeUndefined();
	});
});

// A done file names a tree by where it lies under home, and a room
// puts it there under its own, so one lying outside home has no place
// a room could be told.
describe("a tree the broker cut outside home", () => {
	it("is refused for a room, named as it stands", () => {
		const outside = { home: here.home, trees: join(root, "state", "trees") };
		const tree = join(outside.trees, "cut");
		mkdirSync(tree, { recursive: true });

		expect(roomRefuses(ROOM, [tree], outside)).toBe(
			`it holds ${tree}, which ${ROOM} doesn't take`,
		);
	});

	// A room whose home lies off its disk keeps the broker's trees in a
	// hidden folder of the shared trees, which home's link reaches too.
	// Another room keeps its own elsewhere and takes no hidden name, so
	// such a tree arrives nowhere: refused here, while the session runs.
	it("is refused for a room where it lies in a hidden folder of the shared trees", () => {
		const disk = join(root, "disk", "trees");
		const lane = {
			home: here.home,
			trees: join(disk, ".work", "lane", "trees"),
		};
		const tree = standing(join(lane.trees, "cut"));
		mkdirSync(join(here.home, "world"), { recursive: true });
		symlinkSync(disk, join(here.home, "world", "trees"));

		expect(roomRefuses(ROOM, [tree], lane)).toBe(
			`it holds ${tree}, which ${ROOM} doesn't take`,
		);
		expect(refusesRooms([tree], lane), "from afar").toBe(
			`it holds ${tree}, which no room takes`,
		);
	});
});

// The reason alone names no way on, and the person asked for the carry.
describe("a refusal said to the person", () => {
	// Nothing releases a tree a carry made here, so a way on that the
	// work tool refuses is no way on: it names what a carry leaves here.
	it("says what a room takes and what frees each kind of tree, after the reason as it stands", () => {
		const why = roomRefuses(ROOM, [checkout], here) ?? "";

		expect(toThePerson(why)).toBe(
			`it holds ~/src/app, which ${ROOM} doesn't take. A room takes only a tree the work tool cut, or one at ~/world/trees by its name or as its src. Move its work into one of those and release that tree; one a carry made here nothing releases, and a carry leaves it here, keeping no session back, once it is on no branch (\`git switch --detach\` in it) or its folder is moved away. Then Carry again`,
		);
	});
});

describe("what a session says of rooms", () => {
	it("says nothing while every tree it holds is one a room takes", () => {
		expect(refusesRooms([], here), "no tree").toBeUndefined();
		expect(refusesRooms([cut], here), "a cut tree").toBeUndefined();
		expect(
			refusesRooms(
				[standing(join(here.home, "world", "trees", "app", "src"))],
				here,
			),
			"a tree at home's world/trees",
		).toBeUndefined();
		expect(
			refusesRooms([cut], here, [
				standing(join(here.home, "world", "trees", "lib")),
			]),
			"a tree of its quest at home's world/trees",
		).toBeUndefined();
	});

	it("says the tree no room takes, as a carry there would be refused", () => {
		expect(refusesRooms([cut, checkout], here)).toBe(
			"it holds ~/src/app, which no room takes",
		);
	});

	it("counts the rest where it holds several", () => {
		const other = standing(join(here.home, "src", "other"));

		expect(refusesRooms([checkout, other], here)).toBe(
			"it holds ~/src/app and 1 more, which no room takes",
		);
	});

	// A carry takes its quest's trees with it, and all or none, so one
	// of those no room takes keeps the session here as its own would.
	it("says the tree of its quest no room takes, where every tree of its own is taken", () => {
		const other = standing(join(here.home, "src", "other"));

		expect(refusesRooms([cut], here, [cut, checkout, other])).toBe(
			"its quest holds ~/src/app and 1 more, which no room takes, and a carry takes its quest's trees too",
		);
		expect(
			refusesRooms([], here, [cut]),
			"a quest whose trees a room takes",
		).toBeUndefined();
		expect(
			refusesRooms([], here, [join(here.home, "src", "gone")]),
			"a tree of its quest gone from here",
		).toBeUndefined();
	});

	it("says its own tree first, where its quest holds another", () => {
		const other = standing(join(here.home, "src", "other"));

		expect(refusesRooms([checkout], here, [other])).toBe(
			"it holds ~/src/app, which no room takes",
		);
	});
});
