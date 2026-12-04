import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	bashHere,
	profileBash,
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
	system: () => "/run/current-system/sw/bin/bash",
};

describe("the bash handed to pi where it would ask `which`", () => {
	// PATH holds folders a fenced command can write, and this shell is
	// what lays the next command's fence (council 000014, F10).
	it("is the system profile's, which only root can change, whatever PATH holds first", () => {
		expect(bashHere(ROOM)).toBe("/run/current-system/sw/bin/bash");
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

	// A machine with no bash at all finds none, and pi falls back to sh.
	it("is read off this machine: none beside a /bin/bash, and what is found is there", () => {
		const found = bashHere();

		expect(
			found === undefined || !existsSync("/bin/bash"),
			"none found beside /bin/bash",
		).toBe(true);
		expect(existsSync(found ?? "/"), `${found} is there`).toBe(true);
	});
});

describe("the system profile's bash", () => {
	const FOLDERS = () => ["/etc/profiles/per-user/me/bin", "/run/sw/bin"];

	// A session outlives switches of its system: the store path a link
	// leads to at its start is collected, and the link follows (council
	// 000017, F19, F27, F32).
	it("is named by its link in the first folder holding one only root can change", () => {
		const asked: string[] = [];

		const found = profileBash(FOLDERS, (folder) => {
			asked.push(folder);
			return folder === "/run/sw/bin";
		});

		expect(found).toBe("/run/sw/bin/bash");
		expect(asked).toEqual(["/etc/profiles/per-user/me/bin", "/run/sw/bin"]);
	});

	it("is none where no folder of the profile holds one", () => {
		expect(profileBash(FOLDERS, () => false)).toBeUndefined();
	});

	// pi's own start names its shell as the session loads, where a throw
	// would fail the load rather than one command (F20, F30, F33).
	it.each<[string, () => readonly string[], (folder: string) => boolean]>([
		[
			"its folders",
			() => {
				throw new Error("no such user");
			},
			() => true,
		],
		[
			"a folder",
			FOLDERS,
			() => {
				throw new Error("EACCES");
			},
		],
	])(
		"is none, never a throw, where %s can't be read",
		(_what, folders, sealed) => {
			expect(profileBash(folders, sealed)).toBeUndefined();
		},
	);

	it("is read off this machine as a link's own name, never the path it leads to", () => {
		const found = profileBash();

		expect(found ?? "/run/current-system/sw/bin/bash").toMatch(
			/^\/(etc\/profiles\/per-user\/[^/]+|run\/current-system\/sw)\/bin\/bash$/u,
		);
		expect(existsSync(found ?? "/"), `${found} is there`).toBe(true);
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
