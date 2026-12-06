/**
 * The work broker's trees inside the fence: read-only but the trees the
 * session holds and the one it stands in, with each one's `.git` file
 * kept, so no command can point git outside at settings of its making.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	fenceArgs,
	fenceRefusesWrite,
} from "../../../../lib/internal/fence/fence.ts";
import type { BrokerTrees } from "../../../../lib/internal/fence/fence-broker-trees.ts";
import type { Disk } from "../../../../lib/internal/fence/fence-disk.ts";
import {
	brokerTrees,
	lanesOwn,
} from "../../../../lib/internal/sandbox/sandbox-trees.ts";
import { whenRefreshed } from "../../../../lib/internal/work-records.ts";
import { offARoom, onARoom } from "../../../support/room-disk.ts";

// These cases stand off a room unless one names a work folder of its
// own: `undefined` for it asks the machine (tests/support/room-disk.ts).
beforeEach(() => {
	offARoom();
});
afterEach(() => vi.restoreAllMocks());

const HOME = "/home/someone";
const ROOT = `${HOME}/.local/state/pi/work/trees`;
const RECORDS = `${HOME}/.local/state/pi/work/cut`;
const MINE = `${ROOT}/worktree-mine`;
const HELD = `${ROOT}/worktree-held`;
const THEIRS = `${ROOT}/worktree-theirs`;

/** A disk with the broker's folders and trees, each tree with a `.git` file. */
const DISK_WITH_TREES: Disk = {
	kind: (path) => {
		if (path.endsWith("/.git")) return "file";
		return path.startsWith(HOME) ? "folder" : undefined;
	},
	entries: (folder) => (folder === HOME ? [".local"] : []),
};

const TREES: BrokerTrees = { root: ROOT, records: RECORDS, held: [HELD] };

/** The fence's place for a command standing in `cwd`. */
function placeIn(cwd: string) {
	return { home: HOME, runtimeDir: "/run/user/1000", cwd, trees: TREES };
}

/** The paths bound with `flag`, in order. */
function boundWith(args: readonly string[], flag: string): string[] {
	return args.flatMap((arg, at) => (arg === flag ? [args[at + 1] ?? ""] : []));
}

describe("the broker's trees in the fence's arguments", () => {
	const args = fenceArgs(placeIn(join(MINE, "lib")), DISK_WITH_TREES);
	const readOnly = boundWith(args, "--ro-bind");
	const writable = boundWith(args, "--bind");

	it("keeps the trees' folder and the records of who holds them read-only", () => {
		expect(readOnly, "the trees' folder isn't read-only").toContain(ROOT);
		expect(readOnly, "the records aren't read-only").toContain(RECORDS);
	});

	it("binds back the tree the command stands in and the trees the session holds", () => {
		expect(writable, "the tree it stands in isn't writable").toContain(MINE);
		expect(writable, "a held tree isn't writable").toContain(HELD);
		expect(writable, "another session's tree is writable").not.toContain(
			THEIRS,
		);
	});

	it("keeps each writable tree's .git file read-only over it", () => {
		expect(readOnly, "its own tree's .git file is writable").toContain(
			`${MINE}/.git`,
		);
		expect(readOnly, "a held tree's .git file is writable").toContain(
			`${HELD}/.git`,
		);
		expect(
			args.lastIndexOf(`${HELD}/.git`),
			"the .git file is bound before its tree, so the tree hides it",
		).toBeGreaterThan(args.lastIndexOf(HELD));
	});

	it("binds the trees after the home folder's hidden entries, so .local doesn't undo them", () => {
		expect(
			args.lastIndexOf(ROOT),
			"the trees' folder is bound before .local, which makes it writable again",
		).toBeGreaterThan(args.lastIndexOf(`${HOME}/.local`));
	});

	it("binds nothing for trees when it's told of none", () => {
		const bare = fenceArgs(
			{ home: HOME, runtimeDir: "/run/user/1000", cwd: MINE },
			DISK_WITH_TREES,
		);
		expect(bare, "trees were bound with no broker named").not.toContain(ROOT);
	});
});

describe("a cloud room's shared work folder in the fence", () => {
	const WORK = "/world/trees/.pi-work";
	const LANE = `${WORK}/lane-a/trees`;
	const OWN = `${LANE}/worktree-own`;
	const OTHER = `${WORK}/lane-b/trees/worktree-other`;
	const disk: Disk = {
		kind: (path) => {
			if (path.endsWith("/.git")) return "file";
			return path.startsWith(HOME) || path.startsWith(WORK)
				? "folder"
				: undefined;
		},
		entries: (folder) => (folder === HOME ? [".local"] : []),
	};
	const trees: BrokerTrees = {
		root: LANE,
		records: RECORDS,
		held: [OWN],
		kept: WORK,
	};
	const place = { home: HOME, runtimeDir: "/run/user/1000", cwd: OWN, trees };

	it("keeps every lane's folder and each level above a tree read-only, binding back only its own trees", () => {
		const args = fenceArgs(place, disk);
		const readOnly = boundWith(args, "--ro-bind");
		const writable = boundWith(args, "--bind");
		expect(readOnly, "the shared work folder kept").toContain(WORK);
		// bubblewrap lays its binds in order, a later one over an earlier:
		// the tree bound back must come after the folder kept over it.
		const at = (flag: string, path: string) =>
			args.findIndex((arg, index) => arg === flag && args[index + 1] === path);
		expect(
			at("--ro-bind", WORK),
			"kept before its own tree is bound back over it",
		).toBeLessThan(at("--bind", OWN));
		expect(writable, "its own tree bound back").toContain(OWN);
		expect(writable, "another lane's tree").not.toContain(OTHER);
	});

	it("keeps the work folder read-only before the lane's trees folder is made", () => {
		const bare: Disk = {
			kind: (path) =>
				path === WORK || path.startsWith(HOME) ? "folder" : undefined,
			entries: disk.entries,
		};
		const readOnly = boundWith(fenceArgs(place, bare), "--ro-bind");
		expect(readOnly, "the work folder left writable").toContain(WORK);
	});

	it("grants no tree for where a command stands, only those the lane holds", () => {
		const unheld = `${LANE}/worktree-unheld`;
		const standing = { ...place, cwd: join(unheld, "lib") };
		const writable = boundWith(fenceArgs(standing, disk), "--bind");
		expect(writable, "an unheld tree granted for its cwd").not.toContain(
			unheld,
		);
		expect(
			fenceRefusesWrite(`${unheld}/a.ts`, standing, disk),
			"pi's own tools write an unheld tree",
		).toBe(true);
	});

	it("refuses pi's own tools another lane's tree and every level above its own", () => {
		const refuses = (path: string) => fenceRefusesWrite(path, place, disk);
		expect(refuses(`${OWN}/a.ts`), "its own tree").toBe(false);
		expect(refuses(`${OTHER}/a.ts`), "another lane's tree").toBe(true);
		expect(refuses(`${WORK}/lane-a`), "its lane's folder").toBe(true);
		expect(refuses(`${WORK}/planted`), "the work folder").toBe(true);
	});
});

describe("pi's own file tools in the broker's trees", () => {
	const place = placeIn(MINE);
	const refuses = (path: string) =>
		fenceRefusesWrite(path, place, DISK_WITH_TREES);

	it("write in the session's own trees", () => {
		expect(refuses(`${MINE}/a.ts`), "its own tree was refused").toBe(false);
		expect(refuses(`${HELD}/a.ts`), "a held tree was refused").toBe(false);
	});

	it("don't write in another session's tree, the folder, the records or a .git file", () => {
		expect(
			refuses(`${THEIRS}/a.ts`),
			"another session's tree was written",
		).toBe(true);
		expect(
			refuses(`${ROOT}/worktree-new`),
			"a new tree was made in the folder",
		).toBe(true);
		expect(refuses(`${RECORDS}/x.json`), "a record was written").toBe(true);
		expect(refuses(`${HELD}/.git`), "a held tree's .git file was written").toBe(
			true,
		);
	});
});

describe("the trees a session holds, from the broker's records", () => {
	let scratch = "";
	afterEach(() => {
		vi.useRealTimers();
		if (scratch) rmSync(scratch, { recursive: true, force: true });
	});

	/** A record saying `sessions` hold the tree at `path`. */
	function record(
		records: string,
		name: string,
		path: string,
		sessions: string[],
	) {
		mkdirSync(path, { recursive: true });
		writeFileSync(
			join(records, `${name}.json`),
			JSON.stringify({
				identity: { key: name },
				path,
				providerId: "git-worktree",
				sessions,
			}),
		);
	}

	// The fence answers from the records as last read, so another
	// process's write is seen once the reading it starts lands.
	it("names only the session's trees, and reads the records again once they change", async () => {
		// As it really is, as the trees come back, since TMPDIR may be a link.
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const root = join(scratch, "trees");
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		record(records, "a", join(root, "a"), ["s1"]);
		record(records, "b", join(root, "b"), ["s2"]);
		const first = brokerTrees("s1", root, records);
		expect(first.held, "s1's trees").toEqual([join(root, "a")]);
		record(records, "c", join(root, "c"), ["s1", "s2"]);
		// A later time than the first read, as a rename into the folder sets.
		utimesSync(records, new Date(), new Date(Date.now() + 5000));
		brokerTrees("s1", root, records);
		await whenRefreshed(records);
		expect(
			[...brokerTrees("s1", root, records).held].sort(),
			"a tree taken up after the first read is missing",
		).toEqual([join(root, "a"), join(root, "c")]);
	});

	it("reads a record replaced in the tick of the last read, once that read is old enough", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const root = join(scratch, "trees");
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		record(records, "a", join(root, "a"), ["s2"]);
		const now = Date.now();
		const tick = new Date(now - 1_000);
		utimesSync(records, tick, tick);
		expect(brokerTrees("s1", root, records).held, "none yet").toEqual([]);

		// Taken up by s1 too, renamed over, the folder's time as it was.
		record(scratch, "a", join(root, "a"), ["s1", "s2"]);
		renameSync(join(scratch, "a.json"), join(records, "a.json"));
		utimesSync(records, tick, tick);
		vi.setSystemTime(now + 2_001);
		brokerTrees("s1", root, records);
		await whenRefreshed(records);

		expect(
			brokerTrees("s1", root, records).held,
			"a tree taken up in the read's tick is missing",
		).toEqual([join(root, "a")]);
	});

	it("grants a room lane no held tree lying outside its own trees folder", () => {
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		// Where a link at the lane's tree name would lead: another lane's tree.
		const another = join(scratch, "another-lane", "a");
		record(records, "a", another, ["s1"]);

		const work = join(scratch, "work");

		expect(
			brokerTrees("s1", join(work, "lane", "trees"), records, work).held,
			"a room lane is granted nothing outside its own folder",
		).toEqual([]);
		expect(
			brokerTrees("s1", join(scratch, "trees"), records, undefined).held,
			"off a room the record's tree is held, as before",
		).toEqual([another]);
	});

	it("grants a room lane nothing through a real link at its own folder", () => {
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		const work = join(scratch, "work");
		// Another lane's trees, and a link standing for this lane's folder
		// that leads there. Named as written, the tree lies in this lane's
		// folder; only reading it as it really is finds it another's.
		// A real path lies below a folder only when that folder is real
		// too, so this one reading is what guards (round 000005, D).
		const theirs = join(work, "lane-b", "trees");
		mkdirSync(join(theirs, "a"), { recursive: true });
		symlinkSync(join(work, "lane-b"), join(work, "lane-a"));
		const mine = join(work, "lane-a", "trees");
		record(records, "a", join(mine, "a"), ["s1"]);

		expect(
			brokerTrees("s1", mine, records, work).held,
			"another lane's tree granted through the link",
		).toEqual([]);
		expect(
			brokerTrees("s1", theirs, records, work).held,
			"the same tree, named as it really is, is granted",
		).toEqual([join(theirs, "a")]);
	});

	// A machine may mount its trees folder elsewhere and link it in, above
	// where any fence writes (round 000008 on #2660, F18).
	it("grants a room lane its own trees through a link above the work folder", () => {
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		const mounted = join(scratch, "mounted");
		mkdirSync(join(mounted, "work", "lane-a", "trees", "a"), {
			recursive: true,
		});
		symlinkSync(mounted, join(scratch, "trees"));
		const work = join(scratch, "trees", "work");
		const mine = join(work, "lane-a", "trees");
		record(records, "a", join(mine, "a"), ["s1"]);

		expect(
			brokerTrees("s1", mine, records, work).held,
			"its own tree, read as it really is",
		).toEqual([join(mounted, "work", "lane-a", "trees", "a")]);
	});

	it("grants nothing on a room whose trees fell back out of its work folder", () => {
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const root = join(scratch, "trees");
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		record(records, "a", join(root, "a"), ["s1"]);

		const work = join(scratch, "work");

		expect(
			brokerTrees("s1", root, records, work, () => true).held,
			"a room whose trees fell home fails closed",
		).toEqual([]);
		expect(
			brokerTrees("s1", root, records, work, () => false).held,
			"a room whose trees stay home by design, as c60k's, keeps its own",
		).toEqual([join(root, "a")]);
	});

	// The one case that takes the machine's own answer: without it the
	// default could stop asking and every other case would still pass.
	it("keeps the room's work folder where none is named and the machine's disk is a room's", () => {
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		onARoom();
		// As root, for whom nothing is made: the folder is a real room's.
		vi.spyOn(process, "getuid").mockReturnValue(0);

		expect(brokerTrees("s1", join(scratch, "trees"), records).kept).toBe(
			"/world/trees/.pi-work",
		);
	});

	it("leaves the work folder unmade for root, whose folder no worker could cut in", () => {
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		const work = join(scratch, "work");
		vi.spyOn(process, "getuid").mockReturnValue(0);
		try {
			brokerTrees("s1", join(work, "lane", "trees"), records, work);
		} finally {
			vi.restoreAllMocks();
		}
		expect(existsSync(work), "the work folder left unmade for root").toBe(
			false,
		);
	});

	it("writes a standing worktree's git folder on a room only where the lane holds it", () => {
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		const work = join(scratch, "work");
		const mine = join(work, "lane-a", "trees");
		const theirs = join(work, "lane-b", "trees", "b");
		mkdirSync(theirs, { recursive: true });
		record(records, "a", join(mine, "a"), ["s1"]);
		const trees = brokerTrees("s1", mine, records, work);

		expect(lanesOwn(trees, join(mine, "a")), "its own tree").toBe(true);
		expect(lanesOwn(trees, join(mine, "a", "src")), "inside it").toBe(true);
		expect(lanesOwn(trees, theirs), "another lane's tree").toBe(false);
		expect(
			lanesOwn(trees, join(scratch, "elsewhere")),
			"outside the work folder, judged as before",
		).toBe(true);
		expect(lanesOwn({ ...trees, kept: undefined }, theirs), "off a room").toBe(
			true,
		);
	});

	it("names a room's work folder whatever the session's own trees, making it and the lane's trees first", () => {
		scratch = realpathSync(mkdtempSync(join(tmpdir(), "broker-trees-")));
		const records = join(scratch, "cut");
		mkdirSync(records, { recursive: true });
		const work = join(scratch, "work");
		const lane = join(work, "lane", "trees");

		expect(brokerTrees("s1", lane, records, work).kept).toBe(work);
		expect(existsSync(lane), "the lane's trees folder made").toBe(true);
		expect(
			brokerTrees("s1", join(scratch, "home-trees"), records, work).kept,
			"trees fallen home still keep the work folder",
		).toBe(work);
		expect(
			brokerTrees("s1", join(scratch, "trees"), records, undefined).kept,
		).toBe(undefined);
	});

	it("holds nothing for a session with no name or no records", () => {
		expect(
			brokerTrees(undefined, "/nowhere", "/nowhere/cut").held,
			"held with no session",
		).toEqual([]);
		expect(
			brokerTrees("s1", "/nowhere", "/nowhere/cut").held,
			"held with no records",
		).toEqual([]);
	});
});
