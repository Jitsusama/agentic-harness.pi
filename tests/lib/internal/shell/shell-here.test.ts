import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	bashOnPath,
	type ShellLook,
	shellHere,
} from "../../../../lib/internal/shell/shell-here.ts";

/** A cloud room: no /bin/bash, and bash in the system's profile. */
const ROOM: ShellLook = {
	platform: "linux",
	path: () => "/world/home/bin:/run/current-system/sw/bin:/usr/bin",
	exists: () => false,
	runnable: (path) =>
		path === "/run/current-system/sw/bin/bash" || path === "/usr/bin/bash",
};

describe("the bash pi would ask `which` for", () => {
	it("is the first on PATH this user may run, where there is no /bin/bash", () => {
		expect(bashOnPath(ROOM)).toBe("/run/current-system/sw/bin/bash");
	});

	it.each<[string, Partial<ShellLook>]>([
		["/bin/bash is there, which pi takes first", { exists: () => true }],
		["PATH holds no bash", { runnable: () => false }],
		["no PATH is set", { path: () => undefined }],
		["on Windows, which pi searches its own way", { platform: "win32" }],
	])("is none where %s", (_where, look) => {
		expect(bashOnPath({ ...ROOM, ...look })).toBeUndefined();
	});

	it("passes over a folder PATH names by a relative path", () => {
		const look = {
			...ROOM,
			path: () => ".:bin::/usr/bin",
			runnable: () => true,
		};

		expect(bashOnPath(look)).toBe("/usr/bin/bash");
	});

	it("is read off this machine: one on PATH, exactly where it has no /bin/bash", () => {
		const found = bashOnPath();

		expect(found === undefined, "none found").toBe(existsSync("/bin/bash"));
		expect(found ?? "/bin/bash").toMatch(/^\/.*\/bash$/u);
	});
});

describe("how a command's shell is started here", () => {
	let folder: string;
	beforeEach(() => {
		folder = mkdtempSync(join(tmpdir(), "shell-here-"));
		writeFileSync(join(folder, "bash"), "", { mode: 0o755 });
	});
	afterEach(() => {
		rmSync(folder, { recursive: true, force: true });
	});

	// Handed to pi as a shell named, which it takes without looking.
	it("is by the bash on PATH where there is no /bin/bash", () => {
		const look: ShellLook = {
			platform: "linux",
			path: () => `/nowhere:${folder}`,
			exists: () => false,
			runnable: (path) => path === join(folder, "bash"),
		};

		expect(shellHere(undefined, look)).toEqual({
			shell: join(folder, "bash"),
			args: ["-c"],
		});
	});

	it("is by the shell the settings name, PATH unread", () => {
		const unread: ShellLook = {
			...ROOM,
			path: () => {
				throw new Error("PATH was read");
			},
		};

		expect(shellHere(join(folder, "bash"), unread)).toEqual({
			shell: join(folder, "bash"),
			args: ["-c"],
		});
	});

	it("throws as pi does where the shell the settings name is gone", () => {
		expect(() => shellHere("/nowhere/bash", ROOM)).toThrow(
			"Custom shell path not found: /nowhere/bash",
		);
	});
});
