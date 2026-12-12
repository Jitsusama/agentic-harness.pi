/**
 * What in the home folder runs code as the person later, which the
 * agent fence (`fence.ts`) keeps read-only inside: the settings and
 * startup files, programs' entries whose settings name a command, the
 * caches within them it binds back writable, and the programs it gives
 * a home of their own. Kept apart from the fence's mounts, since this
 * list grows with each program found reading such a file, and the
 * mounts change only with how bubblewrap is driven.
 */

import { isAbsolute, join, relative, sep } from "node:path";
import { FENCE_HIDDEN } from "./fence-hidden.ts";
import {
	NAMED_HOME_DEPTH,
	namedRepositoryHomes,
} from "./fence-repository-homes.ts";

/**
 * The person's files that run code as them later, or say what does,
 * read-only inside: the shell's startup files, every program's settings
 * (systemd's units and quickshell's code among them), git's and npm's,
 * SSH's, what is on their path (their own bin, the Nix profile, dev's
 * toolchain), the launcher's entries, direnv's allow list, pi's own
 * settings and packages, the fence's own `wl-copy` and `wl-paste`, first
 * on every fenced command's path, and the skills and settings every agent loads.
 * Among programs' own entries, those read as the person later (ISXEG8,
 * 12 November): dbus's services, nvim's site plugins, the browser's
 * certificates, kubectl's and aws's settings, whose credential commands
 * run at their next call, gpg's agent settings, gradle's init scripts,
 * docker's plugins, and cargo's settings and the sources it extracted,
 * which it never checks again before building them; and rustup's
 * toolchains, whose binaries its proxies run, the browser's native
 * messaging hosts, each naming a program it runs, and bundler's
 * settings and plugins (ISXEG8, 12 November, again). And pi's state,
 * every realm's, which sessions trust for who wrote it: the steer
 * inboxes, where a file saying it is Joel's could pause, stop or move
 * another session, and the mesh's store, where a message could claim
 * any peer's address (KP0L6A, DJT4LK, 765QSB, 13 November); the session
 * records, whose environment a reopened session starts with, so one
 * saying PI_SANDBOX=off would start it unfenced; and away mode, the
 * fleets' ledger the work broker grants trees by, the looks put before
 * Joel and the sessions reopened after a reboot (85PKB2, 14 November).
 * pi itself, the launcher and the node write it from outside the fence;
 * the work broker's trees are bound back as `fence-broker-trees.ts`
 * says, so a session still writes its own. pi's state holds node's
 * compile caches too, whose entries run as compiled code at the next
 * start of a host or pi. And the two folders node's `require` searches
 * last, `.node_modules` and `.node_libraries`, where a module a pi
 * process reaches for and doesn't ship, such as ws's optional
 * `bufferutil`, would be loaded from outside the fence (04TNWT, 19
 * November). And the `node_modules` folders node searches above the
 * code pi loads from the home folder (its packages, its agent folder
 * and its state), which it reaches before those two: an empty folder
 * of the fence's making where there was none. The home folder's own
 * `node_modules`, last of them, is made by nobody: the read-only home
 * keeps one from being made, and keeps one already there read-only.
 *
 * The home folder itself is read-only too, with every other hidden
 * entry in it bound back writable, since a dotfile is often a link into
 * the store: one a command could delete, and put a file of its own in
 * its place, if it could write the folder holding it. So a top entry
 * here can't be made by a command where it isn't. Each deeper one is a
 * folder, made before the fence where its top entry is there, so it
 * can always be bound read-only.
 */
export const READ_ONLY = [
	".config",
	".zshrc",
	".zshenv",
	".zprofile",
	".zlogin",
	".profile",
	".bashrc",
	".bash_profile",
	".gitconfig",
	".npmrc",
	".ssh",
	".agents",
	".claude",
	".claude-personal",
	".claude.json",
	".codex",
	".pki",
	".kube",
	".aws",
	".gnupg",
	".gradle",
	".docker",
	".cargo",
	".rustup",
	".mozilla",
	".bundle",
	".local/bin",
	".local/share/dbus-1",
	".local/share/nvim",
	".local/share/applications",
	".local/share/direnv/allow",
	".local/share/systemd",
	".local/share/pi-packages",
	".local/share/pi-fence",
	".local/state/nix",
	".local/state/tec/toolchain",
	".local/state/pi",
	// A machine's node judges each carry by its claims and the fences it
	// has seen, kept here, which the Mac's fence hides outright.
	".local/state/mycelium",
	// The to-dos put before the person, one file a quest. An item may
	// carry a check, which the desktop's daemon runs as the person unless
	// the item's owner is marked fenced, and that mark lies in the same
	// file (mesh-workflow's notes/mesh-wait.md), so a command that could
	// write one had a way out of the fence. The launcher's Needs You also
	// shows each item as written, and a session opens an ask for one in
	// its own name (mesh-workflow's asks-true.ts). pi's mesh_wait, the
	// quest tool's seal and sweep and eero's daemon write them, all from
	// outside the fence; on 6 December nothing inside one did on the
	// desktop (85PKB2, bd2f7caf). Still writable beside it, since an
	// orchestrator writes there by hand: what the person put on top. As
	// every entry here, it is the folder under the home's own state,
	// wherever XDG_STATE_HOME points.
	".local/state/mission/waiting",
	// The desktop daemon's verdicts, which settle a to-do: the folder it
	// alone writes (core.nix's to-do daemon, `--own`), the only place
	// they are read from (mesh/waiting.ts's `verdictsFile`). The file
	// the daemon also writes beside it is replaced whole at each write,
	// so no bind closes it, and nothing settles by it.
	".local/state/mission/verdicts",
	// Scripts a machine's keeper lays for its person's hands and for a
	// push to go by (`pushRoads`, lib/core/work/push-road.ts): each runs
	// unfenced, with git of its own, at the next push of an unfenced
	// session or the next run by hand, so a fenced command that could
	// replace one had its text run outside the fence then (the security
	// desk's read of the road, 10 December). A fenced session takes no
	// road itself; the script it would have changed is another's. Laid
	// from outside the fence, as everything here is, and as a folder: a
	// link here has its holder, the home's whole state, bound read-only
	// in its place, and what it leads to left as it was.
	".local/state/rooms",
	// The desktop shell's own state, which it places and reopens the
	// person's session windows by, the mark of the boot it started in
	// among it. The value of closing it: a fenced command can't change
	// where the person's windows go, or have the shell walk its
	// reopening again. The shell alone writes it, from outside the
	// fence, and nothing a fence runs wrote there by its owner's read
	// on 11 December, so an honest fenced session loses nothing; one
	// that started the shell itself inside a fence would be refused its
	// write there. Made first where it is absent, so a command inside
	// makes none: an empty folder, the person's alone, on a machine with
	// no desktop. As a folder: a link here has its holder, the home's
	// whole state, bound read-only in its place, and what it leads to
	// left as it was. Its data is not closed by this.
	".local/state/quickshell",
	// The desktop shell's cache, where it saves each unit of its code
	// compiled and reads it back at its next start, taking one whose own
	// checksum field matches the source: nothing ties a unit's code to
	// that source, so a fenced command that could write there had its
	// code run by the shell, outside any fence (the security desk's read,
	// 11 December). The shell alone writes it, from outside the fence,
	// so its warm start stays; one started inside a fence can't save
	// its units and starts cold. Made first where the home's cache
	// folder stands. As a folder: a link here has its holder, every
	// cache in the home, bound read-only in its place, which a fenced
	// command would meet at once, and what it leads to left as it was,
	// so the units there are not kept. Kept only at this name, too: a
	// cache folder that is itself a link, or one XDG_CACHE_HOME names
	// elsewhere, is not followed. What a command laid there before this
	// entry stays; the folder is cleared once from outside the fence.
	".cache/quickshell",
	// The state the person's portal keeps: where it last was, what it
	// has seen, its buffers and the history of what was typed at its
	// line. The portal writes and reads it as the person, outside any
	// fence, so a fenced command that could write there changed what
	// the portal opens to, and one that laid a link there, at a file's
	// name or in the folder's place, had the portal write through it,
	// or copy what a fence hides to where a fence reads (the security
	// desk's read, 11 December). The portal's own files refuse a link
	// at their names now; the folder's own name is closed only here.
	// The portal alone writes it, from outside the fence, so an honest
	// fenced session loses nothing; a portal started inside a fence is
	// refused its writes and keeps nothing between windows. Made first
	// where it is absent, so a command inside makes none, nor a link in
	// its place: an empty folder, the person's alone, on a machine no
	// portal has run on. As a folder: a link here has its holder, the
	// home's whole state, bound read-only in its place, and what it
	// leads to left as it was. Kept only at this name: a state folder
	// that is itself a link, or one XDG_STATE_HOME names elsewhere, is
	// not followed. What a command laid there before this entry stays
	// until the folder is looked over once from outside a fence, and a
	// link at its name is said once a process (`tellHolderKept`). What
	// he typed at its line and sought there is hidden besides, in two
	// folders of it (`HIDDEN_WITHIN`).
	".local/state/portal",
	".pi/agent",
	".node_modules",
	".node_libraries",
	".pi/node_modules",
	".local/node_modules",
	".local/share/node_modules",
	".local/state/node_modules",
	"node_modules",
] as const;

/**
 * The start of the names of the home folder's files that run code as
 * the person later and are named for the machine: zsh's completion
 * dump and its compiled copy, which every new shell's `compinit -C`
 * sources without checking.
 */
const READ_ONLY_NAMED = [".zcompdump"] as const;

/**
 * Programs' caches within a read-only entry, bound back writable: the
 * entry's settings run code, but a cache only saves a call. A folder
 * among them (a trailing `/`) is made before the fence, whose entry
 * holding it is read-only inside, when that entry is there.
 */
const CACHES_WITHIN = [
	".kube/cache/",
	".kube/http-cache/",
	".bundle/cache/",
] as const;
// Not GKE's token cache nor aws's SSO and CLI caches: each holds a token
// of the person's own cloud login, which the fence never hands in, so
// they are hidden (data/fence-hidden.json, ISXEG8, 21 November).

/**
 * The programs given a home of their own in the fence's folder
 * (`fenceFolders`) rather than theirs in the home folder, read-only inside, since they write
 * there as they work: cargo's registry and gradle's caches. The
 * person's cargo settings still apply, read as an ancestor's, and
 * cargo's home starts with copies of what the person's cargo fetched
 * (`fence-seed.ts`).
 */
export const OWN_HOMES = [
	["CARGO_HOME", "cargo"],
	["GRADLE_USER_HOME", "gradle"],
] as const;

/** The folder the agent fence keeps its commands' own state in. */
const FENCE_FOLDER = ".cache/pi-fence";

/**
 * Where the agent fence keeps what its commands write as their own:
 * `homes`, where each of `OWN_HOMES` lives, and `gcloud`, each session's
 * settings folder. They lie apart from the strict sandbox's folders
 * (`../sandbox/strict-rules.ts`), which strict commands can write: cargo
 * reads its settings from its home and gradle runs the scripts in its
 * own, so a strict command, which reads a stranger's text, could
 * otherwise leave a program the fence's next cargo or gradle would run.
 */
export function fenceFolders(home: string): {
	homes: string;
	gcloud: string;
} {
	return {
		homes: join(home, FENCE_FOLDER, "homes"),
		gcloud: join(home, FENCE_FOLDER, "gcloud"),
	};
}

/** Each of `CACHES_WITHIN` in the home folder `home`. */
export function cachesWithin(home: string): string[] {
	return CACHES_WITHIN.map((cache) => join(home, cache.replace(/\/$/, "")));
}

/**
 * The hidden folders that lie within a deeper read-only path: what a
 * program outside every fence makes there as it first writes, as the
 * person's portal does for what he types at its line. A hidden folder
 * not there as a command starts isn't emptied for it, so one made
 * while the command runs would be read from then on. The rule is where
 * a folder lies, so the host's raw heap snapshots and the work World's
 * trees held by hand ride it beside the portal's two, made at a first
 * write outside every fence as well. A
 * hidden folder under a top-level read-only entry (a key ring's, a
 * cloud tool's) is left out and stays open to the same late making:
 * nothing was read of what each of those programs takes an empty
 * folder found there to mean.
 */
const HIDDEN_WITHIN = FENCE_HIDDEN.home.filter(
	(hidden) =>
		hidden.endsWith("/") &&
		READ_ONLY.some(
			(path) => path.includes("/") && hidden.startsWith(`${path}/`),
		),
);

/**
 * The folders made before the fence, in the home folder `home`, where
 * their top entry is there: each deeper read-only path, each hidden
 * folder within one, and each folder among the caches. Inside, nothing
 * could make one, so a read-only path not yet there could otherwise be
 * made by a command, a hidden folder made outside meanwhile would be
 * read, and aws fails rather than skip a cache it can't write.
 */
export function foldersMadeFirst(home: string): string[] {
	return [
		...READ_ONLY.filter((path) => path.includes("/")),
		...HIDDEN_WITHIN,
		...CACHES_WITHIN.filter((cache) => cache.endsWith("/")),
	].map((path) => join(home, path.replace(/\/$/, "")));
}

/** Whether the home folder's entry `entry` is one `READ_ONLY` names, whole or by the start of its name. */
export function readOnlyEntry(entry: string): boolean {
	return (
		READ_ONLY.some((path) => path === entry) ||
		READ_ONLY_NAMED.some((start) => entry.startsWith(start))
	);
}

/** The read-only paths, for the home folder `home`. */
export function readOnlyPaths(home: string): string[] {
	return READ_ONLY.map((path) => join(home, path));
}

/**
 * Folders that may hold repositories, and how many levels down: the
 * home folder's own entries, `src` as deep as `src/github.com/org/repo`
 * and a level more, and `world`. `src` and `world` are kept read-only
 * inside, so no command can make a repository there, and only theirs
 * count as guarded: a command can still make a git folder in a hidden
 * entry of the home folder, or the browsed one its session works in,
 * and write its settings before the fence ever guards them.
 */
export const REPOSITORY_HOMES = [
	{ where: "", depth: 1, kept: false },
	{ where: "src", depth: 4, kept: true },
	{ where: "world", depth: 1, kept: true },
] as const;

/** A folder that may hold repositories, how deep, and whether it is kept read-only. */
export interface RepositoryHome {
	readonly top: string;
	readonly depth: number;
	readonly kept: boolean;
}

/**
 * Every repository home for the home folder `home`: its own, then each
 * the person's settings name outside it (`fence-repository-homes.ts`),
 * laid out as `src` is and kept read-only as it is.
 */
export function repositoryHomes(
	home: string,
	named: readonly string[] = namedRepositoryHomes(home),
): RepositoryHome[] {
	return [
		...REPOSITORY_HOMES.map(({ where, depth, kept }) => ({
			top: join(home, where),
			depth,
			kept,
		})),
		...named.map((top) => ({ top, depth: NAMED_HOME_DEPTH, kept: true })),
	];
}

/**
 * The repository home kept read-only that `folder` lies in outside any
 * repository's work, as `src`, `src/github.com/org` or a plain folder
 * at any depth does, or inside a git folder: a command written there
 * could write the git settings of a repository below it, or make one
 * the fence would then take as guarded. Nothing where it lies in a
 * repository's work, or in no kept home. `isRepository` says whether a
 * folder is one, as a `.git` in it says. `fold` spells a path as the
 * volume compares it (lowered on a Mac), used only to compare: the
 * folders are asked about as they are spelled.
 */
export function keptHomeAbove(
	folder: string,
	home: string,
	isRepository: (folder: string) => boolean,
	fold: (path: string) => string = (path) => path,
): string | undefined {
	for (const { top, kept } of repositoryHomes(home)) {
		if (!kept) continue;
		const at = relative(fold(top), fold(folder));
		if (at.startsWith(`..${sep}`) || at === ".." || isAbsolute(at)) continue;
		const depth = at === "" ? 0 : at.split(sep).length;
		const parts = depth === 0 ? [] : folder.split(sep).slice(-depth);
		if (parts.some((part) => fold(part) === ".git")) return top;
		let each = top;
		const inRepository =
			isRepository(top) ||
			parts.some((part) => {
				each = join(each, part);
				return isRepository(each);
			});
		if (!inRepository) return top;
	}
	return undefined;
}
