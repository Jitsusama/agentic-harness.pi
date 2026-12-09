/**
 * The work broker's records, read for the trees each session holds.
 *
 * Long because every rule of the one kept listing is tested here against
 * one mocked disk: when a reading starts, what it swaps in, how a
 * failure, a hung reading and a folder out of reach are answered, and
 * what a caller that asks once is handed. Split, each file would stand
 * up the same disk and the same module copies.
 */
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The disk as a reading off the thread sees it, which a test can stop
 * just after the records are read, while their trees are looked for,
 * and make fail.
 */
const disk = vi.hoisted(() => {
	let held: Promise<void> | undefined;
	let under: string | undefined;
	let release = (): void => {};
	let reach = (): void => {};
	let reached: Promise<void> = Promise.resolve();
	let heldList: string | undefined;
	let listGate: Promise<void> = Promise.resolve();
	let listRelease = (): void => {};
	let listReach = (): void => {};
	let listReached: Promise<void> = Promise.resolve();
	let listOnce = false;
	let heldStamp: string | undefined;
	let stampGate: Promise<void> = Promise.resolve();
	let stampRelease = (): void => {};
	let stampReach = (): void => {};
	let stampReached: Promise<void> = Promise.resolve();
	return {
		/**
		 * Each folder of records listed off the thread, once a listing: an
		 * earlier test's reading may still be running, so count one folder's.
		 */
		listed: [] as string[],
		/** How many times `dir` was listed off the thread. */
		listingsOf(dir: string): number {
			return this.listed.filter((one) => one === dir).length;
		},
		/** Each folder of records listed on the thread, once a listing. */
		listedOnThread: [] as string[],
		/** What a listing, on the thread or off it, does to the disk just before it lists. */
		onList: undefined as ((dir: string) => void) | undefined,
		/** What a look at a path's stamp off the thread does just before it looks. */
		onStat: undefined as ((path: string) => void) | undefined,
		/** The record names a listing leaves out, as btrfs did beside a rename. */
		hidden: new Set<string>(),
		/** Every file read on the thread, in order. */
		readsOnThread: [] as string[],
		/** Whether the next listings off the thread fail. */
		failing: false,
		/** A record a reading off the thread can't read, while one is named. */
		unreadable: undefined as string | undefined,
		/** A record a reading on the thread can't read, while one is named. */
		unreadableOnThread: undefined as string | undefined,
		/** Every record read off the thread, in order. */
		reads: [] as string[],
		/** Every tree looked for on disk off the thread, in order. */
		looked: [] as string[],
		/** Every path looked for on disk on the thread, in order. */
		lookedOnThread: [] as string[],
		/**
		 * Stop the readings whose trees lie under `root` where they look for
		 * them: only those, since an earlier test's reading may still run.
		 */
		stop(root: string): void {
			under = root;
			held = new Promise((done) => {
				release = done;
			});
			reached = new Promise((done) => {
				reach = done;
			});
		},
		/** Settles once a stopped reading has read its records. */
		stopped: (): Promise<void> => reached,
		/**
		 * Stop the listings of `dir` off the thread before they list, so a
		 * test can make one fail after its caller stopped waiting; `once`,
		 * only the next, so a test can leave one hung as others go on.
		 */
		holdListing(dir: string, once = false): void {
			heldList = dir;
			listOnce = once;
			listGate = new Promise((done) => {
				listRelease = done;
			});
			listReached = new Promise((done) => {
				listReach = done;
			});
		},
		/** Settles once a held listing has begun. */
		listingHeld: (): Promise<void> => listReached,
		/** Let held listings go on. */
		letListingGo(): void {
			heldList = undefined;
			listRelease();
		},
		/**
		 * Stop the next looks at `dir`'s stamp off the thread before they
		 * look, so a test can ask while a reading checks it last.
		 */
		holdStamp(dir: string): void {
			heldStamp = dir;
			stampGate = new Promise((done) => {
				stampRelease = done;
			});
			stampReached = new Promise((done) => {
				stampReach = done;
			});
		},
		/** Settles once a held look at a stamp has begun. */
		stampHeld: (): Promise<void> => stampReached,
		/** Let held looks at a stamp go on. */
		letStampGo(): void {
			heldStamp = undefined;
			stampRelease();
		},
		async passStamp(dir: string): Promise<void> {
			if (heldStamp === undefined || dir !== heldStamp) return;
			stampReach();
			await stampGate;
		},
		async passListing(dir: string): Promise<void> {
			if (heldList === undefined || dir !== heldList) return;
			if (listOnce) heldList = undefined;
			listReach();
			await listGate;
		},
		/** Let a stopped reading go on. */
		go(): void {
			held = undefined;
			under = undefined;
			release();
		},
		async pass(path: string): Promise<void> {
			if (held === undefined || under === undefined) return;
			if (!path.startsWith(under)) return;
			reach();
			await held;
		},
	};
});

vi.mock("node:fs/promises", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs/promises")>();
	const readdir = (async (...args: Parameters<typeof real.readdir>) => {
		disk.listed.push(String(args[0]));
		disk.onList?.(String(args[0]));
		await disk.passListing(String(args[0]));
		if (disk.failing) throw new Error("EMFILE: too many open files");
		const names = await real.readdir(...args);
		return names.filter(
			(name) => typeof name !== "string" || !disk.hidden.has(name),
		);
	}) as typeof real.readdir;
	const access = async (...args: Parameters<typeof real.access>) => {
		disk.looked.push(String(args[0]));
		await disk.pass(String(args[0]));
		return real.access(...args);
	};
	const readFile = (async (...args: Parameters<typeof real.readFile>) => {
		disk.reads.push(String(args[0]));
		if (disk.unreadable !== undefined && args[0] === disk.unreadable) {
			throw Object.assign(new Error("EMFILE: too many open files"), {
				code: "EMFILE",
			});
		}
		return real.readFile(...args);
	}) as typeof real.readFile;
	const stat = (async (...args: Parameters<typeof real.stat>) => {
		disk.onStat?.(String(args[0]));
		await disk.passStamp(String(args[0]));
		return real.stat(...args);
	}) as typeof real.stat;
	const mocked = { ...real, readdir, access, readFile, stat };
	return { ...mocked, default: mocked };
});

vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	const readdirSync = ((...args: Parameters<typeof real.readdirSync>) => {
		disk.listedOnThread.push(String(args[0]));
		disk.onList?.(String(args[0]));
		return real
			.readdirSync(...args)
			.filter((name) => typeof name !== "string" || !disk.hidden.has(name));
	}) as typeof real.readdirSync;
	const readFileSync = ((...args: Parameters<typeof real.readFileSync>) => {
		disk.readsOnThread.push(String(args[0]));
		if (
			disk.unreadableOnThread !== undefined &&
			args[0] === disk.unreadableOnThread
		) {
			throw Object.assign(new Error("EMFILE: too many open files"), {
				code: "EMFILE",
			});
		}
		return real.readFileSync(...args);
	}) as typeof real.readFileSync;
	const existsSync = ((...args: Parameters<typeof real.existsSync>) => {
		disk.lookedOnThread.push(String(args[0]));
		return real.existsSync(...args);
	}) as typeof real.existsSync;
	const mocked = { ...real, existsSync, readdirSync, readFileSync };
	return { ...mocked, default: mocked };
});

// Imported afresh: a setup file has already loaded both through the mesh's
// presence, before the disk above stood in, so the copies it holds read
// the real one.
vi.resetModules();
const { createTreeMemory, recallOff } = await import(
	"../../../lib/core/work/memory.ts"
);
const {
	isAgentCut,
	keptSnapshots,
	keptTrees,
	keptTreesHeldBy,
	recordedTrees,
	snapshotsAmong,
	treesHeldBy,
	treesHeldByNow,
	whenRefreshed,
} = await import("../../../lib/internal/work-records.ts");

/** A full commit id, as a snapshot's key ends with one. */
const COMMIT = "0123456789abcdef0123456789abcdef01234567";

/** Settles once what the disk was asked has had time to answer. */
const answered = (): Promise<void> =>
	// A real pause is the point: it shows no second reading started, and
	// nothing signals a reading that never began.
	new Promise((done) => setTimeout(done, 50));

/** Whether this runs as root, whom a folder's mode doesn't keep out. */
const asRoot = process.getuid?.() === 0;

/** What is said on stderr, a host's journal, from here on. */
function stderrSaid(): { naming(dir: string): string[] } {
	const said = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
	return {
		naming: (dir) =>
			said.mock.calls
				.map(([text]) => String(text))
				.filter((text) => text.includes(dir)),
	};
}

/** A record of a tree at `path`, held by `sessions`, its folder made. */
function recorded(dir: string, path: string, sessions?: string[]): void {
	mkdirSync(path, { recursive: true });
	createTreeMemory(dir).remember({
		identity: { key: path.replaceAll("/", "-"), shareable: false },
		path,
		providerId: "git",
		...(sessions ? { sessions } : {}),
	});
}

/** The one record file in `dir` whose tree is at `path`. */
function recordOf(dir: string, path: string): string {
	const name = readdirSync(dir).find(
		(one) =>
			one.endsWith(".json") &&
			JSON.parse(readFileSync(join(dir, one), "utf8")).path === path,
	);
	if (!name) throw new Error(`no record of ${path}`);
	return join(dir, name);
}

/**
 * `record` rewritten in place to name `sessions`, which leaves its
 * folder's stamp as it was: a read made after it shows whether the
 * records were read again or kept.
 */
function rewriteInPlace(record: string, sessions: string[]): void {
	const held = JSON.parse(readFileSync(record, "utf8"));
	writeFileSync(record, JSON.stringify({ ...held, sessions }));
}

/**
 * `record` replaced by a rename to name `sessions`, with its folder's
 * times set to `tick` again: a write within the same tick of a coarse
 * clock, on a filesystem whose folder size a replaced entry doesn't
 * move, leaves the stamp just so.
 */
function replaceInTheSameTick(
	record: string,
	sessions: string[],
	tick: Date,
): void {
	const held = JSON.parse(readFileSync(record, "utf8"));
	const staged = `${record}.staged`;
	writeFileSync(staged, JSON.stringify({ ...held, sessions }));
	renameSync(staged, record);
	utimesSync(join(record, ".."), tick, tick);
}

// The folder time the last record written elsewhere set in each folder,
// so each lands in a tick of its own: per folder, since a test that
// fakes the time sets it minutes ahead.
const lastElsewhere = new Map<string, number>();

/**
 * A record of a tree at `path` held by `sessions`, written as another
 * process writes one: beside the folder and renamed in, so this
 * process's own writes don't know of it. Written in a tick of its own,
 * as a write a coarse clock's tick later, and answering that tick: a
 * folder's time comes from a clock that may not move between two
 * writes a test makes, and a write sharing a reading's tick is tested
 * on its own, with `replaceInTheSameTick`.
 */
function recordedElsewhere(
	dir: string,
	path: string,
	sessions: string[],
): Date {
	mkdirSync(path, { recursive: true });
	const key = path.replaceAll("/", "-");
	const staged = join(dir, `${key}.json.elsewhere.tmp`);
	writeFileSync(
		staged,
		JSON.stringify({
			identity: { key, shareable: false },
			path,
			providerId: "git",
			sessions,
		}),
	);
	renameSync(staged, join(dir, `${key}.json`));
	const at = Math.max(Date.now(), (lastElsewhere.get(dir) ?? 0) + 1);
	lastElsewhere.set(dir, at);
	const tick = new Date(at);
	utimesSync(dir, tick, tick);
	return tick;
}

/**
 * A folder whose record of tree x is half written when the first listing
 * reads it, and written whole by the second listing, which moves the
 * folder once more; the third listing holds still.
 */
function halfWritten(): {
	dir: string;
	x: string;
	half: { listings: number };
} {
	const root = mkdtempSync(join(tmpdir(), "records-"));
	const dir = join(root, "cut");
	const x = join(root, "trees", "x");
	recorded(dir, join(root, "trees", "one"), ["s-1"]);
	writeFileSync(join(dir, `${x.replaceAll("/", "-")}.json`), "{");
	const half = { listings: 0 };
	disk.onList = (listed) => {
		if (listed !== dir) return;
		half.listings += 1;
		if (half.listings === 1)
			recordedElsewhere(dir, join(root, "trees", "more"), ["s-2"]);
		if (half.listings === 2) recordedElsewhere(dir, x, ["s-3"]);
	};
	return { dir, x, half };
}

/**
 * A folder whose record of tree a is removed by the second listing, its
 * tree left standing, while the folder moves once more; the third
 * listing holds still.
 */
function removedMidway(): { dir: string; a: string; one: string } {
	const root = mkdtempSync(join(tmpdir(), "records-"));
	const dir = join(root, "cut");
	const one = join(root, "trees", "one");
	const a = join(root, "trees", "a");
	recorded(dir, one, ["s-1"]);
	recorded(dir, a, ["s-2"]);
	const record = recordOf(dir, a);
	let listings = 0;
	disk.onList = (listed) => {
		if (listed !== dir) return;
		listings += 1;
		if (listings === 1)
			recordedElsewhere(dir, join(root, "trees", "more"), ["s-3"]);
		if (listings === 2) {
			rmSync(record);
			const tick = new Date(Date.now() + 1000);
			utimesSync(dir, tick, tick);
		}
	};
	return { dir, a, one };
}

/**
 * A folder of records holding tree one for session s-1, settled and
 * listed once, with where trees two and three would be beside it.
 */
function holdingOne() {
	const root = mkdtempSync(join(tmpdir(), "records-"));
	const dir = join(root, "cut");
	const tree = (name: string) => join(root, "trees", name);
	const one = tree("one");
	recorded(dir, one, ["s-1"]);
	settled(dir);
	expect(treesHeldBy("s-1", dir)).toEqual([one]);
	return { root, dir, one, two: tree("two"), three: tree("three") };
}

/** How many times `settled` has set a folder's time, this run. */
let settles = 0;

/**
 * `dir` as last written a while ago, so a listing of it is settled, at a
 * second no earlier settle took. The records' folder stamp is its inode,
 * time and size, and an ext4 folder's size stays put as entries come and
 * go, so two settles a test makes around a write must part by their
 * time alone: on a lent builder's ext4 two set a moment apart left the
 * stamp alike, and the asks under test answered from the listing kept
 * before the write, 4 runs of 4, where tmpfs passed 2 of 2 (3 December).
 */
function settled(dir: string): void {
	settles += 1;
	const while_ago = new Date(
		(Math.floor(Date.now() / 1_000) - 600 + settles) * 1_000,
	);
	utimesSync(dir, while_ago, while_ago);
}

describe("the work broker's records", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		disk.go();
		disk.letListingGo();
		disk.letStampGo();
		disk.failing = false;
		disk.unreadable = undefined;
		disk.unreadableOnThread = undefined;
		disk.onList = undefined;
		disk.onStat = undefined;
		disk.letStampGo();
		disk.hidden.clear();
	});

	it("say which trees a session holds, and who holds each", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		recorded(dir, join(root, "trees", "one"), ["s-1", "s-2"]);
		recorded(dir, join(root, "trees", "two"), ["s-2"]);
		recorded(dir, join(root, "trees", "old"));

		expect(treesHeldBy("s-1", dir)).toEqual([join(root, "trees", "one")]);
		expect(treesHeldBy("s-2", dir).sort()).toEqual([
			join(root, "trees", "one"),
			join(root, "trees", "two"),
		]);
		expect(
			recordedTrees(dir).find((tree) => tree.path.endsWith("old")),
			"a record naming no session holds it for nobody",
		).toEqual({ path: join(root, "trees", "old"), sessions: [] });
	});

	// A snapshot is read as a sweep reads one: shareable, under a key that
	// starts as a snapshot's and ends in the commit it was pinned at.
	it("say which record is a snapshot's, pinned at a commit, and of no other that it is one", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const at = (name: string) => {
			mkdirSync(join(root, "trees", name), { recursive: true });
			return join(root, "trees", name);
		};
		const filed = (key: string, shareable: boolean, path: string) =>
			createTreeMemory(dir).remember({
				identity: { key, shareable },
				path,
				providerId: "git",
				sessions: ["s-1"],
			});
		filed(`snapshot-a-repo-${COMMIT}`, true, at("a-pinned"));
		filed("snapshot-a-repo-0123abc", true, at("b-short"));
		filed(`snapshot-c-repo-${COMMIT}`, false, at("c-unshared"));
		filed(`worktree-a-repo-${COMMIT}`, true, at("d-worktree"));

		expect(
			[...recordedTrees(dir)].sort((a, b) => a.path.localeCompare(b.path)),
		).toEqual([
			{ path: at("a-pinned"), sessions: ["s-1"], snapshot: true },
			{ path: at("b-short"), sessions: ["s-1"] },
			{ path: at("c-unshared"), sessions: ["s-1"] },
			{ path: at("d-worktree"), sessions: ["s-1"] },
		]);
	});

	// A record is a file anybody may edit, and one folder may be filed
	// under two keys, so one record's word makes no folder a snapshot.
	it("name a folder a snapshot only where every record of it says so", () => {
		const one = { path: "/trees/one", sessions: [], snapshot: true as const };
		const two = { path: "/trees/two", sessions: [], snapshot: true as const };

		expect(
			snapshotsAmong([
				one,
				two,
				{ path: "/trees/two", sessions: ["s-1"] },
				{ path: "/trees/three", sessions: ["s-1"] },
				one,
			]),
		).toEqual(["/trees/one"]);
		expect(
			snapshotsAmong([{ path: "/trees/two", sessions: [] }, two]),
			"whichever record is read first",
		).toEqual([]);
	});

	// A carry asks which of its trees are snapshots as it leaves, and
	// never waits on a first reading for it (26 November).
	it("name the snapshots of the kept listing, and none before the process has one", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const pinned = join(root, "trees", "pinned");
		mkdirSync(pinned, { recursive: true });
		createTreeMemory(dir).remember({
			identity: { key: `snapshot-a-repo-${COMMIT}`, shareable: true },
			path: pinned,
			providerId: "git",
			sessions: ["s-1"],
		});
		recorded(dir, join(root, "trees", "worked"), ["s-1"]);

		expect(keptSnapshots(dir), "before any listing is kept").toEqual([]);
		recordedTrees(dir);

		expect(keptSnapshots(dir), "once one is").toEqual([pinned]);
		const later = join(root, "trees", "later");
		mkdirSync(later, { recursive: true });
		createTreeMemory(dir).remember({
			identity: { key: `snapshot-b-repo-${COMMIT}`, shareable: true },
			path: later,
			providerId: "git",
			sessions: ["s-1"],
		});
		expect(
			keptSnapshots(dir).sort(),
			"one this process pinned since, at once",
		).toEqual([later, pinned].sort());
		createTreeMemory(dir).remember({
			identity: { key: "worktree-b-repo-main", shareable: false },
			path: later,
			providerId: "git",
			sessions: ["s-2"],
		});
		expect(
			keptSnapshots(dir),
			"and not one a second record files as a worktree",
		).toEqual([pinned]);
		expect(
			keptSnapshots(join(root, "no-such-folder")),
			"a folder that isn't there",
		).toEqual([]);
	});

	// A write laid over the listing stands in for every listed record of
	// its folder, so the listed worktree's word is weighed beside it.
	it("name no folder a snapshot that the kept listing files as a worktree, though a snapshot's record is written since", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const both = join(root, "trees", "both");
		recorded(dir, both, ["s-2"]);
		recordedTrees(dir);

		createTreeMemory(dir).remember({
			identity: { key: `snapshot-a-repo-${COMMIT}`, shareable: true },
			path: both,
			providerId: "git",
			sessions: ["s-1"],
		});

		expect(keptSnapshots(dir)).toEqual([]);
	});

	// Its writes since are kept one a folder, the latest: an earlier one
	// under another key is a second record of the folder, weighed too.
	it("name no folder a snapshot that this process filed as a worktree and then as a snapshot, both since the listing", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const both = join(root, "trees", "both");
		const again = join(root, "trees", "again");
		mkdirSync(both, { recursive: true });
		mkdirSync(again, { recursive: true });
		mkdirSync(dir, { recursive: true });
		recordedTrees(dir);
		const records = createTreeMemory(dir);

		records.remember({
			identity: { key: "worktree-a-repo-main", shareable: false },
			path: both,
			providerId: "git",
			sessions: ["s-2"],
		});
		// A snapshot's record is written again at each ask of it, so the
		// worktree's is two writes back by the second.
		for (const [repo, path, sessions] of [
			["a", both, ["s-1"]],
			["a", both, ["s-1", "s-3"]],
			["b", again, ["s-1"]],
			["b", again, ["s-1", "s-2"]],
		] as const) {
			records.remember({
				identity: { key: `snapshot-${repo}-repo-${COMMIT}`, shareable: true },
				path,
				providerId: "git",
				sessions: [...sessions],
			});
		}

		expect(
			keptSnapshots(dir),
			"but one whose own record it wrote again",
		).toEqual([again]);
	});

	it("name every tree of the kept listing with this process's writes since, and none before it has one", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);

		expect(keptTrees(dir), "before any listing is kept").toEqual([]);
		recordedTrees(dir);
		recorded(dir, two, ["s-2"]);

		expect(
			[...keptTrees(dir)].sort((a, b) => a.path.localeCompare(b.path)),
			"the listed one and the one written since",
		).toEqual([
			{ path: one, sessions: ["s-1"] },
			{ path: two, sessions: ["s-2"] },
		]);
		expect(
			keptTrees(join(root, "no-such-folder")),
			"a folder that isn't there",
		).toEqual([]);
	});

	// 85PKB2's terms, 17 November: one listing per process, by the stamp.
	it("are read once for every session in a process until a record changes", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);

		rewriteInPlace(recordOf(dir, one), ["s-2"]);

		expect(
			treesHeldBy("s-2", dir),
			"a second session reads the listing the first one read",
		).toEqual([]);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		expect(isAgentCut(one, dir), "the trust prompt reads it too").toBe(true);
	});

	it("show a record this process writes at once, and read it from the folder once a reading lands", async () => {
		const { dir, one, two } = holdingOne();

		recorded(dir, two, ["s-1"]);

		expect(treesHeldBy("s-1", dir).sort()).toEqual([one, two]);
		rewriteInPlace(recordOf(dir, two), ["s-1", "s-9"]);
		await whenRefreshed(dir);
		expect(
			treesHeldBy("s-9", dir),
			"the answer then comes from the reading, not the write",
		).toEqual([two]);
	});

	it("show this process's own cut at once to a caller naming the folder by its real path", () => {
		const real = mkdtempSync(join(tmpdir(), "records-"));
		const linked = `${real}-linked`;
		symlinkSync(real, linked);
		const written = join(linked, "cut");
		const one = join(real, "trees", "one");
		const two = join(real, "trees", "two");
		recorded(written, one, ["s-1"]);
		settled(written);
		const read = realpathSync(written);
		expect(treesHeldBy("s-1", read)).toEqual([one]);
		expect(treesHeldBy("s-1", written)).toEqual([one]);

		recorded(written, two, ["s-1"]);

		expect(treesHeldBy("s-1", read).sort()).toEqual([one, two]);
		createTreeMemory(read).forget(one);
		expect(treesHeldBy("s-1", written)).toEqual([two]);
	});

	// The second council on #1962: a folder nobody can look at grants
	// nothing, as before the listing was kept, and says why.
	it.skipIf(asRoot)(
		"answer none while their folder can't be looked at, saying so once, and the kept listing once it can",
		() => {
			const root = mkdtempSync(join(tmpdir(), "records-"));
			const dir = join(root, "cut");
			const one = join(root, "trees", "one");
			recorded(dir, one, ["s-1"]);
			settled(dir);
			expect(treesHeldBy("s-1", dir)).toEqual([one]);
			const said = stderrSaid();

			chmodSync(root, 0o000);
			try {
				expect(() => statSync(dir), "the folder can't be looked at").toThrow();
				expect(
					treesHeldBy("s-1", dir),
					"a folder that can't be looked at grants nothing",
				).toEqual([]);
				expect(
					isAgentCut(one, dir),
					"nor does it vouch a folder an agent cut",
				).toBe(false);
				expect(said.naming(dir), "said once").toHaveLength(1);
			} finally {
				chmodSync(root, 0o700);
			}
			const listed = disk.listingsOf(dir);
			expect(treesHeldBy("s-1", dir)).toEqual([one]);
			expect(disk.listingsOf(dir), "the listing was kept, not read again").toBe(
				listed,
			);
		},
	);

	// Git calls such an index entry racily clean.
	it("are read again once a read made just after their folder was written is old enough", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		// A second ago: a clock a filesystem stamps by can be that coarse,
		// and a machine that busy, so the rule's window must reach past it.
		const now = Date.now();
		const tick = new Date(now - 1_000);
		utimesSync(dir, tick, tick);
		const stamp = statSync(dir).mtimeMs;
		expect(treesHeldBy("s-1", dir)).toEqual([one]);

		replaceInTheSameTick(recordOf(dir, one), ["s-2"], tick);
		expect(statSync(dir).mtimeMs, "the folder's time is as it was").toBe(stamp);
		expect(
			treesHeldBy("s-2", dir),
			"within the window every caller shares the one read",
		).toEqual([]);

		vi.setSystemTime(now + 2_001);
		treesHeldBy("s-2", dir);
		await whenRefreshed(dir);
		expect(
			treesHeldBy("s-2", dir),
			"a record replaced in the tick its listing was read in is read",
		).toEqual([one]);

		rewriteInPlace(recordOf(dir, one), ["s-3"]);
		expect(treesHeldBy("s-3", dir), "and kept from then on").toEqual([]);
	});

	it("are kept when their folder's time is ahead of the clock", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		const ahead = new Date(Date.now() + 60_000);
		utimesSync(dir, ahead, ahead);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);

		rewriteInPlace(recordOf(dir, one), ["s-2"]);

		expect(
			treesHeldBy("s-2", dir),
			"a listing is read again at every call until the clock catches up",
		).toEqual([]);
	});

	it("drop a tree gone from the disk within a minute, its record left", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		recorded(dir, two, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir).sort()).toEqual([one, two]);

		rmSync(one, { recursive: true });
		expect(
			treesHeldBy("s-1", dir).sort(),
			"the listing is kept, its trees not looked for, within the minute",
		).toEqual([one, two]);
		vi.setSystemTime(Date.now() + 61_000);
		expect(
			treesHeldBy("s-1", dir).sort(),
			"the trees are looked for off the thread, the listing answered meanwhile",
		).toEqual([one, two]);
		await whenRefreshed(dir);

		expect(treesHeldBy("s-1", dir)).toEqual([two]);
	});

	// 85PKB2's terms, 21 November: answer from the last listing while one
	// reading off the thread brings it up to date.
	it("answer from the last listing while another process's write is read off the thread", async () => {
		const { dir, one, two } = holdingOne();

		recordedElsewhere(dir, two, ["s-1"]);

		expect(
			treesHeldBy("s-1", dir),
			"another process's cut is seen one read late",
		).toEqual([one]);
		await whenRefreshed(dir);
		expect(treesHeldBy("s-1", dir).sort()).toEqual([one, two]);
	});

	it("show a tree this process cut or forgot at once, whatever a reading started before says", async () => {
		const { root, dir, one, two, three } = holdingOne();

		disk.stop(root);
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await disk.stopped();
		createTreeMemory(dir).forget(one);
		recorded(dir, three, ["s-1"]);
		expect(
			treesHeldBy("s-1", dir),
			"this process's own cut and forget show before any reading",
		).toEqual([three]);
		disk.go();
		await whenRefreshed(dir);

		expect(
			treesHeldBy("s-1", dir).sort(),
			"a reading that started before them doesn't undo them",
		).toEqual([three, two]);
		await whenRefreshed(dir);
		expect(treesHeldBy("s-1", dir).sort(), "nor does the next").toEqual([
			three,
			two,
		]);
	});

	it("keep the last listing when a reading off the thread fails, until the folder changes again", async () => {
		const { dir, one, two, three } = holdingOne();

		disk.failing = true;
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		const tried = disk.listingsOf(dir);
		expect(
			treesHeldBy("s-1", dir),
			"a failed reading is never swapped in, empty or otherwise",
		).toEqual([one]);
		await whenRefreshed(dir);
		expect(
			disk.listingsOf(dir),
			"the folder as it failed isn't read again at every call",
		).toBe(tried);

		disk.failing = false;
		recordedElsewhere(dir, three, ["s-1"]);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		expect(treesHeldBy("s-1", dir).sort()).toEqual([one, three, two]);
	});

	it("read the folder again a minute after a reading fails, though it stands as it failed", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { dir, one, two } = holdingOne();

		disk.failing = true;
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		disk.failing = false;
		const tried = disk.listingsOf(dir);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		expect(disk.listingsOf(dir), "not read again at once").toBe(tried);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);

		vi.setSystemTime(Date.now() + 61_000);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		expect(treesHeldBy("s-1", dir).sort()).toEqual([one, two]);
	});

	it("still drop a tree gone from the disk while their readings fail", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		const three = join(root, "trees", "three");
		recorded(dir, one, ["s-1"]);
		recorded(dir, two, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir).sort()).toEqual([one, two]);

		const said = stderrSaid();
		disk.failing = true;
		recordedElsewhere(dir, three, ["s-1"]);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		rmSync(two, { recursive: true });

		for (const _ of [1, 2]) {
			vi.setSystemTime(Date.now() + 61_000);
			treesHeldBy("s-1", dir);
			await whenRefreshed(dir);
		}

		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		expect(
			said.naming(dir),
			"a folder failing at one stamp is said once",
		).toHaveLength(1);
	});

	it("fail a reading off the thread that can't read a record, rather than swap in one without it", async () => {
		const { dir, one, two } = holdingOne();

		recorded(dir, two, ["s-1"]);
		disk.unreadable = recordOf(dir, two);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);

		expect(
			treesHeldBy("s-1", dir).sort(),
			"this process's cut still shows",
		).toEqual([one, two]);
	});

	// The council on #1962: a record re-cut at the same key while a
	// reading off the thread waits must not be removed by it.
	it("leave a record whose tree is gone for the reading on the thread to remove", async () => {
		const { dir, one, two } = holdingOne();
		const record = recordOf(dir, one);

		rmSync(one, { recursive: true });
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);

		expect(treesHeldBy("s-1", dir)).toEqual([two]);
		expect(
			existsSync(record),
			"the reading off the thread removes nothing",
		).toBe(true);
		createTreeMemory(dir).recall();
		expect(existsSync(record), "the reading on the thread does").toBe(false);
	});

	it("drop at once a tree this process cut and then took by its key or pruned", async () => {
		const { dir, one, two, three } = holdingOne();
		recorded(dir, two, ["s-1"]);
		recorded(dir, three, ["s-1"]);

		const taken = await createTreeMemory(dir).whileUnusedSince(
			two,
			Date.now() + 60_000,
			async () => true,
			two.replaceAll("/", "-"),
		);
		expect(taken?.path, "the sweep took it").toBe(two);
		rmSync(three, { recursive: true });
		createTreeMemory(dir).recall();

		expect(treesHeldBy("s-1", dir)).toEqual([one]);
	});

	// 26 November: a child's first presence read 3,278 records on the
	// thread for 52.8 s of its start.
	it("answer a caller that can wait nothing until the first reading, which never runs on the thread, lands", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		mkdirSync(dir, { recursive: true });
		recordedElsewhere(dir, one, ["s-1"]);
		settled(dir);
		const onThread = () =>
			disk.listedOnThread.filter((listed) => listed === dir).length +
			disk.readsOnThread.filter((read) => read.startsWith(dir)).length;
		const before = onThread();

		expect(keptTreesHeldBy("s-1", dir), "nothing yet").toBeUndefined();
		expect(keptTreesHeldBy("s-2", dir), "nothing yet").toBeUndefined();
		await whenRefreshed(dir);

		expect(keptTreesHeldBy("s-1", dir)).toEqual([one]);
		expect(
			disk.listingsOf(dir),
			"one reading for both asks, off the thread",
		).toBe(1);
		expect(onThread() - before, "nothing read on the thread").toBe(0);
		expect(treesHeldBy("s-1", dir), "the listing every caller reads").toEqual([
			one,
		]);
	});

	it("answer a caller that can wait nothing again after a failed first reading, and read once more", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		mkdirSync(dir, { recursive: true });
		recordedElsewhere(dir, one, ["s-1"]);
		settled(dir);
		const said = stderrSaid();
		disk.failing = true;

		expect(keptTreesHeldBy("s-1", dir)).toBeUndefined();
		await whenRefreshed(dir);
		expect(keptTreesHeldBy("s-1", dir), "still nothing").toBeUndefined();
		await whenRefreshed(dir);
		expect(
			said.naming(dir),
			"the failure said once, not at each try",
		).toHaveLength(1);
		disk.failing = false;

		expect(keptTreesHeldBy("s-1", dir)).toBeUndefined();
		await whenRefreshed(dir);
		expect(keptTreesHeldBy("s-1", dir), "the reading begun again").toEqual([
			one,
		]);
	});

	it("answer a caller that asks once with another process's cut, read off the thread first", async () => {
		const { dir, one, two } = holdingOne();

		recordedElsewhere(dir, two, ["s-1"]);

		expect((await treesHeldByNow("s-1", dir)).sort()).toEqual([one, two]);
	});

	it("show a cut made through another copy of the modules, as a reloaded conversation holds", async () => {
		const { dir, one, two } = holdingOne();

		vi.resetModules();
		const other = await import("../../../lib/core/work/memory.ts");
		const otherRecords = await import("../../../lib/internal/work-records.ts");
		mkdirSync(two, { recursive: true });
		other.createTreeMemory(dir).remember({
			identity: { key: two.replaceAll("/", "-"), shareable: false },
			path: two,
			providerId: "git",
			sessions: ["s-1"],
		});

		expect(treesHeldBy("s-1", dir).sort()).toEqual([one, two]);
		expect(otherRecords.treesHeldBy("s-1", dir).sort()).toEqual([one, two]);
	});

	it("are read off the thread once at a time for the process", async () => {
		const { root, dir, one, two, three } = holdingOne();

		disk.stop(root);
		recordedElsewhere(dir, two, ["s-1"]);
		const before = disk.listingsOf(dir);
		treesHeldBy("s-1", dir);
		await disk.stopped();
		recordedElsewhere(dir, three, ["s-1"]);
		treesHeldBy("s-1", dir);
		treesHeldBy("s-2", dir);
		await answered();
		expect(
			disk.listingsOf(dir) - before,
			"a change while one reading runs starts no second",
		).toBe(1);
		disk.go();
		await whenRefreshed(dir);
		expect(treesHeldBy("s-1", dir).sort()).toEqual([one, two]);

		await whenRefreshed(dir);
		expect(
			treesHeldBy("s-1", dir).sort(),
			"the change it missed is read by the next",
		).toEqual([one, three, two]);
	});

	// 1DZYLJ, 21 November: the sweep reads the one record it takes from disk.
	it("leave the sweep's take reading its record from disk, never the kept listing", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		const key = one.replaceAll("/", "-");

		rmSync(recordOf(dir, one));
		let took = false;
		const taken = await createTreeMemory(dir).whileUnusedSince(
			one,
			Date.now(),
			async () => {
				took = true;
				return true;
			},
			key,
		);

		expect({ taken, took }).toEqual({ taken: undefined, took: false });
	});

	it("aren't changed for the next caller by what one caller does with them", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		settled(dir);

		recordedTrees(dir).length = 0;

		expect(treesHeldBy("s-1", dir)).toEqual([one]);
	});

	it("pass over a record that won't parse, as they always have", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		const torn = join(root, "torn.json");
		writeFileSync(torn, "{ not json");
		renameSync(torn, join(dir, "torn.json"));

		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		expect(
			readdirSync(dir).includes("torn.json"),
			"a record that won't parse is left where it is",
		).toBe(true);
	});

	// The second council on #1962: both readers judge a record that won't
	// read the same way, so neither freezes on one that never will.
	it("pass over a record that fails to read for its own sake, read on the thread or off it", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		mkdirSync(join(dir, "a-folder.json"));
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);

		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);

		expect(
			treesHeldBy("s-1", dir).sort(),
			"a folder named as a record freezes no reading",
		).toEqual([one, two]);
	});

	it("answer none from a first reading the disk fails for now, keeping nothing of it", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		const said = stderrSaid();

		disk.unreadableOnThread = recordOf(dir, one);
		expect(treesHeldBy("s-1", dir), "it grants nothing").toEqual([]);
		expect(said.naming(dir), "and says why").toHaveLength(1);
		disk.unreadableOnThread = undefined;

		expect(
			treesHeldBy("s-1", dir),
			"the next call reads them again, nothing kept from the failure",
		).toEqual([one]);
	});

	it("fail the broker's own reading on a record the disk fails to hand over for now", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);

		disk.unreadableOnThread = recordOf(dir, one);

		expect(
			() => createTreeMemory(dir).recall(),
			"rather than rewrite a record without the holders it couldn't read",
		).toThrow(/EMFILE/);
	});

	it("stop reading a folder's other records once one fails the reading", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		for (let made = 0; made < 40; made += 1) {
			recordedElsewhere(dir, join(root, "trees", `t${made}`), ["s-2"]);
		}
		const first = readdirSync(dir).find((name) => name.endsWith(".json"));
		disk.unreadable = join(dir, first ?? "");

		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		await answered();

		expect(
			disk.reads.filter((read) => read.startsWith(dir)).length,
			"no lane takes another record once one failed",
		).toBeLessThanOrEqual(16);
	});

	it("read a failed folder again only a minute on, though its trees are looked for meanwhile", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		const start = Date.now();
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		const said = stderrSaid();

		vi.setSystemTime(start + 30_000);
		disk.failing = true;
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		vi.setSystemTime(start + 61_000);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		const tried = disk.listingsOf(dir);
		vi.setSystemTime(start + 62_000);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);

		expect(
			disk.listingsOf(dir),
			"looking for its trees isn't a reading that cleared the failure",
		).toBe(tried);
		expect(said.naming(dir), "said once").toHaveLength(1);
	});

	it("answer a caller that asks once from a reading begun after it asked, when one under way predates a cut", async () => {
		const { root, dir, one, two, three } = holdingOne();

		disk.stop(root);
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await disk.stopped();
		recordedElsewhere(dir, three, ["s-1"]);
		const asked = treesHeldByNow("s-1", dir);
		disk.go();

		expect((await asked).sort()).toEqual([one, three, two]);
	});

	it("answer a caller that asks once from a reading begun after it asked, when a write shares the stamp of the one under way", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		const three = join(root, "trees", "three");
		recorded(dir, one, ["s-1"]);
		recordedElsewhere(dir, two, ["s-2"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);

		disk.stop(root);
		const tick = recordedElsewhere(dir, three, ["s-1"]);
		treesHeldBy("s-1", dir);
		await disk.stopped();
		replaceInTheSameTick(recordOf(dir, two), ["s-1", "s-2"], tick);
		const asked = treesHeldByNow("s-1", dir);
		disk.go();

		expect(
			(await asked).sort(),
			"a tree taken up in the tick the reading under way began in",
		).toEqual([one, three, two]);
	});

	it("read a folder a reading failed on again once a write sharing its tick is old enough", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		stderrSaid();
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		const three = join(root, "trees", "three");
		recorded(dir, one, ["s-1"]);
		recordedElsewhere(dir, two, ["s-2"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);

		disk.failing = true;
		const tick = recordedElsewhere(dir, three, ["s-1"]);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);
		replaceInTheSameTick(recordOf(dir, two), ["s-1", "s-2"], tick);
		disk.failing = false;
		vi.setSystemTime(Date.now() + 3_001);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);

		expect(
			treesHeldBy("s-1", dir).sort(),
			"seen within the racy window, not a minute on",
		).toEqual([one, three, two]);
	});

	it("refuse a caller that asks once when its reading fails, saying why, rather than answer stale", async () => {
		const { dir, two } = holdingOne();

		disk.failing = true;
		recordedElsewhere(dir, two, ["s-1"]);

		await expect(treesHeldByNow("s-1", dir)).rejects.toThrow(
			/couldn't be read: .*EMFILE/,
		);
	});

	it("read at once for a caller that asks once, though a failed reading waits out its minute", async () => {
		const { dir, one, two } = holdingOne();
		disk.failing = true;
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await whenRefreshed(dir);

		disk.failing = false;

		expect((await treesHeldByNow("s-1", dir)).sort()).toEqual([one, two]);
	});

	it.skipIf(asRoot)(
		"refuse a caller that asks once while their folder can't be looked at",
		async () => {
			const root = mkdtempSync(join(tmpdir(), "records-"));
			const dir = join(root, "cut");
			const one = join(root, "trees", "one");
			recorded(dir, one, ["s-1"]);
			settled(dir);
			expect(treesHeldBy("s-1", dir)).toEqual([one]);

			chmodSync(root, 0o000);
			try {
				await expect(treesHeldByNow("s-1", dir)).rejects.toThrow(
					/can't be looked at/,
				);
			} finally {
				chmodSync(root, 0o700);
			}
		},
	);

	it("answer a caller that asks once this process's own cut made while it read, though another reading landed meanwhile", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);

		disk.stop(one);
		const asked = treesHeldByNow("s-1", dir, 2_000);
		await disk.stopped();
		recorded(dir, two, ["s-1"]);
		expect(
			treesHeldBy("s-1", dir).sort(),
			"the shared reading landed, holding the cut",
		).toEqual([one, two]);
		disk.go();

		expect(
			(await asked).sort(),
			"its listing predates the cut, so the cut is laid over it",
		).toEqual([one, two]);
	});

	it("share one reading between callers that ask once at the same time", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		const three = join(root, "trees", "three");
		recorded(dir, one, ["s-1"]);
		recorded(dir, two, ["s-2"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		recordedElsewhere(dir, three, ["s-2"]);
		settled(dir);
		const listed = disk.listingsOf(dir);

		disk.holdListing(dir);
		const first = treesHeldByNow("s-1", dir);
		await disk.listingHeld();
		const second = treesHeldByNow("s-2", dir);
		await answered();
		disk.letListingGo();

		expect(await first).toEqual([one]);
		expect((await second).sort()).toEqual([three, two]);
		expect(disk.listingsOf(dir) - listed, "one reading for both").toBe(1);
	});

	it("answer a caller that asks once a record rewritten after the reading under way read it", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		recordedElsewhere(dir, two, ["s-3"]);
		settled(dir);

		disk.holdListing(dir);
		const first = treesHeldByNow("s-1", dir);
		await disk.listingHeld();
		disk.holdStamp(dir);
		disk.letListingGo();
		await disk.stampHeld();
		// Read as s-3's; now s-2's, the folder written long enough ago that
		// a reading after it may vouch for it.
		recordedElsewhere(dir, two, ["s-2"]);
		settled(dir);
		const second = treesHeldByNow("s-2", dir);
		disk.letStampGo();

		expect(await first).toEqual([one]);
		expect(
			await second,
			"the record as rewritten, which the reading under way read before",
		).toEqual([two]);
	});

	it("read again for a caller that asks once while another's reading has run past the hung bound", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		recordedElsewhere(dir, two, ["s-2"]);
		settled(dir);

		disk.holdListing(dir, true);
		const first = treesHeldByNow("s-1", dir);
		await disk.listingHeld();
		vi.setSystemTime(Date.now() + 5 * 60_000 + 1_000);
		const second = await treesHeldByNow("s-2", dir, 2_000);
		disk.letListingGo();

		expect(second, "read for itself, not held by the hung reading").toEqual([
			two,
		]);
		expect(await first).toEqual([one]);
	});

	it("read again for a caller that asks once after another's caller gave up on the reading under way", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		recordedElsewhere(dir, two, ["s-2"]);
		settled(dir);

		disk.holdListing(dir, true);
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const first = treesHeldByNow("s-1", dir).catch(String);
		await disk.listingHeld();
		// Its caller's whole wait runs out on a reading held from landing.
		vi.runOnlyPendingTimers();
		vi.useRealTimers();
		expect(await first).toContain("weren't read");
		const second = await treesHeldByNow("s-2", dir, 2_000);
		disk.letListingGo();

		expect(
			second,
			"read for itself, not held by the one its caller gave up on",
		).toEqual([two]);
	});

	it("let a caller that asks once ask again at once after it gave up on a reading it joined", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		recordedElsewhere(dir, two, ["s-2"]);
		settled(dir);

		disk.holdListing(dir, true);
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const first = treesHeldByNow("s-1", dir).catch(String);
		await disk.listingHeld();
		let listings = 0;
		disk.onList = (listed) => {
			if (listed === dir) listings += 1;
		};
		const second = treesHeldByNow("s-2", dir).catch(String);
		vi.advanceTimersByTime(60_000);
		vi.useRealTimers();
		expect(await first).toContain("weren't read");
		expect(await second).toContain("weren't read");
		// Not a wait for time: one turn of the loop, so the joined ask's
		// own ending, all promises, has run.
		await new Promise((done) => setImmediate(done));
		await new Promise((done) => setImmediate(done));
		expect(listings, "a reading begun for a caller gone").toBe(0);

		expect(
			await treesHeldByNow("s-2", dir),
			"asked again, beside the hung reading it no longer waits on",
		).toEqual([two]);
		disk.letListingGo();
	});

	it("answer a caller that asks once from the reading it joined, though that reading's own caller gave up on it first", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		recordedElsewhere(dir, two, ["s-2"]);
		settled(dir);

		disk.holdListing(dir);
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const first = treesHeldByNow("s-1", dir).catch(String);
		await disk.listingHeld();
		let listings = 0;
		disk.onList = (listed) => {
			if (listed === dir) listings += 1;
		};
		// Joined, on a clock far past the first's.
		const second = treesHeldByNow("s-2", dir, 10 * 60_000);
		vi.advanceTimersByTime(60_000);
		vi.useRealTimers();
		expect(await first).toContain("weren't read");
		disk.letListingGo();

		expect(
			await second,
			"its own answer, from the reading the first gave up on",
		).toEqual([two]);
		expect(listings, "no reading but the one it joined").toBe(0);
	});

	it("read for a caller that asks once as soon as the reading it joined moved in its first try", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		recordedElsewhere(dir, two, ["s-3"]);
		settled(dir);

		disk.holdListing(dir);
		const first = treesHeldByNow("s-1", dir);
		await disk.listingHeld();
		const second = treesHeldByNow("s-2", dir);
		await answered();
		// Moved during the first try's listing, so it can vouch for no one.
		recordedElsewhere(dir, two, ["s-2"]);
		settled(dir);
		// Its first try's last look passes; every look after it is held, the
		// first reading's second try and any reading the second begins.
		let looks = 0;
		let secondTry = (): void => {
			// Replaced at once by the promise's own.
		};
		const secondTried = new Promise<void>((done) => {
			secondTry = done;
		});
		disk.onStat = (path) => {
			if (path !== dir) return;
			looks += 1;
			if (looks !== 2) return;
			disk.holdStamp(dir);
			secondTry();
		};
		disk.letListingGo();
		await secondTried;
		// Not a wait for time: turns of the loop, so the second ask, all
		// promises once the first try ends, has begun its own reading.
		await new Promise((done) => setImmediate(done));
		await new Promise((done) => setImmediate(done));
		expect(
			looks,
			"its own reading begun while the first's second try is held",
		).toBe(3);
		disk.letStampGo();

		expect(await first).toEqual([one]);
		expect(await second).toEqual([two]);
	});

	it("read at once for a caller that asks once beside a reading begun just after a write, which can't vouch for it", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		recordedElsewhere(dir, two, ["s-2"]);

		disk.holdListing(dir, true);
		const first = treesHeldByNow("s-1", dir);
		await disk.listingHeld();
		// A wait far past the test's, so a joiner would hang on the held listing.
		const second = await treesHeldByNow("s-2", dir, 10 * 60_000);
		disk.letListingGo();

		expect(second, "read beside the first, not after it").toEqual([two]);
		expect(await first).toEqual([one]);
	});

	it("read again for a caller that asks once beside a reading that first looked at the folder just after a write", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		recordedElsewhere(dir, two, ["s-2"]);
		const listed = disk.listingsOf(dir);

		disk.holdListing(dir);
		const first = treesHeldByNow("s-1", dir);
		await disk.listingHeld();
		disk.holdStamp(dir);
		disk.letListingGo();
		await disk.stampHeld();
		vi.setSystemTime(Date.now() + 1_000);
		const second = treesHeldByNow("s-2", dir);
		await answered();
		disk.letStampGo();

		expect(await first).toEqual([one]);
		expect(await second).toEqual([two]);
		expect(
			disk.listingsOf(dir) - listed,
			"a reading of its own, since a write in the tick of the first look can leave the stamp standing",
		).toBe(2);
	});

	it("answer a caller that asks once from a kept listing the folder hasn't moved past, reading nothing", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir)).toEqual([one]);
		const listed = disk.listingsOf(dir);

		expect(await treesHeldByNow("s-1", dir)).toEqual([one]);

		expect(disk.listingsOf(dir), "no reading of its own").toBe(listed);
	});

	it("answer a caller that asks once beside a record whose sessions are malformed", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const odd = join(root, "trees", "odd");
		recorded(dir, one, ["s-1"]);
		mkdirSync(odd, { recursive: true });
		writeFileSync(
			join(dir, "odd.json"),
			JSON.stringify({
				identity: { key: "odd", shareable: false },
				path: odd,
				providerId: "git",
				sessions: { "s-1": true },
			}),
		);
		settled(dir);

		expect(await treesHeldByNow("s-1", dir)).toEqual([one]);
	});

	it("look on disk only for the trees a caller that asks once holds", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		const two = join(root, "trees", "two");
		const three = join(root, "trees", "three");
		recorded(dir, one, ["s-1"]);
		recorded(dir, two, ["s-2"]);
		recorded(dir, three, ["s-2", "s-3"]);
		settled(dir);
		disk.looked.length = 0;
		disk.lookedOnThread.length = 0;

		expect(await treesHeldByNow("s-1", dir)).toEqual([one]);

		expect(
			[...disk.looked, ...disk.lookedOnThread].filter((path) =>
				path.startsWith(join(root, "trees")),
			),
			"no other session's tree is looked for",
		).toEqual([one]);
	});

	it("answer a caller that asks once while the shared reading is stuck looking for another session's tree", async () => {
		const { dir, one, two, three } = holdingOne();

		disk.stop(two);
		recordedElsewhere(dir, two, ["s-2"]);
		treesHeldBy("s-1", dir);
		await disk.stopped();
		recordedElsewhere(dir, three, ["s-1"]);

		expect(
			(await treesHeldByNow("s-1", dir, 2_000)).sort(),
			"read afresh, not after the stuck one",
		).toEqual([one, three]);
		disk.go();
		await whenRefreshed(dir);
	});

	it("refuse a caller that asks once when its reading doesn't land in time", async () => {
		const { root, dir, two } = holdingOne();

		disk.stop(root);
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await disk.stopped();

		await expect(treesHeldByNow("s-1", dir, 50)).rejects.toThrow(/in 50 ms/);
		disk.go();
		await whenRefreshed(dir);
	});

	it("refuse a second ask while the reading that ran late still runs, then read afresh once it ends", async () => {
		// #2247 F18: each try stacked another reading on a pool too busy.
		const { root, dir, one, two } = holdingOne();

		disk.stop(root);
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await disk.stopped();
		await expect(treesHeldByNow("s-1", dir, 50)).rejects.toThrow(/in 50 ms/);

		await expect(treesHeldByNow("s-1", dir, 5_000)).rejects.toThrow(
			/still being read/,
		);
		disk.go();
		await whenRefreshed(dir);
		await vi.waitFor(
			async () => {
				expect((await treesHeldByNow("s-1", dir)).sort()).toEqual([one, two]);
			},
			{ timeout: 10_000 },
		);
	});

	// #2266 F5, F10: a key let go only on success would wedge a session
	// after one failed reading.
	it("read afresh once a reading that ran late fails", async () => {
		const { dir, one, two } = holdingOne();
		recordedElsewhere(dir, two, ["s-1"]);

		disk.holdListing(dir);
		const asked = treesHeldByNow("s-1", dir, 50);
		await disk.listingHeld();
		await expect(asked).rejects.toThrow(/in 50 ms/);
		await expect(treesHeldByNow("s-1", dir, 5_000)).rejects.toThrow(
			/still being read/,
		);
		disk.failing = true;
		disk.letListingGo();

		await vi.waitFor(
			async () => {
				disk.failing = false;
				expect((await treesHeldByNow("s-1", dir)).sort()).toEqual([one, two]);
			},
			{ timeout: 10_000 },
		);
	});

	// #2266 F18, F23: a reading that never settles would refuse that
	// session for the life of the process.
	it("read again past a late reading that has hung as long as a shared one may", async () => {
		const { dir, one, two } = holdingOne();
		recordedElsewhere(dir, two, ["s-1"]);

		disk.holdListing(dir);
		const asked = treesHeldByNow("s-1", dir, 50);
		await disk.listingHeld();
		await expect(asked).rejects.toThrow(/in 50 ms/);
		const real = Date.now;
		const later = real() + 5 * 60_000 + 1;
		vi.spyOn(Date, "now").mockImplementation(() => later);
		try {
			await expect(
				treesHeldByNow("s-1", dir, 50),
				"read again, though it too waits on the held listing",
			).rejects.toThrow(/in 50 ms/);
		} finally {
			vi.mocked(Date.now).mockRestore();
			disk.letListingGo();
		}
		await vi.waitFor(
			async () => {
				expect((await treesHeldByNow("s-1", dir)).sort()).toEqual([one, two]);
			},
			{ timeout: 10_000 },
		);
	});

	// #2266 F6, F11, F20, F25: only a reading that ran late refuses another.
	it("answer asks that overlap within their time, each from its own reading", async () => {
		const { dir, one, two } = holdingOne();
		recordedElsewhere(dir, two, ["s-1"]);

		disk.holdListing(dir);
		const first = treesHeldByNow("s-1", dir, 10_000);
		await disk.listingHeld();
		const second = treesHeldByNow("s-1", dir, 10_000);
		disk.letListingGo();

		const answers = await Promise.all([first, second]);
		expect(answers.map((trees) => [...trees].sort())).toEqual([
			[one, two],
			[one, two],
		]);
	});

	it("list a folder that never holds still again by name, reading each record once and keeping all", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		const written: string[] = [];
		// Each listing finds the folder written since its stamp was taken,
		// as a busy machine's sessions write it every few seconds.
		disk.onList = (listed) => {
			if (listed !== dir) return;
			const more = join(root, "trees", `more-${written.length}`);
			written.push(more);
			recordedElsewhere(dir, more, ["s-2"]);
		};

		const trees = (await recallOff(dir)).map((tree) => tree.path);
		const readHere = disk.reads.filter((at) => at.startsWith(`${dir}/`));

		// Listed as many times as LISTING_TRIES allows, eight.
		expect(disk.listingsOf(dir)).toBe(8);
		expect(readHere.length).toBe(new Set(readHere).size);
		expect(trees.sort()).toEqual([one, ...written].sort());
	});

	it("keep a record a later listing left out while the folder moved, as btrfs did beside a rename", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		const name = basename(recordOf(dir, one));
		let listings = 0;
		disk.onList = (listed) => {
			if (listed !== dir) return;
			listings += 1;
			recordedElsewhere(dir, join(root, "trees", `more-${listings}`), ["s-2"]);
			if (listings === 2) disk.hidden.add(name);
		};

		const trees = (await recallOff(dir)).map((tree) => tree.path);
		const more = Array.from({ length: 8 }, (_, at) =>
			join(root, "trees", `more-${at + 1}`),
		);

		expect(listings).toBe(8);
		expect(trees.sort()).toEqual([one, ...more].sort());
	});

	it("keep a record a later listing left out on the thread too", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		const name = basename(recordOf(dir, one));
		let listings = 0;
		disk.onList = (listed) => {
			if (listed !== dir) return;
			listings += 1;
			recordedElsewhere(dir, join(root, "trees", `more-${listings}`), ["s-2"]);
			if (listings === 2) disk.hidden.add(name);
		};

		// The hidden record's tree stays on disk, so recall keeps its record.
		const trees = createTreeMemory(dir)
			.recall()
			.map((tree) => tree.path);
		const more = Array.from({ length: 8 }, (_, at) =>
			join(root, "trees", `more-${at + 1}`),
		);

		expect(listings).toBe(8);
		expect(trees.sort()).toEqual([one, ...more].sort());
	});

	it("read again a name that held no record when first read, once a later listing names it", async () => {
		const { dir, x, half } = halfWritten();

		const trees = (await recallOff(dir)).map((tree) => tree.path);

		expect(half.listings).toBe(3);
		expect(trees).toContain(x);
	});

	it("answer a settled reading from its last listing, leaving out a record removed before it", async () => {
		const { dir, a, one } = removedMidway();

		const trees = (await recallOff(dir)).map((tree) => tree.path);

		expect(trees).toContain(one);
		expect(trees).not.toContain(a);
	});

	it("answer a settled reading on the thread from its last listing too", () => {
		const { dir, a, one } = removedMidway();

		const trees = createTreeMemory(dir)
			.recall()
			.map((tree) => tree.path);

		expect(trees).toContain(one);
		expect(trees).not.toContain(a);
	});

	it("name a holder a moving reading went past", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one);
		const record = recordOf(dir, one);
		const startedAt = 1_760_000_000_000;
		const other = { pid: 4242, startedAt };
		let listings = 0;
		// The first listing's read finds nobody; the second listing finds
		// the record renamed over with a session that took the tree up.
		disk.onList = (listed) => {
			if (listed !== dir) return;
			listings += 1;
			if (listings === 1)
				recordedElsewhere(dir, join(root, "trees", "more-1"), ["s-2"]);
			if (listings === 2) {
				const held = JSON.parse(readFileSync(record, "utf8"));
				const staged = `${record}.staged`;
				writeFileSync(staged, JSON.stringify({ ...held, owners: [other] }));
				renameSync(staged, record);
				recordedElsewhere(dir, join(root, "trees", "more-2"), ["s-2"]);
			}
		};
		const facts = { alive: () => true, startedAt: async () => startedAt };

		const others = await createTreeMemory(dir).otherHolders(one, facts);

		expect(listings).toBe(3);
		expect(others).toEqual([other]);
	});

	it("refuse to judge a tree's holders when its own record can't be read again", async () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one);
		const record = recordOf(dir, one);
		let listings = 0;
		// Read once while the folder moves, then out of descriptors by the
		// time its own record is read again.
		disk.onList = (listed) => {
			if (listed !== dir) return;
			listings += 1;
			if (listings === 1)
				recordedElsewhere(dir, join(root, "trees", "more"), ["s-2"]);
			if (listings === 2) disk.unreadableOnThread = record;
		};
		const facts = { alive: () => true, startedAt: async () => 1 };

		await expect(
			createTreeMemory(dir).otherHolders(one, facts),
			"a release must not judge from the first read",
		).rejects.toThrow(/EMFILE/);
	});

	it("read again on the thread a name that held no record when first read", () => {
		const { dir, x, half } = halfWritten();

		const trees = createTreeMemory(dir)
			.recall()
			.map((tree) => tree.path);

		expect(half.listings).toBe(3);
		expect(trees).toContain(x);
	});

	it("list a moving folder again by name on the thread too, reading each record once", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const one = join(root, "trees", "one");
		recorded(dir, one, ["s-1"]);
		const written: string[] = [];
		disk.onList = (listed) => {
			if (listed !== dir) return;
			const more = join(root, "trees", `more-${written.length}`);
			written.push(more);
			recordedElsewhere(dir, more, ["s-2"]);
		};
		const before = disk.readsOnThread.length;

		const trees = createTreeMemory(dir)
			.recall()
			.map((tree) => tree.path);
		const readHere = disk.readsOnThread
			.slice(before)
			.filter((at) => at.startsWith(`${dir}/`));

		// Listed as many times as LISTING_TRIES allows, eight.
		expect(disk.listedOnThread.filter((one) => one === dir).length).toBe(8);
		expect(readHere.length).toBe(new Set(readHere).size);
		expect(trees.sort()).toEqual([one, ...written].sort());
	});

	it("let go of a reading hung five minutes, start another, and keep the newer whichever lands last", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { root, dir, one, two, three } = holdingOne();
		disk.stop(root);
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await disk.stopped();
		const said = stderrSaid();

		vi.setSystemTime(Date.now() + 5 * 60_000 + 1_000);
		recordedElsewhere(dir, three, ["s-1"]);
		const before = disk.listingsOf(dir);
		treesHeldBy("s-1", dir);
		await answered();
		expect(disk.listingsOf(dir) - before, "another reading started").toBe(1);
		expect(said.naming(dir), "the hung one said").toHaveLength(1);

		disk.go();
		await whenRefreshed(dir);
		await answered();
		expect(treesHeldBy("s-1", dir).sort()).toEqual([one, three, two]);
	});

	it("swap nothing into a folder made again from a reading begun before it went", async () => {
		const { root, dir, two, three } = holdingOne();
		disk.stop(root);
		recordedElsewhere(dir, two, ["s-1"]);
		treesHeldBy("s-1", dir);
		await disk.stopped();

		rmSync(dir, { recursive: true });
		expect(treesHeldBy("s-1", dir), "a folder gone holds nothing").toEqual([]);
		mkdirSync(dir);
		recordedElsewhere(dir, three, ["s-1"]);
		settled(dir);
		expect(treesHeldBy("s-1", dir), "made again, read afresh").toEqual([three]);
		disk.go();
		await whenRefreshed(dir);
		await answered();

		expect(
			treesHeldBy("s-1", dir),
			"the reading begun before it went swaps in nothing",
		).toEqual([three]);
	});

	// Joel, 8 November: trees agents cut are trusted by default.
	it("tell a folder in a tree the broker cut from one beside it", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const tree = join(root, "trees", "one");
		recorded(dir, tree);
		mkdirSync(join(tree, "src"), { recursive: true });
		mkdirSync(join(root, "trees", "one-more"), { recursive: true });

		const cut = [tree, join(tree, "src")].filter(
			(folder) => !isAgentCut(folder, dir),
		);
		const beside = [join(root, "trees", "one-more"), root].filter((folder) =>
			isAgentCut(folder, dir),
		);
		expect(cut, "every folder in the cut tree counts").toEqual([]);
		expect(beside, "no folder outside it counts").toEqual([]);
	});

	// A carry's arrival writes a record of each tree it made, which may
	// be the person's own checkout, holding what another machine sent.
	it("don't count a tree a carry's arrival made as one an agent cut, unless a broker's record names it too", () => {
		const root = mkdtempSync(join(tmpdir(), "records-"));
		const dir = join(root, "cut");
		const carried = join(root, "src", "app");
		const both = join(root, "trees", "both");
		for (const path of [carried, both]) {
			mkdirSync(path, { recursive: true });
			createTreeMemory(dir).remember({
				identity: {
					key: `carried-${path.replaceAll("/", "-")}`,
					shareable: false,
				},
				path,
				providerId: "carried",
				sessions: ["01a2-arrived"],
			});
		}
		recorded(dir, both);

		expect(isAgentCut(carried, dir), "a carry made it").toBe(false);
		expect(isAgentCut(both, dir), "a broker cut it too").toBe(true);
		expect(
			recordedTrees(dir)
				.filter((tree) => tree.carried)
				.map((tree) => tree.path)
				.sort(),
			"which records say a carry made the tree",
		).toEqual([carried, both].sort());
	});
});
