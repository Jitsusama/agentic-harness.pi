/**
 * The process table a Mac keeps, read through its `ps`: every process,
 * its group and start, and its environment, a look at the whole table
 * answering for a second and one process read alone outside it.
 */

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { darwinProcessTable } from "../../../host/engine/darwin-process-table.ts";
import {
	ownerMark,
	processTable,
	readsProcesses,
} from "../../../host/engine/tool-children.ts";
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

	it("marks its owner by its start, a mark that runs while it does", () => {
		const table = darwinProcessTable(fakePs(() => [self, call]));
		expect(readsProcesses(table)).toBe(true);
		expect(ownerMark(table)).toBe(`${process.pid}:${STARTED}`);
	});

	it("keeps none where ps can't be run", async () => {
		const table = darwinProcessTable(
			fakePs(
				() => [self],
				() => true,
			),
		);
		expect(readsProcesses(table)).toBe(false);
		expect(await table.pids()).toEqual([]);
		expect(await table.environ(process.pid)).toBeUndefined();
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
