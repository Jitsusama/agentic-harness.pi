/**
 * pi-fence's run on a Mac (lib/internal/fence/fence-run.ts) for a strict
 * session that started fleets: its profile reads those fleets' run
 * folders, where they are on disk, and writes none of them, while no
 * other run and nothing under the fence kind is read.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	type FenceRunAsk,
	fenceRunText,
} from "../../../../lib/internal/fence/fence-run.ts";
import { deciding } from "./support/mac-profile.ts";

describe("a strict session's fleets on a Mac", () => {
	let home: string;
	let folder: string;

	beforeAll(() => {
		home = realpathSync(mkdtempSync(join(tmpdir(), "ff-")));
		folder = join(home, "work");
		mkdirSync(folder, { recursive: true });
	});

	afterAll(() => rmSync(home, { recursive: true, force: true }));

	it("reads a strict session's own fleets' run folders, never writing them, and no other run", () => {
		const fleets = join(
			home,
			".local/state/pi/agentic-harness.pi/subagent-workflow",
		);
		const runs = join(fleets, "runs");
		const own = join(runs, "fleet-own");
		const theirs = join(runs, "fleet-theirs");
		mkdirSync(join(own, "reviewers", "one"), { recursive: true });
		mkdirSync(theirs, { recursive: true });
		const report = join(own, "reviewers", "one", "result.json");
		const laid = (kind: FenceRunAsk["kind"]) => {
			const made = fenceRunText(
				{ kind, folder, words: ["true"] },
				{
					env: {},
					home,
					platform: "darwin",
					sandboxExec: "/usr/bin/sandbox-exec",
					fleetRuns: [own],
				},
			);
			if (!("text" in made)) throw new Error(JSON.stringify(made));
			return made.text;
		};
		const strict = laid("strict");

		for (const op of [
			"file-read-data",
			"file-read-metadata",
			"file-read-xattr",
		] as const) {
			expect(deciding(strict, report, op), `its report's ${op}`).toMatch(
				/^\(allow /,
			);
		}
		expect(
			deciding(strict, runs, "file-read-metadata"),
			"the way down to it",
		).toMatch(/^\(allow /);
		for (const path of [own, report]) {
			for (const op of ["file-write*", "file-write-unlink"] as const) {
				expect(deciding(strict, path, op), `${op} at ${path}`).toMatch(
					/^\(deny /,
				);
			}
		}
		for (const [what, path, op] of [
			["another run's report", join(theirs, "result.json"), "file-read*"],
			["another run's stat", theirs, "file-read-metadata"],
			["the runs listed", runs, "file-read-data"],
			["the ledger", join(fleets, "fleets", "fleet-own.json"), "file-read*"],
		] as const) {
			expect(deciding(strict, path, op), what).toMatch(/^\(deny /);
		}
		expect(
			deciding(laid("fence"), report, "file-read*"),
			"fence lays strict's grant nowhere",
		).toMatch(/^\(deny /);
	});

	// The sandbox decides by where a folder is on disk, not by how the
	// ledger named it. The other half of the #2490 council's F7, a name in
	// other case, needs a Mac volume, which this runs without.
	it("reads a strict session's own fleet's run folder where it is, however it was named", () => {
		const runs = join(
			home,
			".local/state/pi/agentic-harness.pi/subagent-workflow/runs",
		);
		const own = join(runs, "fleet-linked");
		mkdirSync(own, { recursive: true });
		const report = join(own, "result.json");
		const named = join(home, "runs-by-another-name");
		symlinkSync(runs, named);

		const made = fenceRunText(
			{ kind: "strict", folder, words: ["true"] },
			{
				env: {},
				home,
				platform: "darwin",
				sandboxExec: "/usr/bin/sandbox-exec",
				fleetRuns: [join(named, "fleet-linked")],
			},
		);
		if (!("text" in made)) throw new Error(JSON.stringify(made));

		expect(deciding(made.text, report, "file-read-data")).toMatch(/^\(allow /);
	});
});
