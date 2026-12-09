import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	cacheDir,
	configDir,
	dataDir,
	MACHINE_DISK,
	questsDir,
	type RoomDisk,
	roomShared,
	sessionsDir,
	sharedQuestsRoot,
	standsThere,
	stateDir,
	treesFellHome,
	workDir,
} from "../../../lib/internal/paths.ts";
import {
	cutTreeDir,
	treeRecordDir,
} from "../../../lib/internal/work-records.ts";

interface XdgCase {
	name: string;
	fn: (slug: string) => string;
	envVar: string;
	defaultSegments: string[];
}

const CASES: XdgCase[] = [
	{
		name: "configDir",
		fn: configDir,
		envVar: "XDG_CONFIG_HOME",
		defaultSegments: [".config"],
	},
	{
		name: "dataDir",
		fn: dataDir,
		envVar: "XDG_DATA_HOME",
		defaultSegments: [".local", "share"],
	},
	{
		name: "stateDir",
		fn: stateDir,
		envVar: "XDG_STATE_HOME",
		defaultSegments: [".local", "state"],
	},
	{
		name: "cacheDir",
		fn: cacheDir,
		envVar: "XDG_CACHE_HOME",
		defaultSegments: [".cache"],
	},
];

for (const { name, fn, envVar, defaultSegments } of CASES) {
	describe(name, () => {
		let original: string | undefined;

		beforeEach(() => {
			original = process.env[envVar];
		});

		afterEach(() => {
			if (original === undefined) delete process.env[envVar];
			else process.env[envVar] = original;
		});

		it(`scopes the slug under pi/agentic-harness.pi/ when ${envVar} is set`, () => {
			// Two pi packages on the same machine must not
			// share these directories. The
			// agentic-harness.pi segment is the boundary
			// that keeps them apart.
			process.env[envVar] = "/var/xdg-test";
			expect(fn("quest-workflow")).toBe(
				"/var/xdg-test/pi/agentic-harness.pi/quest-workflow",
			);
		});

		it(`falls back to the spec default when ${envVar} is unset`, () => {
			delete process.env[envVar];
			expect(fn("quest-workflow")).toBe(
				join(
					homedir(),
					...defaultSegments,
					"pi",
					"agentic-harness.pi",
					"quest-workflow",
				),
			);
		});

		it(`treats ${envVar}="" the same as unset`, () => {
			// An empty value must not yield a cwd-relative
			// path. Per the XDG spec, empty == unset.
			process.env[envVar] = "";
			expect(fn("quest-workflow")).toBe(
				join(
					homedir(),
					...defaultSegments,
					"pi",
					"agentic-harness.pi",
					"quest-workflow",
				),
			);
		});

		it("isolates one consumer from its siblings", () => {
			process.env[envVar] = "/var/xdg-test";
			const a = fn("quest-workflow");
			const b = fn("people");
			expect(a).not.toBe(b);
			expect(a).toMatch(/\/quest-workflow$/);
			expect(b).toMatch(/\/people$/);
		});
	});
}

describe("XDG kinds do not collide", () => {
	// All four kinds for the same slug must land in
	// distinct directories. A consumer that writes a cache
	// file must not stomp on its data file just because
	// the user did not set their XDG vars.

	const kept = new Map<string, string | undefined>();

	beforeEach(() => {
		for (const { envVar } of CASES) {
			kept.set(envVar, process.env[envVar]);
			delete process.env[envVar];
		}
	});

	// Left unset, the tests after these would read the real home's
	// folders, and on a cloud room the node's real quest store.
	afterEach(() => {
		for (const [envVar, value] of kept) {
			if (value === undefined) delete process.env[envVar];
			else process.env[envVar] = value;
		}
	});

	it("produces distinct directories for the same slug across kinds", () => {
		const paths = new Set<string>();
		for (const { fn } of CASES) paths.add(fn("quest-workflow"));
		expect(paths.size).toBe(CASES.length);
	});
});

describe("questsDir", () => {
	let original: string | undefined;

	beforeEach(() => {
		original = process.env.PI_QUESTS_ROOT;
	});

	afterEach(() => {
		if (original === undefined) delete process.env.PI_QUESTS_ROOT;
		else process.env.PI_QUESTS_ROOT = original;
	});

	it("keeps quests in the data folder when no store is named", () => {
		delete process.env.PI_QUESTS_ROOT;
		expect(questsDir()).toBe(join(dataDir("quest-workflow"), "quests"));
	});

	it("keeps quests where PI_QUESTS_ROOT names, as a room's shared store", () => {
		// A cloud room's node and its sessions run as two accounts, so the
		// room names one folder both reach rather than either's home.
		process.env.PI_QUESTS_ROOT = "/world/node/share/quests";
		expect(questsDir()).toBe("/world/node/share/quests");
	});

	// 9R6RA6, 2 December: a room whose image names no store still finds
	// the quests a spawn shared to it, where its node keeps them.
	it("finds a room's node store where its image names none", () => {
		delete process.env.PI_QUESTS_ROOT;
		const sandbox = process.env.XDG_DATA_HOME;
		process.env.XDG_DATA_HOME = join(homedir(), ".local", "share");
		const room =
			"/world/node/share/pi/agentic-harness.pi/quest-workflow/quests";
		const asked: string[] = [];
		const onRoom = (path: string) => {
			asked.push(path);
			return path === room;
		};
		expect(sharedQuestsRoot(onRoom)).toBe(room);
		expect(asked).toEqual([room]);
		expect(
			sharedQuestsRoot(() => false),
			"off a room",
		).toBeUndefined();
		process.env.PI_QUESTS_ROOT = "/named/quests";
		expect(sharedQuestsRoot(onRoom), "a named store first").toBe(
			"/named/quests",
		);
		delete process.env.PI_QUESTS_ROOT;
		process.env.XDG_DATA_HOME = "/a/test/of/its/own";
		expect(
			sharedQuestsRoot(onRoom),
			"a data folder of its own keeps its quests apart",
		).toBeUndefined();
		if (sandbox === undefined) delete process.env.XDG_DATA_HOME;
		else process.env.XDG_DATA_HOME = sandbox;
	});

	// 1OGSE7's round 000006 on #2657: root, another realm and an
	// unreadable store each read differently from a room's own session.
	it("leaves a room's store to its own sessions, and fails loudly where it can't be read", () => {
		delete process.env.PI_QUESTS_ROOT;
		const was = {
			data: process.env.XDG_DATA_HOME,
			realm: process.env.MYCELIUM_REALM,
			home: process.env.PI_HOME_REALM,
		};
		process.env.XDG_DATA_HOME = join(homedir(), ".local", "share");
		delete process.env.MYCELIUM_REALM;
		const room =
			"/world/node/share/pi/agentic-harness.pi/quest-workflow/quests";
		const onRoom = (path: string) => path === room;
		try {
			expect(sharedQuestsRoot(onRoom, 1001), "the room's worker").toBe(room);
			expect(sharedQuestsRoot(onRoom, 0), "root").toBeUndefined();
			process.env.MYCELIUM_REALM = "test-other";
			process.env.PI_HOME_REALM = "work";
			expect(sharedQuestsRoot(onRoom, 1001), "another realm").toBeUndefined();
			delete process.env.MYCELIUM_REALM;
			const refused = mkdtempSync(join(tmpdir(), "refused-"));
			const within = join(refused, "store");
			mkdirSync(within);
			chmodSync(refused, 0o000);
			try {
				const canRead = process.getuid?.() === 0;
				if (!canRead) {
					expect(
						standsThere(within),
						"a store that can't be read still stands",
					).toBe(true);
				}
				expect(
					standsThere(join(tmpdir(), "no-such-store-here")),
					"a store that is not there does not stand",
				).toBe(false);
			} finally {
				chmodSync(refused, 0o700);
				rmSync(refused, { recursive: true, force: true });
			}
		} finally {
			for (const [name, value] of [
				["XDG_DATA_HOME", was.data],
				["MYCELIUM_REALM", was.realm],
				["PI_HOME_REALM", was.home],
			] as const) {
				if (value === undefined) delete process.env[name];
				else process.env[name] = value;
			}
		}
	});
});

// PUR3W9, 2 December: on rooms before c60k a lane's home is memory,
// and the trees and unpushed commits it kept there went with it.
describe("workDir", () => {
	const kept = {
		home: process.env.HOME,
		state: process.env.XDG_STATE_HOME,
		named: process.env.PI_WORK_ROOT,
		realm: process.env.MYCELIUM_REALM,
		sandbox: process.env.PI_SANDBOX,
	};
	let home = "";

	// A home of the test's own, its state folder where a room's own
	// session keeps it: never the real one, whose lane id a live lane on
	// a room names its trees by (1OGSE7's round 000005 on #2660, B).
	beforeEach(() => {
		home = mkdtempSync(join(tmpdir(), "work-dir-home-"));
		process.env.HOME = home;
		process.env.XDG_STATE_HOME = join(home, ".local", "state");
		delete process.env.PI_WORK_ROOT;
		delete process.env.MYCELIUM_REALM;
		// A room's own sessions run in the fence, which covers the work folder.
		process.env.PI_SANDBOX = "fence";
	});

	afterEach(() => {
		rmSync(home, { recursive: true, force: true });
		for (const [name, value] of [
			["PI_SANDBOX", kept.sandbox],
			["HOME", kept.home],
			["XDG_STATE_HOME", kept.state],
			["PI_WORK_ROOT", kept.named],
			["MYCELIUM_REALM", kept.realm],
		] as const) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
	});

	/**
	 * A room whose folders all stand, its home on device `home`, with
	 * links at `links`, for the lane whose id is `id`.
	 */
	const room = (
		home: number,
		folders = true,
		links: readonly string[] = [],
		id = "lane-a",
	): RoomDisk => ({
		deviceOf: (path) =>
			path === "/world" ? 2064 : path === homedir() ? home : undefined,
		isFolder: (path) =>
			folders && ["/world/world.git/objects", "/world/trees"].includes(path),
		stands: (path) => links.includes(path),
		laneId: () => id,
	});
	const lane = "/world/trees/.pi-work/lane-a";
	/** The work tool's own folder in the test's home. */
	const own = () =>
		join(homedir(), ".local", "state", "pi", "agentic-harness.pi", "work");

	it("keeps the work tool's own on a room's disk when the home lies off it", () => {
		expect(workDir(room(2050), 1001)).toBe(lane);
	});

	it("gives each lane a folder of its own, so no lane is handed another's tree", () => {
		expect(workDir(room(2050, true, [], "lane-b"), 1001)).toBe(
			"/world/trees/.pi-work/lane-b",
		);
	});

	it("keeps the lane's id in its home, the same at every ask", () => {
		const disk = { ...room(2050), laneId: MACHINE_DISK.laneId };
		const first = workDir(disk, 1001);

		expect(first).toMatch(/^\/world\/trees\/\.pi-work\/[0-9a-f-]{36}$/);
		expect(workDir(disk, 1001), "the same id again").toBe(first);
		expect(
			readFileSync(join(stateDir("work"), "lane-id"), "utf8").trim(),
			"kept beside the records",
		).toBe(first.split("/").at(-1));
		expect(stateDir("work").startsWith(`${home}/`), "in the test's home").toBe(
			true,
		);
	});

	it("keeps it at home when the lane has no id to name its folder by", () => {
		expect(workDir({ ...room(2050), laneId: () => undefined }, 1001)).toBe(
			own(),
		);
	});

	it("keeps it at home where a link stands for the work folder, the lane's or its trees", () => {
		for (const link of ["/world/trees/.pi-work", lane, join(lane, "trees")]) {
			expect(workDir(room(2050, true, [link]), 1001), link).toBe(own());
		}
	});

	it("moves only the trees, leaving their records where the fence lays them read-only", () => {
		process.env.PI_WORK_ROOT = "/named/work";
		expect(cutTreeDir()).toBe(join("/named/work", "trees"));
		expect(treeRecordDir()).toBe(join(own(), "cut"));
	});

	it("keeps it at home where the home is on the room's disk, or off a room", () => {
		expect(workDir(room(2064), 1001), "c60k's home on World's disk").toBe(
			own(),
		);
		expect(workDir(room(2050, false), 1001), "no room").toBe(own());
		expect(workDir(room(2050), 0), "root").toBe(own());
	});

	it("keeps them at home for a session no fence of bubblewrap's covers", () => {
		// Landlock only grants, so a machine's grant of the trees folder
		// would reach every lane's trees (round 000008 on #2660, A).
		for (const sandbox of ["strict", "off"]) {
			process.env.PI_SANDBOX = sandbox;
			expect(workDir(room(2050), 1001), sandbox).toBe(own());
			expect(
				treesFellHome({ ...room(2050), laneId: () => undefined }, 1001),
				`${sandbox}: kept home by design`,
			).toBe(false);
		}
		delete process.env.PI_SANDBOX;
		expect(workDir(room(2050), 1001), "none asked").toBe(own());
	});

	it("replaces a torn lane id with a whole one", () => {
		// A full memory home once left an empty id, which named no folder
		// for good (round 000008 on #2660, F10).
		mkdirSync(stateDir("work"), { recursive: true });
		writeFileSync(join(stateDir("work"), "lane-id"), "");
		const id = MACHINE_DISK.laneId();

		expect(id).toMatch(/^[0-9a-f-]{36}$/);
		expect(MACHINE_DISK.laneId(), "kept").toBe(id);
		expect(readdirSync(stateDir("work")), "nothing left beside it").toEqual([
			"lane-id",
		]);
	});

	it.skipIf(process.getuid?.() === 0)(
		"judges a room marker it can't read a folder, so the room stays one",
		() => {
			// Read as no room, every fence would leave the work folder
			// writable (round 000008 on #2660, C).
			const shut = join(home, "shut");
			mkdirSync(join(shut, "inside"), { recursive: true });
			chmodSync(shut, 0o000);
			try {
				expect(
					MACHINE_DISK.isFolder(join(shut, "inside")),
					"a folder inside a shut one still reads as a folder",
				).toBe(true);
			} finally {
				chmodSync(shut, 0o700);
			}
			expect(MACHINE_DISK.isFolder(join(home, "none")), "not there").toBe(
				false,
			);
		},
	);

	it("says the trees fell home only where they belong in the work folder", () => {
		const noId = { ...room(2050), laneId: () => undefined };
		expect(treesFellHome(noId, 1001), "kept home for want of an id").toBe(true);
		expect(
			treesFellHome(room(2050, true, [lane]), 1001),
			"kept home by a link",
		).toBe(true);
		expect(treesFellHome(room(2050), 1001), "in the work folder").toBe(false);
		expect(treesFellHome(room(2064), 1001), "c60k, home by design").toBe(false);
		expect(treesFellHome(noId, 0), "root").toBe(false);
		process.env.PI_WORK_ROOT = "/named/work";
		expect(treesFellHome(noId, 1001), "a folder the machine named").toBe(false);
	});

	// Read as no room, its trees would be granted from home on a room
	// whose work folder they belong in (round 000008 on #2660, C).
	it("fails closed where the disk can't say whose the home is", () => {
		const unread = { ...room(2050), deviceOf: () => undefined };

		expect(workDir(unread, 1001), "cut at home").toBe(own());
		expect(treesFellHome(unread, 1001), "and granted none").toBe(true);
	});

	// Before c60k a room's trees folder was root's, and every cut in a
	// work folder the worker couldn't make failed (round 000008, F15).
	it("keeps them at home, granted, where the worker can't make its work folder", () => {
		const made: string[] = [];
		const shut = {
			...room(2050),
			makesIn: (folder: string) => {
				made.push(folder);
				return false;
			},
		};

		expect(workDir(shut, 1001)).toBe(own());
		expect(treesFellHome(shut, 1001), "home by design").toBe(false);
		expect(made, "asked where the work folder goes").toContain("/world/trees");
		expect(
			workDir({ ...room(2050), makesIn: () => true }, 1001),
			"made where it may be",
		).toBe(lane);
	});

	it("keeps apart where a folder of its own is named", () => {
		process.env.PI_WORK_ROOT = "/named/work";
		expect(workDir(room(2050), 1001), "named first").toBe("/named/work");
		delete process.env.PI_WORK_ROOT;
		process.env.XDG_STATE_HOME = "/a/test/of/its/own";
		expect(workDir(room(2050), 1001), "a state folder of its own").toBe(
			join("/a/test/of/its/own", "pi", "agentic-harness.pi", "work"),
		);
	});
});

describe("the folders a room's sessions share", () => {
	const STORE = "/world/world.git/objects";
	const TREES = "/world/trees";

	it("are its trees folder, World's store and where its arrivals make trees and put a returning session's earlier one aside, on a disk that holds both", () => {
		expect(
			roomShared({ isFolder: (path) => [STORE, TREES].includes(path) }),
		).toEqual({
			trees: TREES,
			store: "/world/world.git",
			making: "/world/trees/.pi-work/.arriving",
			aside: "/world/trees/.pi-work/.returned",
		});
	});

	it.each([STORE, TREES])("are none on a disk without %s", (missing) => {
		expect(
			roomShared({ isFolder: (path) => path !== missing }),
		).toBeUndefined();
	});
});

describe("sessionsDir", () => {
	it("resolves the pi session store under the home dir", () => {
		expect(sessionsDir("/home/u")).toBe(
			join("/home/u", ".pi", "agent", "sessions"),
		);
	});
});
