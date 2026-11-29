/**
 * What a Mac's `ps` says of its processes, read as a Mac prints it: each
 * one's group, start and command, and the environment `-E` prints after
 * the command, read only where it follows the command it should.
 */

import { describe, expect, it } from "vitest";
import {
	environmentNow,
	environmentsNow,
	environOf,
	parsePsCommands,
	parsePsRows,
} from "../../../../lib/internal/shell/darwin-ps.ts";
import { type FakeProcess, fakePs } from "../../../support/fake-ps.ts";

/** A start to the second, as `lstart` reads it. */
const STARTED = Math.floor(Date.parse("2026-11-02T06:55:00") / 1000);

const shell: FakeProcess = {
	pid: 4242,
	group: 4242,
	started: STARTED,
	command: "/bin/bash -c eval it",
	environment: { PI_BASH_CALL: "mark-1", HOME: "/Users/someone" },
};

describe("a Mac's ps", () => {
	it("reads each process's group, start and command, a day padded or not", () => {
		const rows = parsePsRows(
			[
				"  4242  4242 Mon Nov  2 06:55:00 2026 /bin/bash -c eval it",
				"    17    1 Thu Nov 12 23:01:09 2026 /sbin/launchd",
				"not a row",
			].join("\n"),
		);
		expect(rows.get(4242)).toEqual({
			pid: 4242,
			group: 4242,
			started: STARTED,
			command: "/bin/bash -c eval it",
		});
		expect(rows.get(17)?.started).toBe(
			Math.floor(Date.parse("2026-11-12T23:01:09") / 1000),
		);
		expect(rows.size).toBe(2);
	});

	it("reads what -E printed after each command", () => {
		const commands = parsePsCommands(
			"  4242 /bin/bash -c eval it PI_BASH_CALL=mark-1\n",
		);
		expect(commands.get(4242)).toBe("/bin/bash -c eval it PI_BASH_CALL=mark-1");
	});

	it("reads the environment after the command, a value with spaces whole", () => {
		expect(
			environOf(
				"/bin/bash -c eval it PI_BASH_CALL=mark-1 TITLE=a long one HOME=/h",
				"/bin/bash -c eval it",
			),
		).toEqual({ PI_BASH_CALL: "mark-1", TITLE: "a long one", HOME: "/h" });
	});

	// Another account's process, or a pid taken again between the looks.
	it("reads none where -E printed another command", () => {
		expect(
			environOf("/usr/bin/other PI_BASH_CALL=mark-1", "/bin/bash -c eval it"),
		).toBeUndefined();
	});

	it("reads every process's environment, or one's, at once", () => {
		const other: FakeProcess = {
			pid: 99,
			group: 99,
			started: STARTED,
			command: "/usr/bin/other",
		};
		const ps = fakePs(() => [shell, other]);
		const all = environmentsNow(ps);
		expect(all?.get(4242)?.PI_BASH_CALL).toBe("mark-1");
		expect(all?.get(99), "another account's shows none").toEqual({});
		expect(environmentNow(4242, ps)?.PI_BASH_CALL).toBe("mark-1");
		expect(environmentNow(7, ps), "one gone").toBeUndefined();
	});

	it("reads nothing where ps can't be run", () => {
		const ps = fakePs(
			() => [shell],
			() => true,
		);
		expect(environmentsNow(ps)).toBeUndefined();
		expect(environmentNow(4242, ps)).toBeUndefined();
	});
});
