/**
 * A file's content kept aside lands in its session's own folder, read
 * by its owner alone; a session keeps its newest copies, a stale
 * session's folder goes, and a file that can't be kept says nothing.
 */

import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keepAside } from "../../../../lib/internal/files/kept-aside.ts";

/** Permission bits, from a file's mode. */
const PERMISSIONS = 0o777;

let dir: string;
let root: string;
let file: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "kept-aside-"));
	root = join(dir, "kept");
	file = join(dir, "notes.md");
	writeFileSync(file, "what it held\n");
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("keeping a file aside", () => {
	it("copies what it holds into the session's folder, for its owner alone", () => {
		const kept = keepAside(file, root, "s1", 1000);

		expect(kept).toMatch(/[/\\]s1[/\\]0+1000-[0-9a-f]{6}-notes\.md$/);
		expect(readFileSync(kept ?? "", "utf8")).toBe("what it held\n");
		expect(statSync(kept ?? "").mode & PERMISSIONS, "the copy").toBe(0o600);
		expect(statSync(dirname(kept ?? "")).mode & PERMISSIONS, "the folder").toBe(
			0o700,
		);
	});

	it("names a session's folder with safe characters only", () => {
		const kept = keepAside(file, root, "../escape/me", 1);

		expect(dirname(kept ?? "")).toBe(join(root, "_.._escape_me"));
	});

	it("keeps a session's newest 32 copies", () => {
		for (let at = 1; at <= 40; at += 1) keepAside(file, root, "s1", at);

		const left = readdirSync(join(root, "s1"));
		expect(left).toHaveLength(32);
		const times = left.map((name) => Number(name.split("-")[0]));
		expect(Math.min(...times), "the oldest eight gone").toBe(9);
		expect(Math.max(...times)).toBe(40);
	});

	it("drops another session's folder untouched for a fortnight, and keeps a fresh one", () => {
		const now = Date.now();
		const day = 24 * 60 * 60 * 1000;
		mkdirSync(join(root, "old"), { recursive: true });
		mkdirSync(join(root, "fresh"), { recursive: true });
		const fortnightAgo = (now - 15 * day) / 1000;
		utimesSync(join(root, "old"), fortnightAgo, fortnightAgo);

		keepAside(file, root, "s1", now);

		expect(readdirSync(root).sort()).toEqual(["fresh", "s1"]);
	});

	it("says nothing when the file can't be read", () => {
		expect(keepAside(join(dir, "gone.md"), root, "s1")).toBeUndefined();
	});

	it("says nothing when the folder can't be made", () => {
		writeFileSync(join(dir, "blocked"), "a file where the folder goes\n");

		expect(keepAside(file, join(dir, "blocked"), "s1")).toBeUndefined();
	});
});
