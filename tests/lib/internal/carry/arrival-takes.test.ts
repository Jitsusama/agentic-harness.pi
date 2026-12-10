/**
 * What a machine's pi-carry says its arrival takes, and how a leaving
 * side reads that word where a carry's order holds it: a room's own,
 * so a room that says nothing, or nothing that reads, is never taken
 * to make a tree in the trees its sessions share.
 */

import { describe, expect, it } from "vitest";
import {
	roomTreesSaid,
	takesKept,
	takesSaid,
	UNREAD,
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

	it("reads a room that declared nothing, or an empty line, as having said nothing", () => {
		expect(roomTreesSaid(UNSAID)).toBe("unsaid");
		expect(roomTreesSaid(""), "an empty line").toBe("unsaid");
		expect(roomTreesSaid(" \n"), "a blank one").toBe("unsaid");
	});

	// A word copied out of a file comes with the file's line end, and
	// the line itself is read past one, so the word is too.
	it("reads the word for a room that declared nothing past the space around it", () => {
		expect(roomTreesSaid(`${UNSAID}\n`), "with a line's end").toBe("unsaid");
		expect(roomTreesSaid(` ${UNSAID} `), "with spaces").toBe("unsaid");
		expect(
			roomTreesSaid('{"takes":1,"roomTrees":true}\n'),
			"a line with its end",
		).toBe("made");
	});

	// The node asked and the room answered: an answer that can't be
	// vouched for is no word that its arrival makes such a tree, and is
	// told apart from a room that declared none, since what mends it
	// lies with whoever wrote the word, not with the room's declaration.
	it.each([
		["no JSON", "roomTrees"],
		["a list", '[{"takes":1,"roomTrees":true}]'],
		["null", "null"],
		["a bare yes", "true"],
		["the word for none, written out twice", '"unsaid"'],
		["a word of another shape", '{"takes":2,"roomTrees":true}'],
		["no word of what it takes", '{"roomTrees":true}'],
		["a yes that is no boolean", '{"takes":1,"roomTrees":"true"}'],
		["nothing said of such trees", '{"takes":1}'],
		["the word an order keeps for one it couldn't keep", UNREAD],
		[
			"a line far longer than any pi-carry prints",
			`{"takes":1,"roomTrees":true,"more":"${"x".repeat(400)}"}`,
		],
	])("reads %s as a word it can't read", (_, said) => {
		expect(roomTreesSaid(said)).toBe("unread");
	});

	/** A line saying yes, padded to `length` characters. */
	const yesOf = (length: number) => {
		const bare = '{"takes":1,"roomTrees":true,"more":""}';
		return bare.replace('""', `"${"x".repeat(length - bare.length)}"`);
	};

	it("reads a line of 400 characters, the longest it takes, and none of 401", () => {
		expect(yesOf(400)).toHaveLength(400);
		expect(roomTreesSaid(yesOf(400)), "at the limit").toBe("made");
		expect(roomTreesSaid(yesOf(401)), "past it").toBe("unread");
	});
});

describe("a room's word as an order keeps it", () => {
	it("keeps a line as it came, up to 400 characters, and an empty one", () => {
		expect(takesKept("x".repeat(400))).toBe("x".repeat(400));
		expect(takesKept(""), "never a node that wrote none").toBe("");
		expect(takesKept(UNSAID)).toBe(UNSAID);
	});

	it.each([
		["a longer line", "x".repeat(401)],
		["an object", { takes: 1, roomTrees: true }],
		["a yes", true],
		["null", null],
	])("keeps %s as a word it couldn't read", (_, takes) => {
		expect(takesKept(takes)).toBe(UNREAD);
	});
});
