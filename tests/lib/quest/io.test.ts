import { execFileSync } from "node:child_process";
import { once } from "node:events";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	watch,
	writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { Worker } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	atomicWriteFile,
	useOwnAccountForTests,
	useRunFolderForTests,
	withQuestLock,
} from "../../../lib/internal/quest/io.ts";
import { journalIn } from "../../../lib/internal/quest/write-journal.ts";
import { WRITING } from "../../../lib/internal/write-whole.ts";

let dir: string;

/** How many lock-named folders a takeover clears while a swapper races it. */
const SWAPPED_ROUNDS = 100;

/**
 * The swapper walks every folder left aside on each pass, so the rounds
 * slow as they go; a lender took over 5 s for 200.
 */
const SWAPPED_BUDGET_MS = 30_000;

/**
 * A fenced command's part, run on its own thread so it races the
 * synchronous takeover: in every folder there, it swaps the subfolder
 * `sub` for a link to `outside` and back, until told to stop.
 */
const SWAP_SUBFOLDERS = `
const { workerData } = require("node:worker_threads");
const fs = require("node:fs");
const path = require("node:path");
const { folder, outside, stop } = workerData;
while (Atomics.load(stop, 0) === 0) {
	let names = [];
	try { names = fs.readdirSync(folder); } catch { /* not made yet */ }
	for (const name of names) {
		const sub = path.join(folder, name, "sub");
		try { fs.renameSync(sub, sub + ".real"); fs.symlinkSync(outside, sub); } catch { /* gone or a file */ }
		try { fs.unlinkSync(sub); fs.renameSync(sub + ".real", sub); } catch { /* gone or a file */ }
	}
}
`;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "quest-io-"));
	// No runtime folder unless a test makes one, whatever the machine has.
	useRunFolderForTests(join(dir, "no-run-folder"));
});

afterEach(() => {
	useRunFolderForTests(undefined);
	useOwnAccountForTests(undefined);
	rmSync(dir, { recursive: true, force: true });
});

describe("atomicWriteFile", () => {
	it("writes content to the target path", () => {
		const path = join(dir, "out.txt");
		atomicWriteFile(path, "hello");
		expect(readFileSync(path, "utf8")).toBe("hello");
	});

	it("makes nothing in the folder but the file and its .writing", () => {
		// The shell watches some quest folders, and every name made or
		// removed there wakes it.
		const path = join(dir, "out.txt");
		atomicWriteFile(path, "hello");
		atomicWriteFile(path, "again");
		expect(readdirSync(dir).sort()).toEqual([WRITING, "out.txt"]);
		expect(readdirSync(join(dir, WRITING))).toEqual([]);
	});

	it("replaces an existing file (rename, not append)", () => {
		const path = join(dir, "out.txt");
		writeFileSync(path, "old");
		atomicWriteFile(path, "new");
		expect(readFileSync(path, "utf8")).toBe("new");
	});
});

/**
 * The names a watcher of `folder` hears while `act` runs, as the shell's
 * watch of a quest folder hears them. A file written after `act` marks
 * the end: events come in order, so once it is heard all of `act`'s are.
 */
async function heardDuring(folder: string, act: () => void): Promise<string[]> {
	const heard: string[] = [];
	const watcher = watch(folder, (_, name) => {
		if (name) heard.push(name);
	});
	try {
		act();
		writeFileSync(join(folder, "done"), "");
		await vi.waitFor(() => expect(heard).toContain("done"));
	} finally {
		watcher.close();
	}
	return [...new Set(heard)].filter((name) => name !== "done").sort();
}

describe("what a watcher of the quest folder hears", () => {
	it("hears a write only as the file itself", async () => {
		const path = join(dir, "README.md");
		atomicWriteFile(path, "first");
		const heard = await heardDuring(dir, () => {
			atomicWriteFile(path, "second");
			atomicWriteFile(path, "third");
		});
		expect(heard).toEqual(["README.md"]);
	});

	it("hears nothing of the lock", async () => {
		const questDir = join(dir, "QEST-20260603-FFF666");
		mkdirSync(questDir, { recursive: true });
		withQuestLock(questDir, () => undefined);
		const heard = await heardDuring(questDir, () => {
			withQuestLock(questDir, () => undefined);
			withQuestLock(questDir, () => undefined);
		});
		expect(heard).toEqual([]);
	});
});

describe("withQuestLock", () => {
	it("serializes two concurrent mutations against the same quest dir", async () => {
		const questDir = join(dir, "QEST-20260603-AAA111");
		mkdirSync(questDir, { recursive: true });
		const counter = join(questDir, "counter.txt");
		writeFileSync(counter, "0");
		// Two parallel mutators: each reads the current value
		// and writes value+1 inside the locked section. Without
		// the lock, two concurrent readers would both see 0
		// and write 1, losing one increment.
		const bumpOnce = (): Promise<void> =>
			new Promise((resolve) => {
				setImmediate(() => {
					withQuestLock(questDir, () => {
						const v = Number.parseInt(readFileSync(counter, "utf8"), 10);
						// A tiny pause to widen the race window.
						const until = Date.now() + 5;
						while (Date.now() < until) {
							// spin
						}
						atomicWriteFile(counter, String(v + 1));
					});
					resolve();
				});
			});
		await Promise.all([bumpOnce(), bumpOnce(), bumpOnce()]);
		expect(readFileSync(counter, "utf8")).toBe("3");
	});

	it("holds its lock in .writing where there is no runtime folder, as on the Mac", () => {
		// The Mac has no /run/user, so every writer there agrees on .writing.
		const questDir = join(dir, "QEST-20260603-EEE555");
		mkdirSync(questDir, { recursive: true });
		const during = withQuestLock(questDir, () => ({
			folder: readdirSync(questDir).sort(),
			writing: readdirSync(join(questDir, WRITING)),
		}));
		expect(during).toEqual({ folder: [WRITING], writing: ["quest.lock"] });
		expect(readdirSync(join(questDir, WRITING))).toEqual([]);
	});

	it.each([
		["its own", join(WRITING, "quest.lock")],
		["an older session's", ".quest.lock"],
	])(
		"waits on %s fresh lock that has no owner written yet",
		(_, lockName) => {
			// A holder creates the lock and then writes its pid, so for a
			// moment every lock is empty. Reading that as abandoned took a
			// live lock out from under its holder. Sessions on code from
			// before 31 October lock in the quest folder itself.
			const questDir = join(dir, "QEST-20260603-CCC333");
			mkdirSync(join(questDir, WRITING), { recursive: true });
			writeFileSync(join(questDir, lockName), "");

			expect(() =>
				withQuestLock(questDir, () => {
					atomicWriteFile(join(questDir, "ok.txt"), "y");
				}),
			).toThrow(/Timed out/);
			expect(
				existsSync(join(questDir, "ok.txt")),
				`${join(questDir, "ok.txt")} is not written`,
			).toBe(false);
		},
		15_000,
	);

	it.each([
		["its own", join(WRITING, "quest.lock")],
		["an older session's", ".quest.lock"],
	])(
		"steals %s ownerless lock once it is older than any write takes",
		(_, lockName) => {
			const questDir = join(dir, "QEST-20260603-DDD444");
			mkdirSync(join(questDir, WRITING), { recursive: true });
			const lock = join(questDir, lockName);
			writeFileSync(lock, "");
			const old = new Date(Date.now() - 60_000);
			utimesSync(lock, old, old);

			withQuestLock(questDir, () => {
				atomicWriteFile(join(questDir, "ok.txt"), "y");
			});

			expect(
				existsSync(join(questDir, "ok.txt")),
				`${join(questDir, "ok.txt")} exists`,
			).toBe(true);
			expect(readdirSync(questDir).sort()).toEqual([WRITING, "ok.txt"]);
			expect(readdirSync(join(questDir, WRITING))).toEqual([]);
		},
	);

	it("steals an obviously stale lock from a dead owner", () => {
		const questDir = join(dir, "QEST-20260603-BBB222");
		mkdirSync(questDir, { recursive: true });
		// Plant a lock file owned by an impossible pid with a
		// startedAt well past STALE_LOCK_MS so the steal path
		// fires.
		writeFileSync(
			join(questDir, ".quest.lock"),
			JSON.stringify({ pid: 1, startedAt: Date.now() - 60_000 }),
		);
		expect(() =>
			withQuestLock(questDir, () => {
				atomicWriteFile(join(questDir, "ok.txt"), "y");
			}),
		).not.toThrow();
		expect(
			existsSync(join(questDir, "ok.txt")),
			`${join(questDir, "ok.txt")} exists`,
		).toBe(true);
	});

	// The fence runs its commands in a pid namespace of their own, so a
	// fenced writer's pid means another process, or none, out here, and
	// the host's means another inside.
	const ownNamespace = existsSync("/proc/self/ns/pid");
	/** A pid no process has: past Linux's highest, 2^22. */
	const NO_SUCH_PID = 999_999_999;

	it.runIf(ownNamespace)("writes its pid namespace in its lock", () => {
		const questDir = join(dir, "QEST-20261117-NS0001");
		mkdirSync(questDir, { recursive: true });
		const record = withQuestLock(questDir, () =>
			JSON.parse(readFileSync(join(questDir, WRITING, "quest.lock"), "utf8")),
		);
		expect(record).toMatchObject({
			pid: process.pid,
			pidns: readlinkSync("/proc/self/ns/pid"),
		});
	});

	it.runIf(ownNamespace)(
		"waits on a fresh lock from another pid namespace, whose pid means nothing here",
		() => {
			const questDir = join(dir, "QEST-20261117-NS0002");
			mkdirSync(join(questDir, WRITING), { recursive: true });
			writeFileSync(
				join(questDir, WRITING, "quest.lock"),
				JSON.stringify({
					pid: NO_SUCH_PID,
					startedAt: Date.now(),
					pidns: "pid:[1]",
				}),
			);
			expect(() =>
				withQuestLock(questDir, () => {
					atomicWriteFile(join(questDir, "ok.txt"), "y");
				}),
			).toThrow(/Timed out/);
			expect(existsSync(join(questDir, "ok.txt")), "ok.txt not written").toBe(
				false,
			);
		},
		15_000,
	);

	it("takes over a lock from another pid namespace once it is older than any write takes", () => {
		const questDir = join(dir, "QEST-20261117-NS0003");
		mkdirSync(join(questDir, WRITING), { recursive: true });
		writeFileSync(
			join(questDir, WRITING, "quest.lock"),
			JSON.stringify({
				pid: process.pid,
				startedAt: Date.now() - 60_000,
				pidns: "pid:[1]",
			}),
		);
		withQuestLock(questDir, () => {
			atomicWriteFile(join(questDir, "ok.txt"), "y");
		});
		expect(readFileSync(join(questDir, "ok.txt"), "utf8")).toBe("y");
	});

	it("takes over a fresh lock from its own pid namespace whose owner is gone", () => {
		const questDir = join(dir, "QEST-20261117-NS0004");
		mkdirSync(join(questDir, WRITING), { recursive: true });
		const pidns = ownNamespace ? readlinkSync("/proc/self/ns/pid") : undefined;
		writeFileSync(
			join(questDir, WRITING, "quest.lock"),
			JSON.stringify({ pid: NO_SUCH_PID, startedAt: Date.now(), pidns }),
		);
		withQuestLock(questDir, () => {
			atomicWriteFile(join(questDir, "ok.txt"), "y");
		});
		expect(readFileSync(join(questDir, "ok.txt"), "utf8")).toBe("y");
	});
});

/**
 * The login's runtime folder is tmpfs, so a lock made and removed there
 * never waits on the quest disk: on 16 and 17 November the hosts' loops
 * held about 77 s in the lock's create and unlink in `.writing`, on
 * btrfs's tree lock. The machine's own runtime folder holds the session
 * bus; the fence's private one never does.
 */
describe("withQuestLock on the login's runtime folder", () => {
	let run: string;
	let bus: Server;

	beforeEach(async () => {
		run = join(dir, "run");
		mkdirSync(run);
		bus = createServer();
		await new Promise<void>((resolve) => bus.listen(join(run, "bus"), resolve));
		useRunFolderForTests(run);
	});

	afterEach(async () => {
		await new Promise<void>((resolve) => bus.close(() => resolve()));
	});

	/** What the lock folder holds, but for the journal of quest writes. */
	const locks = (): string[] => {
		const folder = join(run, "agentic-harness.pi", "quest-locks");
		const journal = basename(journalIn(folder));
		const names = existsSync(folder) ? readdirSync(folder) : [];
		return names.filter((name) => name !== journal);
	};

	const quest = (id: string): string => {
		const questDir = join(dir, id);
		mkdirSync(questDir, { recursive: true });
		return questDir;
	};

	it("holds its lock there, never in the quest's .writing", () => {
		const questDir = quest("QEST-20261117-AAA111");
		const during = withQuestLock(questDir, () => ({
			locks: locks(),
			writing: existsSync(join(questDir, WRITING, "quest.lock")),
		}));
		expect(during.locks).toHaveLength(1);
		expect(during.writing, "no lock in the quest's .writing").toBe(false);
		expect(locks()).toEqual([]);
	});

	it("never takes its folder from XDG_RUNTIME_DIR", () => {
		// A pi from cron, ssh or a bare systemd unit has no XDG_RUNTIME_DIR,
		// and two writers that pick different locks both go ahead. With the
		// lookup the machine's own, a runtime folder named only by the
		// variable is never used.
		const questDir = quest("QEST-20261117-BBB222");
		const before = process.env.XDG_RUNTIME_DIR;
		useRunFolderForTests(undefined);
		try {
			process.env.XDG_RUNTIME_DIR = run;
			const during = withQuestLock(questDir, locks);
			expect(during).toEqual([]);
		} finally {
			if (before === undefined) delete process.env.XDG_RUNTIME_DIR;
			else process.env.XDG_RUNTIME_DIR = before;
		}
	});

	it("gives a quest reached by two paths one lock", () => {
		const questDir = quest("QEST-20261117-III999");
		const link = join(dir, "linked");
		symlinkSync(questDir, link);
		const direct = withQuestLock(questDir, locks);
		const linked = withQuestLock(link, locks);
		expect(direct).toHaveLength(1);
		expect(linked).toEqual(direct);
	});

	it("gives each quest a lock of its own", () => {
		const first = quest("QEST-20261117-CCC333");
		const second = quest("QEST-20261117-DDD444");
		const during = withQuestLock(first, () => withQuestLock(second, locks));
		expect(during).toHaveLength(2);
	});

	it("falls back to .writing where there is neither a session bus nor a lock folder, as on the Mac", async () => {
		await new Promise<void>((resolve) => bus.close(() => resolve()));
		bus = createServer();
		const questDir = quest("QEST-20261117-EEE555");
		const during = withQuestLock(questDir, () => ({
			locks: locks(),
			writing: readdirSync(join(questDir, WRITING)),
		}));
		expect(during).toEqual({ locks: [], writing: ["quest.lock"] });
	});

	it("locks where the fence lets the lock folder through, though it hides the bus", async () => {
		// Inside the fence the runtime folder is a private tmpfs with no
		// bus, but the lock folder is bound back in, so a fenced writer and
		// one outside take the same lock.
		const questDir = quest("QEST-20261117-JJJ000");
		const outside = withQuestLock(questDir, locks);
		await new Promise<void>((resolve) => bus.close(() => resolve()));
		bus = createServer();
		const inside = withQuestLock(questDir, () => ({
			locks: locks(),
			writing: existsSync(join(questDir, WRITING, "quest.lock")),
		}));
		expect(outside).toHaveLength(1);
		expect(inside).toEqual({ locks: outside, writing: false });
	});

	it.each([
		["with the bus", false],
		["inside the fence", true],
	])(
		"writes nothing where the lock folder is a link, %s, rather than lock alone",
		async (_, fenced) => {
			if (fenced) {
				await new Promise<void>((resolve) => bus.close(() => resolve()));
				bus = createServer();
			}
			const elsewhere = join(dir, "elsewhere");
			mkdirSync(elsewhere);
			mkdirSync(join(run, "agentic-harness.pi"));
			symlinkSync(elsewhere, join(run, "agentic-harness.pi", "quest-locks"));
			const questDir = quest("QEST-20261117-KKK111");
			expect(() =>
				withQuestLock(questDir, () => {
					atomicWriteFile(join(questDir, "ok.txt"), "y");
				}),
			).toThrow(/quest-locks/);
			expect(readdirSync(elsewhere)).toEqual([]);
			expect(existsSync(join(questDir, "ok.txt")), "ok.txt not written").toBe(
				false,
			);
		},
	);

	it("puts back a lock folder's mode that another process widened, rather than stop every writer", () => {
		const questDir = quest("QEST-20261117-NNN444");
		const [first] = withQuestLock(questDir, locks);
		const folder = join(run, "agentic-harness.pi", "quest-locks");
		chmodSync(folder, 0o755);
		const during = withQuestLock(questDir, locks);
		expect(during).toEqual([first]);
		expect(statSync(folder).mode & 0o777).toBe(0o700);
	});

	it("writes nothing where the bus is there but no lock folder can be made", () => {
		writeFileSync(join(run, "agentic-harness.pi"), "");
		const questDir = quest("QEST-20261117-OOO555");
		expect(() =>
			withQuestLock(questDir, () => {
				atomicWriteFile(join(questDir, "ok.txt"), "y");
			}),
		).toThrow(/remove what stands there/);
		expect(
			existsSync(join(questDir, WRITING, "quest.lock")),
			"no lock in .writing",
		).toBe(false);
	});

	it.each([
		["a pipe", (path: string) => execFileSync("mkfifo", [path])],
		["a folder", (path: string) => mkdirSync(path)],
		[
			"a link to nothing",
			(path: string) => symlinkSync(join(dir, "nothing"), path),
		],
		[
			"a lock dated ahead",
			(path: string) =>
				writeFileSync(
					path,
					JSON.stringify({
						pid: 1,
						startedAt: Date.now() + 3_600_000,
						pidns: "pid:[1]",
					}),
				),
		],
	])(
		"takes over %s in the lock's place at once, rather than hang or wedge",
		(_, plant) => {
			const questDir = quest("QEST-20261117-PPP666");
			const [name] = withQuestLock(questDir, locks);
			if (!name) throw new Error("no lock was taken in the runtime folder");
			plant(join(run, "agentic-harness.pi", "quest-locks", name));
			const started = Date.now();
			withQuestLock(questDir, () => {
				atomicWriteFile(join(questDir, "ok.txt"), "y");
			});
			expect(readFileSync(join(questDir, "ok.txt"), "utf8")).toBe("y");
			expect(Date.now() - started).toBeLessThan(2000);
			expect(locks()).toEqual([]);
		},
	);

	it(
		"never walks a folder in the lock's place, so a link swapped into it reaches nothing outside",
		async () => {
			// A fenced command can write the lock folder: it makes a folder by a
			// lock's name and, while a writer outside clears it, swaps a subfolder
			// for a link to the writer's own files.
			const outside = join(dir, "outside");
			mkdirSync(join(outside, "kept"), { recursive: true });
			const marker = join(outside, "marker");
			writeFileSync(marker, "keep");
			const questDir = quest("QEST-20261117-SSS777");
			const [name] = withQuestLock(questDir, locks);
			if (!name) throw new Error("no lock was taken in the runtime folder");
			const folder = join(run, "agentic-harness.pi", "quest-locks");
			const lock = join(folder, name);
			const stop = new Int32Array(
				new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT),
			);
			const swapper = new Worker(SWAP_SUBFOLDERS, {
				eval: true,
				workerData: { folder, outside, stop },
			});
			await once(swapper, "online");
			try {
				for (let round = 0; round < SWAPPED_ROUNDS; round++) {
					// Made whole beside the folder, so the swapper meets it only in place.
					const made = join(dir, `made-${round}`);
					mkdirSync(join(made, "sub", "a", "b"), { recursive: true });
					writeFileSync(join(made, "sub", "a", "f"), "");
					symlinkSync(marker, join(made, "link"));
					renameSync(made, lock);
					// What the walk reached outside is asked first, then whether it wrote.
					let failed: unknown;
					try {
						withQuestLock(questDir, () => {
							atomicWriteFile(join(questDir, "ok.txt"), `${round}`);
						});
					} catch (error) {
						failed = error;
					}
					expect(existsSync(marker), `the marker outside, round ${round}`).toBe(
						true,
					);
					expect(
						existsSync(join(outside, "kept")),
						`its folder, round ${round}`,
					).toBe(true);
					expect(failed, `the write, round ${round}`).toBeUndefined();
				}
			} finally {
				Atomics.store(stop, 0, 1);
				await once(swapper, "exit");
			}
			expect(readFileSync(join(questDir, "ok.txt"), "utf8")).toBe(
				`${SWAPPED_ROUNDS - 1}`,
			);
		},
		SWAPPED_BUDGET_MS,
	);

	it("takes no bus that isn't a socket", async () => {
		await new Promise<void>((resolve) => bus.close(() => resolve()));
		bus = createServer();
		writeFileSync(join(run, "bus"), "");
		const questDir = quest("QEST-20261117-LLL222");
		const during = withQuestLock(questDir, () => ({
			locks: locks(),
			writing: readdirSync(join(questDir, WRITING)),
		}));
		expect(during).toEqual({ locks: [], writing: ["quest.lock"] });
	});

	it("takes over a stale lock in .writing", () => {
		const questDir = quest("QEST-20261117-MMM333");
		mkdirSync(join(questDir, WRITING));
		const stale = join(questDir, WRITING, "quest.lock");
		writeFileSync(stale, "");
		const old = new Date(Date.now() - 60_000);
		utimesSync(stale, old, old);
		withQuestLock(questDir, () => {
			atomicWriteFile(join(questDir, "ok.txt"), "y");
		});
		expect(readFileSync(join(questDir, "ok.txt"), "utf8")).toBe("y");
		expect(readdirSync(join(questDir, WRITING))).toEqual([]);
	});

	it("waits on a fresh lock in .writing, as older code holds", () => {
		const questDir = quest("QEST-20261117-FFF666");
		mkdirSync(join(questDir, WRITING));
		writeFileSync(join(questDir, WRITING, "quest.lock"), "");
		expect(() =>
			withQuestLock(questDir, () => {
				atomicWriteFile(join(questDir, "ok.txt"), "y");
			}),
		).toThrow(/Timed out/);
		expect(locks()).toEqual([]);
		expect(existsSync(join(questDir, "ok.txt")), "ok.txt not written").toBe(
			false,
		);
	}, 15_000);

	it("waits on a fresh lock another writer holds there", () => {
		const questDir = quest("QEST-20261117-GGG777");
		const [name] = withQuestLock(questDir, locks);
		if (!name) throw new Error("no lock was taken in the runtime folder");
		writeFileSync(join(run, "agentic-harness.pi", "quest-locks", name), "");
		// The lock's own name says nothing of which quest is stuck.
		expect(() =>
			withQuestLock(questDir, () => {
				atomicWriteFile(join(questDir, "ok.txt"), "y");
			}),
		).toThrow(`Timed out acquiring the lock of quest ${questDir}`);
		expect(existsSync(join(questDir, "ok.txt")), "ok.txt not written").toBe(
			false,
		);
	}, 15_000);

	it("takes over an ownerless lock there once it is older than any write takes", () => {
		const questDir = quest("QEST-20261117-HHH888");
		const [name] = withQuestLock(questDir, locks);
		if (!name) throw new Error("no lock was taken in the runtime folder");
		const lock = join(run, "agentic-harness.pi", "quest-locks", name);
		writeFileSync(lock, "");
		const old = new Date(Date.now() - 60_000);
		utimesSync(lock, old, old);
		withQuestLock(questDir, () => {
			atomicWriteFile(join(questDir, "ok.txt"), "y");
		});
		expect(readFileSync(join(questDir, "ok.txt"), "utf8")).toBe("y");
		expect(locks()).toEqual([]);
	});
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

	// Before the lock was made there, a folder was only looked at, so a
	// record this account may read and not write still ran its caller,
	// whose own write then said why it failed, or landed elsewhere.
	it("still runs its caller in a folder it can make nothing in, as it did before", () => {
		const questDir = shared("QEST-20261211-GGG777");
		chmodSync(questDir, 0o555);
		try {
			const ran = withQuestLock(questDir, () => "ran");

			expect(ran).toBe("ran");
		} finally {
			chmodSync(questDir, 0o755);
		}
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
