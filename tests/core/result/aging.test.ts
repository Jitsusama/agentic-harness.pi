/**
 * Stored payloads go a while after they were last stored or asked
 * about, whoever owns the folder they lie in.
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ageStoredResults } from "../../../lib/core/result/aging.ts";
import { createResultStore } from "../../../lib/core/result/store.ts";

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

describe("ageStoredResults", () => {
	let root: string;

	beforeEach(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), "aging-"));
	});

	afterEach(() => {
		fs.rmSync(root, { recursive: true, force: true });
	});

	/** A file in a session's folder, last written some days ago. */
	function file(session: string, name: string, days: number): string {
		const dir = path.join(root, session);
		fs.mkdirSync(dir, { recursive: true });
		const at = path.join(dir, name);
		fs.writeFileSync(at, "x".repeat(100));
		const when = new Date(Date.now() - days * DAY);
		fs.utimesSync(at, when, when);
		return at;
	}

	const pass = (now?: () => number) =>
		ageStoredResults({
			root,
			olderThanMs: WEEK,
			everyMs: DAY,
			...(now === undefined ? {} : { now }),
		});

	it("takes a payload last written over the bound ago, in any session's folder", async () => {
		const stale = file("one", "result-00000000000000aa.json", 8);
		const other = file("two", "result-00000000000000bb.json", 30);
		const fresh = file("two", "result-00000000000000cc.json", 6);

		const took = await pass();

		expect(took, "what the pass took").toEqual({
			folders: 2,
			payloads: 2,
			bytes: 200,
		});
		expect(fs.existsSync(stale), `${stale} is gone`).toBe(false);
		expect(fs.existsSync(other), `${other} is gone`).toBe(false);
		expect(fs.existsSync(fresh), `${fresh} is kept`).toBe(true);
	});

	it("keeps a payload that was asked about within the bound", async () => {
		const dir = path.join(root, "asked");
		const store = createResultStore({ dir });
		const stored = store.put('{"outline":"deep"}');
		const old = new Date(Date.now() - 20 * DAY);
		fs.utimesSync(stored.path, old, old);

		store.read(stored.handle);
		await pass();

		expect(
			store.has(stored.handle),
			"a payload read today is dated today",
		).toBe(true);
	});

	it("takes nothing that is not a minted payload, and no folder", async () => {
		const owner = file("one", "owner.json", 40);
		const notes = file("one", "someone-elses-notes.json", 40);
		const part = file("one", ".00aa.1.part", 40);
		const loose = path.join(root, "result-00000000000000dd.json");
		fs.writeFileSync(loose, "{}");
		const when = new Date(Date.now() - 40 * DAY);
		fs.utimesSync(loose, when, when);
		fs.mkdirSync(path.join(root, "one", "result-00000000000000ee.json"));
		file("emptied", "result-00000000000000ff.json", 40);

		const took = await pass();

		expect(took?.payloads, "payloads taken").toBe(1);
		for (const kept of [owner, notes, part, loose])
			expect(fs.existsSync(kept), `${kept} is kept`).toBe(true);
		expect(
			fs.existsSync(path.join(root, "one", "result-00000000000000ee.json")),
			"a folder named as a payload is kept",
		).toBe(true);
		expect(
			fs.existsSync(path.join(root, "emptied")),
			"a folder left empty is kept, as its session may store again",
		).toBe(true);
	});

	it("does not leave the root by a linked folder", async () => {
		const outside = fs.mkdtempSync(path.join(os.tmpdir(), "aging-out-"));
		try {
			const far = path.join(outside, "result-00000000000000aa.json");
			fs.writeFileSync(far, "{}");
			const when = new Date(Date.now() - 40 * DAY);
			fs.utimesSync(far, when, when);
			fs.symlinkSync(outside, path.join(root, "linked"));

			const took = await pass();

			expect(took?.folders, "folders read").toBe(0);
			expect(fs.existsSync(far), `${far} is kept`).toBe(true);
		} finally {
			fs.rmSync(outside, { recursive: true, force: true });
		}
	});

	it("replaces its stamp, never writing through a link laid in its place", async () => {
		const outside = fs.mkdtempSync(path.join(os.tmpdir(), "aging-out-"));
		try {
			const theirs = path.join(outside, "kept.txt");
			fs.writeFileSync(theirs, "not the pass's to write");
			const stamp = path.join(root, ".aged.json");
			fs.symlinkSync(theirs, stamp);
			file("one", "result-00000000000000aa.json", 8);

			const took = await pass();

			expect(took?.payloads, "the pass still walks").toBe(1);
			expect(fs.readFileSync(theirs, "utf-8")).toBe("not the pass's to write");
			expect(
				fs.lstatSync(stamp).isSymbolicLink(),
				"the stamp is still the link",
			).toBe(false);
			expect(
				fs.readdirSync(root).filter((name) => name.endsWith(".part")),
				"what the stamp was staged in",
			).toEqual([]);
		} finally {
			fs.rmSync(outside, { recursive: true, force: true });
		}
	});

	it("keeps a link named as a payload, and what it points at", async () => {
		const outside = fs.mkdtempSync(path.join(os.tmpdir(), "aging-out-"));
		try {
			const theirs = path.join(outside, "result-00000000000000aa.json");
			fs.writeFileSync(theirs, "{}");
			const when = new Date(Date.now() - 40 * DAY);
			fs.utimesSync(theirs, when, when);
			fs.mkdirSync(path.join(root, "one"));
			const link = path.join(root, "one", "result-00000000000000bb.json");
			fs.symlinkSync(theirs, link);

			const took = await pass();

			expect(took?.payloads, "payloads taken").toBe(0);
			expect(fs.existsSync(theirs), `${theirs} is kept`).toBe(true);
			expect(fs.lstatSync(link).isSymbolicLink(), "the link stays").toBe(true);
		} finally {
			fs.rmSync(outside, { recursive: true, force: true });
		}
	});

	it("walks once in a while for the whole root, by a stamp it leaves", async () => {
		file("one", "result-00000000000000aa.json", 8);
		const first = await pass();
		const later = file("one", "result-00000000000000bb.json", 8);

		const second = await pass();

		expect(first?.payloads, "the first pass took one").toBe(1);
		expect(second, "a second pass the same day does not walk").toBe(undefined);
		expect(fs.existsSync(later), `${later} waits for the next pass`).toBe(true);
		const stamp = JSON.parse(
			fs.readFileSync(path.join(root, ".aged.json"), "utf-8"),
		);
		expect(stamp, "the stamp says what the pass took").toMatchObject({
			folders: 1,
			payloads: 1,
			bytes: 100,
		});
		expect(
			stamp.ended >= stamp.began,
			"the stamp says when it began and ended",
		).toBe(true);

		const third = await pass(() => Date.now() + DAY + 1);

		expect(third?.payloads, "a pass a day on walks again").toBe(1);
		expect(fs.existsSync(later), `${later} is gone`).toBe(false);
	});

	it("walks past a stamp from the future or one cut short", async () => {
		const stale = file("one", "result-00000000000000aa.json", 8);
		fs.writeFileSync(
			path.join(root, ".aged.json"),
			JSON.stringify({ began: Date.now() + 400 * DAY }),
		);

		expect((await pass())?.payloads, "past a stamp a year ahead").toBe(1);
		expect(fs.existsSync(stale), `${stale} is gone`).toBe(false);

		const again = file("one", "result-00000000000000bb.json", 8);
		fs.writeFileSync(path.join(root, ".aged.json"), '{"beg');

		expect((await pass())?.payloads, "past a stamp cut short").toBe(1);
		expect(fs.existsSync(again), `${again} is gone`).toBe(false);
	});

	it("walks where its stamp can't be put, as on a disk with no room", async () => {
		// A full disk is when the pass is most owed, and a stamp that
		// can't be written is how one looks: stood in for here by a
		// folder with something in it at the stamp's name.
		const stale = file("one", "result-00000000000000aa.json", 8);
		fs.mkdirSync(path.join(root, ".aged.json"));
		fs.writeFileSync(path.join(root, ".aged.json", "in-the-way"), "");

		expect((await pass())?.payloads, "with no stamp put").toBe(1);
		expect(fs.existsSync(stale), `${stale} is gone`).toBe(false);
	});

	it("answers nothing and makes nothing where no root stands", async () => {
		const none = path.join(root, "never-made");

		const took = await ageStoredResults({
			root: none,
			olderThanMs: WEEK,
			everyMs: DAY,
		});

		expect(took, "nothing walked").toBe(undefined);
		expect(fs.existsSync(none), `${none} is not made`).toBe(false);
	});
});
