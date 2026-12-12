/**
 * A session still open here asks at each look at its mark whether its
 * carry never left, and a window that waits on a carried session asks
 * at each look whether its carry failed. A handover takes files from
 * fenced commands, and a done file may be as large as a share takes,
 * so neither look reads a done file where no word lies beside one for
 * it to answer.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	failedCarryHere,
	neverLeft,
} from "../../../../lib/internal/carry/went.ts";
import { asked, done, failed, LEFT, OTHER } from "./support/failed-carry.ts";
import { folder, removeAll } from "./support/machines.ts";

const read = vi.hoisted(() => ({ files: [] as string[] }));

vi.mock("../../../../lib/internal/carry/handover.ts", async (original) => {
	const real =
		await original<
			typeof import("../../../../lib/internal/carry/handover.ts")
		>();
	return {
		...real,
		readHandover: (path: string, sure?: boolean) => {
			read.files.push(path);
			return real.readHandover(path, sure);
		},
	};
});

const made: string[] = [];
beforeEach(() => {
	read.files.length = 0;
});
afterEach(() => removeAll(made));

describe("asking whether a session's carry never left", () => {
	it("reads no done file where no word says a carry of it failed", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		done(workspaces, LEFT - 60_000, OTHER);

		expect(neverLeft(asked(workspaces))).toBeUndefined();

		expect(read.files, "done files read").toEqual([]);
	});

	it("reads them where a word lies beside one, and answers by it", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(neverLeft(asked(workspaces))).toBe("push");

		expect(read.files, "done files read").toContain(file);
	});
});

describe("asking, for a window that waits, whether a session's carry failed", () => {
	it("reads no done file where no word says a carry of it failed", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		done(workspaces, LEFT - 60_000, OTHER);

		expect(failedCarryHere(asked(workspaces))).toBeUndefined();

		expect(read.files, "done files read").toEqual([]);
	});

	it("reads them where a word lies beside one, and answers by it", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(failedCarryHere(asked(workspaces))).toMatchObject({ step: "push" });

		expect(read.files, "done files read").toContain(file);
	});
});
