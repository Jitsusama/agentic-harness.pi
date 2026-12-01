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

		settleGrantFolder(home, () => 42);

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

		settleGrantFolder(home);

		const made = lstatSync(folder);
		expect(made.isDirectory()).toBe(true);
		expect(made.mode & 0o777).toBe(0o700);
	});

	it("leaves a folder already there as it is", () => {
		mkdirSync(join(folder, "grant"), { recursive: true });

		settleGrantFolder(home);

		expect(readdirSync(folder)).toEqual(["grant"]);
		expect(readdirSync(dirname(folder))).toEqual(["granted"]);
	});

	// A fenced command can chmod nix-offload's folder, and a throw here
	// would refuse every fenced command after it.
	it("lays nothing and throws nothing where nix-offload's folder can't be read", () => {
		const offload = dirname(folder);
		mkdirSync(offload, { recursive: true });
		chmodSync(offload, 0o000);
		try {
			expect(() => settleGrantFolder(home)).not.toThrow();
		} finally {
			chmodSync(offload, 0o700);
		}
		expect(readdirSync(offload)).toEqual([]);
	});

	it("makes nothing where nix-offload's folder isn't there", () => {
		settleGrantFolder(home);

		expect(lstatSync(dirname(folder), { throwIfNoEntry: false })).toBe(
			undefined,
		);
	});
});
