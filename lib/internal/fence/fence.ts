/**
 * The agent fence: every command an agent runs kept off the person's
 * desktop, so nothing it runs can reach what they see, type or unlock.
 *
 * Within one account every check a desktop daemon could make is forged
 * by a process running as the person: the uid a socket reports, the
 * binary a pid runs, the cgroup it sits in, a pipe another process holds
 * (`/proc/<pid>/fd/N` opens it). niri hands every client a virtual
 * keyboard, the clipboard and the screen. So the fence doesn't ask the
 * daemons to tell agents apart; it keeps agents from reaching them. With
 * `PI_SANDBOX=fence`, which a session naming none is given on Linux
 * (`fenceByDefault` in sandbox.ts), each command runs in bubblewrap,
 * around Landlock through landrun, with:
 *
 * - **No other process:** a pid namespace of its own and a `/proc` to
 *   match, so no other process's files, memory or open pipes.
 * - **No desktop:** the runtime folder is an empty one of its own, with
 *   only the Nix daemon's door for sandboxes, the SSH agent's proxy,
 *   the jobs broker, the clipboard door and the sandboxed display bound
 *   back in, read-only (`LET_THROUGH`). The person's own display,
 *   niri, the shell's ipc, the session bus, sound, the keyring, the
 *   password and clipboard daemons and kitty's socket are named in
 *   `NEVER_THROUGH`, and Landlock refuses any socket it wasn't told of,
 *   abstract ones and signals outside too, so one elsewhere isn't
 *   reachable either.
 * - **A clipboard and windows without the desktop:** `wl-copy` and
 *   `wl-paste` are the fence's own, first on `PATH`, which ask the
 *   clipboard door outside (`fence-clipboard.ts`). `WAYLAND_DISPLAY`
 *   names core's sandboxed display (`fenceDisplay`), where a window
 *   opens but nothing records the screen, types, reads the clipboard
 *   or hears when the person steps away, and where niri opens a
 *   window behind what the person sees, never focused.
 * - **No startup files:** the settings and startup files that run code
 *   as the person later (`READ_ONLY`) are read-only, from this command
 *   and from pi's own file tools (`../sandbox/sandbox-files.ts`).
 * - **No repositories of its making:** `~/src` and `~/world`, where the
 *   repositories pi runs git in outside the fence live, are read-only
 *   but for the session's own tree and what a commit writes in each git
 *   folder (`GIT_WRITTEN`), so no command plants a repository, a
 *   setting or a `commondir` there for git outside to run. A worktree's
 *   shared git folder stays read-only too, even watched, since the
 *   watch that removes a planted `commondir` loses a race to git
 *   outside (`fence-git-root.ts`); what rewrites `packed-refs` fails
 *   inside, and is told the route (`fence-git-route.ts`). The work tool's trees are read-only but
 *   the session's own, their `.git` files aside, and so are the records
 *   of who holds them (`fence-broker-trees.ts`). The folders
 *   the person browses, the home folder's visible entries, are
 *   read-only but the one the session works in, so no command plants a
 *   repository whose settings their prompt's git runs on entering it.
 * - **No registry tokens:** `~/.npmrc` is a copy without its tokens'
 *   lines (`fence-npmrc.ts`), and pi's own file tools are refused it.
 * - **No GitHub token:** gh reaches GitHub through the GitHub door,
 *   holding a placeholder for it (`fence-github.ts`).
 * - **dev's settings, the session's own:** dev's setup rewrites
 *   `~/.config/dev` and git's global settings on every call, so the
 *   session writes copies of its own, bound in their place, and the
 *   person's stay read-only (`fence-dev.ts`).
 * - **No new privileges:** bubblewrap and Landlock both set
 *   NoNewPrivs, so a setgid wrapper such as 1Password's `op` gains
 *   nothing, and 1Password refuses it.
 *
 * Everything else is as it was: the home folder's hidden entries, where
 * programs keep their caches and state, the work, the network and the
 * environment, less what names the desktop. The strict profile
 * is for text a stranger wrote; the fence is for every session.
 *
 * Long because it lays the whole fence out in the order bubblewrap
 * applies it: the hidden list (data/fence-hidden.json) and the read-only
 * one (fence-home.ts) are placed against what is let through here, and a
 * later bind wins, so that order is read in one file.
 */

import { basename, dirname, join, relative, sep } from "node:path";
import { ROOM_STEER_INBOXES } from "../../mesh/worker-socket.ts";
import { gitFolderAt, keptUnder, namedBare } from "../sandbox/git-under.ts";
import type { MachineGrants } from "../sandbox/machine-grants.ts";
import { loginCompileRoots } from "./compile-cache-place.ts";
import {
	type BrokerTrees,
	brokerTreeArgs,
	brokerTreesRefuseWrite,
} from "./fence-broker-trees.ts";
import {
	buildersFolderArgs,
	buildersSecret,
	inBuildersFolder,
	lenderFolders,
} from "./fence-builders.ts";
import { boundConfigHome, within } from "./fence-config-home.ts";
import { DEV_SETTINGS, type DevCopies } from "./fence-dev.ts";
import { DISK, type Disk } from "./fence-disk.ts";
import { DOCKER_CONFIG, dockerArgs } from "./fence-docker.ts";
import { GCLOUD_DOOR } from "./fence-gcloud-door.ts";
import {
	GCLOUD_KEY,
	GCLOUD_KNOWN_HOSTS,
	type GcloudSsh,
	hasPublicHalf,
} from "./fence-gcloud-ssh.ts";
import { githubDoorArgs } from "./fence-github.ts";
import { renderNodeArgs } from "./fence-gpu.ts";
import { FENCE_HIDDEN } from "./fence-hidden.ts";
import {
	cachesWithin,
	READ_ONLY,
	REPOSITORY_HOMES,
	readOnlyEntry,
	readOnlyPaths,
	repositoryHomes,
} from "./fence-home.ts";
import { COVERED_AFTER_GRANTS, LET_THROUGH } from "./fence-let-through.ts";
import { NPMRC } from "./fence-npmrc.ts";
import { inOthersFolder, type OwnFolders, ownArgs } from "./fence-own.ts";
import { mountsOf, pinnedAbove } from "./fence-pins.ts";
import { keptQuestLockArgs, questLockArgs } from "./fence-quest-locks.ts";
import { pastQuestTempLink, questTempArgs } from "./fence-quest-temp.ts";
import { namedHomeHolds, remakeNamedHomes } from "./fence-repository-homes.ts";
import { tempCacheArgs, tempCodeCaches } from "./fence-temp-caches.ts";
import { workerSocketRule } from "./fence-worker-socket.ts";

/**
 * The worker socket's folder bound read-only over itself, where there is
 * one: bound writable, as `/` is, a command could take the node's socket
 * away and listen in its place (`fence-worker-socket.ts`).
 */
function workerFolderArgs(
	socket: string | undefined,
	exists: (path: string) => boolean,
): string[] {
	if (socket === undefined) return [];
	const folder = workerSocketRule(socket);
	return exists(folder) ? ["--ro-bind", folder, folder] : [];
}

/**
 * The steer inboxes a room's node names bound read-only over themselves,
 * where it names them: they lie outside pi's state folder, in a folder
 * the lanes' account shares to read them, so bound writable, as `/` is,
 * a command could write the person's answer to its own session's gated
 * call, which the gate would take as his (council 000010, A). The room's
 * own folder is bound whether or not this session was told of it.
 */
function steerFolderArgs(folder: string | undefined, disk: Disk): string[] {
	return steerFoldersOn(folder, disk).flatMap((one) => ["--ro-bind", one, one]);
}

/** The steer inboxes the fence keeps read-only: those named, and the room's. */
function steerFolders(folder: string | undefined): string[] {
	return [
		...new Set([...(folder === undefined ? [] : [folder]), ROOM_STEER_INBOXES]),
	];
}

/**
 * The steer inboxes as folders on the disk, each at its real path, a
 * link at its own name or above it followed to where it leads, since
 * bubblewrap refuses to bind over a link and every fenced start would
 * fail (council 000026, B), and pi's tools could reach the inboxes by
 * their real path (000035, A); one that leads to no folder, or can't be
 * followed, is bound nowhere.
 */
function steerFoldersOn(folder: string | undefined, disk: Disk): string[] {
	const found = steerFolders(folder).flatMap((one) => {
		const kind = disk.kind(one);
		if (kind !== "folder" && kind !== "link") return [];
		const real = disk.real ? disk.real(one) : one;
		return real !== undefined && disk.kind(real) === "folder" ? [real] : [];
	});
	return [...new Set(found)];
}

import { type Worktrees, writtenWorktrees } from "./fence-worktrees.ts";

/** The value of `PI_SANDBOX` that asks for the fence. */
export const FENCE = "fence";

/**
 * What in the runtime folder a fenced command may reach: the Nix
 * daemon's door for sandboxes, which takes its caller as untrusted, and
 * the SSH agent's proxy, which signs only logins to the hosts it's told
 * of, each proved by the host's own signature over the session (core's
 * `modules/pi/agent-proxy`), and the jobs broker, which puts only the
 * process asking, as the kernel names it, into a scope of its own in
 * its quest's work, and says how named units stand (core's
 * `modules/jobs-broker`). The broker stands in for the user's bus,
 * which stays shut. And the clipboard door, in a folder of its own,
 * which copies and pastes for the fence's `wl-copy` and `wl-paste`,
 * answers only fenced commands and never reads what a password manager
 * marked secret (core's `modules/pi/clipboard-door`). And the sandboxed
 * display, in a folder of its own: a Wayland socket made through
 * wp-security-context-v1, on which niri hides its privileged protocols
 * (data control, screencopy, the virtual keyboard and pointer, foreign
 * toplevels, the session lock, input methods and the idle notifier
 * among them) and opens every window behind, unfocused (core's
 * `modules/pi/fence-display`). Never `pi-fence`, where the fence keeps
 * its copies (`fence-copy.ts`), each to be read only through the file
 * it stands in for.
 *
 * The proxy's socket lives in a folder of its own, bound whole, so a
 * fenced command started before the proxy's socket comes back (a switch
 * restarts it) still reaches the new one: a socket bound on its own
 * would stay the old, dead one. `pi-agent.sock` beside it is the
 * proxy's old place, now a link into the folder, kept for a machine
 * whose proxy hasn't moved yet.
 *
 * The list itself lives in `fence-let-through.ts`, which a machine's
 * grants read too, so no grant binds over a door laid here.
 */
export { LET_THROUGH };

/**
 * What `place` lets through of the runtime folder: for a language
 * server, which runs code the project picked on a hover, nothing that
 * acts as the person (the agent's proxy, the clipboard, a display).
 */
function letThrough(place: FencePlace): readonly string[] {
	return place.served ? LET_THROUGH.slice(0, 1) : LET_THROUGH;
}

/** The sandboxed display's socket, in the runtime folder. */
const FENCE_DISPLAY = "pi-fence-display/wayland";

/**
 * The cgroup tree, which the root's bind would otherwise lay writable,
 * bound read-only, so a command moves no process and changes no limit.
 * The shell then covers it with the command's own cgroup alone, once it
 * knows which that is (`fence-cgroup.ts`); this bind holds wherever it
 * can't. Every move pi makes (its children's work slice, a queue's turn,
 * a World walk's shared slice) happens outside the fence, before the
 * command starts, and a command's own scope goes through the broker.
 */
const CGROUPS = "/sys/fs/cgroup";

/**
 * The SSH agent's proxy, in the runtime folder: in its own folder
 * first, else at its old place.
 */
const AGENT_PROXY = ["pi-agent/agent.sock", "pi-agent.sock"] as const;

/** The jobs broker, in the runtime folder. */
const JOBS_BROKER = "daemons/jobs-broker.sock";

/** Where the system's SSH settings are, which the fence's copy stands in for. */
export const SYSTEM_SSH_CONFIG = "/etc/ssh/ssh_config";

/** Name lookups' socket, which every fence reaches. */
const NAME_LOOKUPS = "/run/nscd/socket";

/**
 * Sockets outside the runtime folder `place` may reach: name lookups,
 * and a room's gcloud door (`fence-gcloud-door.ts`), where none is laid
 * passed over by landrun's --ignore-missing. A language server's fence
 * never reaches the door, since the door acts as the person; the strict
 * fence draws its own sockets (`strict-rules.ts`), and it is not among
 * them; a run laying the nest hides it (`fence-nest.ts`).
 */
function socketsElsewhere(place: FencePlace): readonly string[] {
	return place.served ? [NAME_LOOKUPS] : [NAME_LOOKUPS, GCLOUD_DOOR];
}

/**
 * What must never be reachable inside, as paths from the runtime folder
 * (a trailing `*` for any name it begins) or absolute. The fence lets
 * through only `LET_THROUGH`, so this list keeps nothing out itself: it
 * names what a change to `LET_THROUGH` must keep out. fence-args' test
 * checks it against each Landlock rule and each bind into the runtime
 * folder, a folder above a name included, and the preflight checks each
 * runtime name served outside live. An absolute one is seen inside
 * through the whole disk's bind, so only Landlock keeps it shut.
 */
export const NEVER_THROUGH = [
	"wayland-*",
	"niri.*",
	"quickshell",
	"quickshell-launcher",
	"launcher.sock",
	"passwords.sock",
	"op-daemon.sock",
	"1Password-BrowserSupport.sock",
	"onepassword",
	"clipboard-history.sock",
	"clipboard-history",
	"bus",
	"/run/dbus/system_bus_socket",
	"pipewire-*",
	"pulse",
	"keyring",
	"gnupg",
	"ssh-tpm-agent.sock",
	"agent-signing.sock",
	"github-broker.sock",
	"pi-github/control.sock", // opens door sessions, lifts caps
	"gcloud-broker",
	// The sessions kitty's remote control, which reads and types into
	// every session window (core's modules/quickshell/home.nix).
	"pi-sessions*",
	// The keeper of nix-offload's passes: only the exempted call outside
	// the fence records one, so nothing inside can claim a check it ran.
	"/run/nix-offload-keep.sock",
	// nix-offload's door to the standing builders, which builds as the
	// person: a fenced command reaches Nix only untrusted (ISXEG8, 13
	// November, before the person leaves Nix's trusted users).
	"/run/nix-offload-standing.sock",
	// systemd's credential service, which opens what the person's account
	// sealed with `systemd-creds --user`: the login keyring's password and
	// eero's session among them (IDEGAT, 13 November).
	"/run/systemd/io.systemd.Credentials",
	// The eero daemon's socket, where core's daemon listens
	// (modules/eero/src/daemon.rs), which reserves addresses and changes
	// the home network's settings as the person: an unfenced session asks
	// it, after the person's yes (ISXEG8, 21 November).
	"eero/socket",
	// The secret-asks daemon takes a yes from anything reaching its socket,
	// and core's passwords daemon answers whatever ask lands in the asks
	// folder, so only pi asks, from outside (../secrets/secret-ask.ts).
	"daemons/secret-asks.sock",
	"secret-asks",
	// Joel's refusals of another machine's asks, kept beside the asks: a
	// fenced command that could write there could lift his no, or hold a
	// machine to one he never gave (../secrets/room-ask-bounds.ts).
	"secret-asks-from",
	// The compile caches a host and pi's node run outside the fence
	// (compile-cache-place.ts): emptied with the runtime folder, or a
	// tmpfs of the fence's own where it fences none (`compileRoots`).
	"pi-compile",
] as const;

/** Where a fenced command runs, and the worktrees it writes (`fence-worktrees.ts`). */
export interface FencePlace extends Worktrees {
	readonly home: string;
	/** `XDG_RUNTIME_DIR`, which the fence empties. */
	readonly runtimeDir: string | undefined;
	/** Drawn for a language server: of `LET_THROUGH`, only Nix's door. */
	readonly served?: boolean;
	/** Where quests' scratch folders live, and this session's quest's own. */
	readonly scratch?: OwnFolders;
	/**
	 * Where quests' shared folders live, and this session's quest's own,
	 * kept as the scratch folders are.
	 */
	readonly share?: OwnFolders;
	/**
	 * A copy of the system's SSH settings with the files they include
	 * written in, bound over them (`fence-ssh.ts`): ssh refuses an
	 * included file its owner doesn't match, and root's files show inside
	 * as nobody's.
	 */
	readonly sshConfig?: string;
	/**
	 * A copy of `~/.npmrc` without its tokens' lines, bound over it
	 * (`fence-npmrc.ts`), or `/dev/null` where no copy could be made.
	 */
	readonly npmrc?: string;
	/** Whether Docker's settings hold a credential, emptied (`fence-docker.ts`). */
	readonly docker?: boolean;
	/**
	 * The fence's own direnv settings, in pi's folder in the runtime
	 * folder, bound read-only where they are (`fence-direnv.ts`).
	 */
	readonly direnv?: string;
	/** The work broker's trees, kept read-only but the session's own (`fence-broker-trees.ts`). */
	readonly trees?: BrokerTrees;
	/** The session's own folder of the GitHub door's (`fence-github.ts`). */
	readonly githubDoor?: string;
	/**
	 * The node's worker socket, whose folder Landlock is told of
	 * (`fence-worker-socket.ts`).
	 */
	readonly workerSocket?: string;
	/**
	 * The steer inboxes the machine's node names, kept read-only
	 * (`lib/mesh/worker-socket.ts`).
	 */
	readonly steerInboxes?: string;
	/**
	 * nix-offload's door for agents' builds, or a cloud room's own door,
	 * when the machine has one, which Nix is reached through in place of
	 * the sandboxes' door (`fence-nix-door.ts`).
	 */
	readonly nixAgents?: string;
	/**
	 * bubblewrap's words a caller lays after these, as a nested run's hides
	 * (`fence-nest.ts`), which a followed link must not seal or empty
	 * beneath any more than the fence's own.
	 */
	readonly laidAfter?: readonly string[];
	/**
	 * Entries in the home emptied beyond the hidden list, in its form (a
	 * folder ends in `/`): nix-offload's whole folder where its grant
	 * folder couldn't be settled (`fence-grant-folder.ts`).
	 */
	readonly alsoHidden?: readonly string[];
	/**
	 * The folders in the temporary folder that pi and node outside keep
	 * compiled code in (`fence-temp-caches.ts`), `tempCodeCaches()` unless
	 * a test names its own.
	 */
	readonly tempCaches?: readonly string[];
	/**
	 * The login's runtime folder's compile caches, where a host keeps its
	 * compiled code (`compile-cache-place.ts`), `loginCompileRoots()`
	 * unless a test names its own. One the fenced runtime folder holds is
	 * emptied with it; any other is a tmpfs of the fence's own, since a pi
	 * started without `XDG_RUNTIME_DIR`, as from ssh, fences none. The
	 * folder such a one lies in is the login's own, which the fence then
	 * keeps from being written (`writeKeptLogins`).
	 */
	readonly compileRoots?: readonly string[];
	/**
	 * The session's writable copies of dev's settings and git's global
	 * folder, bound in their place (`fence-dev.ts`).
	 */
	readonly devCopies?: DevCopies;
	/**
	 * The session's copies of what gcloud's ssh writes in `~/.ssh`, bound
	 * in their place (`fence-gcloud-ssh.ts`).
	 */
	readonly gcloudSsh?: GcloudSsh;
	/**
	 * Of what the machine grants (`../sandbox/machine-grants.ts`), only
	 * those the fence's own `/dev` and emptied runtime folder would hide
	 * (`grantsTheFenceHides`), bound in where they are.
	 */
	readonly grants?: MachineGrants;
	/**
	 * The machine's grants whole, read only for the bare repositories they
	 * name (`namedBare`), which the fence keeps wherever they lie, though
	 * `grants` binds only what its mounts hide.
	 */
	readonly naming?: MachineGrants;
	/**
	 * pi's folder, git's and nix's in a config home that lies outside
	 * what the fence keeps read-only already, at their real paths
	 * (`fence-config-home.ts`), kept read-only as the home folder's
	 * `.config` is.
	 */
	readonly configHome?: readonly string[];
}

/**
 * Whether an entry of the home folder is one the person browses, a
 * visible one, which only the session working in it may write: a
 * repository a command made in `~/Downloads` would run its settings'
 * filters the moment their prompt's git entered it, and
 * `core.fsmonitor=false` stops no filter (ISXEG8, 11 November). Hidden
 * entries hold programs' caches and state, which commands write.
 */
function browsed(entry: string): boolean {
	return !entry.startsWith(".");
}

/**
 * The home folder's browsed entry the session works in, which stays
 * writable, or nothing: none when it works elsewhere, in the home
 * folder itself, or in a repository home the fence keeps read-only,
 * whose own tree `gitArgs` binds back.
 */
function workingEntry(place: FencePlace): string | undefined {
	if (!place.cwd) return undefined;
	const first = relative(place.home, place.cwd).split(sep)[0] ?? "";
	if (first === "" || first === ".." || !browsed(first)) return undefined;
	const kept = REPOSITORY_HOMES.some(
		({ where, kept }) => kept && where === first,
	);
	return kept ? undefined : first;
}

/**
 * bubblewrap's arguments for the home folder: itself read-only, every
 * hidden entry but the read-only ones bound back writable, and the
 * browsed one the session works in, then each read-only path deeper
 * down bound read-only over its writable parent. A link can't be bound
 * over, so an entry that is one stays as the read-only home folder
 * holds it, and a deeper read-only path that is one makes its folder
 * read-only instead.
 */
function homeArgs(place: FencePlace, disk: Disk): string[] {
	const home = place.home;
	if (disk.kind(home) !== "folder") return [];
	const working = workingEntry(place);
	const entries = [...disk.entries(home)].sort();
	const args = ["--ro-bind", home, home];
	for (const entry of entries) {
		const path = join(home, entry);
		const kind = disk.kind(path);
		if (readOnlyEntry(entry) || kind === "link" || kind === undefined) {
			continue;
		}
		if (browsed(entry) && entry !== working) continue;
		args.push("--bind", path, path);
	}
	for (const deeper of READ_ONLY.filter((path) => path.includes("/"))) {
		const path = join(home, deeper);
		const kind = disk.kind(path);
		if (kind === undefined) continue;
		const kept = kind === "link" ? dirname(path) : path;
		if (kind === "link") tellHolderKept(path, kept);
		args.push("--ro-bind", kept, kept);
	}
	for (const path of cachesWithin(home)) {
		const entry = relative(home, path).split(sep)[0] ?? "";
		if (!entries.includes(entry)) continue;
		const kind = disk.kind(path);
		if (kind === "folder" || kind === "file") args.push("--bind", path, path);
	}
	return args;
}

/**
 * The file the system's SSH settings are in. bubblewrap won't mount on a
 * link, and NixOS makes `/etc/ssh/ssh_config` one into the store, so a
 * link's copy goes over the file it ends at: on 11 November every fenced
 * command failed with "Can't mount on symlink destination".
 */
function systemSshConfig(disk: Disk): string | undefined {
	return disk.kind(SYSTEM_SSH_CONFIG) === "link"
		? disk.real?.(SYSTEM_SSH_CONFIG)
		: SYSTEM_SSH_CONFIG;
}

/**
 * bubblewrap's arguments for the fence. A path that isn't on this
 * machine is left out, since bubblewrap refuses to bind one, and
 * nothing inside could make it.
 */
export function fenceArgs(place: FencePlace, disk: Disk = DISK): string[] {
	const exists = (path: string) => disk.kind(path) !== undefined;
	// Made before the command starts: a named home's parent stays writable
	// to it, so one missing while it runs could be made and filled by it.
	remakeNamedHomes(place.home);
	const named = namedHomesKept(place.home, disk);
	const frozen = frozenRuntimeArgs(unfencedCompileRoots(place), disk);
	// Those not kept read-only whole already, where a root was planted.
	const logins = writeKeptLogins(place, disk).filter(
		(login) => !frozen.includes(login),
	);
	// A /dev of its own, with only what any program needs (null, zero,
	// random, a tty), and the GPU's render nodes, never its card nodes
	// (fence-gpu.ts): the TPM, the camera, the microphone and the security
	// keys are devices the person's account opens.
	const args = [
		"--die-with-parent",
		"--new-session",
		"--unshare-pid",
		"--bind",
		"/",
		"/",
		// Before anything else, so every mount of the fence's own goes over
		// a named home that holds where it lays it: a named `/run` would
		// otherwise lay the host's sockets back over the runtime folder.
		...named.flatMap((top) => ["--ro-bind", top, top]),
		"--dev",
		"/dev",
		"--tmpfs",
		"/dev/shm",
		"--proc",
		"/proc",
		...renderNodeArgs(disk),
		// First, so the fence's own mounts inside go over it, writable.
		...frozen,
		// A mount of its own, which the last argument of all makes
		// read-only once the fence has laid what it lays inside: the
		// quest lock folder first, which a fenced writer still writes.
		...logins.flatMap((login) => [
			"--bind",
			login,
			login,
			...keptQuestLockArgs(login, disk),
		]),
		...workerFolderArgs(place.workerSocket, exists),
		...steerFolderArgs(place.steerInboxes, disk),
	];
	const granted = grantArgs(place.grants, disk);
	if (place.runtimeDir) {
		args.push("--perms", "0700", "--tmpfs", place.runtimeDir);
		// Straight after the emptying, so every door laid below goes over
		// a grant that would reach it.
		args.push(...granted);
		// Read-only, which a connect doesn't need written: bound writable,
		// the proxy's folder could be emptied and a command listen in the
		// proxy's place for every other session's signing (JMJ7J4).
		for (const name of letThrough(place)) {
			const path = join(place.runtimeDir, name);
			if (exists(path)) args.push("--ro-bind", path, path);
		}
		args.push(...questLockArgs(place.runtimeDir, disk));
		args.push(...questTempArgs(place.runtimeDir, place.scratch));
		args.push(...githubDoorArgs(place.githubDoor));
		// Read-only: written from outside, unfenced, so nothing inside may
		// put a link in its place for that write to follow.
		if (place.direnv && exists(place.direnv)) {
			args.push("--ro-bind", place.direnv, place.direnv);
		}
	} else {
		args.push(...granted);
	}
	// The system bus and X's sockets live outside the runtime folder;
	// covered after the grants, which a machine's grants never reach.
	for (const folder of COVERED_AFTER_GRANTS) {
		if (exists(folder)) args.push("--tmpfs", folder);
	}
	args.push(...tempCacheArgs(place.tempCaches ?? tempCodeCaches(), disk));
	args.push(...compileRootArgs(unfencedCompileRoots(place), place, disk));
	args.push(...buildersFolderArgs(disk));
	const settings = systemSshConfig(disk);
	if (place.sshConfig && exists(place.sshConfig) && settings !== undefined) {
		args.push("--ro-bind", place.sshConfig, settings);
	}
	const laidFirst = [
		...args,
		...homeArgs(place, disk),
		...brokerTreeArgs(place.trees, place.cwd, disk),
		...sshArgs(place.home, disk, place.gcloudSsh),
		...ownArgs(place.scratch, disk),
		...ownArgs(place.share, disk),
		// After the quests' folders, whose own is bound writable whole, so a
		// clone in it keeps its git folder as any other repository does.
		...gitArgs(place, disk),
		...devArgs(place, disk),
	];
	const configKept = configHomeKept(place, disk, laidFirst);
	const beforeHidden = [
		...laidFirst,
		// Last of what is bound, so no writable bind that holds it, as the
		// session's own scratch or a tree it holds may, opens it again.
		...configKept.flatMap((kept) => ["--ro-bind", kept, kept]),
	];
	const afterHidden = [
		...npmrcArgs(place, disk),
		...(place.docker ? dockerArgs(place.home, disk) : []),
		...(exists(CGROUPS) ? ["--ro-bind", CGROUPS, CGROUPS] : []),
	];
	const laid = [
		...beforeHidden,
		...hiddenArgs(
			place.home,
			disk,
			[...beforeHidden, ...afterHidden, ...(place.laidAfter ?? [])],
			place.alsoHidden,
		),
		...afterHidden,
	];
	// The folders above a config home elsewhere are pinned to the disk's
	// top, as those above a named home are. Not one in a home reached
	// through a link, by where it leads: the home is laid as it is named,
	// and a pin there would bind the disk outside back over it.
	const homeLed = disk.real?.(place.home) ?? place.home;
	const pinned = pinnedAbove(laid, place.home, disk, [
		...named,
		...configKept.filter((kept) => !within(kept, homeLed)),
	]);
	// Last, so a folder the fence makes there for a mount of its own is
	// made first; what is mounted inside stays as it was laid.
	return [...pinned, ...loginRemountArgs(logins, pinned)];
}

/**
 * bubblewrap's arguments binding each path the machine grants where it
 * is: read-only for a read, writable for a write, and a device under
 * `/dev` as one, as the render nodes are (`fence-gpu.ts`). After the
 * runtime folder is emptied, since a grant inside it would otherwise be
 * hidden. A path this machine lacks is left out, as the fence leaves out
 * every other: bubblewrap refuses to bind one. Under `/dev` only a
 * device itself is laid (`deviceGrantable`).
 */
export function grantArgs(
	grants: MachineGrants | undefined,
	disk: Disk,
): string[] {
	if (grants === undefined) return [];
	const device = (path: string) => path.startsWith("/dev/");
	const bound = (option: string) => (path: string) => {
		const laid = device(path)
			? deviceGrantable(path, disk)
			: disk.kind(path) !== undefined;
		return laid ? [option, path, path] : [];
	};
	return [
		...grants.read.flatMap(bound("--ro-bind")),
		...grants.write.flatMap((path) =>
			bound(device(path) ? "--dev-bind" : "--bind")(path),
		),
	];
}

/**
 * What the fence lays in its own `/dev`, as paths from it: the render
 * nodes in `dri`, never its card nodes (`fence-gpu.ts`), and its own
 * terminals and shared memory, `ptmx` among them.
 */
const OWN_DEVICES: readonly string[] = ["dri", "pts", "ptmx", "shm"];

/**
 * Whether a granted `path` under `/dev` is laid: only a device itself,
 * as the render nodes are, never a folder, which brings every device in
 * it, nor a link, which binds wherever it leads, nor anything in what the
 * fence lays there of its own.
 */
function deviceGrantable(path: string, disk: Disk): boolean {
	const from = path.slice("/dev/".length);
	const own = OWN_DEVICES.some(
		(name) => from === name || from.startsWith(`${name}/`),
	);
	return !own && disk.kind(path) === "file";
}

/**
 * Private keys and tokens outside `~/.ssh`, emptied inside, as paths from
 * the home folder, from `data/fence-hidden.json` (`fence-hidden.ts`, which
 * says why each is there).
 */
export const HIDDEN: readonly string[] = FENCE_HIDDEN.home;

/**
 * A hidden path's place in the home folder, and whether it is a folder:
 * the hidden list's, and `also`'s beyond it.
 */
function hiddenIn(
	home: string,
	also: readonly string[] = [],
): { path: string; folder: boolean }[] {
	return [...HIDDEN, ...also].map((hidden) => {
		const folder = hidden.endsWith("/");
		// join keeps a trailing slash, which no resolved path has.
		return { path: join(home, folder ? hidden.slice(0, -1) : hidden), folder };
	});
}

/**
 * What the fence keeps from pi's file tools in the home folder, each
 * hidden path and npm's settings, and, where one or a folder above it is
 * a link, the place it leads, since a read is checked once its links are
 * followed: a linked `~/agents` would otherwise leave its credentials
 * readable at the folder it leads to.
 */
function refusedIn(
	home: string,
	disk: Disk,
): { path: string; folder: boolean }[] {
	const kept = [
		...hiddenIn(home),
		{ path: join(home, NPMRC), folder: false },
		{ path: join(home, DOCKER_CONFIG), folder: false },
	];
	return kept.flatMap((entry) => {
		const real =
			disk.kind(entry.path) === undefined ? undefined : disk.real?.(entry.path);
		return real === undefined || real === entry.path
			? [entry]
			: [entry, { path: real, folder: entry.folder }];
	});
}

/**
 * bubblewrap's arguments binding the copy of `~/.npmrc` without its
 * tokens over it, or over the file it links to, since bubblewrap won't
 * mount on a link.
 */
function npmrcArgs(place: FencePlace, disk: Disk): string[] {
	if (!place.npmrc) return [];
	const path = join(place.home, NPMRC);
	const kind = disk.kind(path);
	const over = kind === "link" ? disk.real?.(path) : path;
	if (kind === undefined || over === undefined) return [];
	return ["--ro-bind", place.npmrc, over];
}

/**
 * pi's folder, git's and nix's in a config home elsewhere that the
 * fence binds read-only over themselves, after the mounts `before`:
 * pi reads the commands a push runs from the one, git outside the
 * fence its settings from the next and nix its plugins from the last,
 * so bound writable, as `/` is, a command could write what runs as the
 * person later (`fence-config-home.ts`). One that can't be bound is
 * said once a process, since a command can still write it.
 */
function configHomeKept(
	place: FencePlace,
	disk: Disk,
	before: readonly string[],
): string[] {
	if (!place.configHome?.length) return [];
	const { bound, left } = boundConfigHome(
		place.configHome,
		mountsOf(before),
		disk,
	);
	for (const { path, why } of left) {
		const key = `${path} left: ${why}`;
		if (told.has(key)) continue;
		told.add(key);
		process.emitWarning(
			`pi-fence: ${path} is in the config home but is not kept read-only to commands, since ${why}`,
		);
	}
	return bound;
}

/**
 * bubblewrap's arguments binding the session's copy of dev's settings
 * writable over the person's, and its git folder where it is, so
 * `GIT_CONFIG_GLOBAL` names a file there; after the home folder's
 * read-only binds, so none covers them, and before the hidden files are
 * emptied, so one in dev's folder, or a link into it, stays hidden in
 * the copy; and nothing where the person has no
 * dev settings folder, since bubblewrap mounts on no link and makes no
 * folder in the read-only home.
 */
function devArgs(place: FencePlace, disk: Disk): string[] {
	if (!place.devCopies) return [];
	const settings = join(place.home, DEV_SETTINGS);
	if (disk.kind(settings) !== "folder") return [];
	const { dev, git } = place.devCopies;
	return ["--bind", dev, settings, "--bind", git, git];
}

/** A hidden entry there to empty: where it lies, and whether a folder. */
interface Emptied {
	readonly over: string;
	readonly folder: boolean;
}

/**
 * bubblewrap's arguments emptying each hidden file and folder that is
 * there: a file bound over with `/dev/null`, a folder with an empty one
 * made read-only. A link's target is emptied instead, since bubblewrap
 * won't mount on a link and the link would still lead to it. A file
 * lying in a hidden folder is left to the folder: bubblewrap would make
 * its mount point in the emptied, read-only folder, fail, and refuse
 * every command, as a history file linked into a hidden zsh folder would;
 * so is an entry lying in another hidden folder. A link is followed
 * only where `leadsAside` lets it, given the rest of the fence, `others`.
 * `also` names entries hidden beyond the list (`FencePlace.alsoHidden`).
 */
function hiddenArgs(
	home: string,
	disk: Disk,
	others: readonly string[],
	also?: readonly string[],
): string[] {
	// The home's read-only entries lie under its one read-only bind, yet
	// are kept for a reason as any other place laid.
	const laid = [
		...laidPlaces(others, disk),
		...readOnlyPaths(home).flatMap((path) =>
			spellings(path, disk).map((at) => ({ at, sealed: false })),
		),
	];
	const emptied = hiddenIn(home, also).flatMap(
		({ path, folder }): Emptied[] => {
			const link = disk.kind(path) === "link";
			const over = link ? disk.real?.(path) : path;
			if (over === undefined) return [];
			if (link && !leadsAside(over, laid)) {
				tellLeftShown(path, over);
				return [];
			}
			const kind = disk.kind(over);
			if (folder) return kind === "folder" ? [{ over, folder }] : [];
			return kind === "file" ? [{ over, folder }] : [];
		},
	);
	// Each as spelt and resolved, since a link's target reads resolved and
	// the home may lie past a link of its own.
	const folders = emptied
		.filter((one) => one.folder)
		.flatMap((one) => spellings(one.over, disk));
	return emptied.flatMap(({ over, folder }) => {
		const inside = spellings(over, disk).some((path) =>
			folders.some((one) => path.startsWith(`${one}/`)),
		);
		if (inside) return [];
		return folder
			? ["--tmpfs", over, "--remount-ro", over]
			: ["--ro-bind", "/dev/null", over];
	});
}

/**
 * A place the rest of the fence mounts on, and whether it is sealed: a
 * filesystem of bubblewrap's own (`/proc`, `/dev`), an emptied folder
 * made read-only, or the null device bound over a path, in or beneath
 * which no mount point can be made.
 */
interface Laid {
	readonly at: string;
	readonly sealed: boolean;
}

/** Options that mount nothing at the path they take: a mode, a remount. */
const NO_PLACE = new Set(["--perms", "--remount-ro"]);

/** Options laying a filesystem of bubblewrap's own, sealed as laid. */
const OWN_FILESYSTEM = new Set(["--proc", "--dev"]);

/** What a hide binds over a file, beneath which no mount point is made. */
const NULL_DEVICE = "/dev/null";

/** The hidden links already told of in this process, as `path → target`. */
const told = new Set<string>();

/**
 * Say, once a process, that a link stands at the read-only `path`, so
 * `holder` is bound read-only in its place: every command's write
 * beside it is refused from then on, and what the link leads to is
 * as open as it was, which the generic refusal names neither of.
 */
function tellHolderKept(path: string, holder: string): void {
	const key = `${path} held by ${holder}`;
	if (told.has(key)) return;
	told.add(key);
	process.emitWarning(
		`pi-fence: ${path} is a link, so ${holder}, the folder that holds it, is read-only to commands in its place, and what the link leads to is not kept`,
	);
}

/**
 * Say, once a process, that the hidden `path` is left shown, since it
 * leads to `target`, which the fence lays for work and won't empty: a
 * person's own link there was hidden before, and a plant is only seen.
 */
function tellLeftShown(path: string, target: string): void {
	const key = `${path} → ${target}`;
	if (told.has(key)) return;
	told.add(key);
	process.emitWarning(
		`pi-fence: ${path} is a link to ${target}, which the fence lays for work, so it is left shown rather than emptied`,
	);
}

/**
 * Where bubblewrap's arguments `args` mount, each as spelt and, where
 * the disk resolves it otherwise, as resolved.
 */
function laidPlaces(args: readonly string[], disk: Disk): Laid[] {
	const mounts = mountsOf(args);
	const remounted = new Set(
		mounts.flatMap(({ option, to }) =>
			option === "--remount-ro" && to !== undefined ? [to] : [],
		),
	);
	return mounts.flatMap(({ option, from, to }): Laid[] => {
		if (to === undefined || NO_PLACE.has(option)) return [];
		const sealed =
			OWN_FILESYSTEM.has(option) ||
			from === NULL_DEVICE ||
			(option === "--tmpfs" && remounted.has(to));
		return spellings(to, disk).map((at) => ({ at, sealed }));
	});
}

/** `path` as spelt and, where the disk resolves it otherwise, as resolved. */
function spellings(path: string, disk: Disk): string[] {
	const real = disk.real?.(path);
	return real === undefined || real === path ? [path] : [path, real];
}

/**
 * Whether a link at a hidden path may lead the fence to empty `target`:
 * only where the rest of the fence, `laid`, mounts nothing on it or in
 * it, and seals no place holding it. A fenced command can write where
 * some hidden entries are missing, such as nix-offload's folder, and so
 * plant a link there. Followed into a sealed place, bubblewrap can't
 * make the mount point and refuses every command after it; followed
 * over a place laid for work (the home, the tree it stands in, a git
 * folder, `~/.config`), every later command finds it emptied, though
 * none could write there. A target inside a place bound, or emptied and
 * left writable, is one the person's link may well lead to and stays
 * followed. A link
 * elsewhere, as a dotfiles manager or agenix makes, is still followed.
 */
function leadsAside(target: string, laid: readonly Laid[]): boolean {
	return !laid.some(
		({ at, sealed }) =>
			at === target ||
			at.startsWith(target === "/" ? "/" : `${target}/`) ||
			(sealed && target.startsWith(`${at}/`)),
	);
}

/** The files in `~/.ssh` a command may read: public keys, settings and known hosts. */
const SSH_KEPT = FENCE_HIDDEN.sshKept;

/**
 * bubblewrap's arguments for `~/.ssh`: emptied, with only what names
 * hosts and keys bound back read-only, so no private key or TPM key
 * handle can be read. With the session's copies for gcloud's ssh
 * (`fence-gcloud-ssh.ts`), its known-hosts file is the session's own,
 * writable, and where its public key is kept, a stand-in takes the
 * private key's place. `--remount-ro` makes only the folder's own mount
 * read-only, never one bound in it, so the copy stays writable, as a real
 * bubblewrap shows (`fence-gcloud-ssh-bwrap.test.ts`).
 */
function sshArgs(home: string, disk: Disk, gcloud?: GcloudSsh): string[] {
	const ssh = sshFolder(home, disk);
	if (ssh === undefined) return [];
	const args = ["--tmpfs", ssh];
	const entries = [...disk.entries(ssh)].sort();
	for (const entry of entries) {
		const path = join(ssh, entry);
		if (gcloud && entry === GCLOUD_KNOWN_HOSTS) continue;
		if (SSH_KEPT.test(entry) && disk.kind(path) === "file") {
			args.push("--ro-bind", path, path);
		}
	}
	if (gcloud) {
		// Each wrap dates the session's folder afresh, and a sweep takes only
		// folders a day old, re-reading the date once it has put one aside;
		// only a wrap in the instant between its two renames can lose these
		// before bubblewrap starts, failing that one command (`sweepEnded`).
		args.push("--bind", gcloud.knownHosts, join(ssh, GCLOUD_KNOWN_HOSTS));
		if (entries.includes(`${GCLOUD_KEY}.pub`) && hasPublicHalf(ssh, disk)) {
			args.push("--ro-bind", gcloud.key, join(ssh, GCLOUD_KEY));
		}
	}
	return [...args, "--remount-ro", ssh];
}

/**
 * What in a git folder makes git run code, read-only: its settings, a
 * worktree's own, its hooks and `info` (attributes naming filters).
 * Objects, refs and the index stay writable, so commits still work.
 */
const GIT_CODE = ["config", "config.worktree", "hooks", "info"] as const;

/**
 * What a commit in a worktree writes in its repository's git folder,
 * bound back writable in a repository home the fence keeps read-only:
 * the rest of the folder stays read-only, so no command can add a
 * `commondir` that sends git to settings elsewhere, or a submodule's
 * git folder under `modules`.
 */
const GIT_WRITTEN = [
	"objects",
	"refs",
	// Where a repository keeps its refs as tables, as World's does, a
	// commit writes them here rather than in `refs`.
	"reftable",
	"logs",
	"lfs",
	"rr-cache",
] as const;

/**
 * What a command may write in the git folder `git`, which the fence
 * keeps read-only around it: what a commit writes (`GIT_WRITTEN`), and
 * the git folder of each worktree the session writes there, but for
 * what points git elsewhere or holds settings.
 */
function gitWrites(git: string, place: FencePlace): string[] {
	const own = writtenWorktrees(place)
		.map(({ gitFolder }) => gitFolder)
		.filter((folder) => folder.startsWith(`${git}/`));
	return [
		...GIT_WRITTEN.map((name) => join(git, name)),
		...grantedInside(git, place),
		...own,
	];
}

/**
 * What the fence keeps read-only in each worktree the session writes:
 * the tree's `.git` file, and what in its git folder sends git to
 * another folder or holds its settings.
 */
function ownWorktreeKept(place: FencePlace): string[] {
	return writtenWorktrees(place).flatMap(({ tree, gitFolder }) => [
		join(tree, ".git"),
		join(gitFolder, "commondir"),
		join(gitFolder, "gitdir"),
		join(gitFolder, "config.worktree"),
	]);
}

/** The repository homes the fence keeps read-only, that are folders here. */
function keptHomes(home: string, disk: Disk): string[] {
	return repositoryHomes(home)
		.filter(({ kept }) => kept)
		.map(({ top }) => top)
		.filter((top) => disk.kind(top) === "folder");
}

/**
 * The kept repository homes outside the home folder, the ones the
 * person's settings name, which `fenceArgs` binds read-only before its
 * own mounts and pins the folders above.
 */
function namedHomesKept(home: string, disk: Disk): string[] {
	return keptHomes(home, disk).filter((top) => !top.startsWith(`${home}/`));
}

/**
 * The git folders in the home folder's repositories, working and bare,
 * and in each repository home the person's settings name outside it
 * (`fence-repository-homes.ts`). A walk stops at a repository, and below the top goes only into plain
 * folders, never a hidden one or a link.
 */
export function gitFolders(home: string, disk: Disk = DISK): string[] {
	const found = new Set<string>();
	const walk = (folder: string, depth: number) => {
		for (const entry of disk.entries(folder)) {
			const path = join(folder, entry);
			const git = gitFolderAt(path, disk);
			if (git) found.add(git);
			else if (
				depth > 1 &&
				!entry.startsWith(".") &&
				disk.kind(path) === "folder" &&
				disk.kind(join(path, ".git")) === undefined
			) {
				walk(path, depth - 1);
			}
		}
	};
	for (const { top, depth } of repositoryHomes(home)) walk(top, depth);
	return [...found].sort();
}

/**
 * Whether `git` is a git folder `gitFolders` finds in a repository home
 * the fence keeps read-only, without walking every repository: what pi
 * asks before it runs git outside the fence, once a call, so it follows
 * the walk's rules rather than its listing.
 */
export function guardsGitFolder(
	git: string,
	home: string,
	disk: Disk = DISK,
): boolean {
	const working = basename(git) === ".git" && disk.kind(git) === "folder";
	const repository = working ? dirname(git) : git;
	if (gitFolderAt(repository, disk) !== git) return false;
	return repositoryHomes(home).some(({ top, depth, kept }) => {
		if (!kept) return false;
		// A named home trusted only while it is the folder pi first read: one
		// made again or put in its place may hold what a command wrote.
		if (!top.startsWith(`${home}/`) && !namedHomeHolds(home, top)) {
			return false;
		}
		const parts = relative(top, repository).split(sep);
		const first = parts[0] ?? "";
		if (first === "" || first === ".." || parts.length > depth) return false;
		let folder = top;
		return parts.slice(0, -1).every((entry) => {
			folder = join(folder, entry);
			return (
				!entry.startsWith(".") &&
				disk.kind(folder) === "folder" &&
				disk.kind(join(folder, ".git")) === undefined
			);
		});
	});
}

/**
 * The bare repositories the fence keeps as a repository home's: those
 * below the working folder (`keptUnder`), and every one the machine's
 * grants name wherever it lies, since a lane working in its own tree
 * sits beside `world.git`, not above it, and a hook it planted there
 * would run at every other lane's next commit. Not those a repository
 * home or another quest's folder already keeps, so `gitArgs` and
 * `fenceRefusesWrite` judge the same ones.
 */
function keptBeneath(place: FencePlace, disk: Disk): string[] {
	const homes = keptHomes(place.home, disk);
	const homeGits = gitFolders(place.home, disk);
	const named = namedBare(place.naming ?? place.grants, disk);
	const own = place.scratch?.own;
	const below = place.cwd ? keptUnder(place.cwd, own, named, disk) : [];
	const elsewhere = named.filter(
		(git) =>
			!(
				below.includes(git) ||
				(own !== undefined && (git === own || git.startsWith(`${own}/`)))
			),
	);
	return [...below, ...elsewhere]
		.sort()
		.filter(
			(git) =>
				!(
					homeGits.includes(git) ||
					homes.some((top) => git.startsWith(`${top}/`)) ||
					inOthersFolder(place.scratch, git) ||
					inOthersFolder(place.share, git)
				),
		);
}

/**
 * bubblewrap's arguments for git, since git runs outside the fence in
 * each repository (the person, pi's work tool). `src`, `world` and each
 * repository home the person's settings name are read-only, so no
 * command makes a repository there, not even after it starts, and so is each
 * git folder in them but what a commit writes (`GIT_WRITTEN`). In a
 * repository elsewhere, what runs code is read-only (`GIT_CODE`). A
 * repository's whole `worktrees` folder is read-only too, one mount
 * rather than hundreds, so no command changes another tree's settings
 * or makes a git folder of its own in there for a tree to be pointed
 * at. The session's own tree and its git folder are bound back
 * writable, with its settings and links still read-only, and so is its
 * tree's `.git` file; so is each other worktree it holds.
 *
 * A bare repository a level or two below the working folder is kept as
 * a repository home's is, wherever it lies: a World node starts its lanes
 * in `/world`, beside `world.git` (ISXEG8's
 * R-strict-cwd-above-world-git), and a fence that writes everything
 * would otherwise let a command write that repository's settings and
 * hooks, which git runs at the next commit outside the fence. A working
 * clone there, and a bare repository in the session's own quest
 * scratch, which the session fetches into and collects, are left as
 * writable as the folder they lie in, as before any was kept, so `git
 * push -u`, `git remote add` and `git worktree add` work in them. One
 * in another quest's scratch or shared folder is left read-only whole,
 * as `ownArgs` lays it. One the machine's grants name is kept wherever
 * it lies (`keptBeneath`).
 */
function gitArgs(place: FencePlace, disk: Disk): string[] {
	const there = (path: string) => {
		const kind = disk.kind(path);
		return kind === "file" || kind === "folder";
	};
	const bound = (flag: string, paths: readonly string[]) =>
		paths.filter(there).flatMap((path) => [flag, path, path]);
	const homes = keptHomes(place.home, disk);
	const inKept = (path: string) =>
		homes.some((top) => path.startsWith(`${top}/`));
	const homeGits = gitFolders(place.home, disk);
	// Kept whole, as a repository home is, but for what a commit writes.
	const beneath = keptBeneath(place, disk);
	const kept: string[] = [];
	const written: string[] = [];
	const trees: string[] = [];
	for (const git of [...homeGits, ...beneath]) {
		trees.push(join(git, "worktrees"));
		if (inKept(git) || beneath.includes(git)) {
			for (const name of GIT_WRITTEN) written.push(join(git, name));
			if (beneath.includes(git)) written.push(...grantedInside(git, place));
		} else {
			for (const name of GIT_CODE) kept.push(join(git, name));
			kept.push(join(git, "worktrees"));
		}
	}
	const owned = writtenWorktrees(place);
	const ownBack = owned
		.map(({ gitFolder }) => gitFolder)
		.filter((own) => trees.some((path) => own.startsWith(`${path}/`)));
	const treeBack = owned.map(({ tree }) => tree).filter(inKept);
	const ownKept = ownWorktreeKept(place);
	// A named home is bound already, before the fence's own mounts.
	const inHome = homes.filter((top) => top.startsWith(`${place.home}/`));
	return [
		...inHome.flatMap((top) => ["--ro-bind", top, top]),
		...bound("--ro-bind", beneath),
		...bound("--bind", written),
		...bound("--ro-bind", kept),
		...bound("--bind", treeBack),
		...bound("--bind", ownBack),
		...bound("--ro-bind", ownKept),
	];
}

/**
 * What the machine grants a command write to inside `git`, a repository
 * the fence keeps, but for what runs code (`GIT_CODE`): a World node
 * grants its lanes `world.git`'s `worktrees`, which they cut trees in,
 * and keeping the repository must not take back what the machine gave.
 * A language server runs no one's ask, so takes none. On a room, whose
 * lanes share one `worktrees`, none of it is granted whole: each git
 * folder a lane writes is its own tree's, bound back one by one
 * (`gitArgs`), since another lane's is that lane's tree too (round
 * 000008 on #2660, B; ISXEG8).
 */
function grantedInside(git: string, place: FencePlace): string[] {
	if (place.served) return [];
	const shared = place.trees?.kept === undefined ? [] : [WORKTREES];
	return (place.naming?.write ?? []).filter((path) => {
		if (!path.startsWith(`${git}/`)) return false;
		const part = path.slice(git.length + 1).split("/")[0] ?? "";
		return !([...GIT_CODE, ...shared] as readonly string[]).includes(part);
	});
}

/** Where a repository keeps its worktrees' own git folders. */
const WORKTREES = "worktrees";

/**
 * landrun's arguments for the fence: every path, and only the listed
 * sockets. Where the agents' Nix door serves, or a room's own, it
 * stands in for the sandboxes' door rather than beside it, so a command naming the
 * sandboxes' door builds nothing on this machine either (council
 * 000193, A); its socket is still laid, and Landlock refuses it.
 */
export function fenceRules(place: FencePlace): string[] {
	const laid = letThrough(place).filter(
		(name) => !(place.nixAgents && name === LET_THROUGH[0]),
	);
	const sockets = [
		...socketsElsewhere(place),
		...(place.runtimeDir
			? laid.map((name) => join(place.runtimeDir as string, name))
			: []),
		...(place.githubDoor ? [place.githubDoor] : []),
		...(place.workerSocket ? [workerSocketRule(place.workerSocket)] : []),
		...(place.nixAgents ? [place.nixAgents] : []),
	];
	return [
		"--rwx",
		"/",
		...sockets.flatMap((path) => ["--unix", path]),
		"--unrestricted-network",
		"--ignore-missing",
	];
}

/**
 * The SSH agent's proxy, for `SSH_AUTH_SOCK` inside, when it's there;
 * without it no SSH agent is reachable inside at all.
 */
export function agentProxy(
	runtimeDir: string | undefined,
	disk: Disk = DISK,
): string | undefined {
	if (!runtimeDir) return undefined;
	return AGENT_PROXY.map((name) => join(runtimeDir, name)).find(
		(path) => disk.kind(path) !== undefined,
	);
}

/**
 * The jobs broker's socket, when it's there, so a fenced session is told
 * to ask it for what systemctl and systemd-run can't reach inside.
 */
export function jobsBroker(
	runtimeDir: string | undefined,
	disk: Disk = DISK,
): string | undefined {
	if (!runtimeDir) return undefined;
	const path = join(runtimeDir, JOBS_BROKER);
	return disk.kind(path) === undefined ? undefined : path;
}

/**
 * The sandboxed display, for `WAYLAND_DISPLAY` inside, when core runs
 * one; without it a fenced command names no display and opens no window.
 */
export function fenceDisplay(
	runtimeDir: string | undefined,
	disk: Disk = DISK,
): string | undefined {
	if (!runtimeDir) return undefined;
	const path = join(runtimeDir, FENCE_DISPLAY);
	return disk.kind(path) === undefined ? undefined : path;
}

/**
 * The login's compile caches that the fenced runtime folder doesn't
 * hold, which the fence lays a tmpfs of its own over.
 */
function unfencedCompileRoots(place: FencePlace): readonly string[] {
	const runtime = place.runtimeDir;
	return (place.compileRoots ?? loginCompileRoots()).filter(
		(root) =>
			!(runtime && (root === runtime || root.startsWith(`${runtime}/`))),
	);
}

/**
 * The login's runtime folders the fence doesn't empty, as a pi started
 * without `XDG_RUNTIME_DIR` leaves its login's: each folder, made
 * already, that an unfenced compile root lies in. The fence keeps each
 * from being written, since the desktop's mark that someone is at the
 * machine is a file there (`../away/evidence.ts`), and a command that
 * touched it would end the absence of every session reading it. Its
 * sockets are still reached, as a connect writes nothing, so what such
 * a pi's commands reach there stays theirs; emptying it as the fenced
 * runtime folder is emptied would close that too, and is not done here.
 * Each once, whatever roots it holds: a second mount of its own would
 * lie over the first, and leave neither remounted.
 */
function writeKeptLogins(place: FencePlace, disk: Disk): string[] {
	const logins = unfencedCompileRoots(place)
		.map((root) => dirname(root))
		.filter((login) => disk.kind(login) === "folder");
	return [...new Set(logins)];
}

/**
 * bubblewrap's arguments making each of `logins` read-only, where the
 * mount of its own that `args` gave it is still what a command meets
 * there. One a later mount lies over, as the home's would where it
 * holds the folder, or a grant of a folder above it, is left as that
 * mount leaves it: bubblewrap refuses to remount a path that is no
 * mount, and the fence would then run nothing at all.
 */
function loginRemountArgs(
	logins: readonly string[],
	args: readonly string[],
): string[] {
	const mounts = mountsOf(args);
	return logins.flatMap((login) => {
		// The first laid there is the fence's own, before any grant.
		const own = mounts.find(({ from, to }) => from === login && to === login);
		const laid = own?.at ?? args.length;
		const covered = mounts.some(
			({ at, to }) => at > laid && (to === login || login.startsWith(`${to}/`)),
		);
		return covered ? [] : ["--remount-ro", login];
	});
}

/**
 * A tmpfs of the fence's own over each compile root, whether or not it
 * is there yet, or a command could make it and plant code a host runs;
 * bubblewrap makes the folder for its mount. Where the runtime folder it
 * lies in isn't made yet, as before a login, the folder that runtime
 * folder would be made in is hidden instead, so one mounted there later
 * never shows inside. Nothing goes over a root that is no folder, since
 * bubblewrap can't mount over it: `frozenRuntimeArgs` keeps that one.
 */
function compileRootArgs(
	roots: readonly string[],
	place: FencePlace,
	disk: Disk,
): string[] {
	const args: string[] = [];
	const runtime = place.runtimeDir;
	const hidden = new Set<string>();
	for (const root of roots) {
		const runtimeFolder = dirname(root);
		if (disk.kind(runtimeFolder) === undefined) {
			const above = dirname(runtimeFolder);
			const holdsRuntime =
				runtime !== undefined &&
				(runtime === above || runtime.startsWith(`${above}/`));
			if (
				disk.kind(above) === "folder" &&
				!holdsRuntime &&
				!hidden.has(above)
			) {
				hidden.add(above);
				args.push("--tmpfs", above);
			}
			continue;
		}
		const kind = disk.kind(root);
		if (kind === undefined || kind === "folder")
			args.push("--perms", "0700", "--tmpfs", root);
	}
	return args;
}

/**
 * The runtime folder holding a compile root that is no folder, as one
 * planted there would be, kept read-only: bubblewrap can't mount over
 * the root, and a command could otherwise swap it for a private folder
 * of planted code the next host trusts. Its sockets are still reached,
 * as a connect writes nothing.
 */
function frozenRuntimeArgs(roots: readonly string[], disk: Disk): string[] {
	const frozen = new Set<string>();
	for (const root of roots) {
		const kind = disk.kind(root);
		if (kind !== undefined && kind !== "folder") frozen.add(dirname(root));
	}
	return [...frozen].flatMap((folder) => ["--ro-bind", folder, folder]);
}

/**
 * The fence's door to Nix, for `NIX_REMOTE` inside: nix-offload's door
 * for agents' builds, or a room's own, where `nixAgents` names it, else
 * the sandboxes' door in the runtime folder.
 */
export function nixDoor(
	runtimeDir: string | undefined,
	nixAgents?: string,
): string | undefined {
	if (nixAgents) return `unix://${nixAgents}`;
	return runtimeDir ? `unix://${join(runtimeDir, LET_THROUGH[0])}` : undefined;
}

/**
 * Whether an absolute path lies where the fence keeps pi's own file
 * tools from writing: a read-only path, the runtime folder, another
 * quest's scratch or shared folder, `src` and `world` but the session's own tree
 * there (its `.git` file aside), the work broker's trees and records
 * but the trees the session may write (their `.git` files aside), a
 * browsed entry of the home folder but the one the session works in, or
 * the home folder itself, where only an entry already there and bound
 * back writable may be written; and the steer inboxes, and pi's
 * folder, git's and nix's in a config home elsewhere, which the fence
 * keeps read-only to commands too, wherever they lie. A path through the session's own quest's
 * `TMPDIR` link in the runtime folder is judged where it leads.
 */
export function fenceRefusesWrite(
	named: string,
	place: FencePlace,
	disk: Disk = DISK,
): boolean {
	const path = pastQuestTempLink(named, place.runtimeDir, place.scratch);
	const kept = [
		...readOnlyPaths(place.home),
		...(place.runtimeDir ? [place.runtimeDir] : []),
		// Written inside, but only to a tmpfs that goes with the command.
		...(place.tempCaches ?? tempCodeCaches()),
		...unfencedCompileRoots(place),
		...writeKeptLogins(place, disk),
		// As named, and where a link among them leads.
		...steerFolders(place.steerInboxes),
		...steerFoldersOn(place.steerInboxes, disk),
	];
	const inside = (folder: string) =>
		path === folder || path.startsWith(`${folder}/`);
	// Before the trees are asked: one of these in a tree the session may
	// write is still not its to write.
	if ((place.configHome ?? []).some(inside)) return true;
	const caches = cachesWithin(place.home);
	// A tree the broker lets this session write, though pi's state holds it.
	const inTrees = brokerTreesRefuseWrite(path, place.trees, place.cwd, disk);
	if (kept.some(inside) && !caches.some(inside) && inTrees !== false) {
		return true;
	}
	if (dirname(path) === place.home && readOnlyEntry(basename(path))) {
		return true;
	}
	if (inBuildersFolder(path)) return true;
	for (const folders of [place.scratch, place.share]) {
		if (folders && inside(folders.root)) {
			return !(folders.own && inside(folders.own));
		}
	}
	if (keptHomes(place.home, disk).some(inside)) {
		return !writtenWorktrees(place).some(
			({ tree }) => inside(tree) && path !== join(tree, ".git"),
		);
	}
	const beneath = keptBeneath(place, disk).find(inside);
	if (beneath) {
		const own = ownWorktreeKept(place);
		return !gitWrites(beneath, place).some(inside) || own.some(inside);
	}
	if (inTrees !== undefined) return inTrees;
	if (path === place.home) return true;
	const first = relative(place.home, path).split(sep)[0] ?? "";
	const inHome = first !== "" && first !== "..";
	if (inHome && browsed(first) && first !== workingEntry(place)) return true;
	if (dirname(path) !== place.home) return false;
	const kind = disk.kind(path);
	return kind === undefined || kind === "link";
}

/**
 * Whether a path, already resolved, lies where the fence keeps pi's own
 * file tools from reading: another process's files in `/proc`, a hidden
 * key (`HIDDEN`), npm's settings, which hold registry tokens (commands
 * read a copy without them), or where either is a link, the place it
 * leads; or the runtime folder, which holds the clipboard's pictures
 * and the desktop's sockets.
 */
export function fenceRefusesRead(
	path: string,
	place: FencePlace,
	disk: Disk = DISK,
): boolean {
	// pi's own /proc/self resolves to its pid, so it is refused too: its
	// open files are pipes and sockets no fenced command could reach.
	if (/^\/proc\/(\d+|thread-self)(\/|$)/.test(path)) return true;
	if (buildersSecret(path)) return true;
	const refused = refusedIn(place.home, disk).some(({ path: at, folder }) =>
		folder ? path === at || path.startsWith(`${at}/`) : path === at,
	);
	if (refused) return true;
	if (sshSecret(path, place.home, disk)) return true;
	const runtime = place.runtimeDir;
	return (
		runtime !== undefined &&
		(path === runtime || path.startsWith(`${runtime}/`))
	);
}

/**
 * The folder `~/.ssh` is, where it leads when it's a link: a dotfiles
 * manager or an impermanent home links it elsewhere, and its keys are
 * there all the same. Undefined where it leads to no folder.
 */
function sshFolder(home: string, disk: Disk): string | undefined {
	const ssh = join(home, ".ssh");
	const kind = disk.kind(ssh);
	if (kind === "folder") return ssh;
	const real = kind === "link" ? disk.real?.(ssh) : undefined;
	return real !== undefined && disk.kind(real) === "folder" ? real : undefined;
}

/**
 * Whether `path` lies in `~/.ssh` (or where it leads) under an entry the
 * fence empties for commands: a private key, or a TPM key's handle.
 */
function sshSecret(path: string, home: string, disk: Disk): boolean {
	const ssh = join(home, ".ssh");
	const real = disk.kind(ssh) === "link" ? disk.real?.(ssh) : undefined;
	return [ssh, ...(real === undefined ? [] : [real])].some((folder) => {
		if (!path.startsWith(`${folder}/`)) return false;
		const entry = path.slice(folder.length + 1).split("/")[0] ?? "";
		return !SSH_KEPT.test(entry);
	});
}

/**
 * What lies inside `path`, already resolved, that `fenceRefusesRead`
 * refuses and is there: a search that walks `path` would open it, though
 * naming it is refused. The first found, or undefined when none is, so a
 * search of a tree or a quiet folder runs as before.
 */
export function fenceHidesBeneath(
	path: string,
	place: FencePlace,
	disk: Disk = DISK,
): string | undefined {
	const beneath = (at: string) =>
		at.startsWith(path === "/" ? "/" : `${path}/`);
	const ssh = sshFolder(place.home, disk);
	const sshSecrets =
		ssh === undefined
			? []
			: disk
					.entries(ssh)
					.filter((entry) => !SSH_KEPT.test(entry))
					.map((entry) => join(ssh, entry));
	const candidates = [
		...refusedIn(place.home, disk).map(({ path: at }) => at),
		...sshSecrets,
		...lenderFolders(disk),
		...(place.runtimeDir === undefined ? [] : [place.runtimeDir]),
		// Any process's own folder stands for them all, so `/proc` itself
		// counts as holding what it hides. pi's own stands for them, since
		// a /proc mounted to hide other users' processes still shows it.
		"/proc/self",
	];
	return candidates.find(
		(at) => beneath(at) && at !== path && disk.kind(at) !== undefined,
	);
}
