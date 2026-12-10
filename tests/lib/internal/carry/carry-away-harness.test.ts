/**
 * A carry's done file names the harness its session ran and the one
 * its machine had in its place, where the carry is given both.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import { readHandover } from "../../../../lib/internal/carry/handover.ts";
import {
	bareOrigin,
	cloneAt,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const QUEST = "QEST-20261210-HARNS1";

/** What carrying the session `id` of a fresh home away takes. */
async function carrying(id: string) {
	const home = folder(made, "home");
	const tree = await cloneAt(await bareOrigin(made), join(home, "src", "app"));
	const file = join(folder(made, "sessions"), `2026-12-10_${id}.jsonl`);
	writeFileSync(file, `{"type":"session","id":"${id}"}\n`);
	return {
		exec,
		into: join(folder(made, "scratch"), QUEST, "handover", "aquifer"),
		home,
		quest: QUEST,
		session: { id, cwd: tree, file },
		trees: [tree],
	};
}

/** The done file at `file`, as its bytes say it. */
const written = (file: string): Record<string, unknown> =>
	JSON.parse(readFileSync(file, "utf8"));

describe("the harness a carry's done file names", () => {
	it("is the one its session ran and the one in its place, where the carry is given both", async () => {
		const harness = { ran: "03c16f4cfe6b", laid: "9255f6d13012" };

		const carried = await carryAway({ ...(await carrying("s-1")), harness });

		expect(written(carried.file).harness).toEqual(harness);
		expect(
			readHandover(carried.file)?.session,
			"a done file naming them still reads as one",
		).toBe("s-1");
	});

	it("is none where the carry is given none", async () => {
		const carried = await carryAway(await carrying("s-2"));

		expect(Object.keys(written(carried.file))).not.toContain("harness");
	});
});
