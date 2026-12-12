/**
 * The one word the merge gates read the package's folder from
 * (GATE_FOLDER in gate-objects.sh), as the scripts stand, and the
 * helper the gates' tests take their scripts through. Every other test
 * of a gate runs with the word a case names, so this is what holds the
 * line the move into another repository turns.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { removeAll } from "../lib/internal/carry/support/machines.ts";
// Imported only to be named, so `--changed` runs this file when a script
// it reads changes alone.
import "../../scripts/gate-here.sh";
import "../../scripts/gate-objects.sh";
import "../../scripts/gate-room.sh";
import "../../scripts/gate-there-run.sh";
import "../../scripts/merge-gate.sh";
import { scriptsAtTop, scriptsReading, wordIn } from "./support/gate-folder.ts";

const SCRIPTS = join(import.meta.dirname, "..", "..", "scripts");
/** A folder as the room's program takes one: plain names, a slash between. */
const PLAIN = "^[A-Za-z0-9_][A-Za-z0-9._-]*(/[A-Za-z0-9_][A-Za-z0-9._-]*)*$";

describe("the gates' word for the package's folder, as the scripts stand", () => {
	it("is nothing, or a folder the room's program takes", () => {
		const word = wordIn();

		expect(word === "" || new RegExp(PLAIN).test(word), word).toBe(true);
		expect(
			readFileSync(join(SCRIPTS, "gate-there-run.sh"), "utf8"),
			"the room's program holds a folder to the same shape",
		).toContain(`! $folder =~ ${PLAIN} ]]`);
	});
});

describe("the scripts a test of a gate runs", () => {
	const made: string[] = [];
	afterAll(() => {
		removeAll(made);
	});
	// Scripts whose word names a folder, as the scripts stand after the
	// move, and what a test of a package at the top is then handed.
	const named = scriptsReading(made, "kept/pkg");
	const atTop = scriptsAtTop(named);

	it("are a copy with the word written in, each script beside it", () => {
		expect(named).not.toBe(SCRIPTS);
		expect(wordIn(named)).toBe("kept/pkg");
		for (const script of ["merge-gate.sh", "gate-here.sh", "gate-room.sh"])
			expect(existsSync(join(named, script)), script).toBe(true);
	});

	it("are the scripts themselves where they already hold the word asked", () => {
		expect(scriptsReading(made, "kept/pkg", named)).toBe(named);
	});

	it("are a copy with the word emptied, for a package at the top, where the scripts name a folder", () => {
		expect(atTop).not.toBe(named);
		expect(wordIn(atTop)).toBe("");
		expect(
			readFileSync(join(atTop, "merge-gate.sh"), "utf8"),
			"the gate as it stands",
		).toBe(readFileSync(join(named, "merge-gate.sh"), "utf8"));
		expect(wordIn(named), "the scripts handed in are left as they were").toBe(
			"kept/pkg",
		);
	});
});
