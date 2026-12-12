/** The host engine's folders go a bounded pass at a time, and only what may. */
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import {
	mkdir,
	mkdtemp,
	rename,
	rm,
	symlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	engineFoldersStamp,
	sightEngineFolders,
	takeEngineFolders,
} from "../../../lib/core/session/engine-pass.ts";
import { rosterPath } from "../../../lib/core/session/roster.ts";

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";
const C = "c0000000-0000-4000-8000-000000000003";
const KEY = "work-attended";
const OTHER = "work-background";
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
/** The moment every case's pass begins at. */
const NOW = Date.UTC(2026, 11, 12, 7, 0, 0);
const LEFT = { held: 0, unknown: 0, recent: 0, undated: 0, odd: 0 };

let root: string;
let from: { engine: string; rosters: string; now: () => number };
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "engine-pass-"));
	from = {
		engine: join(root, "host-engine"),
		rosters: join(root, "host-rosters"),
		now: () => NOW,
	};
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

/** A roster for the key holding `held`, so every other id reads unheld. */
async function roster(held: readonly string[] = []): Promise<void> {
	await mkdir(from.rosters, { recursive: true });
	const sessions = held.map((sessionId) => ({
		sessionId,
		file: `/sessions/${sessionId}.jsonl`,
		cwd: "/work",
		attended: true,
		since: "2026-11-09T15:00:00.000Z",
	}));
	await writeFile(
		rosterPath(KEY, from.rosters),
		JSON.stringify({ v: 1, key: KEY, sessions }),
	);
}

/** Where a conversation's folder lies. */
function at(id: string, key = KEY): string {
	return join(from.engine, key, id);
}

/** Where a conversation's mark lies. */
function markOf(id: string, key = KEY): string {
	return join(from.engine, key, ".unheld", id);
}

/** A conversation's folder holding a store, last written `ago` before the pass. */
async function folder(id: string, ago: number, key = KEY): Promise<string> {
	await mkdir(at(id, key), { recursive: true });
	await writeFile(join(at(id, key), "durable.sqlite"), "x".repeat(5000));
	const then = new Date(NOW - ago);
	await utimes(join(at(id, key), "durable.sqlite"), then, then);
	await utimes(at(id, key), then, then);
	return at(id, key);
}

/** A mark saying `id` was first seen unheld `ago` before the pass. */
async function marked(id: string, ago: number, key = KEY): Promise<void> {
	await mkdir(join(from.engine, key, ".unheld"), { recursive: true });
	await writeFile(markOf(id, key), "");
	const then = new Date(NOW - ago);
	await utimes(markOf(id, key), then, then);
}

/** A folder that may go: unheld, quiet and marked `days` ago. */
async function ready(id: string, days = 8): Promise<string> {
	const made = await folder(id, days * DAY);
	await marked(id, days * DAY);
	return made;
}

/** The bytes a folder holds on the disk, by its blocks and its files'. */
function onDisk(folder: string): number {
	let blocks = lstatSync(folder).blocks;
	for (const name of readdirSync(folder))
		blocks += lstatSync(join(folder, name)).blocks;
	return blocks * 512;
}

/** When a mark says its folder was first seen unheld. */
function since(id: string): number {
	return lstatSync(markOf(id)).mtimeMs;
}

describe("sightEngineFolders", () => {
	it("marks a folder the first time it reads as unheld, and keeps that date after", async () => {
		await roster();
		await folder(A, DAY);

		await sightEngineFolders(from);
		expect(since(A), "the mark's date at the first sighting").toBe(NOW);

		await sightEngineFolders({ ...from, now: () => NOW + 3 * HOUR });
		expect(since(A), "and three hours on").toBe(NOW);
	});

	it("takes the mark from a folder a roster holds again, and from one that is gone", async () => {
		await roster([A]);
		await folder(A, DAY);
		await marked(A, 8 * DAY);
		await folder(B, DAY);
		await marked(B, 8 * DAY);
		await marked(C, 8 * DAY);

		await sightEngineFolders(from);

		expect(existsSync(markOf(A)), "the held one's mark").toBe(false);
		expect(since(B), "the unheld one's keeps its date").toBe(NOW - 8 * DAY);
		expect(existsSync(markOf(C)), "the mark of a folder gone").toBe(false);
	});

	it("neither marks nor unmarks where the rosters can't all be read", async () => {
		// No roster for the key: held or not isn't known.
		await mkdir(from.rosters, { recursive: true });
		await folder(A, DAY);
		await folder(B, DAY);
		await marked(B, 8 * DAY);

		await sightEngineFolders(from);

		expect(existsSync(markOf(A)), "one never marked").toBe(false);
		expect(since(B), "one marked before").toBe(NOW - 8 * DAY);
	});

	it("dates again a mark whose date is ahead of the clock", async () => {
		await roster();
		await folder(A, DAY);
		await marked(A, -DAY);

		await sightEngineFolders(from);

		expect(since(A)).toBe(NOW);
	});

	it("makes nothing where there is no engine folder", async () => {
		await roster();

		await sightEngineFolders(from);

		expect(existsSync(from.engine), "an engine folder").toBe(false);
	});
});

describe("takeEngineFolders", () => {
	it("removes a folder unheld, quiet and seen unheld for over seven days, and stamps what it took", async () => {
		await roster();
		const bytes = onDisk(await ready(A));

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 1, bytes, ...LEFT });
		expect(existsSync(at(A)), "the folder").toBe(false);
		expect(existsSync(markOf(A)), "its mark").toBe(false);
		expect(
			JSON.parse(readFileSync(engineFoldersStamp(from.engine), "utf8")),
		).toEqual({ began: NOW, ended: NOW, taken: 1, bytes, ...LEFT });
	});

	it("leaves and counts what a roster holds, what is written or marked within seven days, and what has no mark", async () => {
		await roster([A]);
		await ready(A);
		await folder(B, 6 * DAY);
		await marked(B, 8 * DAY);
		await folder(C, 8 * DAY);
		await marked(C, 6 * DAY);
		const unmarked = "d0000000-0000-4000-8000-000000000004";
		await folder(unmarked, 8 * DAY);

		const took = await takeEngineFolders(from);

		expect(took).toEqual({
			taken: 0,
			bytes: 0,
			...LEFT,
			held: 1,
			recent: 1,
			undated: 2,
		});
		for (const id of [A, B, C, unmarked])
			expect(existsSync(at(id)), `the folder of ${id}`).toBe(true);
	});

	it("leaves one written or marked exactly seven days ago", async () => {
		await roster();
		await folder(A, 7 * DAY);
		await marked(A, 8 * DAY);
		await folder(B, 8 * DAY);
		await marked(B, 7 * DAY);

		const took = await takeEngineFolders(from);

		expect(took).toEqual({
			taken: 0,
			bytes: 0,
			...LEFT,
			recent: 1,
			undated: 1,
		});
	});

	it("leaves and counts a folder whose rosters can't all be read", async () => {
		await roster();
		// The other key has no roster.
		await folder(A, 8 * DAY, OTHER);
		await marked(A, 8 * DAY, OTHER);

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT, unknown: 1 });
		expect(existsSync(at(A, OTHER)), "the folder").toBe(true);
	});

	it("leaves and counts a folder holding anything but plain files", async () => {
		await roster();
		await mkdir(join(await ready(A), "inside"));
		await utimes(at(A), new Date(NOW - 8 * DAY), new Date(NOW - 8 * DAY));
		await symlink("/etc", join(await ready(B), "elsewhere"));
		await utimes(at(B), new Date(NOW - 8 * DAY), new Date(NOW - 8 * DAY));

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT, odd: 2 });
		expect(existsSync(join(at(A), "inside")), "the folder inside").toBe(true);
		expect(existsSync("/etc"), "what the link leads to").toBe(true);
	});

	it("stops at the most a pass frees, the longest quiet first, and is taken up an hour on", async () => {
		await roster();
		await ready(A, 9);
		const oldest = onDisk(await ready(B, 30));
		await ready(C, 8);

		const first = await takeEngineFolders({ ...from, mostBytes: oldest });

		expect(first).toEqual({ taken: 1, bytes: oldest, ...LEFT, full: true });
		expect(existsSync(at(B)), "the longest quiet").toBe(false);
		expect(existsSync(at(A)), "the next").toBe(true);

		const within = { ...from, now: () => NOW + HOUR - 1, mostBytes: oldest };
		expect(await takeEngineFolders(within), "within the hour").toBeUndefined();
		expect(existsSync(at(A)), "the next, within the hour").toBe(true);

		const later = { ...from, now: () => NOW + HOUR, mostBytes: oldest };
		expect((await takeEngineFolders(later))?.taken, "an hour on").toBe(1);
		expect(existsSync(at(A)), "the next, an hour on").toBe(false);
		expect(existsSync(at(C)), "the last").toBe(true);
	});

	it("takes nothing more once its caller's moment has passed", async () => {
		await roster();
		await ready(A);

		const took = await takeEngineFolders({ ...from, until: 0 });

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT });
		expect(existsSync(at(A)), "the folder").toBe(true);
	});

	it("puts back a folder a cut-off pass left moved aside, and judges it as any other", async () => {
		await roster();
		await folder(A, DAY);
		await rename(at(A), join(from.engine, KEY, `.going-${A}`));

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT, recent: 1 });
		expect(existsSync(join(at(A), "durable.sqlite")), "its store").toBe(true);
		expect(
			existsSync(join(from.engine, KEY, `.going-${A}`)),
			"the one moved aside",
		).toBe(false);
	});

	it("removes one left moved aside where a host has since made another in its place", async () => {
		await roster();
		const aside = join(from.engine, KEY, `.going-${A}`);
		await mkdir(aside, { recursive: true });
		await writeFile(join(aside, "durable.sqlite"), "x".repeat(5000));
		const bytes = onDisk(aside);
		await folder(A, 0);

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 1, bytes, ...LEFT, recent: 1 });
		expect(existsSync(aside), "the one moved aside").toBe(false);
		expect(existsSync(join(at(A), "durable.sqlite")), "the newer").toBe(true);
	});

	it("answers nothing and makes nothing where there is no engine folder", async () => {
		await roster();

		expect(await takeEngineFolders(from)).toBeUndefined();
		expect(existsSync(from.engine), "an engine folder").toBe(false);
	});
});
