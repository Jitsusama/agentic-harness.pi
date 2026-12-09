/**
 * Where a quest's README is read from on a machine a session was
 * carried to: the quests root's, or the copy its carry brought.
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
	aboveReadme,
	readmeFor,
} from "../../../../../lib/internal/quest/workspace/above.ts";

const LEAD = "QEST-20260101-LEADQQ";
const SEAT = "QEST-20260103-SEATQQ";

let root: string;
let quests: string;
let workspaces: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "quest-above-"));
	quests = join(root, "quests");
	workspaces = join(root, "scratches");
	mkdirSync(quests);
	mkdirSync(workspaces);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Writes `text` at `path`, making the folders above it. */
function put(path: string, text: string): string {
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, text);
	return path;
}

const copyOf = (id: string) =>
	join(workspaces, ".above", SEAT, id, "README.md");
const carried = () => ({ workspaces, quest: SEAT });

describe("the README a quest above a carried one is read from", () => {
	it("is the copy its carry brought, where the quests root holds none", () => {
		const copy = put(copyOf(LEAD), "a copy\n");

		expect(readmeFor(quests, LEAD, carried())).toEqual({
			path: copy,
			copy: true,
		});
	});

	it("is the quests root's where one stands, whatever was brought", () => {
		const own = put(join(quests, LEAD, "README.md"), "lives here\n");
		put(copyOf(LEAD), "a copy\n");

		expect(readmeFor(quests, LEAD, carried())).toEqual({
			path: own,
			copy: false,
		});
	});

	it("is the quests root's where neither stands, and for a session nothing was carried for", () => {
		const own = { path: join(quests, LEAD, "README.md"), copy: false };
		expect(readmeFor(quests, LEAD, carried())).toEqual(own);

		put(copyOf(LEAD), "a copy\n");
		expect(readmeFor(quests, LEAD)).toEqual(own);
	});

	it("is never a link laid where a copy would be", () => {
		const elsewhere = put(join(root, "elsewhere.md"), "not a copy\n");
		mkdirSync(join(workspaces, ".above", SEAT, LEAD), { recursive: true });
		symlinkSync(elsewhere, copyOf(LEAD));

		expect(readmeFor(quests, LEAD, carried()).copy, "a link is no copy").toBe(
			false,
		);
	});
});

describe("where a carried copy lies", () => {
	it("is beside the scratches, under the quest it was brought for", () => {
		expect(aboveReadme(workspaces, SEAT, LEAD)).toBe(copyOf(LEAD));
	});

	it("is nowhere for a name that is no quest's id", () => {
		expect(aboveReadme(workspaces, SEAT, "../../etc")).toBeUndefined();
		expect(aboveReadme(workspaces, "..", LEAD)).toBeUndefined();
		expect(
			aboveReadme(workspaces, SEAT, "PLAN-20260101-ABCDEF"),
		).toBeUndefined();
	});
});
