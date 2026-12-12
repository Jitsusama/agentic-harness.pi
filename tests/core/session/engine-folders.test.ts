/** The host engine's folders are counted by what the disk says of each. */
import {
	chmod,
	mkdir,
	mkdtemp,
	rm,
	symlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	countEngineFolders,
	engineFoldersLine,
} from "../../../lib/core/session/engine-folders.ts";
import { rosterPath } from "../../../lib/core/session/roster.ts";

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";
const C = "c0000000-0000-4000-8000-000000000003";
const KEY = "work-attended";
const DAY = 24 * 60 * 60 * 1000;
const NONE = { folders: 0, bytes: 0 };

let root: string;
let from: { engine: string; rosters: string; sessions: string };
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "engine-folders-"));
	from = {
		engine: join(root, "host-engine"),
		rosters: join(root, "host-rosters"),
		sessions: join(root, "sessions"),
	};
	// A machine that runs pi has the folder its logs lie under.
	await mkdir(from.sessions);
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

/** A conversation's folder holding a store of `bytes`, last written `days` ago. */
async function folder(
	id: string,
	bytes: number,
	days: number,
	key = KEY,
): Promise<string> {
	const at = join(from.engine, key, id);
	await mkdir(at, { recursive: true });
	await writeFile(join(at, "durable.sqlite"), "x".repeat(bytes));
	const then = new Date(Date.now() - days * DAY);
	await utimes(join(at, "durable.sqlite"), then, then);
	await utimes(at, then, then);
	return at;
}

/** A conversation's folder holding a store of `bytes`, last written at `when`. */
async function folderAt(
	id: string,
	bytes: number,
	when: number,
): Promise<void> {
	const at = await folder(id, bytes, 0);
	await utimes(join(at, "durable.sqlite"), new Date(when), new Date(when));
	await utimes(at, new Date(when), new Date(when));
}

/** The session log pi keeps for `id`, a folder deep or where `under` says. */
async function log(id: string, ...under: string[]): Promise<void> {
	const dir = join(from.sessions, ...(under.length ? under : ["--work--"]));
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, `2026-12-01T00-00-00-000Z_${id}.jsonl`), "{}\n");
}

describe("counting the host engine's folders", () => {
	it("counts none where no host ever kept one", async () => {
		expect(await countEngineFolders(from)).toEqual({
			held: NONE,
			unknown: NONE,
			recent: NONE,
			logGone: NONE,
			logStands: NONE,
			quietWeek: NONE,
			quietMonth: NONE,
			unread: 0,
			logsRead: true,
		});
	});

	it("counts a conversation a roster names as held, however old", async () => {
		await roster([A]);
		await folder(A, 300, 90);

		const count = await countEngineFolders(from);

		expect(count.held).toEqual({ folders: 1, bytes: 300 });
		expect(count.logGone).toEqual(NONE);
	});

	it("counts as unknown where the rosters can't say", async () => {
		// No roster folder: nothing proves the conversation was closed.
		await folder(A, 300, 90);

		const count = await countEngineFolders(from);

		expect(count.unknown).toEqual({ folders: 1, bytes: 300 });
		expect(count.logGone).toEqual(NONE);
	});

	it("tells an unheld folder written within a day from a quiet one", async () => {
		await roster();
		await folder(A, 100, 0.5);
		await folder(B, 200, 2);

		const count = await countEngineFolders(from);

		expect(count.recent).toEqual({ folders: 1, bytes: 100 });
		expect(count.logGone).toEqual({ folders: 1, bytes: 200 });
	});

	it("counts the quiet a week and a month among the unheld and quiet", async () => {
		await roster();
		await folder(A, 100, 2);
		await folder(B, 200, 8);
		await log(B);
		await folder(C, 400, 31);

		const count = await countEngineFolders(from);

		expect(count.logGone).toEqual({ folders: 2, bytes: 500 });
		expect(count.logStands).toEqual({ folders: 1, bytes: 200 });
		expect(count.quietWeek).toEqual({ folders: 2, bytes: 600 });
		expect(count.quietMonth).toEqual({ folders: 1, bytes: 400 });
	});

	it("counts a folder as over seven days quiet only past the line itself", async () => {
		// A whole second, so the dates set below are kept to the millisecond.
		const now = Math.floor(Date.now() / 1000) * 1000;
		await roster();
		await folderAt(A, 100, now - 7 * DAY);
		await folderAt(B, 200, now - 7 * DAY - 1);

		const count = await countEngineFolders({ ...from, now });

		expect(count.logGone).toEqual({ folders: 2, bytes: 300 });
		expect(count.quietWeek).toEqual({ folders: 1, bytes: 200 });
		expect(count.quietMonth).toEqual(NONE);
	});

	it("counts a folder as over thirty days quiet only past the line itself", async () => {
		const now = Math.floor(Date.now() / 1000) * 1000;
		await roster();
		await folderAt(A, 100, now - 30 * DAY);
		await folderAt(B, 200, now - 30 * DAY - 1);

		const count = await countEngineFolders({ ...from, now });

		expect(count.quietWeek).toEqual({ folders: 2, bytes: 300 });
		expect(count.quietMonth).toEqual({ folders: 1, bytes: 200 });
	});

	it("counts no held or unknown folder as quiet, however old", async () => {
		await roster([A]);
		await folder(A, 300, 90);
		// Another key with no roster of its own: held or not isn't known.
		await folder(B, 200, 90, "work-background");

		const count = await countEngineFolders(from);

		expect(count.held).toEqual({ folders: 1, bytes: 300 });
		expect(count.unknown).toEqual({ folders: 1, bytes: 200 });
		expect(count.quietWeek).toEqual(NONE);
		expect(count.quietMonth).toEqual(NONE);
	});

	it("reads a folder's last write from what is in it too", async () => {
		await roster();
		const at = await folder(A, 100, 30);
		await writeFile(join(at, "wake"), "now");
		const long = new Date(Date.now() - 30 * DAY);
		await utimes(at, long, long);

		const count = await countEngineFolders(from);

		expect(count.recent).toEqual({ folders: 1, bytes: 103 });
	});

	it("reads a folder's own date only where it holds no file that counts", async () => {
		await roster();
		await mkdir(join(from.engine, KEY, A), { recursive: true });
		const at = await folder(B, 100, 31);
		const now = new Date();
		await utimes(at, now, now);

		const count = await countEngineFolders(from);

		expect(count.recent, "the empty one, made now").toEqual({
			folders: 1,
			bytes: 0,
		});
		expect(
			count.quietMonth,
			"the one holding a store thirty days quiet",
		).toEqual({
			folders: 1,
			bytes: 100,
		});
	});

	it("counts no read as a write: a store only opened to be read stays as quiet as it was", async () => {
		await roster();
		const at = await folder(A, 100, 31);
		await writeFile(join(at, "durable.sqlite-shm"), "x".repeat(50));
		await writeFile(join(at, "durable.sqlite-wal"), "");

		const count = await countEngineFolders(from);

		expect(count.recent, "written within a day").toEqual(NONE);
		expect(count.quietMonth, "thirty days quiet").toEqual({
			folders: 1,
			bytes: 150,
		});
	});

	it("counts a log that holds anything as a write", async () => {
		await roster();
		const at = await folder(A, 100, 30);
		await writeFile(join(at, "durable.sqlite-wal"), "x".repeat(50));

		const count = await countEngineFolders(from);

		expect(count.recent).toEqual({ folders: 1, bytes: 150 });
	});

	it("tells a quiet unheld folder whose log stands from one whose log is gone", async () => {
		await roster();
		await folder(A, 100, 2);
		await folder(B, 200, 2);
		await log(A);

		const count = await countEngineFolders(from);

		expect(count.logStands).toEqual({ folders: 1, bytes: 100 });
		expect(count.logGone).toEqual({ folders: 1, bytes: 200 });
	});

	it("calls no log gone where the logs can't be listed", async () => {
		await roster();
		await folder(A, 100, 2);
		// A file where the sessions folder would be: it won't list.
		await rm(from.sessions, { recursive: true });
		await writeFile(from.sessions, "");

		const count = await countEngineFolders(from);

		expect(count.logsRead, "the logs were read").toBe(false);
		expect(count.logStands).toEqual({ folders: 1, bytes: 100 });
		expect(count.logGone).toEqual(NONE);
	});

	it("finds a log lying in the sessions folder itself, and one two deep", async () => {
		// A machine started by its launcher keeps logs in the folder
		// itself; a carried conversation's lies in a folder beneath one.
		await roster();
		await folder(A, 100, 2);
		await folder(B, 200, 2);
		await log(A, ".");
		await log(B, "--arrived--", "--work--");

		const count = await countEngineFolders(from);

		expect(count.logsRead, "the logs were read").toBe(true);
		expect(count.logStands).toEqual({ folders: 2, bytes: 300 });
		expect(count.logGone).toEqual(NONE);
	});

	it("looks no further than two folders beneath the sessions folder", async () => {
		await roster();
		await folder(A, 100, 2);
		await log(A, "--arrived--", "--work--", "--deeper--");

		const count = await countEngineFolders(from);

		expect(count.logsRead, "the logs were read").toBe(true);
		expect(count.logGone).toEqual({ folders: 1, bytes: 100 });
	});

	it("calls no log gone where a folder of logs is a link it won't follow", async () => {
		await roster();
		await folder(A, 100, 2);
		const elsewhere = join(root, "logs-elsewhere");
		await mkdir(elsewhere);
		await symlink(elsewhere, join(from.sessions, "--linked--"));

		const count = await countEngineFolders(from);

		expect(count.logsRead, "the logs were read").toBe(false);
		expect(count.logGone).toEqual(NONE);
	});

	it("calls no log gone where a link leads nowhere it can look", async () => {
		// A link whose end is away, as a drive not mounted, may have logs
		// behind it, and is asked nothing to find out.
		await roster();
		await folder(A, 100, 2);
		await symlink(join(root, "away"), join(from.sessions, "--linked--"));

		const count = await countEngineFolders(from);

		expect(count.logsRead, "the logs were read").toBe(false);
		expect(count.logGone).toEqual(NONE);
	});

	it("calls no log gone where a link lies a folder down", async () => {
		await roster();
		await folder(A, 100, 2);
		const elsewhere = join(root, "logs-elsewhere");
		await mkdir(elsewhere);
		await mkdir(join(from.sessions, "--arrived--"));
		await symlink(elsewhere, join(from.sessions, "--arrived--", "--linked--"));

		const count = await countEngineFolders(from);

		expect(count.logsRead, "the logs were read").toBe(false);
		expect(count.logGone).toEqual(NONE);
	});

	it("reads a link named as a log as that log standing", async () => {
		await roster();
		await folder(A, 100, 2);
		await folder(B, 200, 2);
		await mkdir(join(from.sessions, "--work--"));
		await symlink(
			join(root, "away"),
			join(from.sessions, "--work--", `2026-12-01T00-00-00-000Z_${A}.jsonl`),
		);

		const count = await countEngineFolders(from);

		expect(count.logsRead, "the logs were read").toBe(true);
		expect(count.logStands).toEqual({ folders: 1, bytes: 100 });
		expect(count.logGone).toEqual({ folders: 1, bytes: 200 });
	});

	it("reads the account's own folder beside the one pi is told", async () => {
		// The sweeper's variables may name a folder its hosts' don't: a
		// log standing in either stands.
		await roster();
		await folder(A, 100, 2);
		await folder(B, 200, 2);
		const named = join(root, "named");
		const home = join(root, "home");
		const own = join(home, ".pi", "agent", "sessions", "--work--");
		await mkdir(named);
		await mkdir(own, { recursive: true });
		await writeFile(join(own, `2026-12-01T00-00-00-000Z_${A}.jsonl`), "{}\n");
		const { sessions: _, ...rest } = from;

		const count = await countEngineFolders({
			...rest,
			env: { PI_CODING_AGENT_SESSION_DIR: named, HOME: home },
		});

		expect(count.logsRead, "the logs were read").toBe(true);
		expect(count.logStands).toEqual({ folders: 1, bytes: 100 });
		expect(count.logGone).toEqual({ folders: 1, bytes: 200 });
	});

	it("reads the account's own folder where the one pi is told isn't there", async () => {
		await roster();
		await folder(A, 100, 2);
		const home = join(root, "home");
		const own = join(home, ".pi", "agent", "sessions");
		await mkdir(own, { recursive: true });
		await writeFile(join(own, `2026-12-01T00-00-00-000Z_${A}.jsonl`), "{}\n");
		const { sessions: _, ...rest } = from;

		const count = await countEngineFolders({
			...rest,
			env: { PI_CODING_AGENT_SESSION_DIR: join(root, "none"), HOME: home },
		});

		expect(count.logsRead, "the logs were read").toBe(true);
		expect(count.logStands).toEqual({ folders: 1, bytes: 100 });
	});

	it("calls no log gone where neither folder is there", async () => {
		await roster();
		await folder(A, 100, 2);
		const { sessions: _, ...rest } = from;

		const count = await countEngineFolders({
			...rest,
			env: {
				PI_CODING_AGENT_SESSION_DIR: join(root, "none"),
				HOME: join(root, "home"),
			},
		});

		expect(count.logsRead, "the logs were read").toBe(false);
		expect(count.logGone).toEqual(NONE);
	});

	it("looks for logs where pi is told to keep them", async () => {
		await roster();
		await folder(A, 100, 2);
		const named = join(root, "named");
		await mkdir(join(named, "--work--"), { recursive: true });
		await writeFile(
			join(named, "--work--", `2026-12-01T00-00-00-000Z_${A}.jsonl`),
			"{}\n",
		);
		const { sessions: _, ...rest } = from;

		const count = await countEngineFolders({
			...rest,
			// A home of the case's own, so no machine's logs are read, and
			// a count that ignored these would read none.
			env: { PI_CODING_AGENT_SESSION_DIR: named, HOME: join(root, "home") },
		});

		expect(count.logsRead, "the logs were read").toBe(true);
		expect(count.logStands).toEqual({ folders: 1, bytes: 100 });
	});

	it("calls no log gone where no sessions folder stands at all", async () => {
		// A sweeper looking in the wrong place would call every log gone.
		await roster();
		await folder(A, 100, 2);
		await rm(from.sessions, { recursive: true });

		const count = await countEngineFolders(from);

		expect(count.logsRead, "the logs were read").toBe(false);
		expect(count.logStands).toEqual({ folders: 1, bytes: 100 });
		expect(count.logGone).toEqual(NONE);
	});

	it("finds the log of a folder named in upper case", async () => {
		await roster();
		await folder(A.toUpperCase(), 100, 2);
		await log(A);

		const count = await countEngineFolders(from);

		expect(count.logStands).toEqual({ folders: 1, bytes: 100 });
		expect(count.logGone).toEqual(NONE);
	});

	it("keeps a held or unknown folder written within a day out of the recent", async () => {
		await roster([A]);
		await folder(A, 100, 0);
		// A key with no roster of its own: held or not isn't known.
		await folder(B, 200, 0, "work-background");

		const count = await countEngineFolders(from);

		expect(count.held).toEqual({ folders: 1, bytes: 100 });
		expect(count.unknown).toEqual({ folders: 1, bytes: 200 });
		expect(count.recent).toEqual(NONE);
	});

	it("counts as unknown under a key whose own roster is missing", async () => {
		// Another key's roster reads, and can't speak for this one.
		await roster();
		await folder(A, 100, 2);
		await folder(B, 200, 2, "work-background");

		const count = await countEngineFolders(from);

		expect(count.unknown).toEqual({ folders: 1, bytes: 200 });
		expect(count.logGone).toEqual({ folders: 1, bytes: 100 });
	});

	it("leaves out a linked key's folder and a linked conversation's", async () => {
		await roster();
		await folder(A, 100, 2);
		const elsewhere = join(root, "elsewhere");
		await mkdir(join(elsewhere, B), { recursive: true });
		await writeFile(join(elsewhere, B, "durable.sqlite"), "x".repeat(900));
		await symlink(elsewhere, join(from.engine, "work-background"));
		await symlink(join(elsewhere, B), join(from.engine, KEY, B));
		const then = new Date(Date.now() - 2 * DAY);
		await utimes(join(from.engine, KEY), then, then);

		const count = await countEngineFolders(from);

		expect(count.logGone).toEqual({ folders: 1, bytes: 100 });
		expect(count.recent).toEqual(NONE);
		expect(count.unknown).toEqual(NONE);
		expect(count.unread).toBe(0);
	});

	it("counts what it did not reach by its time as unread, under no tally", async () => {
		await roster();
		await folder(A, 100, 2);
		await folder(B, 200, 2);

		const count = await countEngineFolders({ ...from, until: 0 });

		expect(count.unread).toBe(2);
		expect(count.logGone).toEqual(NONE);
	});

	it("counts only a conversation's own folder, and follows no link in one", async () => {
		await roster();
		const at = await folder(A, 100, 2);
		await mkdir(join(from.engine, KEY, "notes"), { recursive: true });
		await writeFile(join(from.engine, KEY, "left-running.json"), "{}");
		const heavy = join(root, "heavy");
		await writeFile(heavy, "x".repeat(5_000));
		await symlink(heavy, join(at, "linked"));
		const then = new Date(Date.now() - 2 * DAY);
		await utimes(at, then, then);

		const count = await countEngineFolders(from);

		// The link's own date is now, so the folder reads as written in.
		expect(count.recent).toEqual({ folders: 1, bytes: 100 });
		expect(count.unread).toBe(0);
	});

	it.skipIf(process.getuid?.() === 0)(
		"counts a folder it can't list as unread, under no tally",
		async () => {
			await roster();
			const at = await folder(A, 100, 2);
			await chmod(at, 0o000);

			let count: Awaited<ReturnType<typeof countEngineFolders>>;
			try {
				count = await countEngineFolders(from);
			} finally {
				await chmod(at, 0o700);
			}

			expect(count.unread).toBe(1);
			expect(count.logGone).toEqual(NONE);
		},
	);

	it.skipIf(process.getuid?.() === 0)(
		"counts a key's folder it can't list as unread, and the engine's",
		async () => {
			await roster();
			await folder(A, 100, 2);
			const key = join(from.engine, KEY);
			const counts: number[] = [];
			await chmod(key, 0o000);
			try {
				counts.push((await countEngineFolders(from)).unread);
				await chmod(from.engine, 0o000);
				counts.push((await countEngineFolders(from)).unread);
			} finally {
				await chmod(from.engine, 0o700);
				await chmod(key, 0o700);
			}

			expect(counts).toEqual([1, 1]);
		},
	);

	it.skipIf(process.getuid?.() === 0)(
		"calls no log gone where one folder of logs won't list",
		async () => {
			await roster();
			await folder(A, 100, 2);
			await log(B);
			const closed = join(from.sessions, "--closed--");
			await mkdir(closed);
			await chmod(closed, 0o000);

			let count: Awaited<ReturnType<typeof countEngineFolders>>;
			try {
				count = await countEngineFolders(from);
			} finally {
				await chmod(closed, 0o700);
			}

			expect(count.logsRead, "the logs were read").toBe(false);
			expect(count.logGone).toEqual(NONE);
		},
	);

	it("says each tally in its own place, and where the logs went unread", () => {
		const line = engineFoldersLine({
			held: { folders: 1, bytes: 1024 * 1024 },
			unknown: { folders: 2, bytes: 2 * 1024 * 1024 },
			recent: { folders: 3, bytes: 3 * 1024 * 1024 },
			logGone: { folders: 4, bytes: 4 * 1024 * 1024 },
			logStands: { folders: 5, bytes: 5 * 1024 * 1024 },
			quietWeek: { folders: 7, bytes: 7 * 1024 * 1024 },
			quietMonth: { folders: 2, bytes: 2 * 1024 * 1024 },
			unread: 6,
			logsRead: false,
		});

		expect(line).toBe(
			"host engine folders, counted: 15 (15 MiB); " +
				"held by a roster 1 (1 MiB); rosters unread 2 (2 MiB); " +
				"unheld and written within a day 3 (3 MiB); " +
				"unheld, a day quiet, log gone 4 (4 MiB); " +
				"unheld, a day quiet, log stands or unread 5 (5 MiB); " +
				"of the unheld and a day quiet, 7 (7 MiB) are over seven days " +
				"quiet and 2 (2 MiB) of those over thirty; unread 6",
		);
	});

	it("says every tally in one line, and that nothing was removed", async () => {
		await roster([A]);
		await folder(A, 3 * 1024 * 1024, 2);
		await folder(B, 2 * 1024 * 1024, 9);

		const line = engineFoldersLine(await countEngineFolders(from));

		expect(line).toBe(
			"host engine folders, counted: 2 (5 MiB); " +
				"held by a roster 1 (3 MiB); rosters unread 0 (0 MiB); " +
				"unheld and written within a day 0 (0 MiB); " +
				"unheld, a day quiet, log gone 1 (2 MiB); " +
				"unheld, a day quiet, log stands 0 (0 MiB); " +
				"of the unheld and a day quiet, 1 (2 MiB) are over seven days " +
				"quiet and 0 (0 MiB) of those over thirty; unread 0",
		);
	});
});
