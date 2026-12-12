/**
 * Who else a machine says stands within a tree, on a made-up machine
 * whose reads fail as a real one's can: a session by its record, a
 * host's roster or the mesh, and a process by the kernel's links. A
 * provider is told a tree's work has ended on this answer and may
 * then remove the tree, so a read that fails must never read as
 * nobody, and what stands there is named so a person can end it.
 */

import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	elseStoodIn,
	type MachineReads,
} from "../../../../extensions/quest-workflow/verbs/tree-stood-in.ts";

/** The link the machine's own process namespace has. */
const HOST = "pid:[4026531836]";

/** When the cases ask: noon on 12 December 2026. */
const NOW = Date.parse("2026-12-12T12:00:00Z");

/** An hour, in milliseconds. */
const HOUR = 3_600_000;

/** An error as the kernel's reads throw it. */
function failing(code: string): Error {
	return Object.assign(new Error(code), { code });
}

let root: string;
let tree: string;
let registry: string;
let rosters: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "tree-stood-in-"));
	tree = join(root, "tree");
	registry = join(root, "sessions");
	rosters = join(root, "rosters");
	for (const folder of [tree, registry, rosters]) mkdirSync(folder);
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A process of this made-up machine, counted where it is asked from. */
const PROCESS = {
	hostId: "kestrel",
	pid: 4242,
	startToken: "t",
	bootToken: "boot-1",
	pidSpace: HOST,
};

/** What a case says of its machine beyond an idle one. */
interface Scene {
	/** The kernel's links, each a path to what it points at or the error reading it throws. */
	links?: Record<string, string | Error>;
	/** The folders that can't be listed, each with the error. */
	unlistable?: Record<string, Error>;
	/** The files that can't be read, each with the error. */
	unreadable?: Record<string, Error>;
	present?: MachineReads["present"];
	unlisted?: string;
	/** The sessions whose processes run, by id. */
	running?: readonly string[];
	/** The sessions held parked, by id. */
	parked?: readonly string[];
}

/**
 * A machine with one realm, whose records and rosters are the files
 * under the case's root and whose processes are those `links` hold
 * beside its first, which works at the root as a real one's does.
 */
function machine(scene: Scene = {}): MachineReads {
	const links: Record<string, string | Error> = {
		"/proc/1/cwd": "/",
		...scene.links,
	};
	const listing = (path: string): string[] => {
		const prefix = `${path}/`;
		const names = Object.keys(links)
			.filter((link) => link.startsWith(prefix))
			.map((link) => link.slice(prefix.length).split("/")[0] ?? "");
		return [...new Set(names)];
	};
	return {
		registries: [registry],
		unlisted: scene.unlisted,
		rosters: [rosters],
		present: scene.present ?? (async () => []),
		readdir: async (path) => {
			const fault = scene.unlistable?.[path];
			if (fault) throw fault;
			return path.startsWith("/proc") ? listing(path) : readdir(path);
		},
		readFile: async (path) => {
			const fault = scene.unreadable?.[path];
			if (fault) throw fault;
			if (!path.startsWith("/proc/")) return readFile(path, "utf8");
			const comm = links[path];
			if (typeof comm !== "string") throw failing("ENOENT");
			return comm;
		},
		readlink: async (path) => {
			const to =
				path === "/proc/self/ns/pid" ? (links[path] ?? HOST) : links[path];
			if (to instanceof Error) throw to;
			if (to === undefined) throw failing("ENOENT");
			return to;
		},
		now: () => NOW,
		booted: () => 0,
		asking: {
			probe: (process) =>
				(scene.running ?? []).some((id) => id === process.startToken)
					? "matching"
					: "gone",
			parked: (session) => (scene.parked ?? []).includes(session),
			rosters: () => ({ holds: new Map(), unread: [] }),
			host: () => "kestrel",
			space: () => HOST,
			boot: () => "boot-1",
		},
	};
}

/** Writes the record of the session `id`, opened in the tree by a process named for it. */
function record(id: string, over: Record<string, unknown> = {}): string {
	const file = join(registry, `${id}.json`);
	writeFileSync(
		file,
		JSON.stringify({
			sessionId: id,
			instanceId: id,
			cwd: join(tree, "src"),
			openedAt: new Date(NOW - 48 * HOUR).toISOString(),
			process: { ...PROCESS, startToken: id },
			...over,
		}),
	);
	return file;
}

/** A record closed `hours` ago for `reason`. */
const closed = (hours: number, reason: string) => ({
	closedAt: new Date(NOW - hours * HOUR).toISOString(),
	endReason: reason,
});

/** A conversation as a host's roster keeps it. */
const HOSTED = "01900000-0000-7000-8000-000000000001";

/** Writes the roster of the host `key`, keeping one conversation in `folder`. */
function roster(key: string, folder: string): void {
	writeFileSync(
		join(rosters, `${key}.json`),
		JSON.stringify({
			v: 1,
			key,
			sessions: [
				{
					sessionId: HOSTED,
					file: join(root, "log.jsonl"),
					cwd: folder,
					attended: false,
					since: new Date(NOW).toISOString(),
				},
			],
		}),
	);
}

/** How an answer opens where something stands in the tree. */
const STANDS =
	"this machine says something else stands within it, whoever's quest it is: ";

/** How an answer opens where the machine couldn't be read. */
const UNSAID = "this machine couldn't say who else stands within it: ";

describe("who else a machine says stands within a tree", () => {
	it("says nobody where no session's folder and no process's link lies in it", async () => {
		record("sess-elsewhere", { cwd: join(root, "elsewhere") });
		const reads = machine({
			links: { "/proc/4242/cwd": join(root, "elsewhere") },
			running: ["sess-elsewhere"],
		});

		expect(await elseStoodIn(tree, reads)).toBeUndefined();
	});

	it.each([
		["cwd", "works in it"],
		["exe", "runs a program kept in it"],
		["fd/7", "holds a file of it open"],
	])(
		"names a process whose %s link lies in it, by its number, its program and what it does there",
		async (link, does) => {
			const reads = machine({
				links: {
					[`/proc/4242/${link}`]: join(tree, "src", "held"),
					"/proc/4242/comm": "bash\n",
				},
			});

			expect(await elseStoodIn(tree, reads)).toBe(
				`${STANDS}process 4242 (bash), which ${does}. Once it has ended, releasing the tree again tells its provider`,
			);
		},
	);

	it("names a process by its number alone once it has ended since its link was read", async () => {
		const reads = machine({ links: { "/proc/4242/cwd": tree } });

		expect(await elseStoodIn(tree, reads)).toContain(
			"process 4242, which works in it.",
		);
	});

	it("takes no folder beside the tree whose name only starts as the tree's does", async () => {
		record("sess-beside", { cwd: `${tree}-copy` });
		const reads = machine({
			links: { "/proc/4242/cwd": `${tree}-copy` },
			running: ["sess-beside"],
			present: async () => [{ session: "sess-there", cwd: `${tree}-copy` }],
		});

		expect(await elseStoodIn(tree, reads)).toBeUndefined();
	});

	it.each([
		[
			"a pi here runs it",
			{},
			{ running: ["sess-cell"] },
			"a pi here runs this session and writes its log by name",
		],
		[
			"a holder keeps it parked",
			closed(72, "parked"),
			{ parked: ["sess-cell"] },
			"this session is held parked here, and its holder starts it again by its log's path",
		],
		[
			"its record names no process, so nothing can be told of it",
			{ process: undefined },
			{},
			"its record here names no process",
		],
		[
			"it was lost an hour ago, which a restore brings back",
			closed(1, "died"),
			{},
			"nobody closed it, or it was lost or parked within the day, and a restore or a wake brings it back to its folder",
		],
		[
			"it parked an hour ago and its marker is gone, as after a boot",
			closed(1, "parked"),
			{},
			"nobody closed it, or it was lost or parked within the day, and a restore or a wake brings it back to its folder",
		],
	])(
		"names a session of any quest whose record names a folder in it, where %s",
		async (_, over, scene, why) => {
			record("sess-cell", over);

			expect(await elseStoodIn(tree, machine(scene))).toBe(
				`${STANDS}session sess-cell, whose folder lies in it (${why}). Once it has ended, releasing the tree again tells its provider`,
			);
		},
	);

	it("names a session whose log's folder is elsewhere and whose pi runs in the tree", async () => {
		record("sess-cell", { cwd: join(root, "elsewhere"), ranIn: tree });

		expect(
			await elseStoodIn(tree, machine({ running: ["sess-cell"] })),
		).toContain("session sess-cell, whose folder lies in it");
	});

	it.each([
		["its own pi wrote that it quit", closed(1, "quit")],
		["it was lost two days ago", closed(48, "died")],
		[
			"it parked three days ago and no holder keeps it, as one ended for good while parked",
			closed(72, "parked"),
		],
	])(
		"says nobody of a session whose record names a folder in it, where %s",
		async (_, over) => {
			record("sess-cell", over);

			expect(await elseStoodIn(tree, machine())).toBeUndefined();
		},
	);

	it("names a conversation a host's roster keeps with its folder in it", async () => {
		roster("work-background", join(tree, "src"));

		expect(await elseStoodIn(tree, machine())).toBe(
			`${STANDS}session ${HOSTED}, which a pi host keeps on its roster with its folder in it. Once it has ended, releasing the tree again tells its provider`,
		);
	});

	it("names a session on the mesh now with its folder in it, and none whose folder is elsewhere or unsaid", async () => {
		const reads = machine({
			present: async () => [
				{ session: "sess-cell", cwd: tree },
				{ session: "sess-elsewhere", cwd: root },
				{ session: "sess-unsaid" },
			],
		});

		expect(await elseStoodIn(tree, reads)).toBe(
			`${STANDS}session sess-cell, on the mesh now with its folder in it. Once it has ended, releasing the tree again tells its provider`,
		);
	});

	it("names a session found by its record, its roster and the mesh once, and walks no process once one stands", async () => {
		record(HOSTED);
		roster("work-background", tree);
		const walked: string[] = [];
		const reads = machine({
			running: [HOSTED],
			present: async () => [{ session: HOSTED, cwd: tree }],
		});
		const listed = reads.readdir;
		reads.readdir = async (path) => {
			walked.push(path);
			return listed(path);
		};

		const said = await elseStoodIn(tree, reads);

		expect(said?.split(`session ${HOSTED}`).length, "times it is named").toBe(
			2,
		);
		expect(said).toContain("Once it has ended");
		expect(walked).not.toContain("/proc");
	});

	it("names the first four of what stands in it and counts the rest", async () => {
		const reads = machine({
			links: Object.fromEntries(
				[11, 12, 13, 14, 15, 16].map((pid) => [`/proc/${pid}/cwd`, tree]),
			),
		});

		expect(await elseStoodIn(tree, reads)).toBe(
			`${STANDS}process 11, which works in it; process 12, which works in it; process 13, which works in it; process 14, which works in it; and 2 more. Once each has ended, releasing the tree again tells its provider`,
		);
	});

	it("asks by the tree's real path, which is what the kernel names a folder by", async () => {
		const link = join(root, "link");
		symlinkSync(tree, link);
		const reads = machine({ links: { "/proc/4242/cwd": tree } });

		expect(await elseStoodIn(link, reads)).toContain("process 4242");
	});
});

describe("a machine that can't be read whole", () => {
	it.each<[string, () => Scene, () => string]>([
		[
			"its processes are seen from a pid namespace of its own",
			() => ({ links: { "/proc/self/ns/pid": "pid:[4026532000]" } }),
			() =>
				"this machine's processes couldn't be read whole, as they can't from a pid namespace of its own on a room or in a fence",
		],
		[
			"a process's link fails for a reason that is no ending of it",
			() => ({ links: { "/proc/4242/cwd": failing("EMFILE") } }),
			() =>
				"this machine's processes couldn't be read whole, as they can't from a pid namespace of its own on a room or in a fence",
		],
		[
			"a realm's session records can't be listed",
			() => ({ unlistable: { [registry]: failing("EACCES") } }),
			() => `the session records at ${registry} couldn't be listed (EACCES)`,
		],
		[
			"a session's record can't be read",
			() => ({
				unreadable: { [record("sess-cell")]: failing("EIO") },
			}),
			() =>
				`the session record ${join(registry, "sess-cell.json")} couldn't be read (EIO)`,
		],
		[
			"the realms couldn't all be named",
			() => ({ unlisted: "a realm is a link" }),
			() =>
				"the realms this machine keeps sessions for couldn't all be named (a realm is a link)",
		],
	])("says so, and never nobody, where %s", async (_, scene, why) => {
		expect(await elseStoodIn(tree, machine(scene()))).toBe(`${UNSAID}${why()}`);
	});

	it.each([
		["is no record this harness reads", "{}", "is none this harness reads"],
		["is cut short", "{", "couldn't be read ("],
	])(
		"says so where a session's record %s, naming its file",
		async (_, text, why) => {
			const file = join(registry, "sess-odd.json");
			writeFileSync(file, text);

			const said = await elseStoodIn(tree, machine());

			expect(said).toContain(`${UNSAID}the session record ${file} ${why}`);
		},
	);

	it("says so where a host's roster is none this harness reads", async () => {
		writeFileSync(join(rosters, "work-background.json"), "{}");

		expect(await elseStoodIn(tree, machine())).toBe(
			`${UNSAID}a host's roster at ${rosters} couldn't be read (work-background.json)`,
		);
	});

	it("says so where the sessions on the mesh can't be listed", async () => {
		const reads = machine({
			present: () => Promise.reject(new Error("the node hung")),
		});

		expect(await elseStoodIn(tree, reads)).toBe(
			`${UNSAID}the sessions on the mesh couldn't be listed (the node hung)`,
		);
	});

	it("takes a realm with no session records, and a record gone since it was listed, as nobody's", async () => {
		rmSync(registry, { recursive: true });
		const gone = machine({
			unreadable: { [join(registry, "sess-gone.json")]: failing("ENOENT") },
		});
		const listed = gone.readdir;
		gone.readdir = async (path) =>
			path === registry ? ["sess-gone.json"] : listed(path);

		expect(await elseStoodIn(tree, machine())).toBeUndefined();
		expect(await elseStoodIn(tree, gone)).toBeUndefined();
	});

	it("names what stands in it before what couldn't be read, since one found is enough", async () => {
		record("sess-cell");
		const reads = machine({
			running: ["sess-cell"],
			unlisted: "a realm is a link",
		});

		expect(await elseStoodIn(tree, reads)).toContain(
			`${STANDS}session sess-cell`,
		);
	});
});
