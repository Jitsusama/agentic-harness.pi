/**
 * What an arrival tells the session it placed about its trees: both
 * tellings in one call, each tried whatever became of the other, and
 * the records asked again as it tells.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import { tellOfTrees } from "../../../../lib/internal/carry/arrival-tells.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../../lib/mesh/steer.ts";
import { SESSION } from "./support/arriving.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** Lines of an arrival that put one tree aside and left one unwritten. */
const SAID = [
	{
		kind: "tree",
		path: "/home/w/world/trees/app",
		did: "cloned",
		earlier: "/kept/app.earlier-1",
	},
	{ kind: "tree", path: "/home/w/src/lib", unheld: "It stood here before." },
	{ kind: "sessions" },
];

function steersOf(root: string): readonly string[] {
	return takeSteers(inboxOf(root, sessionAddress(SESSION)), "1").steers.map(
		({ text }) => text,
	);
}

describe("telling an arrived session of its trees", () => {
	it("tells of the trees put aside and of those the records don't name it on, a steer each", () => {
		const root = folder(made, "steer");
		const records = join(folder(made, "records"), "cut");
		const warned: string[] = [];

		const told = tellOfTrees(root, SESSION, SAID, records, (line) =>
			warned.push(line),
		);

		expect(told).toHaveLength(2);
		expect(steersOf(root)).toEqual([
			expect.stringMatching(
				/^This session was carried back to a machine it had left a tree on\. .*"\/home\/w\/world\/trees\/app" is kept at "\/kept\/app\.earlier-1"/,
			),
			expect.stringMatching(
				/^This session arrived on this machine with 1 tree the work tool's records don't name it on\. .*"\/home\/w\/src\/lib": It stood here before\./,
			),
		]);
		expect(warned).toEqual([]);
	});

	it("asks the records again, leaving out a tree they name the session on by now", () => {
		const root = folder(made, "steer");
		const records = join(folder(made, "records"), "cut");
		const tree = join(folder(made, "disk"), "lib");
		mkdirSync(tree);
		createTreeMemory(records).remember({
			identity: { key: "lib", shareable: false },
			path: tree,
			providerId: "carried",
			sessions: [SESSION],
		});

		const told = tellOfTrees(
			root,
			SESSION,
			[{ kind: "tree", path: tree, unheld: "It stood here before." }],
			records,
			() => {},
		);

		expect(told).toEqual([]);
		expect(steersOf(root)).toEqual([]);
	});

	it("says nothing, and warns of nothing, where the arrival had neither to say", () => {
		const root = folder(made, "steer");
		const warned: string[] = [];

		const told = tellOfTrees(
			root,
			SESSION,
			[{ kind: "tree", path: "/home/w/src/app", did: "fetched" }],
			join(folder(made, "records"), "cut"),
			(line) => warned.push(line),
		);

		expect(told).toEqual([]);
		expect(warned).toEqual([]);
	});

	it("warns of each telling that couldn't be written, trying the second all the same", () => {
		// A file where the inboxes go: no steer can be written under it.
		const root = join(folder(made, "steer"), "inboxes");
		writeFileSync(root, "");
		const warned: string[] = [];

		const told = tellOfTrees(
			root,
			SESSION,
			SAID,
			join(folder(made, "records"), "cut"),
			(line) => warned.push(line),
		);

		expect(told).toEqual([]);
		expect(warned).toEqual([
			expect.stringMatching(
				/^couldn't tell the session where the trees it left here before are kept: .*ENOTDIR/,
			),
			expect.stringMatching(
				/^couldn't tell the session which trees the work tool's records don't name it on: .*ENOTDIR/,
			),
		]);
	});
});
