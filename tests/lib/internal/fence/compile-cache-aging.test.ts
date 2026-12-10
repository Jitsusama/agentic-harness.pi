/**
 * Sweeping node's compile cache where it lies in pi's state: what
 * nothing read or wrote for a week goes, what was used stays, and a
 * start within a day of the last pass walks nothing.
 */
import {
	existsSync,
	lstatSync,
	lutimesSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	truncateSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	AGE_EVERY_MS,
	ageCompiledInState,
	IDLE_IN_STATE_MS,
} from "../../../../lib/internal/fence/compile-cache-aging.ts";
import { TAKEN_UP_AFTER_MS } from "../../../../lib/internal/files/pass.ts";

const DAY = 24 * 60 * 60 * 1000;

let folder = "";
let outside = "";

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "compiled-aging-"));
	outside = mkdtempSync(join(tmpdir(), "compiled-aging-out-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
	rmSync(outside, { recursive: true, force: true });
});

/** Date `path` as read and written so many days ago. */
function dated(path: string, readDays: number, writtenDays = readDays): void {
	utimesSync(
		path,
		new Date(Date.now() - readDays * DAY),
		new Date(Date.now() - writtenDays * DAY),
	);
}

/** A version's folder, itself last changed some days ago. */
function version(name: string, days: number): string {
	const at = join(folder, name);
	mkdirSync(at, { recursive: true });
	dated(at, days);
	return at;
}

/** An entry in a version's folder, read and written some days ago. */
function entry(
	versionName: string,
	name: string,
	readDays: number,
	writtenDays = readDays,
): string {
	const within = join(folder, versionName);
	mkdirSync(within, { recursive: true });
	const at = join(within, name);
	writeFileSync(at, "compiled");
	dated(at, readDays, writtenDays);
	return at;
}

describe("ageCompiledInState", () => {
	it("holds the bounds a week and a day", () => {
		expect(IDLE_IN_STATE_MS).toBe(7 * DAY);
		expect(AGE_EVERY_MS).toBe(DAY);
	});

	it("takes what nothing read or wrote for a week, in every version's folder", async () => {
		const idle = entry("v24-x64-aa", "0a1b", 8);
		const other = entry("v22-x64-bb", "2c3d", 30);
		const written = entry("v24-x64-aa", "4e5f", 30, 6);
		const read = entry("v24-x64-aa", "6a7b", 6, 30);

		const did = await ageCompiledInState(folder);

		expect(did).toMatchObject({ walked: true, removed: 2 });
		expect(existsSync(idle), `${idle} is gone`).toBe(false);
		expect(existsSync(other), `${other} is gone`).toBe(false);
		expect(existsSync(written), "one written this week stays").toBe(true);
		expect(existsSync(read), "one read this week stays").toBe(true);
	});

	it("takes a version's folder left empty and unchanged for a week", async () => {
		entry("v20-old", "0a1b", 40);
		const old = version("v20-old", 40);
		const empty = version("v18-empty", 40);
		entry("v24-live", "0a1b", 40);
		entry("v24-live", "2c3d", 1);
		const live = version("v24-live", 40);
		const fresh = version("v25-just-made", 1);

		const did = await ageCompiledInState(folder);

		expect(did).toMatchObject({ removed: 2, folders: 1 });
		expect(existsSync(empty), `${empty} is gone`).toBe(false);
		// A pi may still run from the version this pass just emptied, and
		// writes there as it ends: its folder waits a week from now.
		expect(existsSync(old), "a folder this pass emptied stays").toBe(true);
		expect(existsSync(live), "a folder with an entry in use stays").toBe(true);
		expect(existsSync(fresh), "an empty folder of this week stays").toBe(true);
		expect(existsSync(folder), "the cache's own folder stays").toBe(true);

		const later = await ageCompiledInState(folder, {
			now: Date.now() + 8 * DAY,
		});

		expect(later.folders > 0, "a week on, folders go").toBe(true);
		expect(existsSync(old), `${old} is gone a week on`).toBe(false);
	});

	it("takes a link by its own times and never what it points at", async () => {
		// Each link dated the other way from what it points at, so only
		// its own times can be what decides.
		const theirs = join(outside, "kept");
		writeFileSync(theirs, "not the cache's");
		dated(theirs, 1);
		const within = version("v24-x64-aa", 1);
		const link = join(within, "linked");
		symlinkSync(theirs, link);
		const then = new Date(Date.now() - 40 * DAY);
		lutimesSync(link, then, then);
		const stale = join(outside, "stale");
		writeFileSync(stale, "not the cache's either");
		dated(stale, 40);
		const young = join(within, "linked-this-week");
		symlinkSync(stale, young);
		const away = join(within, "linked-folder");
		symlinkSync(outside, away);
		lutimesSync(away, then, then);

		const did = await ageCompiledInState(folder);

		expect(did.removed, "the two old links").toBe(2);
		expect(existsSync(theirs), `${theirs} is kept`).toBe(true);
		expect(existsSync(stale), `${stale} is kept`).toBe(true);
		expect(
			lstatSync(young, { throwIfNoEntry: false }) !== undefined,
			"a link of this week stays, however old what it points at",
		).toBe(true);
		expect(
			lstatSync(link, { throwIfNoEntry: false }),
			"the link itself is gone",
		).toBe(undefined);
	});

	it("walks once a day, by a stamp it leaves, whoever starts", async () => {
		entry("v24-x64-aa", "0a1b", 8);
		const first = await ageCompiledInState(folder);
		const later = entry("v24-x64-aa", "2c3d", 8);

		const second = await ageCompiledInState(folder);

		expect(first).toMatchObject({ walked: true, removed: 1 });
		expect(second, "the same day").toEqual({
			walked: false,
			removed: 0,
			folders: 0,
		});
		expect(existsSync(later), `${later} waits for the next pass`).toBe(true);
		expect(
			JSON.parse(readFileSync(join(folder, ".aged.json"), "utf-8")),
			"the stamp says what the pass took",
		).toMatchObject({ removed: 1, folders: 0 });

		const third = await ageCompiledInState(folder, {
			now: Date.now() + AGE_EVERY_MS + 1,
		});

		expect(third, "a day on").toMatchObject({ walked: true, removed: 1 });
	});

	it("keeps its stamp through a pass, and walks past one from the future", async () => {
		const idle = entry("v24-x64-aa", "0a1b", 8);
		writeFileSync(
			join(folder, ".aged.json"),
			JSON.stringify({ began: Date.now() + 400 * DAY }),
		);
		dated(join(folder, ".aged.json"), 40);

		const did = await ageCompiledInState(folder);

		expect(did, "past a stamp a year ahead").toMatchObject({ removed: 1 });
		expect(existsSync(idle), `${idle} is gone`).toBe(false);
		expect(
			existsSync(join(folder, ".aged.json")),
			"the stamp is no entry to take",
		).toBe(true);
	});

	it("replaces its stamp, never writing through a link laid in its place", async () => {
		const theirs = join(outside, "kept");
		writeFileSync(theirs, "not the pass's to write");
		symlinkSync(theirs, join(folder, ".aged.json"));
		entry("v24-x64-aa", "0a1b", 8);

		const did = await ageCompiledInState(folder);

		expect(did, "the pass still walks").toMatchObject({ removed: 1 });
		expect(readFileSync(theirs, "utf-8")).toBe("not the pass's to write");
		expect(
			readdirSync(folder).filter((name) => name.endsWith(".part")),
			"what the stamp was staged in",
		).toEqual([]);
	});

	it("walks where its stamp can't be put, as on a disk with no room", async () => {
		// A full disk is when the pass is most owed, and a stamp that
		// can't be written is how one looks: stood in for here by a
		// folder with something in it at the stamp's name.
		const idle = entry("v24-x64-aa", "0a1b", 8);
		mkdirSync(join(folder, ".aged.json"));
		writeFileSync(join(folder, ".aged.json", "in-the-way"), "");

		const did = await ageCompiledInState(folder);

		expect(did).toMatchObject({ walked: true, removed: 1 });
		expect(existsSync(idle), `${idle} is gone`).toBe(false);
	});

	it("reads no stamp through a link laid in its place", async () => {
		// A stamp is what holds a pass off, so one read through a link
		// would let whatever the link points at hold every pass off.
		const theirs = join(outside, "a-stamp-of-theirs");
		writeFileSync(theirs, JSON.stringify({ began: Date.now(), ended: 1 }));
		symlinkSync(theirs, join(folder, ".aged.json"));
		entry("v24-x64-aa", "0a1b", 8);

		const did = await ageCompiledInState(folder);

		expect(did).toMatchObject({ walked: true, removed: 1 });
	});

	it("walks again within the hour of a pass that began and never ended", async () => {
		// A pi that ends mid-walk leaves the stamp of its start alone,
		// and short-lived ones start as often as any.
		const stamp = join(folder, ".aged.json");
		const now = Date.now();
		entry("v24-x64-aa", "0a1b", 8);
		writeFileSync(stamp, JSON.stringify({ began: now - 60_000 }));

		const soon = await ageCompiledInState(folder, { now });

		expect(soon.walked, "a minute after one began").toBe(false);

		const hourOn = now + TAKEN_UP_AFTER_MS + 1;
		writeFileSync(stamp, JSON.stringify({ began: now, ended: now + 5 }));

		const ended = await ageCompiledInState(folder, { now: hourOn });

		expect(ended.walked, "an hour after one that ended").toBe(false);

		writeFileSync(stamp, JSON.stringify({ began: now }));

		const cutShort = await ageCompiledInState(folder, { now: hourOn });

		expect(cutShort, "an hour after one cut short").toMatchObject({
			walked: true,
			removed: 1,
		});
	});

	it("walks once for starts that come together in one process", async () => {
		// A host starts every conversation it holds at once, and each
		// start asks for the pass before any has stamped it.
		entry("v24-x64-aa", "0a1b", 8);
		entry("v24-x64-aa", "2c3d", 8);

		const first = ageCompiledInState(folder);
		const second = ageCompiledInState(folder);

		expect(second, "the pass under way is the one answered").toBe(first);
		expect(await second).toMatchObject({ walked: true, removed: 2 });

		const after = await ageCompiledInState(folder);

		expect(after.walked, "once it ended, the stamp decides").toBe(false);
	});

	it("stops once it has taken the most entries a pass may, and says so", async () => {
		// One version's folder has held four hundred thousand entries:
		// taken a pass's worth at a time, not all under one start.
		const old = ["0a", "1b", "2c", "3d", "4e"].map((name, i) =>
			entry(i < 3 ? "v24-x64-aa" : "v24-x64-bb", name, 8),
		);

		const did = await ageCompiledInState(folder, {
			most: { entries: 2, bytes: 1_000_000 },
		});

		expect(did).toEqual({ walked: true, removed: 2, folders: 0, full: true });
		expect(
			old.filter((at) => existsSync(at)).length,
			"three wait for the next pass",
		).toBe(3);
		const stamp = JSON.parse(readFileSync(join(folder, ".aged.json"), "utf-8"));
		expect(stamp, "the stamp says it stopped full").toMatchObject({
			removed: 2,
			bytes: 16,
			full: true,
		});
	});

	it("stops once it has taken the most bytes a pass may", async () => {
		const old = ["0a", "1b", "2c", "3d"].map((name) =>
			entry("v24-x64-aa", name, 8),
		);

		// Each holds eight bytes: the third reaches twenty.
		const did = await ageCompiledInState(folder, {
			most: { entries: 1_000, bytes: 20 },
		});

		expect(did).toMatchObject({ removed: 3, full: true });
		expect(old.filter((at) => existsSync(at)).length, "one waits").toBe(1);
	});

	it("holds the product's own bound where a caller names none", async () => {
		// 256 MiB each at no cost in disk: the first reaches the bound.
		const heavy = ["0a1b", "2c3d"].map((name) => {
			const at = entry("v24-x64-aa", name, 8);
			truncateSync(at, 256 * 1024 * 1024);
			dated(at, 8);
			return at;
		});

		const did = await ageCompiledInState(folder);

		expect(did).toMatchObject({ walked: true, removed: 1, full: true });
		expect(heavy.filter((at) => existsSync(at)).length, "one waits").toBe(1);
	});

	it("counts a folder it removes toward the most", async () => {
		version("v20-x64-aa", 8);
		version("v20-x64-bb", 8);
		version("v20-x64-cc", 8);

		const did = await ageCompiledInState(folder, {
			most: { entries: 2, bytes: 1_000 },
		});

		expect(did).toEqual({ walked: true, removed: 0, folders: 2, full: true });
	});

	it("is taken up an hour after a pass that stopped full, not a day", async () => {
		const now = Date.now();
		const most = { entries: 1, bytes: 1_000_000 };
		entry("v24-x64-aa", "0a1b", 8);
		entry("v24-x64-aa", "2c3d", 8);

		const first = await ageCompiledInState(folder, { now, most });
		const soon = await ageCompiledInState(folder, {
			now: now + TAKEN_UP_AFTER_MS - 1,
			most,
		});
		const hourOn = await ageCompiledInState(folder, {
			now: now + TAKEN_UP_AFTER_MS,
			most,
		});

		expect(first, "the first takes one and is full").toMatchObject({
			removed: 1,
			full: true,
		});
		expect(soon.walked, "within the hour nothing walks").toBe(false);
		expect(hourOn, "an hour on the next takes one").toMatchObject({
			walked: true,
			removed: 1,
		});
	});

	it("walks nothing and makes nothing where no cache lies in state", async () => {
		const none = join(folder, "never-made");

		const did = await ageCompiledInState(none);

		expect(did).toEqual({ walked: false, removed: 0, folders: 0 });
		expect(existsSync(none), `${none} is not made`).toBe(false);
	});
});
