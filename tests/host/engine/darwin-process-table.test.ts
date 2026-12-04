/**
 * The process table a Mac keeps, read through its `ps`: every process,
 * its group and start, and its environment, a look at the whole table
 * answering for a second and one process read alone outside it.
 */

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	darwinProcessTable,
	TableUnread,
} from "../../../host/engine/darwin-process-table.ts";
import {
	conversationMarker,
	ownerMark,
	type ProcessTable,
	processTable,
	readsProcesses,
	reapLeftBehind,
	reapToolChildren,
} from "../../../host/engine/tool-children.ts";
import type { Ps } from "../../../lib/internal/shell/darwin-ps.ts";
import { type FakeProcess, fakePs } from "../../support/fake-ps.ts";

/** A start to the second, as `lstart` reads it. */
const STARTED = Math.floor(Date.parse("2026-11-02T06:55:00Z") / 1000);

const self: FakeProcess = {
	pid: process.pid,
	group: process.pid,
	started: STARTED,
	command: "node host.js",
	environment: { HOME: "/h" },
};
const call: FakeProcess = {
	pid: 4242,
	group: 4242,
	started: STARTED + 5,
	// Not Apple's own bash, whose environment `-E` never shows.
	command: "/opt/homebrew/bin/bash -c eval it",
	environment: { PI_BASH_CALL: "m1", PI_HOST_KEY: "k" },
};

/** A process a conversation's tool started, under host key `k`. */
const child: FakeProcess = {
	pid: 600,
	group: 600,
	started: STARTED + 9,
	command: "/opt/homebrew/bin/node server.js",
};

/** The environment of a process conversation `a` started under the host marked `mark`. */
function marked(mark: string): Record<string, string> {
	return conversationMarker("a", { key: "k", mark });
}

/** No call carried to another host, read whole. */
function nothingCarried() {
	return { marks: new Set<string>(), groups: new Set<number>() };
}

/** `table`, its kills kept rather than sent, since its pids are made up. */
function unkilled(table: ProcessTable): {
	table: ProcessTable;
	killed: unknown[];
} {
	const killed: unknown[] = [];
	return { table: { ...table, kill: (target) => killed.push(target) }, killed };
}

describe("a Mac's process table", () => {
	it("lists every process and reads each one's environment", async () => {
		const table = darwinProcessTable(fakePs(() => [self, call]));
		expect(await table.pids()).toEqual([process.pid, 4242]);
		expect(await table.environ(4242)).toEqual(call.environment);
		expect(
			await table.environ(4242, "PI_BASH_CALL="),
			"one mentioning what is sought",
		).toEqual(call.environment);
		expect(
			await table.environ(process.pid, "PI_BASH_CALL="),
			"none for one that doesn't",
		).toBeUndefined();
		expect(await table.environ(7), "none for one gone").toBeUndefined();
	});

	it("reads each one's group and start, from a fresh look or alone", async () => {
		let now = 0;
		const ps = fakePs(() => [self, call]);
		const table = darwinProcessTable(ps, () => now);
		expect(table.group(4242), "read alone").toBe(4242);
		expect(table.started(4242)).toBe(STARTED + 5);
		await table.pids();
		const looked = ps.runs();
		expect(table.group(4242), "from the look").toBe(4242);
		expect(ps.runs(), "a fresh look answers").toBe(looked);
		now = 1000;
		expect(table.started(4242), "a stale one doesn't").toBe(STARTED + 5);
		expect(ps.runs()).toBe(looked + 1);
		expect(table.cgroup(4242), "a Mac has no cgroups").toBeUndefined();
	});

	it("reads each one's command line, and none for one gone", () => {
		const table = darwinProcessTable(fakePs(() => [self, call]));
		expect(table.command?.(4242)).toBe(call.command);
		expect(table.command?.(7), "one gone").toBeUndefined();
	});

	it("says some processes hide their marks, as Apple's programs show ps no environment", () => {
		expect(
			darwinProcessTable(fakePs(() => [self, call])).marksHidden,
			"the table says marks may be hidden",
		).toBe(true);
	});

	it("marks its owner by its start, a mark that runs while it does", () => {
		const table = darwinProcessTable(fakePs(() => [self, call]));
		expect(readsProcesses(table), "the table reads processes").toBe(true);
		expect(ownerMark(table)).toBe(`${process.pid}:${STARTED}`);
	});

	it("asks its start again where one ps fails as it starts", () => {
		let runs = 0;
		const table = darwinProcessTable(
			fakePs(
				() => [self, call],
				() => ++runs === 1,
			),
		);
		expect(ownerMark(table)).toBe(`${process.pid}:${STARTED}`);
	});

	it("starts, with the mark for no table, where ps answers only between its reads of the start", () => {
		let runs = 0;
		const table = darwinProcessTable(
			fakePs(
				() => [self, call],
				// Its three asks of the start fail; the look at whether it has a table answers.
				() => ++runs <= 3,
			),
		);
		expect(ownerMark(table)).toBe(
			`${process.pid}:${Math.round(performance.timeOrigin)}`,
		);
		expect(ownerMark(table), "ps answering now").toBe(
			`${process.pid}:${STARTED}`,
		);
	});

	it("asks a ps that never answers its start only three times", () => {
		const ps = fakePs(
			() => [self],
			() => true,
		);
		ownerMark(darwinProcessTable(ps));
		expect(ps.runs()).toBe(3);
	});

	it("reaps a conversation's tools by the look that found them where ps of the host alone fails", async () => {
		const ps = fakePs(() => [
			self,
			{ ...child, environment: marked(`${process.pid}:${STARTED}`) },
		]);
		const looksOnly: Ps = {
			read: ps.read,
			readNow: (args) => (args.includes("-p") ? undefined : ps.readNow(args)),
		};
		const { table, killed } = unkilled(darwinProcessTable(looksOnly));
		expect(
			(await reapToolChildren("a", table, nothingCarried())).groups,
		).toEqual([600]);
		expect(killed).toEqual([{ group: 600 }]);
	});

	it("says a close's reap waited where ps fails to list the table, not that it ended all", async () => {
		const failing = { now: false };
		const ps = fakePs(
			() => [
				self,
				{ ...child, environment: marked(`${process.pid}:${STARTED}`) },
			],
			() => failing.now,
		);
		const { table, killed } = unkilled(darwinProcessTable(ps));
		failing.now = true;
		expect(await reapToolChildren("a", table, nothingCarried())).toEqual({
			groups: [],
			pids: [],
			waited: true,
		});
		expect(killed).toEqual([]);
	});

	it("spares its own conversations where ps failed as it started and answers later", async () => {
		const failing = { start: true };
		// Read only once ps answers, by when the mark is made.
		const ps = fakePs(
			() => [self, { ...child, environment: marked(mark) }],
			() => failing.start,
		);
		const { table, killed } = unkilled(darwinProcessTable(ps));
		const mark = ownerMark(table);
		expect(mark, "the mark for no table").not.toBe(`${process.pid}:${STARTED}`);
		failing.start = false;
		expect(await reapLeftBehind("k", table, nothingCarried())).toEqual({
			groups: [],
			pids: [],
		});
		expect(killed).toEqual([]);
	});

	it("judges an owner by the look that found what it left, not by a ps of its own", async () => {
		const owner: FakeProcess = {
			pid: 500,
			group: 500,
			started: STARTED,
			command: "node host.js",
		};
		const ps = fakePs(() => [
			self,
			owner,
			{ ...child, environment: marked(`500:${STARTED}`) },
		]);
		// Every read of one process fails; only the whole table's answer.
		const looksOnly: Ps = {
			read: ps.read,
			readNow: (args) => (args.includes("-p") ? undefined : ps.readNow(args)),
		};
		const { table, killed } = unkilled(darwinProcessTable(looksOnly));
		expect(await reapLeftBehind("k", table, nothingCarried())).toEqual({
			groups: [],
			pids: [],
		});
		expect(killed).toEqual([]);
	});

	// #2495's round after round 5, C: a live owner read as dead has its tools killed.
	it("reads a start the last look held as it was where ps of one process then fails", async () => {
		const owner: FakeProcess = {
			pid: 500,
			group: 500,
			started: STARTED,
			command: "node host.js",
		};
		const ps = fakePs(() => [self, owner]);
		const looksOnly: Ps = {
			read: ps.read,
			readNow: (args) => (args.includes("-p") ? undefined : ps.readNow(args)),
		};
		const clock = { now: 0 };
		const table = darwinProcessTable(looksOnly, () => clock.now);
		await table.pids();
		// Past the second a look answers for.
		clock.now = 60_000;
		expect(table.started(owner.pid), "alive as the look found it").toBe(
			STARTED,
		);
		expect(table.started(777), "ended before the look").toBeUndefined();
	});

	it("lists the table as unread, not empty, where ps can't be run", async () => {
		const table = darwinProcessTable(
			fakePs(
				() => [self],
				() => true,
			),
		);
		expect(readsProcesses(table), "the table reads no processes").toBe(false);
		await expect(table.pids()).rejects.toThrow(TableUnread);
		await expect(table.environ(process.pid)).rejects.toThrow(TableUnread);
	});

	// #2495 round 5's A: a start's reap names its pids, so lists nothing.
	it("says a start's reap of the pids it found waited where ps then fails, not that it ended all", async () => {
		const failing = { now: false };
		const ps = fakePs(
			() => [
				self,
				{ ...child, environment: marked(`${process.pid}:${STARTED}`) },
			],
			() => failing.now,
		);
		const { table, killed } = unkilled(darwinProcessTable(ps));
		failing.now = true;
		expect(
			await reapToolChildren("a", table, nothingCarried(), [child.pid]),
		).toEqual({ groups: [], pids: [], waited: true });
		expect(killed).toEqual([]);
	});

	// Only a machine with /proc tells the two apart by a cgroup.
	it.skipIf(!existsSync("/proc/self/cgroup"))(
		"is the table on a Mac, and /proc elsewhere",
		() => {
			expect(processTable("darwin").cgroup(process.pid)).toBeUndefined();
			expect(processTable("linux").cgroup(process.pid)).toBeTypeOf("string");
		},
	);
});
