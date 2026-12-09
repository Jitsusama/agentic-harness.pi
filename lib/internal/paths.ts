/**
 * XDG-conformant path resolution for this pi package.
 *
 * Extensions and libraries in this package persist artifacts
 * to four kinds of locations: configuration, data, state and
 * cache. The XDG Base Directory Specification defines a home
 * for each, with an environment variable override and a
 * per-user default under `$HOME`.
 *
 *     kind     env var              default
 *     -----    ----------------     ----------------------
 *     config   XDG_CONFIG_HOME      ~/.config
 *     data     XDG_DATA_HOME        ~/.local/share
 *     state    XDG_STATE_HOME       ~/.local/state
 *     cache    XDG_CACHE_HOME       ~/.cache
 *
 * Every consumer in this package gets a path scoped under
 * `<xdg-root>/pi/agentic-harness.pi/<slug>/`. The `pi/`
 * segment is shared across all pi packages; the
 * `agentic-harness.pi/` segment scopes to this package; the
 * trailing `<slug>` segment isolates one consumer (an
 * extension or a library) from its siblings.
 *
 * Per the XDG spec, an empty environment variable is treated
 * identically to an unset one. Otherwise `join("", ...)`
 * would silently yield a cwd-relative path and write files
 * next to wherever the user happened to be standing.
 *
 * A few consumers keep what belongs to a realm rather than to the
 * machine: the quest store and its records, the mesh, and the steer
 * inboxes. A session in a realm other than its machine's home realm
 * finds theirs under `<xdg-root>/pi/agentic-harness.pi/realms/<name>/`
 * (see machine/realm.ts); everything else is the machine's, whichever
 * realm asks.
 *
 * None of these helpers create the directory. Callers are
 * responsible for `mkdir -p` when they first write.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
	accessSync,
	constants,
	linkSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { homedir, platform } from "node:os";
import { dirname, join } from "node:path";
import { realmSegments } from "./machine/realm.ts";

/** Brand string used to scope paths to this pi package. */
const PACKAGE_DIR = "agentic-harness.pi";

/** Per-XDG-kind environment variables and default suffixes. */
const XDG_TABLE = {
	config: {
		envVar: "XDG_CONFIG_HOME",
		defaultSuffix: [".config"],
	},
	data: {
		envVar: "XDG_DATA_HOME",
		defaultSuffix: [".local", "share"],
	},
	state: {
		envVar: "XDG_STATE_HOME",
		defaultSuffix: [".local", "state"],
	},
	cache: {
		envVar: "XDG_CACHE_HOME",
		defaultSuffix: [".cache"],
	},
} as const;

type XdgKind = keyof typeof XDG_TABLE;

/**
 * The consumers whose folders are the realm's own: what one realm's
 * sessions say to each other, the quests they work and the person's
 * words to them. The machine queue, trees, reviews and caches stay the
 * machine's, since both realms share its cores and disk.
 */
const REALM_SLUGS: ReadonlySet<string> = new Set([
	"quest-workflow",
	"mesh-workflow",
	"steer",
	"moves",
	"own-lines",
]);

function xdgRoot(kind: XdgKind): string {
	const { envVar, defaultSuffix } = XDG_TABLE[kind];
	const override = process.env[envVar];
	return override && override.length > 0
		? override
		: join(homedir(), ...defaultSuffix);
}

function xdgPath(kind: XdgKind, slug: string): string {
	const realm = REALM_SLUGS.has(slug) ? realmSegments() : [];
	return join(xdgRoot(kind), "pi", PACKAGE_DIR, ...realm, slug);
}

/**
 * A realm's own folder for `slug` in every realm this machine keeps one
 * for, the home realm's first. For what the machine has once and any
 * realm's sessions may hold, as a work tree is: counting only its own
 * realm's quests and sessions, a sweep in one realm would take another
 * realm's trees as nobody's.
 */
export function everyRealmsDir(kind: "data" | "state", slug: string): string[] {
	const root = join(xdgRoot(kind), "pi", PACKAGE_DIR);
	let others: string[] = [];
	try {
		others = readdirSync(join(root, "realms"), { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => join(root, "realms", entry.name, slug))
			.sort();
	} catch {
		// No other realm has kept anything here.
	}
	return [join(root, slug), ...others];
}

/**
 * Why `everyRealmsDir` may not have named every realm, or nothing: it
 * reads a realms folder it can't list as holding none, and passes over
 * a realm reached through a link. For a reader that must see every
 * realm or none, as the sweep outside the hosts reading their claims.
 */
export function whyRealmsUnlisted(kind: "data" | "state"): string | undefined {
	const realms = join(xdgRoot(kind), "pi", PACKAGE_DIR, "realms");
	try {
		// A machine that never kept another realm has no realms folder; one
		// that is a link to nothing may lead to realms elsewhere.
		if (lstatSync(realms, { throwIfNoEntry: false }) === undefined)
			return undefined;
		const linked = readdirSync(realms, { withFileTypes: true }).find((entry) =>
			entry.isSymbolicLink(),
		);
		return linked === undefined
			? undefined
			: `${join(realms, linked.name)} is a link, which no realm's reading follows`;
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		return `the realms at ${realms} can't be looked at: ${why}`;
	}
}

/** The variable naming the agents' runtime folder outright, set by a Mac's host start. */
export const AGENTS_RUNTIME_ENV = "AGENTS_RUNTIME_DIR";

/** A Mac's account folders, by getconf's name for each, once it has named one. */
const darwinFolders = new Map<string, string>();

/**
 * How long getconf may take to name a folder: it answers in a few
 * milliseconds, and a host or session asking waits on it.
 */
const GETCONF_MS = 2000;

/**
 * How long a getconf that couldn't answer is let be before it is asked
 * again: each ask can hold its caller for {@link GETCONF_MS}, and the
 * runtime folder is read on every socket a session looks for.
 */
export const GETCONF_AGAIN_MS = 30_000;

/** When getconf last couldn't name each folder, by its name. */
const darwinMisses = new Map<string, number>();

/**
 * A Mac account's folder getconf names, or nothing when it won't say.
 * Apple's own getconf, as the fence asks it, since a profile's earlier on
 * PATH may not know the name. An answer is kept for good; a getconf that
 * couldn't start, under load, is asked again once
 * {@link GETCONF_AGAIN_MS} has passed, rather than leaving a long-lived
 * session with no runtime folder until it restarts, or holding every
 * caller in the meantime. A miss dated after now, by a clock stepped
 * back, is taken as old. A getconf that never answers so costs one
 * {@link GETCONF_MS} hold a name every {@link GETCONF_AGAIN_MS}, a
 * bound accepted for a folder no session can work without.
 */
function darwinFolder(name: string): string | undefined {
	const kept = darwinFolders.get(name);
	if (kept !== undefined) return kept;
	const missed = darwinMisses.get(name);
	const since = missed === undefined ? undefined : Date.now() - missed;
	if (since !== undefined && since >= 0 && since < GETCONF_AGAIN_MS) {
		return undefined;
	}
	try {
		const folder = execFileSync("/usr/bin/getconf", [name], {
			encoding: "utf8",
			timeout: GETCONF_MS,
		}).trim();
		if (folder) {
			darwinFolders.set(name, folder);
			return folder;
		}
	} catch {
		// The system won't say now, so there is no such folder to name yet.
	}
	darwinMisses.set(name, Date.now());
	return undefined;
}

/**
 * The login's own runtime folder, for sockets and queues:
 * `AGENTS_RUNTIME_DIR` when set, then `XDG_RUNTIME_DIR`, or on a Mac,
 * which has neither, the account's cache folder. Its temporary folder
 * held them before, but a fenced command's `TMPDIR` is hidden there, and
 * so the sockets with it. `XDG_RUNTIME_DIR` goes with the login, but a
 * Mac's cache folder outlasts a reboot, so what reads it sets aside what
 * came before the boot: the queue a job asked before it, a client a
 * node's socket bound before the one in the folder it moved from.
 * Nothing where none is known.
 */
export function runtimeDir(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	if (env[AGENTS_RUNTIME_ENV]) return env[AGENTS_RUNTIME_ENV];
	if (env.XDG_RUNTIME_DIR) return env.XDG_RUNTIME_DIR;
	if (platform() !== "darwin") return undefined;
	return darwinFolder("DARWIN_USER_CACHE_DIR");
}

/**
 * Where a Mac kept the runtime folder before it moved to the cache
 * folder, the account's temporary folder, for a client to try for one
 * release while a daemon started on the old code still serves there.
 * Nothing off a Mac, where `XDG_RUNTIME_DIR` names it, where it is the
 * same folder, or where `AGENTS_RUNTIME_DIR` names a folder other than
 * the cache folder, as a sandbox does, which no daemon on the old code
 * served. It goes, with the node lookups that try it, once a Mac's node
 * and hosts have each restarted on a release that has it and mycelium's
 * own Mac default is the cache folder too.
 */
export function formerRuntimeDir(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	if (env.XDG_RUNTIME_DIR || platform() !== "darwin") return undefined;
	const named = env[AGENTS_RUNTIME_ENV];
	if (named && !sameFolder(named, darwinFolder("DARWIN_USER_CACHE_DIR")))
		return undefined;
	const former = darwinFolder("DARWIN_USER_TEMP_DIR");
	return sameFolder(former, runtimeDir(env)) ? undefined : former;
}

/** Whether two folders are one, a trailing slash or none. */
function sameFolder(
	one: string | undefined,
	other: string | undefined,
): boolean {
	return (
		one !== undefined &&
		other !== undefined &&
		join(one, ".") === join(other, ".")
	);
}

/**
 * Resolve the pi session store directory, where pi writes one
 * JSONL log per session under a cwd-encoded subdirectory. Pi
 * keeps this at `~/.pi/agent/sessions`; the home is injectable
 * for testing.
 */
export function sessionsDir(home = homedir()): string {
	return join(home, ".pi", "agent", "sessions");
}

/**
 * Resolve the single package-level configuration file shared
 * by every extension in this package. Unlike {@link configDir}
 * this is not scoped to a consumer slug: it is one file whose
 * sections are keyed by slug. Honours `XDG_CONFIG_HOME`; falls
 * back to `~/.config`. The env and home are injectable so the
 * loader can be tested without mutating the process env.
 */
export function packageConfigPath(
	env: NodeJS.ProcessEnv = process.env,
	home = homedir(),
): string {
	const override = env.XDG_CONFIG_HOME;
	const root =
		override && override.length > 0 ? override : join(home, ".config");
	return join(root, "pi", PACKAGE_DIR, "config.json");
}

/**
 * Resolve the on-disk configuration directory for one
 * consumer in this package. Use for user-editable
 * configuration files. Honours `XDG_CONFIG_HOME`; falls back
 * to `~/.config`.
 */
export function configDir(slug: string): string {
	return xdgPath("config", slug);
}

/**
 * Resolve the on-disk data directory for one consumer in
 * this package. Use for user-visible durable artifacts
 * (people registry, quest tree, content the user might
 * browse or back up). Honours `XDG_DATA_HOME`; falls back
 * to `~/.local/share`.
 */
export function dataDir(slug: string): string {
	return xdgPath("data", slug);
}

/**
 * Where a cloud room's node keeps the quests a spawn shares to it. The
 * node and the room's sessions run as two accounts, so a quest given to
 * the room lands here rather than in the session's own home.
 */
const ROOM_QUESTS_ROOT =
	"/world/node/share/pi/agentic-harness.pi/quest-workflow/quests";

/**
 * The quest store this machine shares with its node, when it has one:
 * the folder `PI_QUESTS_ROOT` names, else a cloud room's node store
 * where it exists, so a room whose image names none still finds the
 * quests spawned onto it (9R6RA6, 2 December). The room's store is
 * taken only by a session keeping its data in its own home's folder,
 * in its machine's home realm: a test, a load check or another realm
 * names a data folder of its own and keeps its quests apart. Root
 * never takes it, so a pi run as root leaves no file there the node
 * and the room's sessions can't own.
 */
export function sharedQuestsRoot(
	exists: (path: string) => boolean = standsThere,
	uid: number | undefined = process.getuid?.(),
): string | undefined {
	const named = process.env.PI_QUESTS_ROOT;
	if (named) return named;
	if (!roomsOwn("data", uid)) return undefined;
	return exists(ROOM_QUESTS_ROOT) ? ROOM_QUESTS_ROOT : undefined;
}

/**
 * Whether a session may take a cloud room's own folders in place of its
 * home's for `kind`: it keeps that kind in its own home's folder, in its
 * machine's home realm, and isn't root. A test, a load check or another
 * realm names a folder of its own and keeps apart from the room's.
 */
function roomsOwn(kind: XdgKind, uid: number | undefined): boolean {
	const own =
		xdgRoot(kind) === join(homedir(), ...XDG_TABLE[kind].defaultSuffix);
	return own && realmSegments().length === 0 && uid !== 0;
}

/** A cloud room's root, which World's shared store in it marks. */
const ROOM_ROOT = "/world";

/**
 * Where a room's sessions cut the work tool's trees when their home is
 * not on the room's disk: beside the trees the node seats sessions in,
 * under a name no repository's tree takes.
 */
const ROOM_WORK = join(ROOM_ROOT, "trees", ".pi-work");

/** What a room's folders are, as far as where the work tool keeps its own. */
export interface RoomDisk {
	/** The device `path` lies on, or undefined when nothing is there. */
	readonly deviceOf: (path: string) => number | undefined;
	/** Whether `path` is a folder, not a link to one. */
	readonly isFolder: (path: string) => boolean;
	/** Whether anything, a link to nothing included, stands at `path`. */
	readonly stands: (path: string) => boolean;
	/**
	 * The lane's own id, kept in its home's state folder, which fenced
	 * commands can't write, and made there the first time it is asked.
	 */
	readonly laneId: () => string | undefined;
	/**
	 * Whether this account may make a folder in `folder`; taken as yes
	 * where a disk can't say.
	 */
	readonly makesIn?: (folder: string) => boolean;
}

/** A lane id as {@link RoomDisk.laneId} makes it. */
const LANE_ID = /^[0-9a-f-]{36}$/;

/** The lane id kept in `file`, when it holds a whole one. */
function keptLaneId(file: string): string | undefined {
	try {
		const id = readFileSync(file, "utf8").trim();
		return LANE_ID.test(id) ? id : undefined;
	} catch {
		// Not there yet, or unreadable: nothing to name the lane's folder by.
		return undefined;
	}
}

/** Whether anything stands at `path`, as a file read for its id would. */
function existsAt(path: string): boolean {
	try {
		return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
	} catch {
		// Unreadable: taken as there, so it is replaced rather than linked.
		return true;
	}
}

/**
 * The sandbox whose fence lays a room's work folder read-only before
 * any command, and grants each lane its own trees alone: bubblewrap's.
 * The strict profile's Landlock can only grant, never take back what a
 * machine's grant gives, and an unfenced session keeps nothing, so a
 * session under either keeps its trees at home, as before (round
 * 000008 on #2660, A; ISXEG8).
 */
const COVERING_SANDBOX = "fence";

/** Whether this session's commands run in the fence that covers a room's work folder. */
function fenceCoversWork(): boolean {
	return process.env.PI_SANDBOX?.trim() === COVERING_SANDBOX;
}

/** The machine's own disk, read as {@link RoomDisk} says. */
export const MACHINE_DISK: RoomDisk = {
	deviceOf: (path) => {
		try {
			return statSync(path, { throwIfNoEntry: false })?.dev;
		} catch {
			// Unreadable: no device to compare, so the home's folders stand.
			return undefined;
		}
	},
	isFolder: (path) => {
		try {
			return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
		} catch {
			// Unreadable: judged a folder, so a room whose markers can't be
			// read is still a room, and every fence keeps its work folder
			// (round 000008 on #2660, C: fail closed). A level of a tree's
			// way that can't be read is refused at the cut (`confined.ts`).
			return true;
		}
	},
	stands: (path) => {
		try {
			return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
		} catch {
			// Unreadable: something stands there this can't vouch for.
			return true;
		}
	},
	makesIn: (folder) => {
		try {
			accessSync(folder, constants.W_OK | constants.X_OK);
			return true;
		} catch {
			// Not this account's to write: the trees stay home, as before.
			return false;
		}
	},
	laneId: () => {
		const file = join(stateDir("work"), "lane-id");
		const found = keptLaneId(file);
		if (found !== undefined) return found;
		try {
			mkdirSync(stateDir("work"), { recursive: true });
			const made = `${file}.${process.pid}.${randomUUID()}`;
			writeFileSync(made, `${randomUUID()}\n`, { flag: "wx" });
			try {
				// Whole or not at all: a full disk leaves no half-written id
				// to lock the lane out for good (round 000008 on #2660, F10).
				// One torn by an earlier write is replaced; a whole one made
				// meanwhile by this lane's own other ask is kept.
				if (!existsAt(file)) linkSync(made, file);
				else if (keptLaneId(file) === undefined) renameSync(made, file);
			} finally {
				rmSync(made, { force: true });
			}
		} catch {
			// Made meanwhile by this lane's own other ask, or it can't be
			// made, and the read below finds no id, so the home keeps the
			// trees.
		}
		return keptLaneId(file);
	},
};

/**
 * The folder the work tool cuts its trees under: the folder
 * `PI_WORK_ROOT` names; else, on a cloud room whose home lies off the
 * room's disk (in memory, on rooms before c60k), the room's
 * {@link ROOM_WORK}, in a folder of the lane's own named by its id,
 * so a lane's trees and unpushed commits outlive it and its memory
 * (PUR3W9, 2 December: 5B95A0DA's two commits went with its home at
 * 00:32Z); else the work tool's own state folder. A tree's name says
 * only what it is, so lanes sharing one folder would be handed each
 * other's trees; named by an id kept beside the records, a lane's folder
 * holds only the trees those records name (1OGSE7's round 000027, 2
 * December). A home's device and inode would not do: a memory home's
 * come back for the next lane once it is gone (round 000032).
 *
 * Only the trees move. The records of them, the sweep's lock, status and
 * log stay in the state folder, which the fence lays read-only: in
 * {@link ROOM_WORK} every fenced command on the room could write them,
 * forging which tree is whose or holding the lock, and every lane's
 * sweep would judge every lane's trees by its own signs of life (1OGSE7's
 * round 000021 and ISXEG8, 2 December). A sweep takes only trees its
 * records name, and finishes only removals with no `.git` left, so one
 * lane's trees beside another's are never taken.
 */
export function workDir(
	disk: RoomDisk = MACHINE_DISK,
	uid: number | undefined = process.getuid?.(),
): string {
	const named = process.env.PI_WORK_ROOT;
	if (named) return named;
	const placed = roomPlacing(disk, uid);
	return "lane" in placed ? placed.lane : stateDir("work");
}

/**
 * Where this session's trees go: its lane's folder in the room's work
 * folder, when it is a room's own with its home off the room's disk;
 * home, as off a room, where they can't be (a room whose worker can't
 * make its work folder, as before c60k: round 000008 on #2660, F15);
 * or home having fallen back, when they belong there but something
 * there, or an unreadable disk, kept them out (round 000008, C).
 */
function roomPlacing(
	disk: RoomDisk,
	uid: number | undefined,
): { readonly lane: string } | { readonly home: "off" | "fell" } {
	const standing = roomStanding(disk, uid);
	if (standing === false) return { home: "off" };
	if (standing === undefined) return { home: "fell" };
	const key = disk.laneId();
	if (key === undefined) return { home: "fell" };
	const lane = join(ROOM_WORK, key);
	// A link where the work folder or its trees go could aim pi's writes
	// anywhere the fence lets a lane plant one, so only plain folders, or
	// none yet, are taken.
	const levels = [ROOM_WORK, lane, join(lane, "trees")];
	for (const path of levels) {
		if (disk.stands(path) && !disk.isFolder(path)) return { home: "fell" };
	}
	// The first level not yet there is made in the last one that is.
	const unmade = levels.find((path) => !disk.stands(path));
	if (unmade !== undefined && !(disk.makesIn?.(dirname(unmade)) ?? true)) {
		return { home: "off" };
	}
	return { lane };
}

/**
 * Whether this session is a room's own, in the fence that covers its
 * work folder, with its home off the room's disk: where its trees go in
 * {@link ROOM_WORK}, and where, should they not, the fence grants it
 * none of them rather than its home's (ISXEG8, round 000012 on #2660:
 * fail closed). Nothing where its disk can't say.
 */
function roomStanding(
	disk: RoomDisk = MACHINE_DISK,
	uid: number | undefined = process.getuid?.(),
): boolean | undefined {
	if (!roomsOwn("state", uid)) return false;
	if (!fenceCoversWork()) return false;
	if (roomWorkFolder(disk) === undefined) return false;
	const home = disk.deviceOf(homedir());
	const room = disk.deviceOf(ROOM_ROOT);
	// A disk that can't be read can't say the home is the room's own, so
	// it is judged as neither, and fails closed (round 000008, C).
	if (home === undefined || room === undefined) return undefined;
	return home !== room;
}

/**
 * Whether this session's trees fell back to its home when they belong
 * in the room's work folder: it is a room's own, its home off the room's
 * disk, and something there (a link, a missing id) kept them home. A
 * room whose home lies on its own disk, as c60k's does, keeps its trees
 * at home by design, and the machine may name the folder itself
 * (`PI_WORK_ROOT`); neither has fallen back. Where the fence grants no
 * tree at all (ISXEG8, round 000012 on #2660: fail closed) and only
 * there, so no room is locked out of its own trees (round 000005, A).
 */
export function treesFellHome(
	disk: RoomDisk = MACHINE_DISK,
	uid: number | undefined = process.getuid?.(),
): boolean {
	if (process.env.PI_WORK_ROOT) return false;
	const placed = roomPlacing(disk, uid);
	return "home" in placed && placed.home === "fell";
}

/**
 * The room's shared work folder, on a machine whose disk is a room's
 * (World's shared store and the node's trees folder both there),
 * whatever this session's own state folder or trees: every fence on a
 * room keeps it read-only whole, so no fenced command writes any level
 * above a tree pi acts on, and each lane is granted write to its own
 * trees alone (ISXEG8, rounds 000012 and 000002 on #2660). Nothing on
 * any other machine.
 */
export function roomWorkFolder(
	disk: Pick<RoomDisk, "isFolder"> = MACHINE_DISK,
): string | undefined {
	if (!disk.isFolder(join(ROOM_ROOT, "world.git", "objects"))) return undefined;
	if (!disk.isFolder(join(ROOM_ROOT, "trees"))) return undefined;
	return ROOM_WORK;
}

/**
 * A room's own folders that every session seated on it shares: the
 * trees folder the node seats sessions in, World's store beside it,
 * whose objects those trees borrow, the folder an arrival makes a
 * tree in before it puts it among those trees, and the one it puts a
 * returning session's earlier tree aside in. Those two lie in the
 * room's work folder, which every fence there keeps read-only, so no
 * fenced command writes a tree while the arrival's git, which runs
 * outside any fence, works in it, or one that was put aside. Nothing
 * on any other machine.
 */
export function roomShared(disk: Pick<RoomDisk, "isFolder"> = MACHINE_DISK):
	| {
			readonly trees: string;
			readonly store: string;
			readonly making: string;
			readonly aside: string;
	  }
	| undefined {
	if (roomWorkFolder(disk) === undefined) return undefined;
	return {
		trees: join(ROOM_ROOT, "trees"),
		store: join(ROOM_ROOT, "world.git"),
		making: join(ROOM_WORK, ".arriving"),
		aside: join(ROOM_WORK, ".returned"),
	};
}

/**
 * The folder from which every level down to a tree must be a real
 * folder, when `path` lies in a room's work folder, where fenced
 * commands can write: the room's trees folder, which only the node
 * makes. Nothing for any other path.
 */
export function roomConfinement(path: string): string | undefined {
	return path.startsWith(`${ROOM_WORK}/`)
		? join(ROOM_ROOT, "trees")
		: undefined;
}

/**
 * Whether anything stands at `path`: only a path that isn't there says
 * no. One that can't be read (refused, or an I/O error) stands, so a
 * room whose store can't be read fails where its quests are used,
 * saying why, rather than quietly keeping them in the session's home.
 */
export function standsThere(path: string): boolean {
	try {
		return statSync(path, { throwIfNoEntry: false }) !== undefined;
	} catch {
		// Not a missing path: something is there that can't be read.
		return true;
	}
}

/**
 * Where this machine's quests live by default: the store it shares
 * with its node (see {@link sharedQuestsRoot}), or quests under the
 * quest workflow's data folder.
 */
export function questsDir(): string {
	return sharedQuestsRoot() ?? join(dataDir("quest-workflow"), "quests");
}

/**
 * Resolve the on-disk state directory for one consumer in
 * this package. Use for machine-owned state (workflow runs,
 * stream logs, fix worktrees, anything not meant for the
 * user to read directly). Honours `XDG_STATE_HOME`; falls
 * back to `~/.local/state`.
 */
export function stateDir(slug: string): string {
	return xdgPath("state", slug);
}

/**
 * Resolve the on-disk cache directory for one consumer in
 * this package. Use for derived data the consumer can
 * rebuild from authoritative sources. Honours
 * `XDG_CACHE_HOME`; falls back to `~/.cache`.
 */
export function cacheDir(slug: string): string {
	return xdgPath("cache", slug);
}
