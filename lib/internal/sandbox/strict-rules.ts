/**
 * What the strict profile lets a command reach: the paths it may run,
 * read and write, the sockets it may use, and the sandbox's own folders
 * beside them, as landrun's rules and as pi's file tools read them.
 *
 * The working folder and the sandbox's temporary folder let a command
 * run what it wrote there too, since a build runs what it builds: cargo's
 * build scripts failed with "Permission denied (os error 13)" in rooms
 * while those folders were only writable. That adds no reach. A strict
 * command could already run any code from them through the store's
 * interpreters (bash, python, node, ctypes), and what any of it touches
 * is still bounded by Landlock's path, socket and network rules and,
 * under the fence, by bubblewrap's binds. The temporary folder is the
 * session's own, so what one session reading a stranger's text writes
 * there is no program another runs. The cache, gcloud's settings and
 * the devices stay only writable, since nothing is built there.
 */
import { existsSync, lstatSync, readdirSync, readlinkSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { workerSocketRule } from "../fence/fence-worker-socket.ts";
import { roomWorkFolder } from "../paths.ts";
import { aroundGits, gitFolderAt, isBareGit, namedBare } from "./git-under.ts";
import type { MachineGrants } from "./machine-grants.ts";
import { questScratch } from "./quest-folders.ts";
import { real, treeGit, within } from "./tree-git.ts";

/** The Nix daemon's door for sandboxes, in the account's runtime folder. */
export const NIX_DOOR = "nix-untrusted.sock";

/**
 * The sandbox's own folder in the home folder, beneath the person's cache,
 * which it never reaches: its cache, shared by every sandboxed command,
 * and a temporary folder for each session, used by nothing outside.
 */
const SANDBOX_FOLDER = ".cache/pi-sandbox";

/**
 * What a strict command is handed beside `TMPDIR`, naming the same
 * folder, so a process inside one knows it is: only landrun's own rule
 * sets it, and what a strict command starts inherits it with the
 * Landlock rules that bind it.
 */
export const STRICT_TMPDIR = "PI_STRICT_TMPDIR";

/** A name a folder may take whole: a session's id, or a process's. */
const FOLDER_NAME = /^[A-Za-z0-9-]{1,64}$/;

/** The pid namespace this process runs in, by its inode, read once. */
let namespace: string | undefined;

/**
 * This process's name as a folder takes it: its pid, and where Linux
 * says so, the pid namespace that pid counts in. The fence runs each
 * command in a namespace of its own (bubblewrap's `--unshare-pid`), where
 * pids start again at 1, so two fenced processes with no session of
 * their own would otherwise name one folder, and each would empty the
 * other's. Where nothing says (a Mac has no pid namespaces), the pid
 * alone.
 */
export function processFolderName(): string {
	if (namespace === undefined) {
		try {
			namespace =
				/^pid:\[(\d+)\]$/.exec(readlinkSync("/proc/self/ns/pid"))?.[1] ?? "";
		} catch {
			// No /proc, as on a Mac, where a pid names one process.
			namespace = "";
		}
	}
	return namespace === ""
		? `pid-${process.pid}`
		: `pid-${namespace}-${process.pid}`;
}

/** A session's name as a folder may take it, or the process's where there is none. */
export function sessionFolderName(env: NodeJS.ProcessEnv): string {
	const session = env.PI_SESSION_ID ?? "";
	return FOLDER_NAME.test(session) ? session : processFolderName();
}

/** The folder every session's temporary folder lies in, for the home folder `home`. */
export function temporaryFolders(home: string): string {
	return join(home, SANDBOX_FOLDER, "tmp");
}

/**
 * The temporary folder a strict command in the session `env` names is
 * given: one of the session's own, since a command runs what it writes
 * there and one shared folder would let a session reading a stranger's
 * text plant a program another runs. The `TMPDIR` it was handed is kept
 * only where this process is already a strict command handed that
 * folder, as a strict pi's own commands are: it can make no other.
 * Elsewhere, as under a spawner outside every sandbox whose `TMPDIR`
 * names another session's, it takes its own.
 *
 * A strict command is known by what its rules hand it
 * ({@link STRICT_TMPDIR}), never by what it can't list: a folder's mode
 * says that too, and any command could set that mode on the folder
 * every session's lies in (the #2460 council's F69).
 */
function temporaryFolder(home: string, env: NodeJS.ProcessEnv): string {
	const every = temporaryFolders(home);
	const inherited = env.TMPDIR;
	if (
		inherited !== undefined &&
		dirname(inherited) === every &&
		FOLDER_NAME.test(basename(inherited)) &&
		env[STRICT_TMPDIR] === inherited
	) {
		// Spelt anew, since one ending in a slash would have the link
		// check follow a link put in its place.
		return join(every, basename(inherited));
	}
	return join(every, sessionFolderName(env));
}

/**
 * The sandbox's cache, temporary folder and gcloud's settings, for the
 * home folder `home` and the session `env` names. gcloud writes its logs
 * and settings where it's pointed, so each session gets a folder of its
 * own within `gcloud`, as it does a temporary folder.
 */
export function sandboxFolders(
	home: string,
	env: NodeJS.ProcessEnv,
): {
	cache: string;
	temporary: string;
	gcloud: string;
} {
	return {
		cache: join(home, SANDBOX_FOLDER, "cache"),
		temporary: temporaryFolder(home, env),
		gcloud: join(home, SANDBOX_FOLDER, "gcloud"),
	};
}

/** Where a command runs, as the sandbox's rules need it. */
export interface SandboxPlace {
	readonly home: string;
	/** The command's environment, which names its session. */
	readonly env: NodeJS.ProcessEnv;
	/** `XDG_RUNTIME_DIR`, where the Nix door is. */
	readonly runtimeDir: string | undefined;
	readonly cwd: string;
	/** The git folder of the repository `cwd` is a worktree of, if it is one. */
	readonly repository?: string;
	/**
	 * Drawn for a language server, which reaches none of gcloud's
	 * settings: the session's next command with the cloud's grant reads
	 * them.
	 */
	readonly served?: boolean;
	/** The node's worker socket, the one of its sockets a command may reach. */
	readonly workerSocket?: string;
	/**
	 * nix-offload's door for agents' builds, when the machine has one,
	 * or a cloud room's own door for a run asked to reach it, which
	 * Nix is reached through in place of the sandboxes' door
	 * (`../fence/fence-nix-door.ts`).
	 */
	readonly nixAgents?: string;
	/** What the machine's owner adds, from `machine-grants.ts`. */
	readonly grants?: MachineGrants;
	/**
	 * The run folders of this session's own fleets, which its fleet's
	 * answer names each report in: read, never written, since the
	 * supervisor reads its instructions there (`lib/subagent/fleet-reach.ts`).
	 */
	readonly fleetRuns?: readonly string[];
}

/** A rule landrun takes: what it is, and the path or value it is for. */
export type Rule = readonly [flag: string, value: string];

/** The paths the strict profile gives, by what it lets a command do there. */
interface StrictPaths {
	readonly runnable: readonly string[];
	readonly readable: readonly string[];
	/** Written, and what is written there run: where a command builds. */
	readonly buildable: readonly string[];
	readonly writable: readonly string[];
	/** What the machine's owner lets be written, and run where not a device. */
	readonly granted: readonly string[];
	readonly sockets: readonly string[];
}

/** Whether `path` is a device, which is written but never run. */
const isDevice = (path: string) => path.startsWith("/dev/");

/**
 * The strict profile's paths, for the place a command runs in. Where the
 * working folder, or a folder the machine grants write to, holds a bare
 * repository a level or two down, it is read and run, and only what lies
 * beside the way to each git folder is written (git-under.ts).
 */
function strictPaths(place: SandboxPlace): StrictPaths {
	const home = (path: string) => join(place.home, path);
	const scratch = questScratch(place.env.TMPDIR).own;
	const named = namedBare(place.grants);
	const standing = standingOnRoom(place.cwd, named);
	const work = aroundGits(standing, scratch, named);
	const grantedWrite = writesOnRoom(place, named);
	const grantedFolders = aroundGits(
		grantedWrite.filter((at) => !isDevice(at)),
		scratch,
		named,
	);
	const runnable = [
		"/nix/store",
		"/run/current-system",
		"/run/booted-system",
		"/run/opengl-driver",
		"/run/wrappers",
		"/etc/profiles",
		"/nix/var/nix/profiles",
		"/usr",
		"/bin",
		home(".nix-profile"),
		home(".local/state/nix/profile"),
		...work.runnable,
		...grantedFolders.runnable,
	];
	const readable = [
		"/etc",
		"/proc",
		"/sys",
		"/nix/var/nix/db",
		"/run/systemd/resolve",
		"/dev/urandom",
		"/dev/random",
		home(".gitconfig"),
		home(".config/git"),
		home(".config/dev"),
		home(".config/nix/nix.conf"),
		...(place.repository ? [place.repository] : []),
		...(place.grants?.read ?? []),
		...(place.fleetRuns ?? []),
	];
	const own = sandboxFolders(place.home, place.env);
	const buildable = [...work.written, own.temporary];
	const writable = [
		own.cache,
		...(place.served ? [] : [own.gcloud]),
		"/dev/null",
		"/dev/full",
		"/dev/zero",
		"/dev/shm",
	];
	const sockets = [
		"/run/nscd/socket",
		...nixSockets(place),
		...(place.workerSocket ? [workerSocketRule(place.workerSocket)] : []),
	];
	const granted = [...grantedFolders.written, ...grantedWrite.filter(isDevice)];
	const hooks = runnableHooks(place.repository, [
		...buildable,
		...writable,
		...granted,
	]);
	if (hooks !== undefined) runnable.push(hooks);
	return { runnable, readable, buildable, writable, granted, sockets };
}

/**
 * What the machine grants a strict command write to, but on a room for
 * a named repository's `worktrees`, which every lane's trees share,
 * granted whole or with the repository: there only what a commit writes
 * (`COMMIT_WRITES`) and the git folder of the tree the command stands
 * in are granted, since another lane's is that lane's tree too (round
 * 000008 on #2660, B; ISXEG8). Landlock only grants, so the repository
 * is given in its parts rather than whole and taken back. A tree in the
 * room's work folder is never a strict lane's own, since only the fence
 * cuts there, so none there is granted (48BD93D0); and a grant of the
 * folder holding it is given as all of that folder but the way to it
 * (48BD93D0 [ec775acd]: rooms grant their trees folder). `work` is the
 * room's work folder, nothing off a room. Everywhere else, as the
 * machine grants it.
 */
export function writesOnRoom(
	place: SandboxPlace,
	named: readonly string[],
	work: string | undefined = roomWorkFolder(),
): readonly string[] {
	const given = place.grants?.write ?? [];
	if (work === undefined) return given;
	// What lies beside the work folder first, so a repository there, as
	// `/world` holds `world.git`, is split as one granted outright is,
	// named by the machine or not (rounds 000022 and 000003 on #2660, A).
	// Read as it really is, since Landlock grants where a link leads (C).
	const granted = given.flatMap((path) =>
		holdsWork(real(path), work) ? besideWay(real(path), work) : [path],
	);
	const found = granted.filter((path) => !given.includes(path));
	const repositories = [...new Set([...named, ...found.filter(isBare)])];
	return split(place, granted, repositories, work);
}

/**
 * `granted`, with each of `named`, a bare repository, and its worktrees
 * folder given as what a commit writes, plus the git folder of the tree
 * a command stands in where the repository or its worktrees are granted.
 */
function split(
	place: SandboxPlace,
	granted: readonly string[],
	named: readonly string[],
	work: string,
): readonly string[] {
	const shared = named.map((git) => join(git, WORKTREES));
	const whole = (path: string) => named.includes(path) || shared.includes(path);
	const parts = granted
		.filter((path) => named.includes(path))
		.flatMap((git) => COMMIT_WRITES.map((part) => join(git, part)));
	const own = inWork(place.cwd, work)
		? undefined
		: standingGitFolder(place.cwd, place.home);
	const ours =
		own !== undefined && shared.some((folder) => within(own, folder))
			? [own]
			: [];
	return [
		...granted.filter((path) => !whole(path)),
		...parts,
		// Only where the machine gave it, with the repository or its worktrees.
		...(granted.some((path) => named.includes(path) || shared.includes(path))
			? ours
			: []),
	];
}

/**
 * Where a strict command standing in `cwd` writes it, before the
 * repositories there are split out (`aroundGits`): nothing in the room's
 * work folder, whose trees are only the fence's lanes'; what lies beside
 * the way to it, but for a repository the machine names, in a folder
 * holding it, as `/world` and its `trees` folder do (round 000022 on
 * #2660, B); and `cwd` itself everywhere else. `work` is the room's work
 * folder, nothing off a room.
 */
export function standingOnRoom(
	cwd: string,
	named: readonly string[],
	work: string | undefined = roomWorkFolder(),
): readonly string[] {
	if (work === undefined) return [cwd];
	if (inWork(cwd, work)) return [];
	// As it really is, since Landlock grants where a link leads (000003, C).
	const at = real(cwd);
	if (!holdsWork(at, work)) return [cwd];
	return besideWay(at, work).filter(
		(path) =>
			!(
				isBare(path) ||
				named.some((git) => path === git || path.startsWith(`${git}/`))
			),
	);
}

/** Whether `path` is a bare repository's own folder, as `world.git` is. */
function isBare(path: string): boolean {
	return gitFolderAt(path) === path && isBareGit(path);
}

/** Whether `path` is the work folder `work` or a folder holding it. */
function holdsWork(path: string, work: string): boolean {
	return path === work || work.startsWith(`${path}/`);
}

/**
 * Everything in `top`, and in each folder down to `kept`, but the way to
 * `kept` itself: a grant of `top` less `kept`, which Landlock can't take
 * back once given, as `top` stands when the command is wrapped, links
 * left out. Nothing of a folder that can't be listed, and no entry whose
 * name holds a comma, which landrun would read as two rules and so
 * refuse the whole command (as `writableAround` leaves out).
 */
function besideWay(top: string, kept: string): string[] {
	if (top === kept) return [];
	const next = join(top, kept.slice(top.length + 1).split("/")[0] ?? "");
	let names: string[];
	try {
		names = readdirSync(top);
	} catch {
		// Unlisted: granted nothing in it, so nothing of the work folder.
		return [];
	}
	return [
		...names
			.map((name) => join(top, name))
			// A link there, which any fence lane may plant, could lead back
			// into the work folder, and Landlock follows it (48BD93D0).
			.filter((path) => path !== next && !path.includes(",") && !isLink(path)),
		...besideWay(next, kept),
	];
}

/** Whether `path` is a link, or can't be told not to be one. */
function isLink(path: string): boolean {
	try {
		return lstatSync(path).isSymbolicLink();
	} catch {
		// Gone or unreadable since it was listed: granted nothing.
		return true;
	}
}

/** Where a repository keeps its worktrees' own git folders. */
const WORKTREES = "worktrees";

/**
 * What a commit in a worktree writes in its repository, as the fence
 * binds back in one it keeps (`fence.ts`): never its settings, hooks or
 * worktrees.
 */
const COMMIT_WRITES = [
	"objects",
	"refs",
	"reftable",
	"logs",
	"lfs",
	"rr-cache",
] as const;

/** Whether `path` lies in `work`, as written or as it really is. */
function inWork(path: string, work: string | undefined): boolean {
	if (work === undefined) return false;
	return path === work || path.startsWith(`${work}/`) || within(path, work);
}

/**
 * The own git folder of the worktree `cwd` lies in: the nearest folder
 * up holding a `.git`, when that names one. A `.git` a command planted
 * to name another lane's git folder names none, since `treeGit` asks
 * that folder's `gitdir` to name this `.git` back.
 */
function standingGitFolder(cwd: string, home: string): string | undefined {
	for (let at = cwd; at !== dirname(at); at = dirname(at)) {
		if (existsSync(join(at, ".git"))) return treeGit(at, home)?.gitDir;
	}
	return undefined;
}

/**
 * The repository's hooks folder as it really is, when git may run what
 * it holds: git runs them as it commits, and refuses the commit when it
 * can't. Only a plain folder, not a link, of this account's or root's
 * that no other may write, and that no path `written` is, holds or lies
 * in, so no strict command can plant a hook there. A write in the
 * repository beside it plants none: World's nodes grant its objects,
 * refs, logs and trees' folders so a commit can be made, and moving
 * the hooks folder aside would take a write of the repository itself.
 * Nothing otherwise.
 */
function runnableHooks(
	repository: string | undefined,
	written: readonly string[],
): string | undefined {
	if (repository === undefined) return undefined;
	const hooks = join(repository, "hooks");
	try {
		const found = lstatSync(hooks);
		if (!found.isDirectory()) return undefined;
		if (found.uid !== 0 && found.uid !== process.getuid?.()) return undefined;
		if ((found.mode & OTHERS_WRITE) !== 0) return undefined;
	} catch {
		// No hooks folder, or one that can't be read: nothing to run.
		return undefined;
	}
	const opens = (path: string) => within(hooks, path) || within(path, hooks);
	return written.some(opens) ? undefined : real(hooks);
}

/** The mode bits that let the folder's group or anyone write it. */
const OTHERS_WRITE = 0o022;

/**
 * The strict profile's rules. Paths that don't exist on a machine are
 * passed anyway and skipped (`--ignore-missing`), so one list serves
 * every machine.
 */
export function strictRules(place: SandboxPlace): Rule[] {
	const { runnable, readable, buildable, writable, granted, sockets } =
		strictPaths(place);
	const own = sandboxFolders(place.home, place.env);
	return [
		...runnable.map((path): Rule => ["--rox", path]),
		...readable.map((path): Rule => ["--ro", path]),
		...buildable.map((path): Rule => ["--rwx", path]),
		...writable.map((path): Rule => ["--rw", path]),
		// A build under a granted folder runs what it builds there.
		...granted.map((path): Rule => [isDevice(path) ? "--rw" : "--rwx", path]),
		...sockets.map((path): Rule => ["--unix", path]),
		["--env", `TMPDIR=${own.temporary}`],
		["--env", `${STRICT_TMPDIR}=${own.temporary}`],
		["--env", `XDG_CACHE_HOME=${own.cache}`],
		...nixSockets(place)
			.slice(0, 1)
			.map((door): Rule => ["--env", `NIX_REMOTE=unix://${door}`]),
	];
}

/**
 * The doors to Nix a strict command may reach, the one it is pointed at
 * first: nix-offload's door for agents' builds, or a cloud room's own
 * for a run asked to reach it, where the machine has one, which alone
 * it reaches then, else the sandboxes' door in the runtime folder.
 */
function nixSockets(place: SandboxPlace): string[] {
	if (place.nixAgents) return [place.nixAgents];
	return place.runtimeDir ? [join(place.runtimeDir, NIX_DOOR)] : [];
}

/** What one of pi's own file tools does with the path it names. */
export type FileUse = "read" | "write";

/**
 * Where pi's file tools may `use` a path under the strict profile: where
 * a command may, less `/proc` and the devices. pi's tools run in pi's own
 * process, unfenced, and its `/proc/self/environ` holds every token the
 * sandbox keeps from commands.
 */
export function fileReach(place: SandboxPlace, use: FileUse): string[] {
	const { runnable, readable, buildable, writable, granted } =
		strictPaths(place);
	const ours = (path: string) => path !== "/proc" && !isDevice(path);
	const written = [...buildable, ...writable, ...granted].filter(ours);
	if (use === "write") return written;
	return [...runnable, ...readable.filter(ours), ...written];
}

/**
 * What a strict command may read in the home on a Mac, where seatbelt
 * refuses the rest: what landrun lets it run and read there on Linux,
 * and its folder. Not Linux's own temporary and cache folders, which a
 * Mac's strict command never uses and a fenced one could plant as links.
 * Kept apart from `fileReach`, pi's own tools' reach, so widening theirs
 * widens no command's.
 */
export function strictHomeReads(place: SandboxPlace): string[] {
	const { runnable, readable } = strictPaths(place);
	const inHome = (path: string) =>
		path === place.home || path.startsWith(`${place.home}/`);
	return [...runnable, ...readable, place.cwd].filter(inHome);
}
