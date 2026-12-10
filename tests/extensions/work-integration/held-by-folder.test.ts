/**
 * A held tree named by its folder, where the name and the tree's
 * record reach that folder by different ways. A tree a carry made in
 * the trees a room's sessions share is recorded by home's link to
 * them, and a session standing in it names it as the disk has it.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heldByName } from "../../../extensions/work-integration/tools/held.ts";
import type { HeldTree } from "../../../lib/core/work/broker.ts";

let root: string;

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "held-by-folder-")));
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** A record of the tree `key` at `path`, as a carry's arrival files one. */
const record = (key: string, path: string): HeldTree => ({
	identity: { key, shareable: false },
	path,
	providerId: "carried",
});

/**
 * The shared trees with one tree in them, and home's link to them:
 * the tree as the disk has it, and as the link reaches it.
 */
function linked(): { readonly real: string; readonly byLink: string } {
	const real = join(root, "trees", "one", "src");
	mkdirSync(real, { recursive: true });
	mkdirSync(join(root, "home", "world"), { recursive: true });
	symlinkSync(join(root, "trees"), join(root, "home", "world", "trees"));
	return { real, byLink: join(root, "home", "world", "trees", "one", "src") };
}

describe("a held tree named by its folder", () => {
	it("is found by the disk's name where its record came by a link", () => {
		const { real, byLink } = linked();
		const held = [record("carried-one", byLink)];

		expect(heldByName(held, real)?.identity.key).toBe("carried-one");
	});

	it("is found through a link where its record names the disk's folder", () => {
		const { real, byLink } = linked();
		const held = [record("cut-one", real)];

		expect(heldByName(held, byLink)?.identity.key).toBe("cut-one");
	});

	it("is the record spelled as it was named, ahead of one led there", () => {
		const { real, byLink } = linked();
		const held = [record("by-link", byLink), record("by-disk", real)];

		expect(heldByName(held, real)?.identity.key).toBe("by-disk");
		expect(heldByName(held, byLink)?.identity.key).toBe("by-link");
	});

	it("is found by the name a listing prints, with home written short", () => {
		const { real, byLink } = linked();
		vi.stubEnv("HOME", join(root, "home"));
		const short = "~/world/trees/one/src";

		expect(
			heldByName([record("carried-one", byLink)], short)?.identity.key,
		).toBe("carried-one");
		expect(heldByName([record("cut-one", real)], short)?.identity.key).toBe(
			"cut-one",
		);
	});

	// A record spelled so is its tree with nothing standing there, as it
	// is by the whole path: a tree whose folder went is still released.
	it("is found by home written short where its folder went", () => {
		mkdirSync(join(root, "home"));
		vi.stubEnv("HOME", join(root, "home"));
		const gone = join(root, "home", "gone", "src");

		expect(
			heldByName([record("cut-gone", gone)], "~/gone/src")?.identity.key,
		).toBe("cut-gone");
	});

	it("is not found by home written short where another home is meant", () => {
		const { byLink } = linked();
		mkdirSync(join(root, "elsewhere"));
		vi.stubEnv("HOME", join(root, "elsewhere"));

		expect(
			heldByName([record("carried-one", byLink)], "~/world/trees/one/src"),
		).toBeUndefined();
	});

	it("is not found by another's home written short", () => {
		const { real } = linked();
		vi.stubEnv("HOME", join(root, "trees"));

		expect(heldByName([record("cut-one", real)], "~one/src")).toBeUndefined();
	});

	it("is still found by its key, whatever stands at its path", () => {
		const held = [record("gone-one", join(root, "nothing", "here"))];

		expect(heldByName(held, "gone-one")?.identity.key).toBe("gone-one");
	});

	it("is not found by a name that leads to another folder", () => {
		const { byLink } = linked();
		const other = join(root, "trees", "two", "src");
		mkdirSync(other, { recursive: true });
		const held = [record("carried-one", byLink)];

		expect(heldByName(held, other)).toBeUndefined();
	});

	it("is not found by a name that leads to its folder only from where pi runs", () => {
		// The folder the tests run from holds one called tests, which a
		// name that is no whole path would lead to from here alone.
		const held = [record("here-one", realpathSync("tests"))];

		expect(heldByName(held, "tests")).toBeUndefined();
	});

	it("is not found by a name with nothing at it, nor is that an error", () => {
		const { byLink } = linked();
		const held = [
			record("carried-one", byLink),
			record("gone-one", join(root, "nothing", "here")),
		];

		expect(heldByName(held, join(root, "trees", "none"))).toBeUndefined();
		expect(
			heldByName(held, join(root, "nothing", "here", "src")),
		).toBeUndefined();
	});
});
