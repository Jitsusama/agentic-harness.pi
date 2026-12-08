import { mkdirSync, mkdtempSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	fenceRuntimeDir,
	macNodeFolders,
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

describe("the folders a Mac's node keeps its holds in", () => {
	it("are each runtime folder's own, past its links and named once", () => {
		const base = realpathSync(mkdtempSync(join(tmpdir(), "nr-")));
		const cache = join(base, "C");
		mkdirSync(cache);
		symlinkSync(cache, join(base, "link"));

		const folders = macNodeFolders({}, () => [
			cache,
			`${cache}/`,
			join(base, "link"),
			undefined,
			join(base, "gone"),
		]);

		expect(folders).toEqual([
			join(cache, "mycelium"),
			join(base, "gone", "mycelium"),
		]);
	});

	it("take in the runtime folder the environment names", () => {
		expect(macNodeFolders({ AGENTS_RUNTIME_DIR: "/srv/run/" })).toContain(
			"/srv/run/mycelium",
		);
	});

	it("are none where no runtime folder is known", () => {
		expect(macNodeFolders({}, () => [undefined])).toEqual([]);
	});
});
