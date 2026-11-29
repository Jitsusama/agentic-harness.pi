import { describe, expect, it } from "vitest";
import {
	fenceRuntimeDir,
	plainRuntimeDir,
} from "../../../../lib/internal/fence/fence-runtime-dir.ts";

describe("the runtime folder the fence lays", () => {
	it.each([
		["plain", "/run/user/1000", "/run/user/1000"],
		["ending in a slash", "/run/user/1000/", "/run/user/1000"],
		["ending in two slashes", "/run/user/1000//", "/run/user/1000"],
		["with a doubled slash", "/srv//run", "/srv/run"],
		["with a dotted part", "/srv/./run", "/srv/run"],
		["with a part undone", "/srv/x/../run", "/srv/run"],
	] as const)("read one named %s as its plainest form", (_, named, plain) => {
		expect(plainRuntimeDir(named)).toBe(plain);
	});

	it.each([
		["unset", undefined],
		["empty", ""],
		["relative", "run/user/1000"],
		["the root", "/"],
		["the root, doubled", "//"],
	] as const)("read one %s as none", (_, named) => {
		expect(plainRuntimeDir(named)).toBeUndefined();
	});

	it("read it from the environment's XDG_RUNTIME_DIR", () => {
		expect(fenceRuntimeDir({ XDG_RUNTIME_DIR: "/run/user/1000/" })).toBe(
			"/run/user/1000",
		);
		expect(fenceRuntimeDir({})).toBeUndefined();
	});
});
