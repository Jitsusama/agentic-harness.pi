/**
 * What a machine's pi-carry says its arrival takes, and how a leaving
 * side reads that word where a carry's order holds it: a room's own,
 * so a room that says nothing, or nothing that reads, is never taken
 * to make a tree in the trees its sessions share.
 */

import { describe, expect, it } from "vitest";
import {
	roomTreesSaid,
	takesSaid,
	UNSAID,
} from "../../../../lib/internal/carry/arrival-takes.ts";

/** A disk on which only `folders` are folders. */
const diskOf = (...folders: string[]) => ({
	isFolder: (path: string) => folders.includes(path),
});

const ROOM = diskOf("/world/world.git/objects", "/world/trees");

describe("what a pi-carry says its arrival takes", () => {
	it("says on a room's disk that it makes a tree in the room's shared trees, on one line", () => {
		expect(takesSaid(ROOM)).toBe('{"takes":1,"roomTrees":true}');
	});

	it("says it makes none where the disk is no room's", () => {
		expect(takesSaid(diskOf("/world/trees")), "no store").toBe(
			'{"takes":1,"roomTrees":false}',
		);
		expect(takesSaid(diskOf()), "neither mark").toBe(
			'{"takes":1,"roomTrees":false}',
		);
	});
});

describe("a room's word as a leaving side reads it", () => {
	it("reads what the room's own pi-carry printed", () => {
		expect(roomTreesSaid(takesSaid(ROOM))).toBe("made");
		expect(roomTreesSaid(takesSaid(diskOf()))).toBe("not made");
	});

	it("passes over what else the line holds", () => {
		expect(
			roomTreesSaid('{"takes":1,"harness":"0.1.0-abc","roomTrees":true}'),
		).toBe("made");
	});

	it("reads a room that declared nothing as having said nothing", () => {
		expect(roomTreesSaid(UNSAID)).toBe("unsaid");
	});

	// The node asked and the room answered: an answer that can't be
	// vouched for is no word that its arrival makes such a tree.
	it.each([
		["no JSON", "roomTrees"],
		["a list", '[{"takes":1,"roomTrees":true}]'],
		["null", "null"],
		["a word of another shape", '{"takes":2,"roomTrees":true}'],
		["no word of what it takes", '{"roomTrees":true}'],
		["a yes that is no boolean", '{"takes":1,"roomTrees":"true"}'],
		["nothing said of such trees", '{"takes":1}'],
		["nothing at all", ""],
		[
			"a line far longer than any pi-carry prints",
			`{"takes":1,"roomTrees":true,"more":"${"x".repeat(400)}"}`,
		],
	])("reads %s as having said nothing", (_, said) => {
		expect(roomTreesSaid(said)).toBe("unsaid");
	});
});
