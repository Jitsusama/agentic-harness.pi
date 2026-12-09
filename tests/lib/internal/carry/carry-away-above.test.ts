/**
 * Where a session carried on from a room ran, as its done file names
 * it: a folder inside a tree it holds is named by that tree's place
 * under home, and the folder a tree lies in is inside no tree.
 */

import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { arrivals } from "./support/arriving.ts";
import { bareOrigin, folder, removeAll } from "./support/machines.ts";
import { arriveOn, carriedFrom, PLACE, roomOf } from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carriedOn } = arrivals(made);

// From a tree to the folder it lies in is `..`, which climbs out of it
// as a longer way out does: named as under the tree, the session would
// be started on the next machine in a folder its carry never made.
it("names the folder a tree it holds lies in as it stands, never as a folder of that tree", async () => {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const { from } = await carriedFrom(made, origin, PLACE);
	const records = join(folder(made, "records"), "cut");
	await arriveOn(made, room, from, { records });
	const tree = realpathSync(join(room.home, ...PLACE));

	const inside = await carriedOn(room.home, records, tree);
	const above = await carriedOn(room.home, records, dirname(tree));

	expect(inside.cwd, "the tree's own top").toBe(`~/${PLACE.join("/")}`);
	expect(above.cwd, "the folder it lies in").toBe(dirname(tree));
});
