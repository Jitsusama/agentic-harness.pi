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
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	GRANT_FOLDER,
	OFFLOAD_FOLDER,
	offloadHidden,
	settleGrantFolder,
} from "../../../../lib/internal/fence/fence-grant-folder.ts";
import { FENCE_HIDDEN } from "../../../../lib/internal/fence/fence-hidden.ts";
import { fenceRunText } from "../../../../lib/internal/fence/fence-run.ts";

describe("nix-offload's grant folder, before the fence", () => {
	let home: string;
	let folder: string;

	beforeEach(() => {
		home = mkdtempSync(join(tmpdir(), "grant-folder-"));
		folder = join(home, GRANT_FOLDER);
	});
	afterEach(() => rmSync(home, { recursive: true, force: true }));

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
		expect(made.isDirectory()).toBe(true);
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
