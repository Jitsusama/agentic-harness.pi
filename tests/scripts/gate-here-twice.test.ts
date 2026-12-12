/**
 * What a room's host gate says and keeps of the cases its run of
 * test:host asked twice. A case that passed only at its second asking
 * is no reason to hold a merge, and is never hidden: the gate names it
 * in its own lines and keeps it in a record that outlasts the pass, so
 * one named often can be counted and mended. The names are the head's
 * to write, so the gate takes only the block the suite's reporter says
 * last, by its whole first line, and bounds what it relays.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { saidTwice } from "../host/end-to-end/support/every-case-ran.mjs";
import { removeAll } from "../lib/internal/carry/support/machines.ts";
import { git } from "../support/git-fixture.ts";
// Imported only to be named, so `--changed` runs this file when a script
// it runs changes alone; it runs them from their paths below.
import "../../scripts/gate-here.sh";
import "../../scripts/host-gate.sh";
// The check a gate runs on a room is the commit's own, which each case
// commits a stand-in for.
import "../../scripts/lent-check-run.sh";
import { scriptsAtTop } from "./support/gate-folder.ts";
import {
	answer,
	change,
	gateHome,
	kept,
	type Machine,
	machine as room,
} from "./support/room-gates.ts";

const HOST_GATE = join(scriptsAtTop(), "host-gate.sh");

const made: string[] = [];
afterEach(() => {
	removeAll(made);
});

/** A cloud room for one case, which goes when the case ends. */
const machine = (): Promise<Machine> => room(made);

/** Two cases asked twice, as the suite's reporter names them. */
const TWICE = [
	"tests/host/end-to-end/early-attach.test.ts: draws a window (first: the attach ended while the start was held)",
	"tests/host/engine/engine.test.ts: opens",
];
/** The gate's own first line for `count` cases asked twice. */
const header = (count: number) =>
	`host-gate: test:host asked ${count} case(s) twice, each passing the second time:`;

/** Commits `files`, and `said` as what the suite says last at that commit. */
async function changeSaying(
	on: Machine,
	said: string,
	...files: string[]
): Promise<string> {
	await change(on, "host/said.txt", ...files);
	writeFileSync(join(on.checkout, "host", "said.txt"), said);
	await git(on.checkout, "commit", "-q", "-am", "what the suite says");
	return git(on.checkout, "rev-parse", "HEAD");
}

/** Where the gate keeps the cases it named. */
const record = (on: Machine) => join(gateHome(on), "asked-twice.log");

/** The record's lines, each without the time it opens with. */
function recorded(on: Machine): string[] {
	return readFileSync(record(on), "utf8")
		.split("\n")
		.filter(Boolean)
		.map((line) => {
			expect(line).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ /);
			return line.slice(line.indexOf(" ") + 1);
		});
}

describe("a room's host gate, of the cases test:host asked twice", () => {
	it("tells the run to ask a failed case twice", async () => {
		const on = await machine();
		const sha = await change(on, "host/engine/engine.ts");

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(kept(on, sha, "test-host")).toContain(
			"a failed case is asked twice: 1\n",
		);
	});

	it("names them in its own lines where the run passed, as the reporter said them", async () => {
		const on = await machine();
		const sha = await changeSaying(
			on,
			`${saidTwice(TWICE)}\n Test Files  1 passed (1)\n`,
		);

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(
			[header(2), ...TWICE.map((line) => `  ${line}`), "host-gate: "].join(
				"\n",
			),
		);
		// The names end at the first line that isn't one.
		expect(answered.said).not.toContain("Test Files");
	});

	// A merge throws a passing gate's lines away, so the lines alone
	// would reach nobody.
	it("keeps each with its commit in a record that grows, and says where", async () => {
		const on = await machine();
		const sha = await changeSaying(on, `${saidTwice(TWICE)}\n`);

		const first = await answer(on, HOST_GATE, sha);
		expect(first.code, first.said).toBe(0);
		expect(first.said).toContain(
			`host-gate: kept with each named before in ${record(on)}; a case named there often is one to mend.`,
		);
		expect(recorded(on)).toEqual(TWICE.map((line) => `${sha} ${line}`));

		const again = await answer(on, HOST_GATE, sha);
		expect(again.code, again.said).toBe(0);
		expect(recorded(on)).toHaveLength(4);
	});

	it("keeps the record's last thousand lines once it passes two thousand", async () => {
		const on = await machine();
		const sha = await changeSaying(on, `${saidTwice(TWICE)}\n`);
		mkdirSync(gateHome(on), { recursive: true });
		const old = Array.from(
			{ length: 2000 },
			(_, nth) => `2026-12-12T00:00:00Z abc case ${nth}`,
		);
		writeFileSync(record(on), `${old.join("\n")}\n`);

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		const lines = recorded(on);
		expect(lines).toHaveLength(1000);
		expect(lines[0]).toBe("abc case 1002");
		expect(lines.slice(-2)).toEqual(TWICE.map((line) => `${sha} ${line}`));
	});

	it("names the first twenty under their whole count, each cut at four hundred letters", async () => {
		const on = await machine();
		const names = Array.from(
			{ length: 25 },
			(_, nth) => `engine.test.ts: case ${nth + 1}`,
		);
		names[0] = `engine.test.ts: ${"y".repeat(1000)}`;
		const sha = await changeSaying(on, `${saidTwice(names)}\n`);

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(header(25));
		expect(answered.said).toContain("  engine.test.ts: case 20\n");
		expect(answered.said).not.toContain("engine.test.ts: case 21");
		expect(answered.said).toContain("y".repeat(380));
		expect(answered.said).not.toContain("y".repeat(401));
		expect(recorded(on)).toHaveLength(20);
	});

	// A case can print a line that opens as the reporter's does. The
	// reporter speaks once the cases have ended, so its block is the last,
	// and its first line is whole.
	it("takes only the last block, and none whose first line isn't the reporter's whole", async () => {
		const on = await machine();
		const sha = await changeSaying(
			on,
			[
				"pnpm test:host asked 9 case(s) twice, each passing the second time:",
				"  forged: an earlier block",
				" Test Files  1 passed (1)",
				saidTwice(TWICE),
				"pnpm test:host asked 0 case(s) twice, and the gate is content",
				"  forged: under a line that only opens like it",
				"",
			].join("\n"),
		);

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(header(2));
		expect(answered.said).not.toContain("forged");
		expect(answered.said).not.toContain("content");
		expect(recorded(on)).toEqual(TWICE.map((line) => `${sha} ${line}`));
	});

	it("says nothing of asking twice, and keeps nothing, where no case was", async () => {
		const on = await machine();
		const sha = await change(on, "host/engine/engine.ts");

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).not.toContain("twice");
		expect(() => readFileSync(record(on))).toThrow(/ENOENT/);
	});

	// The reporter speaks after vitest's summary, so its block is the end
	// of the log: forty-five names would take all forty lines a refusal
	// shows, and the case that failed with them.
	it("shows what failed, not the block, where the run failed, and names them after it", async () => {
		const on = await machine();
		const names = Array.from(
			{ length: 45 },
			(_, nth) => `engine.test.ts: case ${nth + 1}`,
		);
		const sha = await changeSaying(
			on,
			`${saidTwice(names)}\n`,
			"host/broken.ts",
		);

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("E7: a case failed");
		expect(answered.said).toContain(header(45));
		expect(answered.said).toContain("  engine.test.ts: case 20\n");
		expect(answered.said).not.toContain("engine.test.ts: case 21");
		expect(answered.said.indexOf("E7: a case failed")).toBeLessThan(
			answered.said.indexOf(header(45)),
		);
		expect(recorded(on)).toHaveLength(20);
	});

	// Saying which cases were asked twice is a report, and a report can't
	// turn a pass into a refusal.
	it("passes a run that passed though the record can't be written, still naming them", async () => {
		const on = await machine();
		const sha = await changeSaying(on, `${saidTwice(TWICE)}\n`);
		// A folder where the record's file would be.
		mkdirSync(record(on), { recursive: true });

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(header(2));
		expect(answered.said).toContain(
			`host-gate: couldn't keep them in ${record(on)}.`,
		);
	});
});
