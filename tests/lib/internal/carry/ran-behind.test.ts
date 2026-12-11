/**
 * Which harness a session ran and which its machine had in its place,
 * as a carry from the older one names both.
 */

import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ranBehind } from "../../../../lib/internal/carry/current-code.ts";

const made: string[] = [];

afterEach(() => {
	for (const folder of made.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

const OLD = "03c16f4cfe6b0b8ed5afba531da67409c1d6729c";
const LATEST = "9255f6d13012e75c85e1b7e9dab118755c1d7f94";

/** A folder of this case's own. */
function scratch(): string {
	const root = mkdtempSync(join(tmpdir(), "ran-behind-"));
	made.push(root);
	return root;
}

/** An install of whole versions whose `current` names `current`. */
function install(versions: readonly string[], current: string): string {
	const root = scratch();
	for (const version of versions) {
		mkdirSync(join(root, "versions", version), { recursive: true });
	}
	symlinkSync(join("versions", current), join(root, "current"));
	return root;
}

/** What a room's launcher needs of a harness before it starts one on it. */
const NEEDED = [
	"extensions/sandbox-file-interceptor/index.ts",
	"extensions/shell-workflow/index.ts",
	"extensions/secret-scrub-interceptor/index.ts",
];

const HASH = "0123456789abcdfghijklmnpqrsvwxyz";
const ANOTHER_HASH = "zyxwvsrqpnmlkjihgfdcba9876543210";

/** A store folder's name: a hash, then what it holds. */
const stored = (holds: string, hash: string = HASH) => `${hash}-${holds}`;

/**
 * A room's store holding each harness named, whole but for those in
 * `less`, and the node's link leading to `laid`; answers the store
 * and the link.
 */
function room(
	names: readonly string[],
	laid: string,
	less: readonly string[] = [],
): { readonly store: string; readonly link: string } {
	const root = scratch();
	const store = join(root, "store");
	for (const name of names) {
		mkdirSync(join(store, name), { recursive: true });
		if (less.includes(name)) continue;
		for (const file of NEEDED) {
			mkdirSync(dirname(join(store, name, file)), { recursive: true });
			writeFileSync(join(store, name, file), "");
		}
	}
	const link = join(root, "node-harness");
	symlinkSync(join(store, laid), link);
	return { store, link };
}

describe("the harness a session ran and the one in its place", () => {
	it("are an install's version it runs and the one its current names, the minute they differ", () => {
		const root = install([OLD, LATEST], LATEST);

		expect(ranBehind(join(root, "versions", OLD))).toEqual({
			ran: OLD.slice(0, 12),
			laid: LATEST.slice(0, 12),
		});
	});

	it("are nothing where it runs the install's own commit, built again", () => {
		const root = install([LATEST, `${LATEST}+1`], `${LATEST}+1`);

		expect(ranBehind(join(root, "versions", LATEST))).toBeUndefined();
	});

	it("are nothing where the version it ran is gone from its install", () => {
		const root = install([LATEST], LATEST);

		expect(ranBehind(join(root, "versions", OLD))).toBeUndefined();
	});

	it("are a room's harness it runs and the one its node laid, each by what its store folder holds", () => {
		const ran = stored("harness-0.1.0-aaaaaaaa");
		const laid = stored("harness-0.1.0-bbbbbbbb", ANOTHER_HASH);
		const { store, link } = room([ran, laid], laid);

		expect(ranBehind(join(store, ran), link)).toEqual({
			ran: "harness-0.1.0-aaaaaaaa",
			laid: "harness-0.1.0-bbbbbbbb",
		});
	});

	// As an install's commit built again: one name is one harness's
	// code, and a pair of the same name would tell nobody anything.
	it("are nothing where a room's two store folders hold the same by name, built apart", () => {
		const ran = stored("harness-0.1.0-aaaaaaaa");
		const laid = stored("harness-0.1.0-aaaaaaaa", ANOTHER_HASH);
		const { store, link } = room([ran, laid], laid);

		expect(ranBehind(join(store, ran), link)).toBeUndefined();
	});

	it("are nothing where a room's seat runs the harness its node laid", () => {
		const laid = stored("harness-0.1.0-bbbbbbbb");
		const { store, link } = room([laid], laid);

		expect(ranBehind(join(store, laid), link)).toBeUndefined();
	});

	it("are nothing where the one laid is less than a room starts a session on", () => {
		const ran = stored("harness-0.1.0-aaaaaaaa");
		const laid = stored("harness-0.1.0-bbbbbbbb");
		const { store, link } = room([ran, laid], laid, [laid]);

		expect(ranBehind(join(store, ran), link)).toBeUndefined();
	});

	it("are nothing for code run from a tree, which no install names, though a node's link is there", () => {
		const tree = join(scratch(), "src", "harness");
		mkdirSync(tree, { recursive: true });
		const laid = stored("harness-0.1.0-bbbbbbbb");

		expect(ranBehind(tree, room([laid], laid).link)).toBeUndefined();
	});

	it("are nothing on a machine with no node's link", () => {
		const ran = stored("harness-0.1.0-aaaaaaaa");
		const { store } = room([ran], ran);

		expect(
			ranBehind(join(store, ran), join(scratch(), "no-such-link")),
		).toBeUndefined();
	});
});
