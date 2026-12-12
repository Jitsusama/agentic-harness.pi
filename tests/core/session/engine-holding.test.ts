/**
 * What a conversation's store still holds for its engine, read so
 * that nothing is written and no file made beside it.
 */
import { lstatSync, readdirSync } from "node:fs";
import {
	copyFile,
	mkdir,
	mkdtemp,
	rm,
	symlink,
	truncate,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Db, openDb } from "../../../lib/core/internal/sqlite/db.ts";
import { storeHolds } from "../../../lib/core/session/engine-holding.ts";

const STORE = "durable.sqlite";

let root: string;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "engine-holding-"));
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

/** What a store is made with: its tasks' and its inputs' states. */
interface Made {
	readonly tasks?: readonly string[];
	readonly submissions?: readonly string[];
}

/** An open store in `folder`, logged as a host's is, holding `made`. */
async function opened(folder: string, made: Made): Promise<Db> {
	await mkdir(folder, { recursive: true });
	const db = await openDb(join(folder, STORE));
	await db.exec(
		"PRAGMA journal_mode = WAL;" +
			"CREATE TABLE tasks (id INTEGER PRIMARY KEY, status TEXT NOT NULL);" +
			"CREATE TABLE submissions (id INTEGER PRIMARY KEY, status TEXT NOT NULL)",
	);
	for (const status of made.tasks ?? [])
		await db.run("INSERT INTO tasks (status) VALUES (?)", [status]);
	for (const status of made.submissions ?? [])
		await db.run("INSERT INTO submissions (status) VALUES (?)", [status]);
	return db;
}

/** A store its host closed: the one file, nothing beside it. */
async function closed(name: string, made: Made = {}): Promise<string> {
	const folder = join(root, name);
	await (await opened(folder, made)).close();
	return folder;
}

/**
 * A store its host never closed: its log and its shared-memory file
 * stand beside it, and what was written last is in the log alone.
 */
async function cutOff(name: string, made: Made = {}): Promise<string> {
	const live = join(root, `${name}-live`);
	const db = await opened(live, made);
	const folder = join(root, name);
	await mkdir(folder);
	try {
		for (const file of [STORE, `${STORE}-wal`, `${STORE}-shm`])
			await copyFile(join(live, file), join(folder, file));
	} finally {
		await db.close();
	}
	return folder;
}

/**
 * What stands in a folder: the folder's own date, and each name with
 * its size and its date, but for the shared-memory file's date, which
 * a pass doesn't go by and a read of a logged store may move.
 */
function standing(folder: string): unknown {
	return {
		date: lstatSync(folder).mtimeMs,
		files: readdirSync(folder)
			.sort()
			.map((name) => {
				const { size, mtimeMs } = lstatSync(join(folder, name));
				return name.endsWith("-shm")
					? `${name} ${size}`
					: `${name} ${size} ${mtimeMs}`;
			}),
	};
}

describe("storeHolds", () => {
	it("says nothing is held where every task has ended and no input waits", async () => {
		const folder = await closed("ended", {
			tasks: ["terminal", "terminal"],
			submissions: ["done"],
		});

		expect(await storeHolds(folder)).toEqual({ kind: "nothing" });
	});

	it("says nothing is held where the folder holds no store", async () => {
		const folder = join(root, "bare");
		await mkdir(folder);
		await writeFile(join(folder, "notes.txt"), "x");

		expect(await storeHolds(folder)).toEqual({
			kind: "nothing",
			storeless: true,
		});
	});

	it("says nothing is held by a store never written, and makes nothing beside it", async () => {
		const folder = join(root, "unwritten");
		await mkdir(folder);
		await writeFile(join(folder, STORE), "");

		expect(await storeHolds(folder)).toEqual({
			kind: "nothing",
			storeless: true,
		});
		expect(readdirSync(folder)).toEqual([STORE]);
	});

	it("says nothing is held where the folder is gone", async () => {
		expect(await storeHolds(join(root, "gone"))).toEqual({ kind: "nothing" });
	});

	it("can't tell where the folder is there and can't be listed", async () => {
		const folder = join(root, "looped");
		await symlink(folder, folder);

		expect((await storeHolds(folder)).kind).toBe("untold");
	});

	it("reads a store of no bytes through the log beside it, as no store never written", async () => {
		const folder = await cutOff("emptied", { tasks: ["running"] });
		await truncate(join(folder, STORE), 0);

		expect(await storeHolds(folder)).not.toMatchObject({ storeless: true });
	});

	it("says nothing is held where every input is done or went unanswered", async () => {
		const folder = await closed("settled", {
			tasks: ["terminal"],
			submissions: ["done", "unanswered"],
		});

		expect(await storeHolds(folder)).toEqual({ kind: "nothing" });
	});

	it("says an input in a state it doesn't know is held", async () => {
		const folder = await closed("new-state", {
			tasks: ["terminal"],
			submissions: ["done", "retrying"],
		});

		expect(await storeHolds(folder)).toEqual({
			kind: "holding",
			tasks: 0,
			queued: 1,
		});
	});

	it("says a task in a state it doesn't know is held", async () => {
		const folder = await closed("new-task", { tasks: ["sleeping", "paused"] });

		expect(await storeHolds(folder)).toEqual({
			kind: "holding",
			tasks: 2,
			queued: 0,
		});
	});

	it("says a task that has not ended is held", async () => {
		const folder = await closed("running", {
			tasks: ["terminal", "running", "waiting"],
		});

		expect(await storeHolds(folder)).toEqual({
			kind: "holding",
			tasks: 2,
			queued: 0,
		});
	});

	it("says an input handed in and not yet taken up is held, queued or placed", async () => {
		const folder = await closed("queued", {
			tasks: ["terminal"],
			submissions: ["queued", "placed", "done"],
		});

		expect(await storeHolds(folder)).toEqual({
			kind: "holding",
			tasks: 0,
			queued: 2,
		});
	});

	it("reads a closed store making no file beside it and moving no date", async () => {
		const folder = await closed("quiet", { tasks: ["running"] });
		const before = standing(folder);

		await storeHolds(folder);

		expect(standing(folder)).toEqual(before);
		expect(readdirSync(folder)).toEqual([STORE]);
	});

	it("reads through the log of a store its host never closed, and leaves the log as it was", async () => {
		const folder = await cutOff("cut-off", { submissions: ["queued"] });
		const before = standing(folder);

		const holds = await storeHolds(folder);

		expect(holds).toEqual({ kind: "holding", tasks: 0, queued: 1 });
		expect(standing(folder)).toEqual(before);
	});

	it("reads a store an earlier read left an empty log and a shared-memory file beside", async () => {
		const folder = await closed("read-before", { tasks: ["waiting"] });
		await writeFile(join(folder, `${STORE}-wal`), "");
		await writeFile(join(folder, `${STORE}-shm`), Buffer.alloc(32768));
		const before = standing(folder);

		const holds = await storeHolds(folder);

		expect(holds).toEqual({ kind: "holding", tasks: 1, queued: 0 });
		expect(standing(folder)).toEqual(before);
	});

	it("reads a store a host still has open, through its log", async () => {
		const folder = join(root, "live");
		const db = await opened(folder, { submissions: ["placed"] });
		const before = standing(folder);
		try {
			expect(await storeHolds(folder)).toEqual({
				kind: "holding",
				tasks: 0,
				queued: 1,
			});
			expect(standing(folder)).toEqual(before);
		} finally {
			await db.close();
		}
	});

	it.each([
		["a log with no shared-memory file", [`${STORE}-wal`]],
		["a shared-memory file with no log", [`${STORE}-shm`]],
		["a journal", [`${STORE}-journal`]],
		[
			"a file of another name beside both",
			[`${STORE}-wal`, `${STORE}-shm`, `${STORE}-backup`],
		],
	])(
		"can't tell, and opens nothing, where %s stands beside the store",
		async (_what, beside) => {
			const folder = await closed("odd", { tasks: ["terminal"] });
			for (const name of beside) await writeFile(join(folder, name), "");
			const before = standing(folder);

			const holds = await storeHolds(folder);

			expect(holds.kind).toBe("untold");
			expect(standing(folder)).toEqual(before);
		},
	);

	it("can't tell where a log stands and the store itself is gone", async () => {
		const folder = join(root, "log-alone");
		await mkdir(folder);
		await writeFile(join(folder, `${STORE}-wal`), "x");

		expect((await storeHolds(folder)).kind).toBe("untold");
	});

	it("can't tell where the store is no database, and says why", async () => {
		const folder = join(root, "filler");
		await mkdir(folder);
		await writeFile(join(folder, STORE), "x".repeat(5000));

		const holds = await storeHolds(folder);

		expect(holds.kind).toBe("untold");
		expect(holds).toHaveProperty("why");
		expect((holds as { why: string }).why).not.toBe("");
	});

	it("can't tell where the store keeps no table of tasks or of inputs", async () => {
		const folder = join(root, "other-shape");
		await mkdir(folder);
		const db = await openDb(join(folder, STORE));
		await db.exec("CREATE TABLE tasks (id INTEGER PRIMARY KEY, status TEXT)");
		await db.close();

		expect((await storeHolds(folder)).kind).toBe("untold");
	});

	it("can't tell where a store gives no answer in the time it is given, and closes it", async () => {
		const closes: string[] = [];
		const stuck: typeof openDb = async (path, options) => {
			const db = await openDb(path, options);
			return {
				...db,
				all: () => new Promise(() => {}),
				close: async () => {
					closes.push(path);
					await db.close();
				},
			};
		};
		const folder = await closed("stuck", { tasks: ["running"] });

		expect(await storeHolds(folder, stuck, 20)).toEqual({
			kind: "untold",
			why: "its store gave no answer in 20 ms",
		});
		expect(closes).toEqual([join(folder, STORE)]);
	});

	it("can't tell where a store never opens in the time it is given", async () => {
		const never: typeof openDb = () => new Promise(() => {});
		const folder = await closed("unopened", { tasks: ["running"] });

		expect(await storeHolds(folder, never, 20)).toEqual({
			kind: "untold",
			why: "its store gave no answer in 20 ms",
		});
	});

	it("answers what it read though its store never closes", async () => {
		const unclosing: typeof openDb = async (path, options) => {
			const db = await openDb(path, options);
			return {
				...db,
				all: (sql, params) => db.all(sql, params),
				close: async () => {
					await db.close();
					return new Promise(() => {});
				},
			};
		};
		const folder = await closed("unclosing", { tasks: ["running"] });

		expect(await storeHolds(folder, unclosing, 20)).toEqual({
			kind: "holding",
			tasks: 1,
			queued: 0,
		});
	});

	it("closes the store it opened, read or not", async () => {
		const closes: string[] = [];
		const watched: typeof openDb = async (path, options) => {
			const db = await openDb(path, options);
			return {
				...db,
				all: (sql, params) => db.all(sql, params),
				close: async () => {
					closes.push(path);
					await db.close();
				},
			};
		};
		const read = await closed("read", { tasks: ["running"] });
		const bare = join(root, "bare");
		await mkdir(bare);
		const other = await openDb(join(bare, STORE));
		await other.exec("CREATE TABLE other (id INTEGER PRIMARY KEY)");
		await other.close();

		expect((await storeHolds(read, watched)).kind).toBe("holding");
		expect((await storeHolds(bare, watched)).kind).toBe("untold");

		expect(closes).toEqual([join(read, STORE), join(bare, STORE)]);
	});

	it("says its why in one line, and no more than a line's worth", async () => {
		const folder = await closed("faulty");
		const faulty: typeof openDb = async () => {
			throw new Error(`first line\nsecond  line\r\n${"x".repeat(400)}`);
		};

		const holds = await storeHolds(folder, faulty);

		expect(holds).toEqual({
			kind: "untold",
			why: `first line second line ${"x".repeat(137)}`,
		});
	});
});
