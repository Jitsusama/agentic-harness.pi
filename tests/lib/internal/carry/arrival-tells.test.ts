/**
 * What an arrival tells the session it placed about its trees: a
 * folder moved as its line is said, the trees the records don't name
 * as the arrival ends, each tried whatever became of the other, and
 * the records asked again at the end.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import { treeTeller } from "../../../../lib/internal/carry/arrival-tells.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../../lib/mesh/steer.ts";
import { SESSION } from "./support/arriving.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** A tree's line that says the one it left was put aside. */
const ASIDE = {
	kind: "tree",
	path: "/home/w/world/trees/app",
	did: "cloned",
	earlier: "/kept/app.earlier-1",
};

/** A tree's line that says the records don't name the session on it. */
const UNHELD = {
	kind: "tree",
	path: "/home/w/src/lib",
	unheld: "It stood here before.",
};

/** Lines of an arrival that put one tree aside and left one unwritten. */
const SAID = [ASIDE, UNHELD, { kind: "sessions" }];

/** How the steer of a tree put aside begins, and names {@link ASIDE}. */
const OF_ASIDE =
	/^This session was carried back to a machine it had left a tree on\. .*"\/home\/w\/world\/trees\/app" is kept at "\/kept\/app\.earlier-1"/;

/** How the steer of a tree left unwritten begins, and names {@link UNHELD}. */
const OF_UNHELD =
	/^This session arrived on this machine with 1 tree the work tool's records don't name it on\. .*"\/home\/w\/src\/lib": It stood here before\./;

/**
 * The steers waiting on the session, taken as it would take them, so a
 * second look holds only what came since; sorted, since two written in
 * one instant come in no order a test can rest on.
 */
function steersOf(root: string): readonly string[] {
	return takeSteers(inboxOf(root, sessionAddress(SESSION)), "1")
		.steers.map(({ text }) => text)
		.sort();
}

/** A teller under `root`, with what it warned of. */
function telling(root: string, records = join(folder(made, "records"), "cut")) {
	const warned: string[] = [];
	const teller = treeTeller(root, SESSION, records, (line) =>
		warned.push(line),
	);
	return { teller, warned };
}

describe("telling an arrived session of its trees", () => {
	it("tells of a tree put aside as its line is said, and of those the records don't name it on as the arrival ends", () => {
		const root = folder(made, "steer");
		const { teller, warned } = telling(root);

		const first = teller.said(ASIDE);

		expect(first, "the steer's name").toEqual(expect.any(String));
		expect(steersOf(root), "before the arrival ends").toEqual([
			expect.stringMatching(OF_ASIDE),
		]);
		expect(teller.said(UNHELD), "a line that moved no folder").toBeUndefined();

		const told = teller.ended(SAID);

		expect(told, "what was left to tell").toHaveLength(1);
		expect(steersOf(root), "as the arrival ends").toEqual([
			expect.stringMatching(OF_UNHELD),
		]);
		expect(warned).toEqual([]);
	});

	it("tells once of a folder moved whose line is handed over again, as another line that says the same of it", () => {
		const root = folder(made, "steer");
		const { teller } = telling(root);
		// As it came, before the records were asked of its tree.
		teller.said({ ...ASIDE });
		steersOf(root);
		// As its line is said, with what the records said of it since.
		const again = { ...ASIDE, unheld: "It couldn't be written." };

		expect(teller.said(again), "told of once already").toBeUndefined();
		const told = teller.ended([again]);

		expect(told, "only what the records don't name").toHaveLength(1);
		expect(steersOf(root)).toEqual([
			expect.stringMatching(
				/^This session arrived on this machine with 1 tree/,
			),
		]);
	});

	it("tells again of a place whose folder was moved elsewhere than it told of", () => {
		const root = folder(made, "steer");
		const { teller } = telling(root);
		teller.said(ASIDE);
		steersOf(root);

		const told = teller.said({ ...ASIDE, earlier: "/kept/app.earlier-9" });

		expect(told, "the steer's name").toEqual(expect.any(String));
		expect(steersOf(root)).toEqual([
			expect.stringMatching(/is kept at "\/kept\/app\.earlier-9"/),
		]);
	});

	it("tells again of a place whose folder lies stranded elsewhere than it told of", () => {
		const root = folder(made, "steer");
		const { teller } = telling(root);
		const stranded = {
			kind: "tree",
			path: "/home/w/world/trees/app",
			did: "refused",
			stranded: "/kept/app.earlier-2",
		} as const;
		teller.said(stranded);
		steersOf(root);

		const same = teller.said({ ...stranded });
		const told = teller.said({ ...stranded, stranded: "/kept/app.earlier-9" });

		expect(same, "the same folder, told of already").toBeUndefined();
		expect(told, "the steer's name").toEqual(expect.any(String));
		expect(steersOf(root)).toEqual([
			expect.stringMatching(/to "\/kept\/app\.earlier-9"/),
		]);
	});

	it("tells of a folder that isn't the session's, moved and not moved back, as its line is said and in words of its own", () => {
		const root = folder(made, "steer");
		const { teller } = telling(root);

		teller.said({
			kind: "tree",
			path: "/home/w/world/trees/app",
			did: "refused",
			stranded: "/kept/app.earlier-2",
		});

		expect(steersOf(root)).toEqual([
			"As this session arrived on this machine, a folder that is not its tree was moved out of the place its tree takes and couldn't be moved back: from \"/home/w/world/trees/app\" to \"/kept/app.earlier-2\". It is whole, and may be another session's work, which that session's commands can't reach where it lies. Nothing else says where it went, so tell the person.",
		]);
	});

	it("tells of every tree put aside at the end where no line was said to it as the arrival went", () => {
		const root = folder(made, "steer");
		const { teller } = telling(root);

		const told = teller.ended(SAID);

		expect(told).toHaveLength(2);
		expect(steersOf(root)).toEqual([
			expect.stringMatching(OF_UNHELD),
			expect.stringMatching(OF_ASIDE),
		]);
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
		const { teller } = telling(root, records);

		const told = teller.ended([
			{ kind: "tree", path: tree, unheld: "It stood here before." },
		]);

		expect(told).toEqual([]);
		expect(steersOf(root)).toEqual([]);
	});

	it("says nothing, and warns of nothing, where the arrival had neither to say", () => {
		const root = folder(made, "steer");
		const { teller, warned } = telling(root);
		const line = { kind: "tree", path: "/home/w/src/app", did: "fetched" };

		expect(teller.said(line)).toBeUndefined();
		expect(teller.ended([line])).toEqual([]);

		expect(steersOf(root)).toEqual([]);
		expect(warned).toEqual([]);
	});

	it("warns of each telling that couldn't be written, trying the second all the same", () => {
		// A file where the inboxes go: no steer can be written under it.
		const root = join(folder(made, "steer"), "inboxes");
		writeFileSync(root, "");
		const { teller, warned } = telling(root);

		const told = teller.ended(SAID);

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

	it("tells of a tree put aside once more as the arrival ends, where it couldn't as its line was said", () => {
		const root = join(folder(made, "steer"), "inboxes");
		writeFileSync(root, "");
		const { teller, warned } = telling(root);

		expect(teller.said(ASIDE), "while it can't be written").toBeUndefined();
		expect(warned).toHaveLength(1);
		rmSync(root);
		const told = teller.ended([ASIDE]);

		expect(told).toHaveLength(1);
		expect(steersOf(root)).toEqual([expect.stringMatching(OF_ASIDE)]);
	});
});
