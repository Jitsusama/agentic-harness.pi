/**
 * The names a room's shared trees take, said twice in the code: by the
 * machine a carry leaves, which sees only the name, and by the room it
 * arrives on, which sees the place. One table of names goes through
 * both, so a name one takes and the other refuses fails here and not
 * as a carry refused after its session has ended.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	placeJudged,
	ROOM_CHECKOUT_ROOTS,
	roomSharesPlace,
} from "../../../../lib/internal/carry/arrival-place.ts";

let root: string;
let home: string;
let broker: string;
let shared: string;

// A room's home, whose world/trees is a link to the trees its sessions
// share, which hold nothing yet.
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "arrival-place-room-"));
	home = join(root, "home");
	broker = join(home, ".local", "state", "pi", "work", "trees");
	shared = join(root, "trees");
	mkdirSync(broker, { recursive: true });
	mkdirSync(shared);
	mkdirSync(join(home, "world"));
	symlinkSync(shared, join(home, "world", "trees"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** Whether the room takes a tree at `parts` under its home's world/trees. */
function roomTakes(parts: readonly string[]): boolean {
	const judged = placeJudged(
		join(home, "world", "trees", ...parts),
		home,
		broker,
		ROOM_CHECKOUT_ROOTS,
		shared,
	);
	return "lies" in judged && judged.lies === "room";
}

/** The same place as a done file names it under home. */
const namedAt = (parts: readonly string[]) =>
	["~", "world", "trees", ...parts].join("/");

describe("a place in a room's shared trees, by its name where a carry leaves and by the place where it arrives", () => {
	it.each([
		[["app"], "a tree"],
		[["app", "src"], "a folder's src"],
		[["a.b"], "a name with a dot in it"],
	])("is taken by both at %j, %s", (parts) => {
		expect(roomSharesPlace(namedAt(parts)), "where the carry leaves").toBe(
			true,
		);
		expect(roomTakes(parts), "where it arrives").toBe(true);
	});

	it.each([
		[[], "the trees folder itself"],
		[[".app"], "a hidden name"],
		[[".app", "src"], "the src of a hidden folder"],
		[["app", "lib"], "a folder's other part"],
		[["app", ".src"], "a folder's hidden part"],
		[["app", "src", "deeper"], "a place inside a folder's src"],
		[["app", "lib", "src"], "a src deeper than a folder's own"],
	])("is taken by neither at %j, %s", (parts) => {
		expect(roomSharesPlace(namedAt(parts)), "where the carry leaves").toBe(
			false,
		);
		expect(roomTakes(parts), "where it arrives").toBe(false);
	});
});
