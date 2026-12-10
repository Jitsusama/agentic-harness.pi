/**
 * The stores the hourly sweeper speaks of: each pass's stamp is read
 * where its pass writes it, and each count a real pass writes is said
 * under its store's own words.
 */

import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	storeLines,
	storePasses,
} from "../../../extensions/work-integration/sweep-stores.ts";
import {
	agedResultsStamp,
	ageStoredResults,
} from "../../../lib/core/result/aging.ts";
import {
	ageCompiledInState,
	agedCompiledStamp,
} from "../../../lib/internal/fence/compile-cache-aging.ts";
import { passesLine } from "../../../lib/internal/files/pass-said.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import {
	ReviewerArtifactsStore,
	runsSweptStamp,
} from "../../../lib/subagent/artifacts.ts";

const DAY = 24 * 60 * 60 * 1000;

let root = "";

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "sweep-stores-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A file of 100 bytes at `at`, last read and written thirty days ago. */
function old(at: string): void {
	writeFileSync(at, "x".repeat(100));
	const when = new Date(Date.now() - 30 * DAY);
	utimesSync(at, when, when);
}

/**
 * What the sweeper says a pass took, were the stamp of the store it
 * calls `what` the one at `stamp`: the line's parts after when the pass
 * began and ended.
 */
async function tookAsSaid(what: string, stamp: string): Promise<string[]> {
	const pass = storePasses().find((one) => one.what === what);
	if (pass === undefined) throw new Error(`no store is called ${what}`);
	const line = await passesLine([{ ...pass, stamp }]);
	return line.split(", ").slice(3);
}

/** The counts the stamp at `stamp` holds beside its times and its bytes. */
function countsIn(stamp: string): string[] {
	const said: unknown = JSON.parse(readFileSync(stamp, "utf8"));
	if (typeof said !== "object" || said === null) return [];
	const apart = ["began", "ended", "full", "bytes"];
	return Object.keys(said)
		.filter((key) => !apart.includes(key))
		.sort();
}

/** The counts the sweeper says for the store it calls `what`. */
function countsSaidFor(what: string): string[] {
	const pass = storePasses().find((one) => one.what === what);
	return (pass?.counts ?? []).map(([key]) => key).sort();
}

it("names the four stores a bounded pass ages, each by its own stamp", () => {
	expect(storePasses().map(({ what, stamp }) => ({ what, stamp }))).toEqual([
		{
			what: "review rounds",
			stamp: join(stateDir("review"), "transcripts", ".runs-swept.json"),
		},
		{
			what: "fleet runs",
			stamp: join(stateDir("subagent-workflow"), ".runs-swept.json"),
		},
		{
			what: "tool results",
			stamp: join(stateDir("tool-results"), ".aged.json"),
		},
		{
			what: "compiled code",
			stamp: join(stateDir("node-compile-cache"), ".aged.json"),
		},
	]);
});

describe("what a real pass stamps, as the sweeper says it", () => {
	it("says the run folders a bounded sweep removed, for rounds and for fleet runs", async () => {
		const store = new ReviewerArtifactsStore(root);
		const paths = store.paths("one", "fast");
		await store.writeJsonAtomic(paths.resultPath, { ok: true });
		const when = new Date(Date.now() - DAY);
		utimesSync(paths.runDir, when, when);

		await store.cleanupTerminalRuns({
			maxAgeMs: -1,
			maxRuns: 0,
			bounded: { most: { entries: 1_000, bytes: 1_000_000 }, everyMs: DAY },
		});

		const stamp = runsSweptStamp(root);
		expect(await tookAsSaid("review rounds", stamp)).toEqual([
			"rounds removed 1",
			"0.0 MiB",
		]);
		expect(await tookAsSaid("fleet runs", stamp)).toEqual([
			"runs removed 1",
			"0.0 MiB",
		]);
		expect(countsIn(stamp), "every count the pass wrote is one said").toEqual(
			countsSaidFor("review rounds"),
		);
		expect(countsIn(stamp), "and for fleet runs").toEqual(
			countsSaidFor("fleet runs"),
		);
	});

	it("says the folders a pass over tool results read and the payloads it removed", async () => {
		mkdirSync(join(root, "one"));
		old(join(root, "one", "result-00000000000000aa.json"));
		mkdirSync(join(root, "two"));

		await ageStoredResults({ root, olderThanMs: 7 * DAY, everyMs: DAY });

		const stamp = agedResultsStamp(root);
		expect(await tookAsSaid("tool results", stamp)).toEqual([
			"folders read 2",
			"payloads removed 1",
			"0.0 MiB",
		]);
		expect(countsIn(stamp), "every count the pass wrote is one said").toEqual(
			countsSaidFor("tool results"),
		);
	});

	it("says the entries and the empty folders a pass over compiled code removed", async () => {
		mkdirSync(join(root, "v1"));
		old(join(root, "v1", "entry"));
		// A folder left empty long ago goes; the one this pass empties
		// has only now changed, and waits.
		const empty = join(root, "v0");
		mkdirSync(empty);
		const when = new Date(Date.now() - 30 * DAY);
		utimesSync(empty, when, when);

		await ageCompiledInState(root);

		const stamp = agedCompiledStamp(root);
		expect(await tookAsSaid("compiled code", stamp)).toEqual([
			"entries removed 1",
			"empty folders removed 1",
			"0.0 MiB",
		]);
		expect(countsIn(stamp), "every count the pass wrote is one said").toEqual(
			countsSaidFor("compiled code"),
		);
	});
});

describe("storeLines", () => {
	it("gives the engine folders' count and then the passes' stamps, weighing nothing past its moment", async () => {
		const lines = await storeLines(0);

		expect(lines.length, "the lines it gives").toBe(2);
		expect(
			lines[0]?.startsWith("host engine folders, counted and none removed: "),
			`the first line, ${lines[0]}`,
		).toBe(true);
		expect(
			lines[1]?.startsWith(
				"last bounded passes, as their stamps say: review rounds: ",
			),
			`the second line, ${lines[1]}`,
		).toBe(true);
	});
});
