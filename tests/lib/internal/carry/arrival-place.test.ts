/**
 * Where an arriving carry may put a tree, over real folders and links:
 * directly within the broker's trees, or under home's src and world
 * where no dot hides a part and no checkout lies above, and nowhere
 * else, however a link leads.
 */

import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	placeJudged,
	placeRefused,
	ROOM_CHECKOUT_ROOTS,
	roomSharesPlace,
} from "../../../../lib/internal/carry/arrival-place.ts";

let root: string;
let home: string;
let trees: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "arrival-place-"));
	home = join(root, "home");
	trees = join(home, ".local", "state", "pi", "work", "trees");
	mkdirSync(trees, { recursive: true });
	mkdirSync(join(home, "src"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("where an arriving carry may put a tree", () => {
	it("takes a tree directly within the broker's trees, though a dot hides the folder they're in", () => {
		expect(placeRefused(join(trees, "cut"), home, trees)).toBeUndefined();
	});

	it("refuses a hidden name in the trees, or a place inside another tree there", () => {
		mkdirSync(join(trees, "live"));
		expect(
			placeRefused(join(trees, ".cut"), home, trees),
			"a hidden name",
		).toMatch(/under a hidden name in the work broker's trees/);
		expect(
			placeRefused(join(trees, "live", ".pi", "extensions", "x"), home, trees),
			"in another tree's settings",
		).toMatch(/inside another of the work broker's trees/);
		expect(
			placeRefused(join(trees, "live", "lib"), home, trees),
			"in another tree at all",
		).toMatch(/inside another of the work broker's trees/);
	});

	it("takes the broker's trees reached through a link, made or not", () => {
		const state = join(root, "state");
		mkdirSync(state);
		const linked = join(home, "linked-state");
		symlinkSync(state, linked);
		const unmade = join(linked, "work", "trees");

		expect(
			placeRefused(join(unmade, "cut"), home, unmade),
			"trees not made yet, under a link",
		).toBeUndefined();
		mkdirSync(unmade, { recursive: true });
		expect(
			placeRefused(join(state, "work", "trees", "cut"), home, unmade),
			"the place written past the link",
		).toBeUndefined();
	});

	it("refuses a place in the trees that a link leads out of them", () => {
		symlinkSync(join(home, ".pi-agent"), join(trees, "out"));
		mkdirSync(join(home, ".pi-agent"));

		expect(placeRefused(join(trees, "out", "x"), home, trees)).toMatch(
			/outside the work broker's trees/,
		);
	});

	it("takes a folder under src or world, made or not, below folders not yet made", () => {
		expect(
			placeRefused(join(home, "src", "app"), home, trees),
			"src",
		).toBeUndefined();
		expect(
			placeRefused(join(home, "world", "trees", "root", "src"), home, trees),
			"world, below folders not yet made",
		).toBeUndefined();
		mkdirSync(join(home, "src", "here"));
		expect(
			placeRefused(join(home, "src", "here"), home, trees),
			"already there",
		).toBeUndefined();
	});

	it("refuses an unhidden folder that may load code, home itself, and outside home", () => {
		for (const place of [
			join(home, "bin", "app"),
			join(home, "node_modules", "app"),
			join(home, "Library", "LaunchAgents", "app"),
			join(home, "app"),
			join(home, "src"),
			home,
			join(root, "elsewhere", "app"),
		]) {
			expect(placeRefused(place, home, trees), place).toMatch(
				/outside the work broker's trees at .* and the folders checkouts go in, ~\/src and ~\/world/,
			);
		}
	});

	it("refuses a hidden folder under src", () => {
		expect(placeRefused(join(home, "src", ".hooks", "x"), home, trees)).toMatch(
			/in a hidden folder/,
		);
	});

	it("refuses a place inside a checkout already there", () => {
		mkdirSync(join(home, "src", "harness", "extensions"), { recursive: true });
		writeFileSync(join(home, "src", "harness", ".git"), "gitdir: elsewhere\n");

		expect(
			placeRefused(
				join(home, "src", "harness", "extensions", "x"),
				home,
				trees,
			),
		).toMatch(
			new RegExp(`inside the checkout at ${join(home, "src", "harness")}`),
		);
		expect(
			placeRefused(join(home, "src", "harness"), home, trees),
			"the checkout itself is its own place",
		).toBeUndefined();
	});

	it("refuses where a link leads out, judged past every part not yet made", () => {
		mkdirSync(join(home, ".config"));
		symlinkSync(join(home, ".config"), join(home, "src", "settings"));
		symlinkSync(root, join(home, "src", "out"));
		symlinkSync(join(home, "bin"), join(home, "src", "tools"));

		expect(
			placeRefused(join(home, "src", "settings", "a", "b"), home, trees),
			"into a hidden folder, two parts below",
		).toMatch(/outside the work broker's trees/);
		expect(
			placeRefused(join(home, "src", "out", "a", "b"), home, trees),
			"out of home, two parts below",
		).toMatch(/outside the work broker's trees/);
		expect(
			placeRefused(join(home, "src", "tools", "app"), home, trees),
			"a link that leads nowhere",
		).toMatch(/through a link that leads nowhere/);
	});

	it("judges the place itself where it is a link", () => {
		symlinkSync(join(home, ".config"), join(home, "src", "app"));
		mkdirSync(join(home, ".config"));

		expect(placeRefused(join(home, "src", "app"), home, trees)).toMatch(
			/outside the work broker's trees/,
		);
	});
});

describe("where a tree may be put with a room's checkout roots, which are none", () => {
	const onRoom = (path: string) =>
		placeRefused(path, home, trees, ROOM_CHECKOUT_ROOTS);

	it("takes a tree directly within the broker's trees, as anywhere", () => {
		expect(onRoom(join(trees, "cut"))).toBeUndefined();
	});

	it("refuses a folder under src or world, real folders though they are, naming no folder checkouts go in", () => {
		for (const place of [
			join(home, "src", "app"),
			join(home, "world", "trees", "root"),
		]) {
			const why = onRoom(place);

			expect(why, place).toMatch(
				/outside the work broker's trees at .*, the one place a room takes a tree, so it isn't put there\.$/,
			);
			expect(why, place).not.toMatch(/~\/src/);
		}
	});

	it("refuses in the broker's trees what it refuses anywhere", () => {
		mkdirSync(join(trees, "live"));

		expect(onRoom(join(trees, ".cut")), "a hidden name").toMatch(
			/under a hidden name in the work broker's trees/,
		);
		expect(onRoom(join(trees, "live", "lib")), "in another tree").toMatch(
			/inside another of the work broker's trees/,
		);
	});
});

describe("where a room takes a tree in the trees folder its sessions share", () => {
	let shared: string;
	/** A place as a done file names it, through home's link to the trees. */
	const linked = (...parts: string[]) => join(home, "world", "trees", ...parts);
	const onRoom = (path: string) =>
		placeRefused(path, home, trees, ROOM_CHECKOUT_ROOTS, shared);

	beforeEach(() => {
		shared = join(root, "room", "trees");
		mkdirSync(shared, { recursive: true });
		mkdirSync(join(home, "world"));
		symlinkSync(shared, linked());
	});

	it("takes a tree directly within it, or as the src of a folder there, however it is written", () => {
		expect(onRoom(linked("app")), "a tree, through the link").toBeUndefined();
		expect(onRoom(linked("app", "src")), "a src").toBeUndefined();
		expect(onRoom(join(shared, "app", "src")), "as it lies").toBeUndefined();
	});

	it("refuses a hidden name, a part that isn't src, a deeper place and the folder itself", () => {
		expect(onRoom(linked(".pi-work")), "a hidden tree").toMatch(
			/under a hidden name in the room's shared trees/,
		);
		expect(onRoom(linked(".pi-work", "src")), "a hidden folder").toMatch(
			/under a hidden name in the room's shared trees/,
		);
		expect(onRoom(linked("app", "lib")), "a part that isn't src").toMatch(
			/inside a folder of the room's shared trees, not a tree there or its src/,
		);
		expect(onRoom(linked("app", "src", "x")), "deeper").toMatch(
			/inside a folder of the room's shared trees, not a tree there or its src/,
		);
		expect(onRoom(linked()), "the folder itself").toMatch(
			/outside the work broker's trees/,
		);
	});

	it("refuses a src in a folder that is a checkout, or that holds anything but the tree", () => {
		mkdirSync(join(shared, "seat", ".git"), { recursive: true });
		mkdirSync(join(shared, "lane", "clone"), { recursive: true });
		mkdirSync(join(shared, "left"));
		mkdirSync(join(shared, "again", "src"), { recursive: true });
		mkdirSync(join(shared, "making", "src.cloning-12-34"), {
			recursive: true,
		});
		mkdirSync(join(shared, "named", "src.cloning-mine"), { recursive: true });
		mkdirSync(join(shared, "other", "lib.cloning-12-34"), { recursive: true });
		writeFileSync(join(shared, "file"), "no folder\n");

		expect(onRoom(linked("seat", "src")), "in a checkout").toMatch(
			/inside the checkout at .*seat, where a tree may be read as its settings or code/,
		);
		expect(onRoom(linked("lane", "src")), "beside another's work").toMatch(
			/in a folder that already holds clone, which may be another session's/,
		);
		expect(onRoom(linked("left", "src")), "an empty folder").toBeUndefined();
		expect(onRoom(linked("again", "src")), "its own src").toBeUndefined();
		// An arrival makes its clone in a folder of the room's own, so one
		// lying here is no arrival's.
		expect(onRoom(linked("making", "src")), "beside a clone").toMatch(
			/in a folder that already holds src\.cloning-12-34, which may be another session's/,
		);
		expect(onRoom(linked("named", "src")), "named like a clone").toMatch(
			/in a folder that already holds src\.cloning-mine, which may be another session's/,
		);
		expect(onRoom(linked("other", "src")), "another tree's clone").toMatch(
			/in a folder that already holds lib\.cloning-12-34, which may be another session's/,
		);
		expect(onRoom(linked("file", "src")), "in a file").toMatch(
			/in what can't be read as a folder, so what it holds can't be told/,
		);
	});

	// As a room lays them: the work tool's trees in a hidden folder of
	// the shared ones, a lane's own.
	it("takes a tree in the broker's trees where those lie inside it, by the broker's rule", () => {
		const lane = join(shared, ".pi-work", "lane", "trees");
		mkdirSync(join(lane, "live"), { recursive: true });
		const inLane = (path: string) =>
			placeJudged(path, home, lane, ROOM_CHECKOUT_ROOTS, shared);

		expect(inLane(join(lane, "cut")), "a tree of the lane's").toEqual({
			lies: "broker",
			at: join(lane, "cut"),
		});
		expect(inLane(join(lane, "live", "src")), "deeper").toMatchObject({
			refused: expect.stringMatching(
				/inside another of the work broker's trees/,
			),
		});
		expect(inLane(linked("app", "src")), "a shared tree").toEqual({
			lies: "room",
			at: join(shared, "app", "src"),
		});
	});

	it("names the room's shared trees among the places it takes", () => {
		const outside = join(root, "elsewhere", "app");

		expect(onRoom(outside)).toBe(
			`Its done file places it at ${outside}, outside the work broker's trees at ${trees} and a tree or its src in the room's shared trees at ${shared}, so it isn't put there.`,
		);
		expect(placeRefused(outside, home, trees, undefined, shared)).toBe(
			`Its done file places it at ${outside}, outside the work broker's trees at ${trees}, a tree or its src in the room's shared trees at ${shared} and the folders checkouts go in, ~/src and ~/world, so it isn't put there.`,
		);
	});

	it("judges the place as its links lead, never by what home's link is named", () => {
		const elsewhere = join(root, "elsewhere");
		mkdirSync(elsewhere);
		rmSync(linked());
		symlinkSync(elsewhere, linked());
		mkdirSync(join(home, ".config"));
		symlinkSync(join(home, ".config"), join(shared, "out"));

		expect(onRoom(linked("app", "src")), "home's link aimed away").toMatch(
			/outside the work broker's trees/,
		);
		expect(onRoom(join(shared, "out", "src")), "a link in the trees").toMatch(
			/outside the work broker's trees/,
		);
		expect(onRoom(join(shared, "out")), "a link as the tree").toMatch(
			/outside the work broker's trees/,
		);
	});

	it("takes the shared trees named through a link, and leaves a place within home to home's own rule", () => {
		expect(
			placeRefused(linked("app"), home, trees, ROOM_CHECKOUT_ROOTS, linked()),
			"named through home's link",
		).toBeUndefined();
		// A home that itself lies within the trees named.
		expect(
			placeRefused(join(home, "src", "app"), home, trees, undefined, root),
			"where home's checkouts go",
		).toBeUndefined();
		expect(
			placeRefused(join(home, "docs", "app"), home, trees, undefined, root),
			"elsewhere in home",
		).toMatch(/outside the work broker's trees/);
	});

	it("refuses each of them where no such folder is named, as on a machine that is no room", () => {
		for (const place of [linked("app"), linked("app", "src")]) {
			expect(
				placeRefused(place, home, trees, ROOM_CHECKOUT_ROOTS),
				place,
			).toMatch(/outside the work broker's trees/);
		}
	});
});

describe("a place a room's shared trees take by its name alone", () => {
	it.each([
		["~/world/trees/app", "a tree"],
		["~/world/trees/app/src", "a folder's src"],
	])("takes %s, %s", (named) => {
		expect(roomSharesPlace(named), named).toBe(true);
	});

	// A tree outside home is named as it stands, and a room's home
	// reaches its shared trees only through its own world/trees.
	it.each([
		["/world/trees/app", "a place outside home, named as it stands"],
		["world/trees/app", "a place under no home"],
		["~/world/trees/", "the trees folder, written with a slash after it"],
		["~/world/trees//src", "a src under no name"],
		["~/world/trees/.app", "a name a dot hides"],
		["~/world/trees/app/lib", "a folder that is no src"],
		["~/world/trees/app/src/lib", "a place within a src"],
		["~/world/app", "a place beside the trees"],
	])("doesn't take %s, %s", (named) => {
		expect(roomSharesPlace(named), named).toBe(false);
	});
});
