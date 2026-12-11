import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	atomicWriteFile,
	useOwnAccountForTests,
	useRunFolderForTests,
	withQuestLock,
} from "../../../lib/internal/quest/io.ts";
import { journalIn } from "../../../lib/internal/quest/write-journal.ts";

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "quest-io-shared-"));
	// No runtime folder unless a test makes one, whatever the machine has.
	useRunFolderForTests(join(dir, "no-run-folder"));
});

afterEach(() => {
	useRunFolderForTests(undefined);
	useOwnAccountForTests(undefined);
	rmSync(dir, { recursive: true, force: true });
});

/**
 * Where the node that shares quests runs as an account of its own, it
 * can neither see nor make a lock in a session's runtime folder, which
 * is its owner's alone: a share's write landed between a session's read
 * and its write, and the session wrote its older text over it. The one
 * place both accounts can hold a lock is the quest's folder.
 */
describe("withQuestLock on a quest folder another account owns", () => {
	const SEEN = ".quest.lock";
	const ownNamespace = existsSync("/proc/self/ns/pid");

	const ownUid = process.getuid?.() ?? 0;
	const ownGid = process.getgid?.() ?? 0;

	/** A quest folder, judged as though another account owned it. */
	function shared(id: string): string {
		const questDir = join(dir, id);
		mkdirSync(questDir);
		useOwnAccountForTests({ uid: ownUid + 1, gid: ownGid });
		return questDir;
	}

	it("holds a lock in the folder while it reads and writes, its record the runtime lock's, and takes it away after", () => {
		const questDir = shared("QEST-20261211-AAA111");

		const during = withQuestLock(questDir, () => {
			const lock = join(questDir, SEEN);
			return {
				record: JSON.parse(readFileSync(lock, "utf8")) as Record<
					string,
					unknown
				>,
				mode: statSync(lock).mode & 0o777,
			};
		});

		expect(during.record.pid).toBe(process.pid);
		expect(typeof during.record.startedAt).toBe("number");
		if (ownNamespace) {
			expect(during.record.pidns).toBe(readlinkSync("/proc/self/ns/pid"));
		}
		// The group reads the record, so the other account can judge it,
		// and writes nothing to it: whatever the process's mask, since a
		// lock made as its maker's alone is set so after.
		expect(during.mode).toBe(0o640);
		expect(existsSync(join(questDir, SEEN)), "after the write").toBe(false);
	});

	it("waits on a fresh lock the other account's writer holds there, and writes nothing", () => {
		const questDir = shared("QEST-20261211-BBB222");
		writeFileSync(
			join(questDir, SEEN),
			JSON.stringify({
				pid: process.pid,
				startedAt: Date.now(),
				pidns: "pid:[1]",
			}),
		);

		expect(() =>
			withQuestLock(questDir, () => {
				atomicWriteFile(join(questDir, "ok.txt"), "y");
			}),
		).toThrow(`Timed out acquiring the lock of quest ${questDir}`);
		expect(existsSync(join(questDir, "ok.txt")), "ok.txt not written").toBe(
			false,
		);
		// The holder's lock is the holder's still.
		expect(existsSync(join(questDir, SEEN)), "the holder's lock").toBe(true);
	}, 15_000);

	it("takes over the other account's lock once it is older than any write takes, and leaves none", () => {
		const questDir = shared("QEST-20261211-CCC333");
		writeFileSync(
			join(questDir, SEEN),
			JSON.stringify({
				pid: process.pid,
				startedAt: Date.now() - 60_000,
				pidns: "pid:[1]",
			}),
		);

		const held = withQuestLock(questDir, () => {
			atomicWriteFile(join(questDir, "ok.txt"), "y");
			return JSON.parse(readFileSync(join(questDir, SEEN), "utf8")) as {
				pidns?: string;
			};
		});

		expect(held.pidns, "the lock held is this writer's own").not.toBe(
			"pid:[1]",
		);
		expect(readFileSync(join(questDir, "ok.txt"), "utf8")).toBe("y");
		expect(
			readdirSync(questDir).filter((name) => name.startsWith(SEEN)),
			"neither the lock nor one moved aside",
		).toEqual([]);
	});

	// A quest this login made inside a tree the other account shares is
	// its own by owner, and the other account writes it all the same.
	it("holds the lock too in a folder of its own that a group not its own may write", () => {
		const questDir = join(dir, "QEST-20261211-EEE555");
		mkdirSync(questDir);
		chmodSync(questDir, 0o2770);
		useOwnAccountForTests({ uid: ownUid, gid: ownGid + 1 });

		const during = withQuestLock(questDir, () =>
			existsSync(join(questDir, SEEN)),
		);

		expect(during, "a lock in the folder").toBe(true);
		expect(existsSync(join(questDir, SEEN)), "after the write").toBe(false);
	});

	it("makes none in a folder of its own that only its own group may write", () => {
		const questDir = join(dir, "QEST-20261211-FFF666");
		mkdirSync(questDir);
		chmodSync(questDir, 0o770);
		useOwnAccountForTests({ uid: ownUid, gid: ownGid });

		const during = withQuestLock(questDir, () =>
			existsSync(join(questDir, SEEN)),
		);

		expect(during, "a lock in the folder").toBe(false);
	});

	// The other account's writer is another program, and may name no pid
	// namespace: its pid says nothing here, where no such process runs.
	it("judges a lock there that names no pid namespace by its age alone, never by a pid that isn't here", () => {
		const questDir = shared("QEST-20261211-HHH888");
		writeFileSync(
			join(questDir, SEEN),
			JSON.stringify({ pid: 2 ** 22 - 3, startedAt: Date.now() }),
		);

		expect(() => withQuestLock(questDir, () => "ran")).toThrow(
			`Timed out acquiring the lock of quest ${questDir}`,
		);
		expect(existsSync(join(questDir, SEEN)), "the holder's lock").toBe(true);
	}, 15_000);

	// The quests' root is no quest's folder: a lock made and removed
	// there moves the stamp every reader of the root judges it by.
	it("makes none where its caller says the folder is not a quest's", () => {
		const root = shared("quests-root");

		const during = withQuestLock(
			root,
			() => existsSync(join(root, SEEN)),
			"not a quest's",
		);

		expect(during, "a lock in the folder").toBe(false);
	});

	describe("with the login's runtime folder there", () => {
		let run: string;
		let bus: Server;

		beforeEach(async () => {
			run = join(dir, "run");
			mkdirSync(run);
			bus = createServer();
			await new Promise<void>((resolve) =>
				bus.listen(join(run, "bus"), resolve),
			);
			useRunFolderForTests(run);
		});

		afterEach(async () => {
			await new Promise<void>((resolve) => bus.close(() => resolve()));
		});

		/** The runtime locks held, but for the journal of quest writes. */
		const held = (): string[] => {
			const folder = join(run, "agentic-harness.pi", "quest-locks");
			const journal = basename(journalIn(folder));
			const names = existsSync(folder) ? readdirSync(folder) : [];
			return names.filter((name) => name !== journal);
		};

		it("holds both locks while its caller runs, and neither after", () => {
			const questDir = shared("QEST-20261211-JJJ111");

			const during = withQuestLock(questDir, () => ({
				runtime: held(),
				folder: existsSync(join(questDir, SEEN)),
			}));

			expect(during.runtime).toHaveLength(1);
			expect(during.folder, "the folder's lock").toBe(true);
			expect(held()).toEqual([]);
			expect(existsSync(join(questDir, SEEN)), "after").toBe(false);
		});

		// Before the lock was made there, a folder was only looked at, so
		// a record this account may read and not write still ran its
		// caller, whose own write then said why it failed, or landed
		// elsewhere. Only with a runtime folder: with none, the lock is
		// made in the quest folder, which such a folder never allowed.
		it("still runs its caller in a folder it can make nothing in, as it did before", () => {
			const questDir = shared("QEST-20261211-GGG777");
			chmodSync(questDir, 0o555);
			try {
				const ran = withQuestLock(questDir, () => "ran");

				expect(ran).toBe("ran");
				expect(held()).toEqual([]);
			} finally {
				chmodSync(questDir, 0o755);
			}
		});

		it("leaves neither lock where its caller throws", () => {
			const questDir = shared("QEST-20261211-KKK222");

			expect(() =>
				withQuestLock(questDir, () => {
					throw new Error("the write failed");
				}),
			).toThrow("the write failed");

			expect(held()).toEqual([]);
			expect(existsSync(join(questDir, SEEN)), "the folder's lock").toBe(false);
		});

		it("gives its runtime lock back where the folder's lock is never had", () => {
			const questDir = shared("QEST-20261211-LLL333");
			writeFileSync(
				join(questDir, SEEN),
				JSON.stringify({
					pid: process.pid,
					startedAt: Date.now(),
					pidns: "pid:[1]",
				}),
			);

			expect(() => withQuestLock(questDir, () => "ran")).toThrow(
				`Timed out acquiring the lock of quest ${questDir}`,
			);

			expect(held()).toEqual([]);
		}, 15_000);
	});

	it("makes no lock in a folder that is its own account's, where a watcher would hear it", () => {
		const questDir = join(dir, "QEST-20261211-DDD444");
		mkdirSync(questDir);

		const during = withQuestLock(questDir, () =>
			existsSync(join(questDir, SEEN)),
		);

		expect(during, "a lock in the folder").toBe(false);
	});
});
