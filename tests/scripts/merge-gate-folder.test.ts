/**
 * merge-gate.sh, whole, where the package is a folder of origin's
 * repository (GATE_FOLDER in gate-objects.sh): bash running the gate on
 * a cloud room whose main holds, under the folder, what the gate judges
 * a change against, with this checkout's Biome and vitest installed in
 * the folder. They run for real, so this file is in the process lane.
 * The gates after it, each run alone with stand-ins, are
 * gate-here-folder.test.ts's.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeAll } from "../lib/internal/carry/support/machines.ts";
import { git } from "../support/git-fixture.ts";
// Imported only to be named, so `--changed` runs this file when a script
// it runs changes alone; it runs copies of them, made below.
import "../../scripts/gate-objects.sh";
import "../../scripts/host-gate.sh";
import "../../scripts/lent-check-gate.sh";
// The check a gate runs on a room is the commit's own, which each case
// commits a stand-in for.
import "../../scripts/lent-check-run.sh";
import "../../scripts/merge-gate.sh";
import { folderRead, scriptsReading } from "./support/gate-folder.ts";
import {
	gateState,
	judgedOnMain,
	tooled,
} from "./support/merge-gate-fixture.ts";
import {
	answer,
	CHECK,
	type Machine,
	machine as room,
	runs,
} from "./support/room-gates.ts";

const made: string[] = [];
afterEach(() => {
	removeAll(made);
});

describe("merge-gate.sh where the package is a folder of origin's repository", () => {
	const PKG = folderRead();
	const GATE = (): string => join(scriptsReading(made, PKG), "merge-gate.sh");

	/**
	 * A room whose main holds, under the folder, what merge-gate.sh
	 * judges a change against and the check a commit carries, with Biome
	 * and vitest installed in the folder. They run for real, so the
	 * room's stand-in for node goes, and the gate's state is where Biome
	 * reads a nested config.
	 */
	async function judging(): Promise<Machine> {
		const on = { ...(await room(made)), state: gateState(made) };
		rmSync(join(on.bin, "node"));
		const files = {
			...judgedOnMain(),
			"scripts/lent-check-run.sh": CHECK,
			"scripts/pi-host.ts": "export const host = 1;\n",
		};
		await git(on.checkout, "checkout", "-q", "-B", "main", "origin/main");
		for (const [file, text] of Object.entries(files)) {
			const path = join(on.checkout, PKG, file);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, text);
		}
		await git(on.checkout, "add", PKG);
		await git(on.checkout, "commit", "-q", "-m", "the package");
		await git(on.checkout, "push", "-q", "origin", "main");
		await git(on.checkout, "fetch", "-q", "origin");
		tooled(join(on.checkout, PKG));
		return on;
	}

	/** Commits `files`, each with its text, on `branch` cut from origin's main. */
	async function changed(
		on: Machine,
		files: Record<string, string>,
		branch = "work",
	): Promise<string> {
		await git(on.checkout, "checkout", "-q", "-B", branch, "origin/main");
		for (const [file, text] of Object.entries(files)) {
			const path = join(on.checkout, file);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, text);
		}
		await git(on.checkout, "add", ...Object.keys(files));
		await git(on.checkout, "commit", "-q", "-m", "change");
		return git(on.checkout, "rev-parse", "HEAD");
	}

	it.each([
		["the checkout's top", (on: Machine) => on.checkout],
		["a folder of the package", (on: Machine) => join(on.checkout, PKG, "lib")],
	])(
		"judges the folder, started at %s, and hands the commit asked to the gates after it",
		{ timeout: 60_000 },
		async (_, started) => {
			const on = await judging();
			const sha = await changed(on, {
				[`${PKG}/lib/tidy.ts`]: "export const tidy = 1;\n",
				"elsewhere/untidy.ts": "export   const untidy=1\n",
			});

			const answered = await answer(
				{ ...on, checkout: started(on) },
				GATE(),
				sha,
			);

			expect(answered.code, answered.said).toBe(0);
			const head = new RegExp(
				`the check passed here at ${sha} \\(the folder ${PKG} as ([0-9a-f]{40})\\)`,
			).exec(answered.said)?.[1];
			expect(head, answered.said).toBeDefined();
			expect(answered.said, "each gate made the same commit").toContain(
				`host-gate: ${sha} (the folder ${PKG} as ${head}) touches nothing`,
			);
		},
	);

	it("refuses a file under the folder that Biome faults, named from the package's top", {
		timeout: 60_000,
	}, async () => {
		const on = await judging();
		const sha = await changed(on, {
			[`${PKG}/lib/untidy.ts`]: "export   const untidy=1\n",
		});

		const answered = await answer(on, GATE(), sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain(
			`merge-gate: Biome faults 1 file(s) at ${sha} (the folder ${PKG} as `,
		);
		expect(answered.said).toContain("lib/untidy.ts");
		expect(answered.said).not.toContain(`${PKG}/lib/untidy.ts`);
		expect(runs(on)).toBe(0);
	});

	it("refuses a head that conflicts with main under the folder, in its own words", {
		timeout: 60_000,
	}, async () => {
		const on = await judging();
		const sha = await changed(on, {
			[`${PKG}/lib/both.ts`]: "export const both = 1;\n",
		});
		await changed(
			on,
			{ [`${PKG}/lib/both.ts`]: "export const both = 2;\n" },
			"main",
		);
		await git(on.checkout, "push", "-q", "origin", "main");
		await git(on.checkout, "fetch", "-q", "origin");

		const answered = await answer(on, GATE(), sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("doesn't merge cleanly with main");
		expect(answered.said).not.toContain("than its own changes there make");
		expect(runs(on)).toBe(0);
	});

	it.each([
		["a folder that is no checkout", async (on: Machine) => on.state],
		[
			"a checkout whose folder is a repository begun there",
			async (on: Machine) => {
				await git(join(on.checkout, PKG), "init", "-q");
				return on.checkout;
			},
		],
	])("judges nothing started from %s", async (_, started) => {
		const on = await judging();
		const sha = await changed(on, {
			[`${PKG}/lib/tidy.ts`]: "export const tidy = 1;\n",
		});
		const from = await started(on);

		const answered = await answer({ ...on, checkout: from }, GATE(), sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain(
			`is in no checkout that holds the folder ${PKG} as its own`,
		);
		expect(answered.said).not.toContain(`(the folder ${PKG} as `);
		expect(runs(on)).toBe(0);
	});
});
