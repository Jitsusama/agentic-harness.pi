/**
 * The folder trees are cut in, named by the machine where it names one:
 * a cloud room's image puts it on the room's disk rather than in its
 * home held in memory.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { stateDir } from "../../../lib/internal/paths.ts";
import {
	cutTreeDir,
	treeRecordDir,
	WORK_TREES_VARIABLE,
} from "../../../lib/internal/work-records.ts";

const beside = join(stateDir("work"), "trees");

describe("the folder trees are cut in", () => {
	it("is the one the machine names, as an absolute path", () => {
		expect(cutTreeDir({ [WORK_TREES_VARIABLE]: "/world/trees/" })).toBe(
			"/world/trees",
		);
	});

	it("is beside the records where the name is unset, empty or relative", () => {
		expect(cutTreeDir({}), "unset").toBe(beside);
		expect(cutTreeDir({ [WORK_TREES_VARIABLE]: "" }), "empty").toBe(beside);
		expect(
			cutTreeDir({ [WORK_TREES_VARIABLE]: "world/trees" }),
			"relative",
		).toBe(beside);
	});

	it("leaves the records in the state folder", () => {
		expect(treeRecordDir()).toBe(join(stateDir("work"), "cut"));
	});
});
