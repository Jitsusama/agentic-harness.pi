/**
 * What a look may open: a terminal named by its sayer's own address is
 * its own session's.
 */

import { describe, expect, it } from "vitest";
import {
	ownTerminal,
	type Sayer,
	targetCall,
} from "../../../../lib/mesh/looks/target.ts";

const ID = "01a15f3a-2255-7463-9909-afa624b025fe";
const sayer: Sayer = { session: ID, signature: "7M6JKG" };

describe("the terminal a look opens, said by its own session", () => {
	// 10 December: a session on another machine than the person's named
	// its own mesh address, the one name it is told, and was refused.
	it.each(["7M6JKG", "24B025FE", "@7M6JKG", " 24b025fe "])(
		"is its own session's when named by its address %j",
		(target) => {
			expect(ownTerminal("terminal", target, sayer)).toBe(ID);
		},
	);

	it("is as it was named for another session's id or address", () => {
		const other = "01a2381c-ce53-7a89-b3b7-3ee548913f0e";
		expect(ownTerminal("terminal", other, sayer)).toBe(other);
		expect(ownTerminal("terminal", "WJATIN", sayer)).toBe("WJATIN");
		expect(ownTerminal("terminal", "", sayer)).toBe("");
	});

	it("leaves every other kind as it was named", () => {
		expect(ownTerminal("page", "7M6JKG", sayer)).toBe("7M6JKG");
		expect(ownTerminal("file", "/7M6JKG", sayer)).toBe("/7M6JKG");
	});

	it("takes no address of a session that has none", () => {
		expect(ownTerminal("terminal", "", { session: ID, signature: "" })).toBe(
			"",
		);
	});
});

describe("the call that takes a look refused for what it opens", () => {
	it("says a target of a kind it knows nothing of as what it opens", () => {
		expect(targetCall("sketch")).toBe(
			"Call show_person again with target set to what it opens.",
		);
	});
});
