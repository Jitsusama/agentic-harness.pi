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

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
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

	it("stops once it has taken the most entries a pass may, and says so", async () => {
		// A machine never aged holds years of payloads on the first
		// day: taken a pass's worth at a time, not all under one start.
		const names = ["aa", "bb", "cc", "dd", "ee"];
		const old = names.map((n, i) =>
			file(i < 3 ? "one" : "two", `result-00000000000000${n}.json`, 8),
		);

		const took = await ageStoredResults({
			root,
			olderThanMs: WEEK,
			everyMs: DAY,
			most: { entries: 2, bytes: 1_000_000 },
		});

		expect(took, "two taken, then it stopped").toMatchObject({
			payloads: 2,
			bytes: 200,
			full: true,
		});
		expect(
			old.filter((at) => fs.existsSync(at)).length,
			"three wait for the next pass",
		).toBe(3);
		const stamp = JSON.parse(
			fs.readFileSync(path.join(root, ".aged.json"), "utf-8"),
		);
		expect(stamp, "the stamp says it stopped full").toMatchObject({
			payloads: 2,
			full: true,
		});
	});

	it("stops once it has taken the most bytes a pass may", async () => {
		const old = ["aa", "bb", "cc", "dd"].map((n) =>
			file("one", `result-00000000000000${n}.json`, 8),
		);

		const took = await ageStoredResults({
			root,
			olderThanMs: WEEK,
			everyMs: DAY,
			most: { entries: 1_000, bytes: 250 },
		});

		// Each holds 100 bytes: the third reaches 250 and is taken whole.
		expect(took).toMatchObject({ payloads: 3, bytes: 300, full: true });
		expect(old.filter((at) => fs.existsSync(at)).length, "one waits").toBe(1);
	});

	it("takes all there is under the most, and says nothing of full", async () => {
		file("one", "result-00000000000000aa.json", 8);

		const took = await ageStoredResults({
			root,
			olderThanMs: WEEK,
			everyMs: DAY,
			most: { entries: 2, bytes: 1_000 },
		});

		expect(took).toEqual({ folders: 1, payloads: 1, bytes: 100 });
	});

	it("is taken up an hour after a pass that stopped full, not a day", async () => {
		const most = { entries: 1, bytes: 1_000_000 };
		const bounded = (now: () => number) =>
			ageStoredResults({ root, olderThanMs: WEEK, everyMs: DAY, most, now });
		const began = Date.now();
		file("one", "result-00000000000000aa.json", 8);
		file("one", "result-00000000000000bb.json", 8);
		file("one", "result-00000000000000cc.json", 8);

		const first = await bounded(() => began);
		const soon = await bounded(() => began + HOUR - 1);
		const hourOn = await bounded(() => began + HOUR);
		const hourAfter = await bounded(() => began + 2 * HOUR);
		const drained = await bounded(() => began + 3 * HOUR);
		const next = await bounded(() => began + 4 * HOUR);

		expect(first, "the first takes one and is full").toMatchObject({
			payloads: 1,
			full: true,
		});
		expect(soon, "within the hour nothing walks").toBe(undefined);
		expect(hourOn?.payloads, "an hour on the next takes one").toBe(1);
		expect(hourAfter?.payloads, "and the next the last").toBe(1);
		// The pass that took the last one stopped at the most too, so one
		// more runs an hour on, finds nothing, and then a day holds.
		expect(drained, "the pass that finds nothing left").toEqual({
			folders: 1,
			payloads: 0,
			bytes: 0,
		});
		expect(next, "after which the store's day holds").toBe(undefined);
	});

	it("is taken up an hour after a pass its session's end cut short", async () => {
		const began = Date.now();
		file("one", "result-00000000000000aa.json", 8);
		fs.writeFileSync(path.join(root, ".aged.json"), JSON.stringify({ began }));

		const soon = await pass(() => began + HOUR - 1);
		const hourOn = await pass(() => began + HOUR);

		expect(soon, "within the hour of its start").toBe(undefined);
		expect(hourOn?.payloads, "an hour on").toBe(1);
	});

	it("walks once for starts that come together in one process", async () => {
		// A host starts every conversation it holds at once, each before
		// any has stamped the root: each would take a pass's worth.
		file("one", "result-00000000000000aa.json", 8);
		file("one", "result-00000000000000bb.json", 8);
		const most = { entries: 1, bytes: 1_000_000 };
		const start = () =>
			ageStoredResults({ root, olderThanMs: WEEK, everyMs: DAY, most });

		const first = start();
		const second = start();

		expect(second, "the pass under way is the one answered").toBe(first);
		expect((await second)?.payloads, "one pass's worth went").toBe(1);
		expect(
			fs.readdirSync(path.join(root, "one")).length,
			"and one payload is left on the disk",
		).toBe(1);
	});

	it("holds the product's own bound where a caller names none", async () => {
		// 256 MiB each at no cost in disk: the first reaches the bound.
		const heavy = ["aa", "bb"].map((n) => {
			const at = file("one", `result-00000000000000${n}.json`, 8);
			fs.truncateSync(at, 256 * 1024 * 1024);
			const when = new Date(Date.now() - 8 * DAY);
			fs.utimesSync(at, when, when);
			return at;
		});

		const took = await pass();

		expect(took, "one taken, then it stopped").toMatchObject({
			payloads: 1,
			bytes: 256 * 1024 * 1024,
			full: true,
		});
		expect(heavy.filter((at) => fs.existsSync(at)).length, "one waits").toBe(1);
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
