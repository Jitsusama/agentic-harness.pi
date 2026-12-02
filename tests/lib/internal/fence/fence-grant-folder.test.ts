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

		expect(
			settleGrantFolder(home, () => 42),
			"settled",
		).toBe(true);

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

		expect(settleGrantFolder(home)).toBe(true);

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

	// A fenced command can chmod nix-offload's folder, and a throw here
	// would refuse every fenced command after it, while laying the fence
	// as the disk stands would hide nothing in it. Root reads past the
	// mode, so it never meets the case.
	it.skipIf(process.getuid?.() === 0)(
		"hides nix-offload's whole folder, throwing nothing, where it can't be read",
		() => {
			const offload = dirname(folder);
			mkdirSync(offload, { recursive: true });
			chmodSync(offload, 0o000);
			try {
				expect(offloadHidden(home)).toEqual({
					alsoHidden: [OFFLOAD_FOLDER],
				});
			} finally {
				chmodSync(offload, 0o700);
			}
			expect(readdirSync(offload)).toEqual([]);
		},
	);

	// At 0500 the link is seen but can't be moved, so the next grant would
	// still go through it.
	it.skipIf(process.getuid?.() === 0)(
		"hides nix-offload's whole folder where a planted link can't be moved",
		() => {
			const offload = dirname(folder);
			mkdirSync(offload, { recursive: true });
			symlinkSync(join(home, ".cache"), folder);
			chmodSync(offload, 0o500);
			try {
				expect(offloadHidden(home)).toEqual({
					alsoHidden: [OFFLOAD_FOLDER],
				});
			} finally {
				chmodSync(offload, 0o700);
			}
			expect(lstatSync(folder).isSymbolicLink(), "the link stands").toBe(true);
		},
	);

	it("is nix-offload's folder, which holds every hidden entry of its", () => {
		const offloads = FENCE_HIDDEN.home.filter((entry) =>
			entry.startsWith(OFFLOAD_FOLDER),
		);
		expect(offloads).toContain(`${GRANT_FOLDER}/`);
		expect(offloads.length).toBeGreaterThan(1);
	});

	it("makes nothing, and hides nothing more, where nix-offload's folder isn't there", () => {
		expect(settleGrantFolder(home)).toBe(true);

		expect(lstatSync(dirname(folder), { throwIfNoEntry: false })).toBe(
			undefined,
		);
	});
});
