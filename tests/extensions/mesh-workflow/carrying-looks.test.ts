/**
 * A steered session's carry names the looks the session has standing
 * on its person's list in its done file, as its machine's looks folder
 * holds them, so the machine it lands on keeps each. Through real git.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryThisSession } from "../../../extensions/mesh-workflow/carrying.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { pointAt } from "../../../lib/mesh/looks/looks.ts";
import {
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { holdingTree, session } from "./support/carrying.ts";

const QUEST = "QEST-20261211-LOOKS2";
const IDS = ["s-looks", "s-looks-at-nothing", "s-rolled"];

const ASKING = {
	kind: "pr" as const,
	target: "https://github.com/owner/repo/pull/7",
	title: "The narrow bar",
	why: "The bar keeps the model at narrow widths now.",
	ask: "Keep it or roll it back.",
	choices: ["Keep It", "Roll It Back"],
};

const made: string[] = [];
afterEach(() => {
	// A carried hold stays until its session's close lands, so each
	// test's lets go here rather than lingering in this process.
	for (const id of IDS) closeLanded(id);
	removeAll(made);
});

/** The done file at `done`, as its bytes say it. */
const written = (done: string): Record<string, unknown> =>
	JSON.parse(readFileSync(done, "utf8"));

/**
 * Carries the session `id` of a fresh home, its machine's looks in
 * `dir`, its log rolled over from that of the session `earlier`.
 */
async function carriedFrom(
	id: string,
	dir: string,
	earlier?: string,
): Promise<string> {
	const home = folder(made, "home");
	const { tree, file } = await holdingTree(made, QUEST, id, home);
	if (earlier !== undefined) {
		const parentSession = join(dirname(file), `2026-12-01_${earlier}.jsonl`);
		writeFileSync(
			file,
			`${JSON.stringify({ type: "session", id, parentSession })}\n`,
		);
	}
	const places = {
		home,
		notes: async () => [],
		loose: async () => 0,
		wantsFrom: folder(made, "wants"),
		looksFrom: dir,
	};
	return carryThisSession(session(id, tree, file), "penelope", places);
}

describe("the looks a session's carry says it has standing", () => {
	it("are its own in its machine's folder, and no other session's", async () => {
		const dir = folder(made, "looks");
		const look = pointAt(dir, ASKING, { session: "s-looks", quest: QUEST });
		pointAt(
			dir,
			{ ...ASKING, target: "https://github.com/owner/repo/pull/8" },
			{ session: "s-other", quest: "QEST-20261211-OTHER0" },
		);

		const done = await carriedFrom("s-looks", dir);

		expect(written(done).looks).toEqual([look]);
	});

	it("are those of the session its log rolled over from too, as its own", async () => {
		const dir = folder(made, "looks");
		const look = pointAt(dir, ASKING, { session: "s-before", quest: QUEST });

		const done = await carriedFrom("s-rolled", dir, "s-before");

		expect(written(done).looks).toEqual([{ ...look, session: "s-rolled" }]);
	});

	it("are left unsaid where it has none standing", async () => {
		const dir = folder(made, "looks");

		const done = await carriedFrom("s-looks-at-nothing", dir);

		expect(Object.keys(written(done))).not.toContain("looks");
	});
});
