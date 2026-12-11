/**
 * Where the whole file of a look lies in a quest's record, as a look
 * says it and as a reader takes it from outside.
 */
import { describe, expect, it } from "vitest";
import { copyFrom, staysWithin } from "../../../../lib/mesh/looks/copy.ts";

const QUEST = "QEST-20261211-AB12CD";
const SHA = "a".repeat(64);

describe("staysWithin", () => {
	it("holds a path of plain parts below the folder", () => {
		expect(staysWithin("README.md"), "one name").toBe(true);
		expect(staysWithin("attachments/looks/0f-plan.md"), "nested").toBe(true);
		expect(staysWithin("attachments/..plan.md"), "dots in a name").toBe(true);
	});

	it("holds no path that could leave the folder", () => {
		expect(staysWithin(""), "empty").toBe(false);
		expect(staysWithin("/etc/passwd"), "absolute").toBe(false);
		expect(staysWithin("../other/README.md"), "up at its start").toBe(false);
		expect(staysWithin("attachments/../../x"), "up in its middle").toBe(false);
		expect(staysWithin("attachments/./x"), "a dot part").toBe(false);
		expect(staysWithin("attachments//x"), "an empty part").toBe(false);
		expect(staysWithin("attachments/"), "a trailing slash").toBe(false);
		expect(staysWithin("attachments\\..\\x"), "a backslash").toBe(false);
	});

	it("holds no path with what a row can't show, or past its bound", () => {
		expect(staysWithin("a\nb"), "a line break").toBe(false);
		expect(staysWithin("a\u202eb"), "a direction mark").toBe(false);
		expect(staysWithin("a\u0000b"), "a null").toBe(false);
		expect(staysWithin("a".repeat(2001)), "past its bound").toBe(false);
		expect(staysWithin("a".repeat(2000)), "at its bound").toBe(true);
	});
});

describe("copyFrom", () => {
	it("reads a quest's id, a path within it and a hash", () => {
		const copy = { quest: QUEST, path: "attachments/plan.md", sha256: SHA };

		expect(copyFrom({ ...copy, more: "dropped" })).toEqual(copy);
	});

	it("reads nothing where a part is not of its shape", () => {
		const copy = { quest: QUEST, path: "attachments/plan.md", sha256: SHA };

		expect(copyFrom(undefined), "nothing").toBe(undefined);
		expect(copyFrom("attachments/plan.md"), "a string").toBe(undefined);
		expect(copyFrom({ ...copy, quest: "../QEST-1" }), "no id").toBe(undefined);
		expect(copyFrom({ ...copy, quest: `${QUEST}/x` }), "an id and more").toBe(
			undefined,
		);
		expect(copyFrom({ ...copy, quest: "" }), "an empty id").toBe(undefined);
		expect(copyFrom({ ...copy, path: "../x" }), "a path that leaves").toBe(
			undefined,
		);
		expect(copyFrom({ ...copy, path: 7 }), "a path not words").toBe(undefined);
		expect(copyFrom({ ...copy, sha256: "abc" }), "a short hash").toBe(
			undefined,
		);
		expect(
			copyFrom({ ...copy, sha256: "A".repeat(64) }),
			"a hash in capitals",
		).toBe(undefined);
	});
});
