/**
 * What a Mac's `ps` says of its processes, read as a Mac prints it: each
 * one's group, start and command, the environment `-E` prints after the
 * command, read only where it follows the command it should, and a
 * call's shell proved by the comment its command line ends with.
 */

import { describe, expect, it } from "vitest";
import {
	callComment,
	callNamed,
	callShellNow,
	callShellsNow,
	environmentsNow,
	environOf,
	namesCall,
	parsePsCommands,
	parsePsRows,
	programPs,
} from "../../../../lib/internal/shell/darwin-ps.ts";
import { type FakeProcess, fakePs } from "../../../support/fake-ps.ts";

/** A start to the second, as `lstart` reads it. */
const STARTED = Math.floor(Date.parse("2026-11-02T06:55:00Z") / 1000);

const MARK = "0b9c5c1e-7f1d-4c2a-9a55-1f6a2c0e3d44";

/** A Homebrew bash, not Apple's, so `-E` shows its environment. */
const shell: FakeProcess = {
	pid: 4242,
	group: 4242,
	started: STARTED,
	command: "/opt/homebrew/bin/bash -c eval it",
	environment: { PI_BASH_CALL: "mark-1", HOME: "/Users/someone" },
};

/** A call's shell as a Mac runs it: Apple's bash, its mark in a comment. */
const callShell: FakeProcess = {
	pid: 5151,
	group: 5151,
	started: STARTED + 10,
	command: `/bin/bash -c exit $s ${callComment(MARK)}`,
	environment: { PI_BASH_CALL: MARK },
};

describe("a Mac's ps", () => {
	it("reads each process's group, start and command in UTC, a day padded or not", () => {
		const rows = parsePsRows(
			[
				"  4242  4242 Mon Nov  2 06:55:00 2026 /bin/bash -c eval it",
				"    17   17 Thu Nov 12 23:01:09 2026 /usr/sbin/cfprefsd",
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
			Math.floor(Date.parse("2026-11-12T23:01:09Z") / 1000),
		);
		expect(rows.size).toBe(2);
	});

	// A kill of group 0 or 1 would reach the kernel's or launchd's, and so far past a call's.
	it("reads a process in the system's own group 0 or 1 as unknown", () => {
		const rows = parsePsRows(
			[
				"     1     1 Thu Nov 12 23:01:09 2026 /sbin/launchd",
				"  4242     0 Mon Nov  2 06:55:00 2026 /bin/bash -c eval it",
				"  4243     2 Mon Nov  2 06:55:00 2026 /bin/bash -c eval it",
			].join("\n"),
		);
		expect([...rows.keys()]).toEqual([4243]);
	});

	// A value's newline may print what reads as another pid's line.
	it("reads a pid printed on two lines as unknown", () => {
		const forged = [
			"  4242  4242 Mon Nov  2 06:55:00 2026 /bin/bash -c eval it",
			"  4242  4242 Mon Nov  2 06:55:00 2026 /bin/bash -c x # pi-call-m",
		].join("\n");
		expect(parsePsRows(forged).has(4242), "its rows").toBe(false);
		expect(
			parsePsCommands("  4242 one\n  4242 two\n  7 three\n"),
			"its commands",
		).toEqual(new Map([[7, "three"]]));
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

	// A value holding ` PI_BASH_CALL=` text reads as an entry of its own.
	it("reads none where a variable is named twice", () => {
		expect(
			environOf(
				"/bin/bash -c eval it TITLE=x PI_BASH_CALL=forged PI_BASH_CALL=mark-1",
				"/bin/bash -c eval it",
			),
		).toBeUndefined();
	});

	// Another account's process, or a pid taken again between the looks.
	it("reads none where -E printed another command", () => {
		expect(
			environOf("/usr/bin/other PI_BASH_CALL=mark-1", "/bin/bash -c eval it"),
		).toBeUndefined();
	});

	it("reads every process's environment at once, none for Apple's own", () => {
		const other: FakeProcess = {
			pid: 99,
			group: 99,
			started: STARTED,
			command: "/usr/bin/other",
			environment: { PI_BASH_CALL: "mark-1" },
		};
		const all = environmentsNow(fakePs(() => [shell, other]));
		expect(all?.get(4242)?.PI_BASH_CALL).toBe("mark-1");
		expect(all?.get(99), "Apple's own shows none").toEqual({});
	});

	it("reads nothing where ps can't be run", () => {
		const ps = fakePs(
			() => [shell, callShell],
			() => true,
		);
		expect(environmentsNow(ps)).toBeUndefined();
		expect(callShellNow(callShell.pid, MARK, undefined, ps)).toBeUndefined();
		expect(callShellsNow(MARK, ps)).toBeUndefined();
	});

	it("runs its ps in UTC and the C locale", () => {
		const printed = programPs("env").readNow([]) ?? "";
		expect(printed).toMatch(/^TZ=UTC0$/m);
		expect(printed).toMatch(/^LC_ALL=C$/m);
	});
});

describe("a call's shell on a Mac", () => {
	it("ends its command line with a comment naming its mark, only for a mark one word holds", () => {
		expect(callComment(MARK)).toBe(`# pi-call-${MARK}`);
		expect(callComment("a b"), "a mark with a space").toBeUndefined();
		expect(callComment("a;b"), "a mark the shell would read").toBeUndefined();
		expect(callComment(""), "no mark").toBeUndefined();
	});

	it("is named by its line's last two words alone", () => {
		const comment = callComment(MARK) ?? "";
		expect(namesCall(`/bin/bash -c x ${comment}`, MARK)).toBe(true);
		expect(
			namesCall(`/bin/bash -c x ${comment} more`, MARK),
			"the mark elsewhere in the line",
		).toBe(false);
		expect(
			namesCall(`/bin/bash -c x #pi-call-${MARK}`, MARK),
			"not the comment's two words",
		).toBe(false);
		expect(
			namesCall(`/bin/bash -c x ${comment}`, "another"),
			"another call's",
		).toBe(false);
	});

	it("names the call a line's last two words name, and none for any other line", () => {
		const comment = callComment(MARK) ?? "";
		expect(callNamed(`/bin/bash -c x ${comment}`)).toBe(MARK);
		expect(
			callNamed(`/bin/bash -c x ${comment} more`),
			"the comment elsewhere in the line",
		).toBeUndefined();
		expect(
			callNamed("/bin/bash -c x # pi-call-"),
			"no mark after it",
		).toBeUndefined();
		expect(
			callNamed("/bin/bash -c x # pi-call-a/b"),
			"a word no mark is",
		).toBeUndefined();
		expect(callNamed("/bin/sleep 5"), "no comment").toBeUndefined();
	});

	it("is proved by its own line: its group, false for another's, unknown for none", () => {
		const ps = fakePs(() => [shell, callShell]);
		expect(callShellNow(callShell.pid, MARK, undefined, ps), "its own").toBe(
			callShell.group,
		);
		expect(
			callShellNow(shell.pid, MARK, undefined, ps),
			"a line not ending with its comment",
		).toBe(false);
		expect(
			callShellNow(7, MARK, undefined, ps),
			"a pid ps prints nothing for",
		).toBeUndefined();
	});

	it("is not proved where its shell started before the call", () => {
		const ps = fakePs(() => [callShell]);
		const started = callShell.started * 1000;
		expect(
			callShellNow(callShell.pid, MARK, started, ps),
			"the call's own second",
		).toBe(callShell.group);
		expect(
			callShellNow(callShell.pid, MARK, started + 1000, ps),
			"a second before the call",
		).toBe(false);
	});

	it("is read for its pid alone, so another pid's line can't stand in", () => {
		const asked: string[][] = [];
		const ps = fakePs(() => [shell, callShell]);
		const watched = {
			read: ps.read,
			readNow: (args: readonly string[]) => {
				asked.push([...args]);
				return ps.readNow(args);
			},
		};
		callShellNow(callShell.pid, MARK, undefined, watched);
		expect(asked).toEqual([
			["-ww", "-o", "pid=,pgid=,lstart=,command=", "-p", `${callShell.pid}`],
		]);
	});

	it("is found on the whole table, each proved alone", () => {
		const twin: FakeProcess = { ...callShell, pid: 6262, group: 6262 };
		const ps = fakePs(() => [shell, callShell, twin]);
		expect(callShellsNow(MARK, ps)).toEqual([
			{ pid: callShell.pid, group: callShell.group },
			{ pid: twin.pid, group: twin.group },
		]);
		expect(callShellsNow("another", ps), "another call's").toEqual([]);
	});
});
