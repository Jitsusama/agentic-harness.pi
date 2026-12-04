/**
 * Whether a process is in a pid namespace of its own, told by its pid
 * and by how Linux names the namespace it is in.
 */

import { beforeEach, describe, expect, it } from "vitest";
import {
	inOwnPidNamespace,
	MACHINES_OWN,
	takePidNamespaceAs,
} from "../../../../lib/internal/process/pid-namespace.ts";

describe("a process in a pid namespace of its own", () => {
	// The setup takes every test's process as sharing the machine's own.
	beforeEach(() => takePidNamespaceAs(undefined));

	it("is one that is first there, whatever can be read", () => {
		expect(
			inOwnPidNamespace(1, () => undefined),
			"pid 1, as a fenced lane is",
		).toBe(true);
	});

	it("is one whose namespace is not the machine's own, as a room's pi under its reaper", () => {
		expect(
			inOwnPidNamespace(2, () => "pid:[4026532901]"),
			"pid 2 on a room, 4 December",
		).toBe(true);
	});

	it("is not one in the machine's own, whatever its pid", () => {
		expect(
			inOwnPidNamespace(55760, () => MACHINES_OWN),
			"a pi on the desktop",
		).toBe(false);
		expect(
			inOwnPidNamespace(2, () => MACHINES_OWN),
			"a low pid alone says nothing",
		).toBe(false);
	});

	it("is not taken for one where the namespace can't be read, as off Linux", () => {
		expect(
			inOwnPidNamespace(4242, () => undefined),
			"no /proc to read",
		).toBe(false);
	});

	it("is what a suite takes it as, until it reads again", () => {
		takePidNamespaceAs(true);
		expect(
			inOwnPidNamespace(55760, () => MACHINES_OWN),
			"taken as apart",
		).toBe(true);

		takePidNamespaceAs(undefined);
		expect(
			inOwnPidNamespace(55760, () => MACHINES_OWN),
			"read again",
		).toBe(false);
	});
});
