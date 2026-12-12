/**
 * The merge gates' scripts with their word for the package's folder set
 * as a test names it. The gates read the package from a folder of
 * origin's repository where gate-objects.sh's GATE_FOLDER names one, and
 * that word is the scripts' own, which nothing a gate is given can set.
 * So a test of a gate reading a folder runs a copy of the scripts with
 * the word written in, and the scripts as they stand are never changed.
 * Where the scripts already hold the word a test asks, they are run as
 * they stand, so once the word names a folder the cases of a gate
 * reading one judge the very scripts that merge.
 */

import {
	copyFileSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll } from "vitest";
import {
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
// Imported only to be named, so `--changed` runs the files that use
// this when the script that holds the word changes alone.
import "../../../scripts/gate-objects.sh";

const SCRIPTS = join(import.meta.dirname, "..", "..", "..", "scripts");
/** The line that holds the word, however it is set. */
const WORD = /^GATE_FOLDER=.*$/m;

/** The word the scripts in `from` hold for the package's folder. */
export function wordIn(from = SCRIPTS): string {
	const line = WORD.exec(
		readFileSync(join(from, "gate-objects.sh"), "utf8"),
	)?.[0];
	if (line === undefined)
		throw new Error("gate-objects.sh sets no GATE_FOLDER");
	return line.slice("GATE_FOLDER=".length);
}

/**
 * The folder a test of a gate reading a folder keeps its package in:
 * the one the scripts name as they stand, and `pkg` while they name
 * none.
 */
export function folderRead(): string {
	return wordIn() || "pkg";
}

/**
 * The scripts for a test of a gate judging a package that is its
 * repository's top: as they stand while their word names no folder,
 * and otherwise a copy with the word emptied, made once for the test
 * file that asks and gone when its tests end. So such a test reads the
 * same whichever way the word stands, and what a gate does reading a
 * folder is told by the files named for it.
 */
export function scriptsAtTop(from = SCRIPTS): string {
	if (wordIn(from) === "") return from;
	const kept: string[] = [];
	afterAll(() => {
		removeAll(kept);
	});
	return scriptsReading(kept, "", from);
}

/**
 * The scripts whose word for the package's folder is `word`, nothing
 * being the package as the repository's top: those in `from` where
 * that is their word, and otherwise a folder holding each as it stands
 * but for gate-objects.sh, with the word written in, which goes with
 * what `made` holds.
 */
export function scriptsReading(
	made: string[],
	word: string,
	from = SCRIPTS,
): string {
	if (wordIn(from) === word) return from;
	const copy = folder(made, "scripts");
	for (const entry of readdirSync(from, { withFileTypes: true })) {
		if (entry.isFile())
			copyFileSync(join(from, entry.name), join(copy, entry.name));
	}
	const objects = join(copy, "gate-objects.sh");
	writeFileSync(
		objects,
		readFileSync(objects, "utf8").replace(WORD, `GATE_FOLDER=${word}`),
	);
	return copy;
}
