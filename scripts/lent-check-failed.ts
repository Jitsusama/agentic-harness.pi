/**
 * What failed in a lent check's tests, read from vitest's JSON reports, for
 * scripts/lent-check-run.sh. A change that reaches every test, as one to
 * package.json or tests/setup/ does, runs the whole suite, and on a lent
 * builder main's own suite fails a few cases (four of tests/package and a
 * few timing cases on 3 December). So, as the merge gate's Biome refuses
 * nothing main already faults, the check refuses only what fails at the
 * head and not at the commit the change was cut from.
 *
 *   node scripts/lent-check-failed.ts files REPORT [ASKED]
 *   node scripts/lent-check-failed.ts new HEAD_REPORT BASE_REPORT BASE_ROOT [ASKED]
 *   node scripts/lent-check-failed.ts none REPORT
 *
 * `files` prints each test file that failed, from the root, one a line.
 * `new` prints each failure HEAD_REPORT holds that BASE_REPORT, run in
 * the checkout at BASE_ROOT, doesn't, exiting 3 when there is one; a base
 * report that can't be read excuses nothing. ASKED names, a line each,
 * the files the head's run was asked for, and one its report doesn't
 * say passed or failed, as a run cut short leaves it, counts as failed.
 * Any other exit than 0, or 3 from `new`, is the script's own failure,
 * node's 1 for a crash included, which the run script reads as a fail.
 * `none` exits 0 where REPORT says the run counted no test and started
 * no file, and 1 for any other report or none: a vitest that fails
 * before it runs a test, as one whose projects it won't run together
 * does, writes such a report, and the base then fails the same way,
 * which would excuse it. A run whose every file failed to load counted
 * no test either, but it names those files, and is judged as any
 * failure is.
 *
 * A failure is the base's too where it has the same file and name, but
 * a rule under tests/package reads every file in one case, so one main
 * already fails would excuse any new break of it: those are the base's
 * only where they fail the same way, their message the same, read from
 * each checkout (1OGSE7's council on #2728, C).
 */

import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative } from "node:path";
import { isRecord } from "../lib/internal/record.ts";

/**
 * A test that failed: its file from the root, its full name, and what
 * its first error said, its stack left out and the root read as `.`.
 */
export interface Failure {
	readonly file: string;
	readonly name: string;
	readonly message?: string;
}

/** The files whose failures are the base's only where they say the same. */
const SAID_ALIKE = /^tests\/package\//;

/** Where a stack's frames begin, below what an error said. */
const FRAMES = /\n\s+at /;

/** What a file that failed with no case failing is named by: its own load. */
const WHOLE_FILE = "(the file itself)";

/** How `new` ends when the head holds a failure the base doesn't. */
export const FRESH = 3;

/** How a file's run ends in a report, where it ran to an end. */
const ENDED = new Set(["passed", "failed"]);

/**
 * Each failure in a vitest JSON report, its file read from `root`: every
 * case that failed, and a file that failed with none, as one that
 * couldn't load does. Each of `asked`, files from `root` the run was
 * asked for, that the report doesn't hold as passed or failed counts as
 * failed whole. A report that can't be read or isn't in vitest's shape
 * answers undefined.
 */
export function failuresOf(
	report: string,
	root: string,
	asked: readonly string[] = [],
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
	const ended = new Set<string>();
	for (const result of parsed.testResults) {
		if (!(isRecord(result) && typeof result.name === "string")) continue;
		const file = fromRoot(root, result.name);
		if (typeof result.status === "string" && ENDED.has(result.status))
			ended.add(file);
		const cases = Array.isArray(result.assertionResults)
			? result.assertionResults
			: [];
		let named = false;
		for (const each of cases) {
			if (!(isRecord(each) && each.status === "failed")) continue;
			const name = typeof each.fullName === "string" ? each.fullName : "";
			const message = saidBy(each, root);
			failures.push(message ? { file, name, message } : { file, name });
			named = true;
		}
		if (!named && result.status === "failed")
			failures.push({ file, name: WHOLE_FILE });
	}
	for (const file of asked)
		if (!ended.has(file)) failures.push({ file, name: WHOLE_FILE });
	return failures;
}

/**
 * Whether the vitest report at `report` says its run counted no test and
 * started no file. Only a report that says so: one that can't be read,
 * or holds no count, says nothing either way, and one naming a file,
 * as a file that failed to load is named, ran that far.
 */
export function ranNone(report: string): boolean {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(report, "utf8"));
	} catch {
		// No report, or half of one, counts nothing, which isn't a count of none.
		return false;
	}
	return (
		isRecord(parsed) &&
		parsed.numTotalTests === 0 &&
		Array.isArray(parsed.testResults) &&
		parsed.testResults.length === 0
	);
}

/**
 * What a case's first error said, without its stack, each mention of
 * `root` read as `.`, so a checkout at the base says it alike.
 */
function saidBy(each: Record<string, unknown>, root: string): string {
	const [first] = Array.isArray(each.failureMessages)
		? each.failureMessages
		: [];
	if (typeof first !== "string") return "";
	const [said = ""] = first.split(FRAMES);
	return [root, real(root)].reduce(
		(text, place) => text.replaceAll(place, "."),
		said,
	);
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
	const named = `${failure.file}\n${failure.name}`;
	if (!SAID_ALIKE.test(failure.file)) return named;
	return `${named}\n${failure.message ?? ""}`;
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
	const [command, head, ...rest] = words;
	if (command === "files" && head && rest.length <= 1) {
		const failures = failuresOf(head, root, askedIn(rest[0]));
		if (!failures) {
			said.err(`lent-check-failed: ${head} holds no report of vitest's`);
			return 2;
		}
		for (const file of new Set(failures.map((failure) => failure.file)))
			said.out(file);
		return 0;
	}
	if (command === "none" && head && rest.length === 0) {
		return ranNone(head) ? 0 : 1;
	}
	const [base, baseRoot, asked] = rest;
	if (command === "new" && head && base && baseRoot && rest.length <= 3) {
		const failures = failuresOf(head, root, askedIn(asked));
		if (!failures) {
			said.err(`lent-check-failed: ${head} holds no report of vitest's`);
			return 2;
		}
		const fresh = newFailures(failures, failuresOf(base, baseRoot));
		for (const failure of fresh) said.out(`${failure.file} > ${failure.name}`);
		return fresh.length > 0 ? FRESH : 0;
	}
	said.err(
		"lent-check-failed: files REPORT [ASKED], new HEAD_REPORT BASE_REPORT BASE_ROOT [ASKED], or none REPORT",
	);
	return 2;
}

/** The files the file at `path` names, a line each, or none without one. */
function askedIn(path: string | undefined): string[] {
	if (path === undefined) return [];
	return readFileSync(path, "utf8").split("\n").filter(Boolean);
}

if (import.meta.main) {
	process.exitCode = main(process.argv.slice(2), process.cwd());
}
