/**
 * A pass over the host engine's folders leaves one whose store still
 * holds work for its engine, and one it can't tell of, whatever its
 * age.
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDb } from "../../../lib/core/internal/sqlite/db.ts";
import type { StoreHolds } from "../../../lib/core/session/engine-holding.ts";
import {
	type EnginePass,
	takeEngineFolders,
} from "../../../lib/core/session/engine-pass.ts";
import { rosterPath } from "../../../lib/core/session/roster.ts";
import { readStamp } from "../../../lib/internal/files/pass.ts";

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";
const C = "c0000000-0000-4000-8000-000000000003";
const KEY = "work-background";
const DAY = 24 * 60 * 60 * 1000;
/** The moment every case's pass begins at. */
const NOW = Date.UTC(2026, 11, 12, 7, 0, 0);

let root: string;
let from: { engine: string; rosters: string; now: () => number };
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "engine-leave-"));
	from = {
		engine: join(root, "host-engine"),
		rosters: join(root, "host-rosters"),
		now: () => NOW,
	};
	await mkdir(from.rosters, { recursive: true });
	await writeFile(
		rosterPath(KEY, from.rosters),
		JSON.stringify({ v: 1, key: KEY, sessions: [] }),
	);
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

/** Where a conversation's folder lies. */
function at(id: string): string {
	return join(from.engine, KEY, id);
}

/** Date a folder and all in it `days` before the pass, and mark it seen unheld then. */
async function aged(id: string, days: number): Promise<void> {
	const then = new Date(NOW - days * DAY);
	for (const name of readdirSync(at(id)))
		await utimes(join(at(id), name), then, then);
	await utimes(at(id), then, then);
	const marks = join(from.engine, KEY, ".unheld");
	await mkdir(marks, { recursive: true });
	await writeFile(join(marks, id), "");
	await utimes(join(marks, id), then, then);
}

/** A folder that may go by its age, its store filler: read by what a case hands in. */
async function ready(id: string, days = 8): Promise<string> {
	await mkdir(at(id), { recursive: true });
	await writeFile(join(at(id), "durable.sqlite"), "x".repeat(5000));
	await aged(id, days);
	return at(id);
}

/** A folder that may go by its age, with a store a host closed, holding `made`. */
async function stored(
	id: string,
	made: { tasks?: readonly string[]; submissions?: readonly string[] },
): Promise<string> {
	await mkdir(at(id), { recursive: true });
	const db = await openDb(join(at(id), "durable.sqlite"));
	await db.exec(
		"PRAGMA journal_mode = WAL;" +
			"CREATE TABLE tasks (id INTEGER PRIMARY KEY, status TEXT NOT NULL);" +
			"CREATE TABLE submissions (id INTEGER PRIMARY KEY, status TEXT NOT NULL)",
	);
	for (const status of made.tasks ?? [])
		await db.run("INSERT INTO tasks (status) VALUES (?)", [status]);
	for (const status of made.submissions ?? [])
		await db.run("INSERT INTO submissions (status) VALUES (?)", [status]);
	await db.close();
	await aged(id, 8);
	return at(id);
}

/** The bytes a folder holds on the disk, by its blocks and its files'. */
function onDisk(folder: string): number {
	let blocks = lstatSync(folder).blocks;
	for (const name of readdirSync(folder))
		blocks += lstatSync(join(folder, name)).blocks;
	return blocks * 512;
}

/** A reader of stores that answers each folder as `said` gives, nothing held otherwise. */
function holding(
	said: Record<string, StoreHolds>,
): (folder: string) => Promise<StoreHolds> {
	return async (folder) => said[folder] ?? { kind: "nothing" };
}

/** A pass that walked, or the case fails. */
function walked(took: unknown): EnginePass {
	expect(took).toHaveProperty("taken");
	return took as EnginePass;
}

describe("takeEngineFolders, where a store still holds work", () => {
	it("leaves a folder whose store holds a task that has not ended, and counts it with its bytes", async () => {
		const folder = await ready(A);
		const bytes = onDisk(folder);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: holding({ [folder]: { kind: "holding", tasks: 1, queued: 0 } }),
			}),
		);

		expect(existsSync(folder), "the folder stands").toBe(true);
		expect(took).toMatchObject({
			taken: 0,
			bytes: 0,
			holding: 1,
			holdingBytes: bytes,
			queued: [],
			untold: 0,
			untoldBytes: 0,
		});
	});

	it("names each folder left for an input still queued, by its key and id", async () => {
		const queued = await ready(A);
		const running = await ready(B);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: holding({
					[queued]: { kind: "holding", tasks: 0, queued: 2 },
					[running]: { kind: "holding", tasks: 3, queued: 0 },
				}),
			}),
		);

		expect(took.holding).toBe(2);
		expect(took.queued).toEqual([`${KEY}/${A}`]);
	});

	it("leaves a folder whose store it can't tell of, and counts it apart with its bytes", async () => {
		const folder = await ready(A);
		const bytes = onDisk(folder);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: holding({ [folder]: { kind: "untold", why: "no such table" } }),
			}),
		);

		expect(existsSync(folder), "the folder stands").toBe(true);
		expect(took).toMatchObject({
			taken: 0,
			holding: 0,
			holdingBytes: 0,
			untold: 1,
			untoldBytes: bytes,
			untoldWhy: `${KEY}/${A}: no such table`,
		});
	});

	it("says why of the first it can't tell of, and of no other", async () => {
		const first = await ready(A, 30);
		const second = await ready(B, 20);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: holding({
					[first]: { kind: "untold", why: "the first's fault" },
					[second]: { kind: "untold", why: "the second's fault" },
				}),
			}),
		);

		expect(took).toMatchObject({
			untold: 2,
			untoldWhy: `${KEY}/${A}: the first's fault`,
		});
	});

	it("names twelve of those left for an input and counts the rest, in a stamp that reads back", async () => {
		const ids = Array.from(
			{ length: 40 },
			(_, n) => `d0000000-0000-4000-8000-0000000000${n + 10}`,
		);
		for (const [n, id] of ids.entries()) await ready(id, 100 - n);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: async () => ({ kind: "holding", tasks: 0, queued: 1 }),
			}),
		);

		expect(took.queued).toEqual(ids.slice(0, 12).map((id) => `${KEY}/${id}`));
		expect(took).toMatchObject({ holding: 40, queuedMore: 28 });
		expect(
			await readStamp(join(from.engine, ".passed.json")),
			"the stamp as the next pass reads it",
		).toMatchObject({ held: { holding: 40, queuedMore: 28 } });
	});

	it("counts apart a folder it took that held no store", async () => {
		const bare = await ready(A);
		const stored = await ready(B);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: holding({ [bare]: { kind: "nothing", storeless: true } }),
			}),
		);

		expect([existsSync(bare), existsSync(stored)]).toEqual([false, false]);
		expect(took).toMatchObject({ taken: 2, storeless: 1 });
	});

	it("counts no folder with no store that it put back for a roster", async () => {
		const bare = await ready(A);
		const heldSince = {
			sessionId: A,
			file: `/sessions/${A}.jsonl`,
			cwd: "/work",
			attended: true,
			since: "2026-11-09T15:00:00.000Z",
		};

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: async () => {
					await writeFile(
						rosterPath(KEY, from.rosters),
						JSON.stringify({ v: 1, key: KEY, sessions: [heldSince] }),
					);
					return { kind: "nothing", storeless: true };
				},
			}),
		);

		expect(existsSync(bare), "the folder").toBe(true);
		expect(took).toMatchObject({ taken: 0, held: 1, storeless: 0 });
	});

	it("counts nothing for a folder gone as its store was read", async () => {
		const folder = await ready(A);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: async (asked) => {
					await rm(asked, { recursive: true });
					return { kind: "nothing" };
				},
			}),
		);

		expect(existsSync(folder), "the folder").toBe(false);
		expect(took).toMatchObject({
			taken: 0,
			bytes: 0,
			storeless: 0,
			holding: 0,
			untold: 0,
		});
	});

	it("names no folder under a key no roster is named for: its rosters read as unread", async () => {
		const odd = join(from.engine, "odd key; not said", A);
		await mkdir(odd, { recursive: true });
		await writeFile(join(odd, "durable.sqlite"), "x");
		const then = new Date(NOW - 30 * DAY);
		await utimes(join(odd, "durable.sqlite"), then, then);
		await utimes(odd, then, then);
		let asked = 0;

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: async () => {
					asked += 1;
					return { kind: "holding", tasks: 0, queued: 1 };
				},
			}),
		);

		expect(took).toMatchObject({ unknown: 1, holding: 0, queued: [] });
		expect(asked, "stores read").toBe(0);
	});

	it("takes the folder beside it whose store holds nothing", async () => {
		const kept = await ready(A);
		const gone = await ready(B);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: holding({ [kept]: { kind: "holding", tasks: 1, queued: 0 } }),
			}),
		);

		expect(existsSync(kept), "the one holding work").toBe(true);
		expect(existsSync(gone), "the one holding nothing").toBe(false);
		expect(took).toMatchObject({ taken: 1, holding: 1 });
	});

	it("takes it at no age: a year quiet, it is still left", async () => {
		const folder = await ready(A, 400);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: holding({ [folder]: { kind: "holding", tasks: 0, queued: 1 } }),
			}),
		);

		expect(existsSync(folder), "the folder still stands").toBe(true);
		expect(took.queued).toEqual([`${KEY}/${A}`]);
	});

	it("counts nothing it left against the most a pass frees", async () => {
		// The longest quiet goes first, so the one left is met first.
		const kept = await ready(A, 30);
		const gone = await ready(B, 8);

		const took = walked(
			await takeEngineFolders({
				...from,
				mostBytes: 1,
				holds: holding({ [kept]: { kind: "holding", tasks: 1, queued: 0 } }),
			}),
		);

		expect(existsSync(gone), "the next folder went").toBe(false);
		expect(took).toMatchObject({ taken: 1, holding: 1, full: true });
	});

	it("reads the store before the folder is moved aside, at its own name", async () => {
		const folder = await ready(A);
		const seen: boolean[] = [];

		await takeEngineFolders({
			...from,
			holds: async (asked) => {
				seen.push(asked === folder && existsSync(asked));
				return { kind: "nothing" };
			},
		});

		expect(seen).toEqual([true]);
	});

	it("reads no store of a folder its age already keeps", async () => {
		await ready(A, 2);
		let asked = 0;

		await takeEngineFolders({
			...from,
			holds: async () => {
				asked += 1;
				return { kind: "nothing" };
			},
		});

		expect(asked).toBe(0);
	});

	it("leaves one whose reader fails, as one it can't tell of", async () => {
		const folder = await ready(A);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: async () => {
					throw new Error("the reader broke");
				},
			}),
		);

		expect(existsSync(folder), "the folder still stands").toBe(true);
		expect(took).toMatchObject({ taken: 0, untold: 1 });
	});

	it("says what it left in its stamp", async () => {
		const folder = await ready(A);

		const took = walked(
			await takeEngineFolders({
				...from,
				holds: holding({ [folder]: { kind: "holding", tasks: 0, queued: 1 } }),
			}),
		);

		expect(took.holding).toBe(1);
		const stamp = JSON.parse(
			readFileSync(join(from.engine, ".passed.json"), "utf8"),
		);
		expect(stamp).toMatchObject({
			holding: 1,
			queued: [`${KEY}/${A}`],
			untold: 0,
		});
	});
});

describe("takeEngineFolders, reading the stores themselves", () => {
	it("leaves a store with an input queued, takes one that holds nothing, and leaves one that is no store", async () => {
		const queued = await stored(A, {
			tasks: ["terminal"],
			submissions: ["queued"],
		});
		const ended = await stored(B, {
			tasks: ["terminal"],
			submissions: ["done"],
		});
		const filler = await ready(C);

		const took = walked(await takeEngineFolders(from));

		expect(existsSync(queued), "an input queued").toBe(true);
		expect(existsSync(ended), "nothing held").toBe(false);
		expect(existsSync(filler), "no store that can be read").toBe(true);
		expect(took).toMatchObject({
			taken: 1,
			storeless: 0,
			holding: 1,
			queued: [`${KEY}/${A}`],
			untold: 1,
		});
		expect(took.untoldWhy).toMatch(new RegExp(`^${KEY}/${C}: .+`));
	});

	it("takes a folder with no store and one whose store was never written, and counts them", async () => {
		await mkdir(at(A), { recursive: true });
		await writeFile(join(at(A), "notes.txt"), "x");
		await aged(A, 8);
		await mkdir(at(B), { recursive: true });
		await writeFile(join(at(B), "durable.sqlite"), "");
		await aged(B, 8);

		const took = walked(await takeEngineFolders(from));

		expect([existsSync(at(A)), existsSync(at(B))]).toEqual([false, false]);
		expect(took).toMatchObject({ taken: 2, storeless: 2, untold: 0 });
	});

	it("leaves the store it kept as it stood: no file beside it, no date moved", async () => {
		const folder = await stored(A, { tasks: ["running"] });
		const store = join(folder, "durable.sqlite");
		const before = {
			date: lstatSync(folder).mtimeMs,
			stored: lstatSync(store).mtimeMs,
			files: readdirSync(folder),
		};

		const took = walked(await takeEngineFolders(from));

		expect(took, "the store was read").toMatchObject({ taken: 0, holding: 1 });
		expect({
			date: lstatSync(folder).mtimeMs,
			stored: lstatSync(store).mtimeMs,
			files: readdirSync(folder),
		}).toEqual(before);
	});
});
