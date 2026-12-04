/**
 * Whether a process is in a pid namespace of its own, told by its pid
 * and by how Linux names the namespace it is in.
 */

import { readlinkSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import {
	inOwnPidNamespace,
	isOwnPidNamespace,
	MACHINES_OWN,
	pidNamespaceHere,
	takePidNamespaceAs,
} from "../../../../lib/internal/process/pid-namespace.ts";

describe("a process in a pid namespace of its own", () => {
	it("is one that is first there, whatever can be read", () => {
		expect(
			isOwnPidNamespace(1, undefined, false),
			"pid 1, as a fenced lane is",
		).toBe(true);
		expect(
			isOwnPidNamespace(1, MACHINES_OWN, true),
			"the machine's first",
		).toBe(true);
	});

	it("is one whose namespace is not the machine's own, as a room's pi under its reaper", () => {
		expect(
			isOwnPidNamespace(2, "pid:[4026532901]", true),
			"pid 2 on a room, 4 December",
		).toBe(true);
	});

	it("is not one in the machine's own, whatever its pid", () => {
		expect(
			isOwnPidNamespace(55760, MACHINES_OWN, true),
			"a pi on the desktop",
		).toBe(false);
		expect(
			isOwnPidNamespace(2, MACHINES_OWN, true),
			"a low pid alone says nothing",
		).toBe(false);
	});

	it("is not one off Linux, where there are none and nothing reads", () => {
		expect(isOwnPidNamespace(4242, undefined, false), "on a Mac").toBe(false);
	});

	// Taking a pid that names nobody for one that does made rooms deaf;
	// the other mistake costs only the pid half of knowing what it sent.
	it("is taken for one on Linux where its namespace can't be read", () => {
		expect(
			isOwnPidNamespace(4242, undefined, true),
			"a /proc that gives no link",
		).toBe(true);
	});

	// The kernel's PROC_PID_INIT_INO, 0xEFFFFFFC, the same on every boot
	// of every machine: a slip here takes every desktop for a room.
	it("knows the machine's own by the number the kernel gives it", () => {
		expect(MACHINES_OWN).toBe("pid:[4026531836]");
		expect(MACHINES_OWN).toBe(`pid:[${0xefff_fffc}]`);
	});
});

describe("this process's own pid namespace", () => {
	// The setup takes every test's process as sharing the machine's own.
	beforeEach(() => takePidNamespaceAs(undefined));

	it.runIf(process.platform === "linux")(
		"is read as Linux names it, and judged by that reading",
		() => {
			const link = readlinkSync("/proc/self/ns/pid");

			expect(pidNamespaceHere()).toBe(link);
			expect(link).toMatch(/^pid:\[\d+\]$/);
			expect(inOwnPidNamespace(), "this process, as it really runs").toBe(
				process.pid === 1 || link !== MACHINES_OWN,
			);
		},
	);

	it.runIf(process.platform !== "linux")(
		"reads as none off Linux, where the pid names its process",
		() => {
			expect(pidNamespaceHere()).toBeUndefined();
			expect(inOwnPidNamespace(), "this process").toBe(false);
		},
	);

	it("is what a suite takes it as, until it reads again", () => {
		const read = inOwnPidNamespace();

		takePidNamespaceAs(!read);
		expect(inOwnPidNamespace(), "taken as the other").toBe(!read);

		takePidNamespaceAs(undefined);
		expect(inOwnPidNamespace(), "read again").toBe(read);
	});
});
