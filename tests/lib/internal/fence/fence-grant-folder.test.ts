/**
 * nix-offload's grant folder, settled before the fence is laid, so no
 * link a fenced command planted there leads the next grant elsewhere.
 */

import {
	chmodSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readlinkSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FENCE_HIDDEN } from "../../../../lib/internal/fence/fence-hidden.ts";
import { linuxFence } from "./support/fence-stand-ins.ts";

/**
 * Whether every move is kept from happening, as by a folder no command
 * here can take back, which a test can't otherwise make without root.
 */
const moves = vi.hoisted(() => ({ stuck: false }));
/** The chmods a Mac would run, kept rather than run while `faked`. */
const chmods = vi.hoisted(() => ({
	faked: false,
	calls: [] as unknown[],
}));
vi.mock("node:child_process", async (original) => {
	const real = await original<typeof import("node:child_process")>();
	return {
		...real,
		execFileSync: (...args: unknown[]): unknown => {
			if (!chmods.faked) return Reflect.apply(real.execFileSync, real, args);
			chmods.calls.push([args[0], args[1]]);
			return Buffer.alloc(0);
		},
	};
});
vi.mock("node:fs", async (original) => {
	const real = await original<typeof import("node:fs")>();
	return {
		...real,
		renameSync: (from: string, to: string) => {
			if (moves.stuck) {
				throw Object.assign(new Error("kept"), { code: "EPERM" });
			}
			real.renameSync(from, to);
		},
	};
});

// Loaded afresh, so they read node:fs through the mock above rather
// than a copy a setup file loaded first.
vi.resetModules();
const {
	GRANT_FOLDER,
	OFFLOAD_FOLDER,
	giveBackOwnerAll,
	offloadHidden,
	settleGrantFolder,
} = await import("../../../../lib/internal/fence/fence-grant-folder.ts");
const { fenceRunText } = await import(
	"../../../../lib/internal/fence/fence-run.ts"
);
const { wrapFor } = await import("../../../../lib/internal/sandbox/sandbox.ts");

describe("nix-offload's grant folder, before the fence", () => {
	let home: string;
	let folder: string;

	beforeEach(() => {
		home = mkdtempSync(join(tmpdir(), "grant-folder-"));
		folder = join(home, GRANT_FOLDER);
	});
	afterEach(() => {
		moves.stuck = false;
		const state = dirname(dirname(folder));
		if (lstatSync(state, { throwIfNoEntry: false })) chmodSync(state, 0o700);
		rmSync(home, { recursive: true, force: true });
	});

	/** A link where nix-offload's own folder goes, leading into the cache. */
	function plantOffloadLink() {
		const cache = join(home, ".cache");
		mkdirSync(join(cache, "granted"), { recursive: true });
		mkdirSync(dirname(dirname(folder)), { recursive: true });
		symlinkSync(cache, dirname(folder));
	}

	/** That link, which nothing can move. */
	function plantStuckOffloadLink() {
		plantOffloadLink();
		moves.stuck = true;
	}

	/** Root reads past a mode, so it never meets a folder made read-only. */
	const asRoot = process.getuid?.() === 0;

	it("is the folder the hidden list empties whole", () => {
		expect(FENCE_HIDDEN.home).toContain(`${GRANT_FOLDER}/`);
	});

	it("sets a planted link aside and makes the folder in its place", () => {
		const cache = join(home, ".cache");
		mkdirSync(cache, { recursive: true });
		mkdirSync(dirname(folder), { recursive: true });
		symlinkSync(cache, folder);

		expect(settleGrantFolder(home, () => 42)).toBe("settled");

		expect(lstatSync(folder).isDirectory(), "a folder stands there").toBe(true);
		const aside = readdirSync(dirname(folder)).filter((name) =>
			name.startsWith("granted.set-aside-42-"),
		);
		expect(aside, "the link is kept aside, unguessably named").toHaveLength(1);
		expect(
			readlinkSync(join(dirname(folder), aside[0] ?? "")),
			"still leading where it was planted to",
		).toBe(cache);
	});

	it("makes a missing folder for this account alone", () => {
		mkdirSync(dirname(folder), { recursive: true });

		expect(settleGrantFolder(home)).toBe("settled");

		const made = lstatSync(folder);
		expect(made.isDirectory(), "the grant folder was made as a folder").toBe(
			true,
		);
		expect(made.mode & 0o777).toBe(0o700);
	});

	it("leaves a folder already there as it is", () => {
		mkdirSync(join(folder, "grant"), { recursive: true });

		expect(offloadHidden(home), "nothing hidden beyond the list").toEqual({});

		expect(readdirSync(folder)).toEqual(["grant"]);
		expect(readdirSync(dirname(folder))).toEqual(["granted"]);
	});

	// A fenced command can chmod nix-offload's folder, which is this
	// account's, so its mode is given back rather than read as proof of
	// anything. Root reads past the mode, so it never meets the case.
	it.skipIf(process.getuid?.() === 0)(
		"gives an unreadable folder of its own back its mode, and settles",
		() => {
			const offload = dirname(folder);
			mkdirSync(offload, { recursive: true });
			chmodSync(offload, 0o000);
			try {
				expect(offloadHidden(home), "nothing hidden beyond the list").toEqual(
					{},
				);
				expect(lstatSync(offload).mode & 0o700).toBe(0o700);
			} finally {
				chmodSync(offload, 0o700);
			}
			expect(readdirSync(offload)).toEqual(["granted"]);
		},
	);

	// At 0500 the link is seen but couldn't be moved, so the next grant,
	// written outside the fence, would go through it (council 000106, A).
	it.skipIf(process.getuid?.() === 0)(
		"sets a planted link aside though its folder was made read-only",
		() => {
			const offload = dirname(folder);
			mkdirSync(offload, { recursive: true });
			symlinkSync(join(home, ".cache"), folder);
			chmodSync(offload, 0o500);
			try {
				expect(offloadHidden(home)).toEqual({});
			} finally {
				chmodSync(offload, 0o700);
			}
			expect(lstatSync(folder).isDirectory(), "a folder stands there").toBe(
				true,
			);
		},
	);

	it("refuses, rather than hides, while a link it can't move stands where grants go", () => {
		mkdirSync(dirname(folder), { recursive: true });
		symlinkSync(join(home, ".cache"), folder);
		const stuck = () => {
			throw Object.assign(new Error("kept"), { code: "EPERM" });
		};

		expect(settleGrantFolder(home, Date.now, stuck)).toBe("planted");
		expect(lstatSync(folder).isSymbolicLink(), "the link stands").toBe(true);
	});

	// Council 000054, B: every grant nix-offload writes outside goes
	// through a link at its own folder, which hiding inside never stops;
	// refusing at once let one fenced command stop every one after it
	// (council 000151, B), so it is set aside.
	it.each([
		["a link", plantOffloadLink],
		[
			"a file",
			() => {
				mkdirSync(dirname(dirname(folder)), { recursive: true });
				writeFileSync(dirname(folder), "planted");
			},
		],
	])("sets %s at nix-offload's own folder aside, and settles", (_, plant) => {
		plant();

		expect(settleGrantFolder(home, () => 42)).toBe("settled");

		expect(
			lstatSync(dirname(folder), { throwIfNoEntry: false }),
			"left for nix-offload's home module to make again",
		).toBe(undefined);
		expect(
			readdirSync(dirname(dirname(folder))).filter((name) =>
				name.startsWith("nix-offload.set-aside-42-"),
			),
			"kept aside, unguessably named",
		).toHaveLength(1);
	});

	it("refuses, rather than hides, while a link at nix-offload's own folder can't be set aside", () => {
		plantOffloadLink();
		const stuck = () => {
			throw Object.assign(new Error("kept"), { code: "EPERM" });
		};

		expect(settleGrantFolder(home, Date.now, stuck)).toBe("planted");
		expect(lstatSync(dirname(folder)).isSymbolicLink(), "the link stands").toBe(
			true,
		);
	});

	// Council 000026, A: a fenced command could take the write of the
	// folder holding the link away, which is this account's to give back.
	it.skipIf(asRoot)(
		"sets a link at nix-offload's own folder aside though the folder holding it was made read-only",
		() => {
			plantOffloadLink();
			const state = dirname(dirname(folder));
			chmodSync(state, 0o500);

			expect(offloadHidden(home)).toEqual({});

			expect(
				lstatSync(dirname(folder), { throwIfNoEntry: false }),
				"the link is set aside",
			).toBe(undefined);
			expect(lstatSync(state).mode & 0o700, "its write given back").toBe(0o700);
		},
	);

	it("says nix-offload's own folder in its refusal while a link there can't be set aside", () => {
		plantStuckOffloadLink();

		const said = offloadHidden(home);
		expect(said).toHaveProperty("refused");
		expect("refused" in said && said.refused).toContain(
			"~/.local/state/nix-offload/ holding it",
		);
	});

	// Council 000054, C: each place a fence is laid refuses before any
	// text is made, so nothing runs past the link.
	it.each(["linux", "darwin"] as const)(
		"refuses the %s strict fence's text while a link stands where grants go",
		(platform) => {
			plantStuckOffloadLink();
			const work = join(home, "work");
			mkdirSync(work, { recursive: true });

			const made = fenceRunText(
				{ kind: "strict", folder: work, words: ["true"] },
				platform === "linux"
					? {
							env: { PATH: process.env.PATH ?? "" },
							home,
							platform,
							sandbox: {
								kind: "fence",
								bwrap: "bwrap",
								landrun: "landrun",
								grants: () => ({ read: [], write: [] }),
							},
						}
					: {
							env: {},
							home,
							platform,
							sandboxExec: "/usr/bin/sandbox-exec",
						},
			);

			expect(made, "no fence text is made").not.toHaveProperty("text");
			expect("refused" in made && made.refused).toContain(
				"nix-offload's next grant would be written through it",
			);
		},
	);

	it("refuses every command a session's fence wraps while a link stands where grants go", () => {
		plantStuckOffloadLink();
		const run = join(home, "run");
		mkdirSync(run);
		const fence = linuxFence(
			(program) => ({ bwrap: "/bin/bwrap", landrun: "/bin/landrun" })[program],
		);

		const text =
			wrapFor(
				fence,
				{ cwd: home, env: { XDG_RUNTIME_DIR: run } },
				home,
			)?.("true") ?? "";

		// Quoted for the shell, whose quoting splits each apostrophe.
		expect(text).toContain("next grant would be written through it");
		expect(text, "it ends refused").toMatch(/exit 126$/);
		expect(text, "no fence is laid").not.toContain("/bin/bwrap");
	});

	it("hides nix-offload's whole folder where a folder was made meanwhile", () => {
		mkdirSync(dirname(folder), { recursive: true });
		symlinkSync(join(home, ".cache"), folder);
		const raced = (from: string) => {
			rmSync(from);
			mkdirSync(from);
			throw Object.assign(new Error("made meanwhile"), { code: "EEXIST" });
		};

		expect(settleGrantFolder(home, Date.now, raced)).toBe("hide");
	});

	it("names nix-offload's folder as the one holding its key and grants", () => {
		expect(OFFLOAD_FOLDER).toBe(`${dirname(GRANT_FOLDER)}/`);
		for (const entry of [
			".local/state/nix-offload/store_ed25519",
			".local/state/nix-offload/nearby-granted",
			`${GRANT_FOLDER}/`,
		]) {
			expect(FENCE_HIDDEN.home, entry).toContain(entry);
			expect(entry.startsWith(OFFLOAD_FOLDER), entry).toBe(true);
		}
	});

	// The strict fence on Linux settles the folder before it lays itself,
	// as the Mac's does (fence-run-mac tests).
	it("is settled by the strict fence on Linux before its text is made", () => {
		const work = join(home, "work");
		mkdirSync(work, { recursive: true });
		mkdirSync(dirname(folder), { recursive: true });
		symlinkSync(join(home, ".cache"), folder);

		const made = fenceRunText(
			{ kind: "strict", folder: work, words: ["true"] },
			{
				env: { PATH: process.env.PATH ?? "" },
				home,
				platform: "linux",
				sandbox: {
					kind: "fence",
					bwrap: "bwrap",
					landrun: "landrun",
					grants: () => ({ read: [], write: [] }),
				},
			},
		);

		expect(made, "it lays the fence").toHaveProperty("text");
		expect(lstatSync(folder).isDirectory(), "the link was set aside").toBe(
			true,
		);
	});

	it("makes nothing, and hides nothing more, where nix-offload's folder isn't there", () => {
		expect(settleGrantFolder(home)).toBe("settled");

		expect(lstatSync(dirname(folder), { throwIfNoEntry: false })).toBe(
			undefined,
		);
	});
});

// Council 000084, A: a mode set by path follows a link swapped in.
describe("giving a folder back its owner's read, write and search", () => {
	let home: string;

	beforeEach(() => {
		home = mkdtempSync(join(tmpdir(), "owner-all-"));
	});
	afterEach(() => {
		for (const name of ["stripped", "elsewhere"]) {
			const path = join(home, name);
			if (lstatSync(path, { throwIfNoEntry: false })) chmodSync(path, 0o700);
		}
		rmSync(home, { recursive: true, force: true });
	});

	it("gives a folder of this account's its owner's bits back, keeping the rest", () => {
		const stripped = join(home, "stripped");
		mkdirSync(stripped, { mode: 0o700 });
		chmodSync(stripped, 0o055);

		giveBackOwnerAll(stripped);

		expect(lstatSync(stripped).mode & 0o777).toBe(0o755);
	});

	// On a Mac the mode goes through chmod -h, which sets a link's own
	// mode, never its target's, and Node's lchmod refuses a folder there
	// (council 000097, A). The call is pinned here; the Mac's chmod was run
	// on a Mac by hand (council 000127, A).
	it("sets a Mac folder's mode with chmod -h, by the path it read", () => {
		const stripped = join(home, "stripped");
		mkdirSync(stripped, { mode: 0o700 });
		chmodSync(stripped, 0o055);
		const platform = Object.getOwnPropertyDescriptor(process, "platform");
		Object.defineProperty(process, "platform", { value: "darwin" });
		chmods.calls = [];
		chmods.faked = true;
		try {
			giveBackOwnerAll(stripped);
		} finally {
			chmods.faked = false;
			if (platform) Object.defineProperty(process, "platform", platform);
		}

		expect(chmods.calls, "chmod -h, never one that follows a link").toEqual([
			["/bin/chmod", ["-h", "755", stripped]],
		]);
	});

	// A link planted before the call. One swapped in after the check is a
	// race with no seam to plant it: Linux's descriptor closes it, and a
	// Mac's chmod -h sets a link's own mode, though a hard link swapped in
	// takes it (councils 000097, B, and 000127, B).
	it("leaves the mode of what a link planted at the folder leads to", () => {
		const elsewhere = join(home, "elsewhere");
		mkdirSync(elsewhere, { mode: 0o700 });
		chmodSync(elsewhere, 0o500);
		const link = join(home, "link");
		symlinkSync(elsewhere, link);

		giveBackOwnerAll(link);

		expect(lstatSync(elsewhere).mode & 0o777).toBe(0o500);
	});
});
