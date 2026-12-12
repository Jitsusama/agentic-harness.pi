/**
 * Names of what builds on the package stay out: the lines that say one
 * only fall.
 *
 * The package is to move into core.nix as a folder of it, and core.nix
 * holds no name of a machine, a machine repository, an employer or the
 * work's own projects: its `stands-alone` check refuses any line that
 * says one, in any case, and `stands-alone-waits` counts four more names
 * that are leaving. On 12 December 2026 4,649 lines in 734 files here
 * said one of those words, 4,014 of them in tests, most as a fixture's
 * machine name, and nothing stopped a change adding another. core.nix
 * won't take that many on a list, so they leave here first.
 *
 * So the lines found before this check are counted per file in
 * `names-waiting.txt`, and the list only shrinks: a file may not gain a
 * line that says one, and a file that loses one has its count lowered.
 * merge-gate.sh runs main's copy of this over every change it merges, and
 * refuses a change whose list holds a line or a count main's doesn't. A
 * test that needs a machine says kestrel, osprey, skiff or tern, as
 * core.nix's own tests do; code that behaves on a name takes it from a
 * setting, which the machine's own repository sets.
 *
 * A line is counted as core.nix's checks count it (`stands-alone` in its
 * tests/repository/checks.nix, and tests/repository/stands-alone-waits.nix
 * beside it), so the count here is what core.nix would refuse: a line of
 * any file, hidden ones too, that holds one of the words as it is spelt
 * below, read in any case. Whoever changes a list there changes it here.
 * This file and its list aren't read, since one has to name the words and
 * the other names files, and both go when the package moves, core.nix's
 * checks reading the folder from then.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { packageFiles } from "./package-files.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");

/** The shrink-only list of files and how many such lines each still has. */
const LIST = join(import.meta.dirname, "names-waiting.txt");

/** The two files that aren't read: this rule and its list. */
const UNREAD = new Set([
	"tests/package/code/names-stay-out.test.ts",
	"tests/package/code/names-waiting.txt",
]);

/**
 * How long a walk of the whole tree may take on a busy machine: as long
 * as merge-gate.sh gives it, since this limit wins over the gate's.
 */
const WALK = { timeout: 300_000 };

/** The words core.nix's stands-alone refuses, as it spells them. */
const REFUSED = [
	"shopify",
	"/opt/dev",
	"gitstream",
	"devx",
	"minerva",
	"cloudflare",
	"dotfiles",
	"joel-gerber",
	"joel.gerber",
	"grrbrr",
	"monorepo",
	"work repository",
	"work layer",
	"personal repository",
	"personal layer",
	"optimus",
	"penelope",
	"methuselah",
	"equilibrius",
	"tobi",
	"worldtree",
	"part deux",
	"world-in-a-bottle",
	"the-one-log",
	"omni-refs-4tw",
	"developer & ai",
	"#inv-",
	"aquifer",
	"acceluary",
	"deploy v3",
	"burke libbey",
	"bruckmayer",
];

/** The words core.nix's stands-alone-waits counts, as it spells them. */
const LEAVING = [
	"shop/world",
	"world/trees",
	"world trees",
	"gcp-provider",
	"gcp_provider",
	"gcpprovider",
	"merge garden",
	"merge-garden",
	"merge_garden",
	"mergegarden",
];

const WORDS = [...REFUSED, ...LEAVING];

/** Whether a line says one of the words, in any case. */
function names(line: string): boolean {
	const lower = line.toLowerCase();
	return WORDS.some((word) => lower.includes(word));
}

/** How many lines of a file's text say one of the words. */
function namingLines(text: string): number {
	// Most files say none, so the whole text is asked once before its lines.
	if (!names(text)) return 0;
	return text.split("\n").filter(names).length;
}

/** Each file's lines that say a word, for the files that have any. */
function counted(): Map<string, number> {
	const counts = new Map<string, number>();
	for (const file of packageFiles(ROOT)) {
		if (UNREAD.has(file)) continue;
		const text = readFileSync(join(ROOT, file), "utf8");
		// A file holding a NUL byte isn't text, and core.nix's search passes
		// it by as well.
		if (text.includes("\0")) continue;
		const count = namingLines(text);
		if (count > 0) counts.set(file, count);
	}
	return counts;
}

/** The list as it stands: each file and the count it may still have. */
function listed(): Map<string, number> {
	const counts = new Map<string, number>();
	for (const line of listLines()) {
		const [file, count] = line.split(/\s+/);
		if (file && count) counts.set(file, Number(count));
	}
	return counts;
}

/** The list's lines that aren't comments or blank. */
function listLines(): string[] {
	return readFileSync(LIST, "utf8")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "" && !line.startsWith("#"));
}

describe("the package's files", () => {
	it("tell a line that says a name from one that says none", () => {
		// A matcher that finds nothing passes everything. This is the check
		// that it finds a word as core.nix's search does and lets the rest by.
		expect(names('const host = "optimus";'), "a machine is found").toBe(true);
		expect(names("Sent from Penelope."), "in any case").toBe(true);
		expect(names("SHOPIFY_TOKEN=1"), "inside a longer word").toBe(true);
		expect(names("cd ~/world/trees/root"), "a leaving word is found").toBe(
			true,
		);
		expect(names("the merge garden's queue"), "with its space").toBe(true);
		expect(names('const host = "kestrel";'), "a made-up machine is none").toBe(
			false,
		);
		expect(names("the world's trees"), "nor words that only sit near").toBe(
			false,
		);
		expect(
			namingLines("optimus and penelope\nkestrel\nequilibrius\n"),
			"a line is counted once, however many it says",
		).toBe(2);
	});

	it("read every line of the list as a file and a count above 0", () => {
		// A count that won't parse, or a 0, would exempt its file for good or
		// never be flagged as stale.
		const unreadable = listLines().filter(
			(line) => !/^\S+\s+[1-9]\d*$/.test(line),
		);
		expect(
			unreadable,
			`these lines of tests/package/code/names-waiting.txt aren't a file and a count above 0; write each as "path count", or take it off at 0:\n${unreadable.join("\n")}`,
		).toEqual([]);
	});

	it("say a name of what builds on the package nowhere new", WALK, () => {
		const now = counted();
		const before = listed();
		const grown = [...now]
			.filter(([file, count]) => count > (before.get(file) ?? 0))
			.map(
				([file, count]) => `${file}: ${count}, listed ${before.get(file) ?? 0}`,
			);
		expect(
			grown,
			`these files name a machine, an employer, a machine repository or the work's own more often than tests/package/code/names-waiting.txt allows. In a test say a made-up machine (kestrel, osprey, skiff or tern) or a made-up owner; in code take the name from a setting. The words are in tests/package/code/names-stay-out.test.ts:\n${grown.join("\n")}`,
		).toEqual([]);
	});

	it("keep the list of names no longer than what's left", WALK, () => {
		const now = counted();
		const stale = [...listed()]
			.filter(([file, count]) => count > (now.get(file) ?? 0))
			.map(
				([file, count]) => `${file} ${now.get(file) ?? 0} (listed ${count})`,
			);
		expect(
			stale,
			`these files say such a name less often than tests/package/code/names-waiting.txt allows; lower each to the count given, or remove it at 0, since the list only shrinks:\n${stale.join("\n")}`,
		).toEqual([]);
	});
});
