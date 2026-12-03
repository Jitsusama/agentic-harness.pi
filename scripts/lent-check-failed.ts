/**
 * What failed in a lent check's tests, read from vitest's JSON reports, for
 * scripts/lent-check-run.sh. A change that reaches every test, as one to
 * package.json or tests/setup/ does, runs the whole suite, and on a lent
 * builder main's own suite fails a few cases (four of tests/package and a
 * few timing cases on 3 December). So, as the merge gate's Biome refuses
 * nothing main already faults, the check refuses only what fails at the
 * head and not at the commit the change was cut from.
 *
 *   node scripts/lent-check-failed.ts files REPORT
 *   node scripts/lent-check-failed.ts new HEAD_REPORT BASE_REPORT BASE_ROOT
 *
 * `files` prints each test file that failed, from the root, one a line.
 * `new` prints each failure HEAD_REPORT holds that BASE_REPORT, run in
 * the checkout at BASE_ROOT, doesn't, exiting 1 when there is one; a base
 * report that can't be read excuses nothing.
 */

import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative } from "node:path";
import { isRecord } from "../lib/internal/record.ts";

/** A test that failed: its file from the root, and its full name. */
export interface Failure {
	readonly file: string;
	readonly name: string;
}

/** What a file that failed with no case failing is named by: its own load. */
const WHOLE_FILE = "(the file itself)";

/**
 * Each failure in a vitest JSON report, its file read from `root`: every
 * case that failed, and a file that failed with none, as one that
 * couldn't load does. A report that can't be read or isn't in vitest's
 * shape answers undefined.
 */
export function failuresOf(
	report: string,
	root: string,
): Failure[] | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(report, "utf8"));
	} catch {
		// A run that died before its report leaves none, or half of one;
		// either proves nothing, which undefined says.
		return undefined;
	}
	if (!(isRecord(parsed) && Array.isArray(parsed.testResults))) return;
	const failures: Failure[] = [];
	for (const result of parsed.testResults) {
		if (!(isRecord(result) && typeof result.name === "string")) continue;
		const file = fromRoot(root, result.name);
		const cases = Array.isArray(result.assertionResults)
			? result.assertionResults
			: [];
		let named = false;
		for (const each of cases) {
			if (!(isRecord(each) && each.status === "failed")) continue;
			const name = typeof each.fullName === "string" ? each.fullName : "";
			failures.push({ file, name });
			named = true;
		}
		if (!named && result.status === "failed")
			failures.push({ file, name: WHOLE_FILE });
	}
	return failures;
}

/**
 * `file` from `root`: as given where it lies under it, and otherwise as
 * the disk resolves both, so a root reached through a link and a report
 * vitest wrote from the resolved folder read alike.
 */
function fromRoot(root: string, file: string): string {
	const given = relative(root, file);
	if (!(given.startsWith("..") || isAbsolute(given))) return given;
	return relative(real(root), real(file));
}

/** `path` as the disk resolves it; a path that is gone stays as given. */
function real(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// A test file removed since its run, or a root given as a name
		// alone, has nothing to resolve; as given it still compares.
		return path;
	}
}

/** The failures at the head that the base doesn't share, by file and name. */
export function newFailures(
	head: readonly Failure[],
	base: readonly Failure[] | undefined,
): Failure[] {
	const shared = new Set((base ?? []).map(keyOf));
	return head.filter((failure) => !shared.has(keyOf(failure)));
}

function keyOf(failure: Failure): string {
	return `${failure.file}\n${failure.name}`;
}

/** Where a run of the script writes: its answer, and what went wrong. */
export interface Said {
	readonly out: (line: string) => void;
	readonly err: (line: string) => void;
}

const CONSOLE: Said = {
	out: (line) => console.log(line),
	err: (line) => console.error(line),
};

/**
 * Runs the command `words` name from `root`, saying what it found to
 * `said`, and answers the exit it ends with.
 */
export function main(
	words: readonly string[],
	root: string,
	said: Said = CONSOLE,
): number {
	const [command, head, base, baseRoot] = words;
	if (command === "files" && head) {
		const failures = failuresOf(head, root);
		if (!failures) {
			said.err(`lent-check-failed: ${head} holds no report of vitest's`);
			return 2;
		}
		for (const file of new Set(failures.map((failure) => failure.file)))
			said.out(file);
		return 0;
	}
	if (command === "new" && head && base && baseRoot) {
		const failures = failuresOf(head, root);
		if (!failures) {
			said.err(`lent-check-failed: ${head} holds no report of vitest's`);
			return 2;
		}
		const fresh = newFailures(failures, failuresOf(base, baseRoot));
		for (const failure of fresh) said.out(`${failure.file} > ${failure.name}`);
		return fresh.length > 0 ? 1 : 0;
	}
	said.err(
		"lent-check-failed: files REPORT, or new HEAD_REPORT BASE_REPORT BASE_ROOT",
	);
	return 2;
}

if (import.meta.main) {
	process.exitCode = main(process.argv.slice(2), process.cwd());
}
