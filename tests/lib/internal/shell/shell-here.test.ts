import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	bashHere,
	type ShellLook,
	shellHere,
	shellPathHere,
} from "../../../../lib/internal/shell/shell-here.ts";

/** A machine with no /bin/bash and none in the system's profile. */
const BARE: ShellLook = {
	platform: "linux",
	path: () => "/world/home/bin:/opt/tools/bin:/usr/bin",
	exists: () => false,
	runnable: (path) =>
		path === "/opt/tools/bin/bash" || path === "/usr/bin/bash",
	system: () => undefined,
};

/** A cloud room: no /bin/bash, and bash in the system's profile. */
const ROOM: ShellLook = {
	...BARE,
	system: () => "/nix/store/abc-bash/bin/bash",
};

describe("the bash handed to pi where it would ask `which`", () => {
	// PATH holds folders a fenced command can write, and this shell is
	// what lays the next command's fence (council 000014, F10).
	it("is the system profile's, which only root can change, whatever PATH holds first", () => {
		expect(bashHere(ROOM)).toBe("/nix/store/abc-bash/bin/bash");
	});

	it("is the first on PATH this user may run, where the system's profile has none", () => {
		expect(bashHere(BARE)).toBe("/opt/tools/bin/bash");
	});

	it.each<[string, Partial<ShellLook>]>([
		["neither place holds a bash", { runnable: () => false }],
		["the profile has none and no PATH is set", { path: () => undefined }],
	])("is none where %s", (_where, look) => {
		expect(bashHere({ ...BARE, ...look })).toBeUndefined();
	});

	it.each<[string, Partial<ShellLook>]>([
		["/bin/bash is there, which pi takes first", { exists: () => true }],
		["on Windows, which pi searches its own way", { platform: "win32" }],
	])("is none where %s, whatever the profile holds", (_where, look) => {
		expect(bashHere({ ...ROOM, ...look })).toBeUndefined();
	});

	it("passes over a folder PATH names by a relative path", () => {
		const look = {
			...BARE,
			path: () => ".:bin::/usr/bin",
			runnable: () => true,
		};

		expect(bashHere(look)).toBe("/usr/bin/bash");
	});

	// `which` joins the folder and the name and rewrites neither.
	it("looks in each folder as PATH spells it", () => {
		const look = {
			...BARE,
			path: () => "/a/link/../bin",
			runnable: (path: string) => path === "/a/link/../bin/bash",
		};

		expect(bashHere(look)).toBe("/a/link/../bin/bash");
	});

	it("is read off this machine: one found, exactly where it has no /bin/bash", () => {
		const found = bashHere();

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
			system: () => undefined,
		};

		expect(shellHere(undefined, look)).toEqual({
			shell: join(folder, "bash"),
			args: ["-c"],
		});
	});

	it("is by the shell the settings name, nothing looked for", () => {
		const unread: ShellLook = {
			...ROOM,
			path: () => {
				throw new Error("PATH was read");
			},
			system: () => {
				throw new Error("the profile was read");
			},
		};

		expect(shellPathHere("/opt/zsh", unread), "as pi is named it").toBe(
			"/opt/zsh",
		);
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
