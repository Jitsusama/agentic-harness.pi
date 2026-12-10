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

	it("takes a version's folder nothing was put in for a week, once it is empty", async () => {
		entry("v20-old", "0a1b", 40);
		const old = version("v20-old", 40);
		const empty = version("v18-empty", 40);
		entry("v24-live", "0a1b", 40);
		entry("v24-live", "2c3d", 1);
		const live = version("v24-live", 40);
		const fresh = version("v25-just-made", 1);

		const did = await ageCompiledInState(folder);

		expect(did).toMatchObject({ removed: 2, folders: 2 });
		expect(existsSync(old), `${old} is gone`).toBe(false);
		expect(existsSync(empty), `${empty} is gone`).toBe(false);
		expect(existsSync(live), "a folder with an entry in use stays").toBe(true);
		expect(existsSync(fresh), "an empty folder of this week stays").toBe(true);
		expect(existsSync(folder), "the cache's own folder stays").toBe(true);
	});

	it("takes a link by its own times and never what it points at", async () => {
		const theirs = join(outside, "kept");
		writeFileSync(theirs, "not the cache's");
		dated(theirs, 40);
		const within = version("v24-x64-aa", 1);
		const link = join(within, "linked");
		symlinkSync(theirs, link);
		const then = new Date(Date.now() - 40 * DAY);
		lutimesSync(link, then, then);
		const away = join(within, "linked-folder");
		symlinkSync(outside, away);
		lutimesSync(away, then, then);

		const did = await ageCompiledInState(folder);

		expect(did.removed, "the two links").toBe(2);
		expect(existsSync(theirs), `${theirs} is kept`).toBe(true);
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

	it("walks nothing and makes nothing where no cache lies in state", async () => {
		const none = join(folder, "never-made");

		const did = await ageCompiledInState(none);

		expect(did).toEqual({ walked: false, removed: 0, folders: 0 });
		expect(existsSync(none), `${none} is not made`).toBe(false);
	});
});
