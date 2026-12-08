/**
 * What a session holds that a room wouldn't take, judged where it
 * stands, before a carry there ends it: a room takes a tree only
 * directly within the work broker's trees, so any other keeps its
 * session here, named, and a carry to a machine that is no room is
 * never held by it.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type LeavingFrom,
	refusesRooms,
	roomRefuses,
} from "../../../../lib/internal/carry/room-takes.ts";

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

	it("is refused for a tree under home's world, real folder though it is", () => {
		const world = join(here.home, "world", "trees", "root");
		mkdirSync(world, { recursive: true });

		expect(roomRefuses(ROOM, [world], here)).toBe(
			`it holds ~/world/trees/root, which ${ROOM} doesn't take`,
		);
	});

	it("names the first it wouldn't take and counts the rest", () => {
		const other = join(here.home, "src", "other");
		const outside = join(root, "elsewhere");

		expect(roomRefuses(ROOM, [checkout, cut, other, outside], here)).toBe(
			`it holds ~/src/app and 2 more, which ${ROOM} doesn't take`,
		);
	});

	it("is refused for what the room would refuse within the broker's trees too", () => {
		const hidden = join(here.trees, ".cut");
		const within = join(cut, "lib");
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
		const odd = join(here.home, "src", "an\nodd\tname");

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
});

describe("what a session says of rooms", () => {
	it("says nothing while every tree it holds is one a room takes", () => {
		expect(refusesRooms([], here), "no tree").toBeUndefined();
		expect(refusesRooms([cut], here), "a cut tree").toBeUndefined();
	});

	it("says the tree no room takes, as a carry there would be refused", () => {
		expect(refusesRooms([cut, checkout], here)).toBe(
			"it holds ~/src/app, which no room takes",
		);
	});

	it("counts the rest where it holds several", () => {
		const other = join(here.home, "src", "other");

		expect(refusesRooms([checkout, other], here)).toBe(
			"it holds ~/src/app and 1 more, which no room takes",
		);
	});
});
