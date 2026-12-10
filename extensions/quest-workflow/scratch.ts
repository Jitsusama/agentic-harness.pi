/**
 * Where the agent's commands put temporary files and Go's caches while
 * a quest is loaded: its workspace, which conclude removes, rather than
 * the system temp directory or the account's caches, which no quest
 * owns and so nothing reaps.
 *
 * The gate used to refuse every write to `/tmp` and name the workspace
 * instead, and 69 refusals in a week were that: one retry each, for a
 * goal nobody disputed. Setting `TMPDIR` gets the same outcome without
 * a refusal, since `mktemp` and most tools already follow it.
 *
 * `TMPDIR` is a short link in the login's runtime folder, or the system
 * temp directory where there is no runtime folder of this account's
 * alone (a Mac), rather than the workspace path itself, because the workspace path is about 75
 * characters and a Unix socket path may be at most 107. Tools that make
 * one under `TMPDIR` (Python's multiprocessing adds 33 characters) would
 * fail past that. The bytes still land in the workspace, where they are
 * counted and cleared, and a write through the link reads as the
 * quest's scratch, since the gate compares real paths.
 */

import {
	lstatSync,
	mkdirSync,
	readlinkSync,
	realpathSync,
	renameSync,
	symlinkSync,
	unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { questWorkspace } from "../../lib/core/internal/quest/workspace.ts";
import { type SessionRef, sessionSlot } from "../../lib/core/session/index.ts";
import { removeTreeOff } from "../../lib/internal/files/remove-tree.ts";
import {
	btrfsFolders,
	makeWorkspace,
	type WorkspaceFolders,
	workspaceDirOf,
} from "./workspace.ts";

/**
 * The start of every link's name, to be followed by the quest's ID.
 *
 * `pi-quest-` because disk-guard's temp pass leaves that prefix alone
 * and takes other idle names that look made up, which `pi-QEST-<id>`
 * does, since it ends in a run with digits in it. Named that way, eleven
 * links went at once under urgent disk pressure on 24 October. A
 * background job reading through one met "No such file or directory"
 * until its session's next command made the link again.
 */
export const TEMP_LINK_PREFIX = "pi-quest-";

/** The folder jiti keeps compiled TypeScript in, under a temp folder. */
const JITI_FOLDER = "jiti";

/**
 * Point the quest's `tmp/jiti` at `shared`, the cache this pi's own start
 * used, so a pi started under the quest's `TMPDIR` (a subagent, a load
 * check, a test) finds the harness already compiled.
 *
 * jiti names each compiled file by a hash of its source, so one cache
 * serves every quest and every install. Kept per quest, a first start
 * compiled the whole harness again: 8 to 10 s cold against 2 s warm at
 * low load, and about 25 s at CPU pressure 47%, on 30 October, when 35
 * quests' copies held 1,064 MB beside the shared 777 MB. A quest's own
 * copy is moved aside at once and removed in the background. A quest
 * whose cache can't be shared keeps its own, which jiti makes.
 */
function shareJitiCache(tmp: string, shared: string): void {
	const link = path.join(tmp, JITI_FOLDER);
	try {
		mkdirSync(shared, { recursive: true });
		// A pi started inside the quest's TMPDIR would name the quest's
		// own folder, which is no cache to share.
		if (inside(realpathSync(shared), realpathSync(tmp))) return;
		const stat = lstatSync(link, { throwIfNoEntry: false });
		if (stat?.isSymbolicLink() && readlinkSync(link) === shared) return;
		if (stat?.isDirectory()) {
			const aside = `${link}.old-${process.pid}-${Date.now()}`;
			renameSync(link, aside);
			void removeTreeOff(aside).catch(() => {
				// What is left is in tmp/, which conclude and the disk guard clear.
			});
		} else if (stat) {
			unlinkSync(link);
		}
		symlinkSync(shared, link);
	} catch {
		// Another command made the link meanwhile, or the shared folder
		// can't be made: jiti compiles into the quest's own, as before.
	}
}

/** Whether `child` is `folder` or lies inside it. */
function inside(child: string, folder: string): boolean {
	return child === folder || child.startsWith(folder + path.sep);
}

/**
 * Where the short link goes: on Linux, the login's runtime folder where
 * it is this account's alone, else the system temp directory. A Mac's
 * fence closes its runtime folder whole, so its links stay in `/tmp`.
 *
 * Not `/tmp` first, since anything any account runs may empty it: on
 * 22 November a test suite run with no `TMPDIR` removed every name in
 * it, the quests' links among them, about once a second for 70 s, and
 * background jobs writing through a link failed until it was remade.
 * And a fenced command may write `/tmp`, so it could plant or swap a
 * link there. The fence lays each command a runtime folder of its own,
 * empty but for this session's own link (fence-quest-temp.ts): what a
 * command plants there dies with it, reaching no other command and not
 * pi outside.
 */
export function shortLinkRoot(
	env: NodeJS.ProcessEnv = process.env,
	platform: NodeJS.Platform = process.platform,
): string {
	const runtime = env.XDG_RUNTIME_DIR;
	const linux = platform === "linux";
	return linux && runtime && isPrivateFolder(runtime) ? runtime : systemTemp();
}

/**
 * Whether `folder` is a folder of this account's that no other may reach:
 * itself, not a link to one, whose target could change under it.
 */
function isPrivateFolder(folder: string): boolean {
	try {
		const stat = lstatSync(folder);
		const ours = !process.getuid || stat.uid === process.getuid();
		return stat.isDirectory() && ours && (stat.mode & 0o077) === 0;
	} catch {
		// Not there: no runtime folder to link in.
		return false;
	}
}

/** The system temp directory: `/tmp` when there is one, else the OS temp. */
function systemTemp(): string {
	try {
		// macOS's /tmp is a link to /private/tmp, which serves as well.
		const stat = lstatSync("/tmp");
		if (stat.isDirectory() || stat.isSymbolicLink()) return "/tmp";
	} catch {
		// No /tmp, as on some Windows setups; the OS temp is the next best.
	}
	return tmpdir();
}

/**
 * The link to `target` at `link`, made or repaired, or undefined when
 * something that is not our link to it already sits there. Somebody
 * else's file in a shared directory is never replaced.
 */
function linkTo(link: string, target: string): string | undefined {
	let stat: ReturnType<typeof lstatSync> | undefined;
	try {
		stat = lstatSync(link);
	} catch {
		stat = undefined;
	}
	if (stat && !stat.isSymbolicLink()) return undefined;
	if (stat && process.getuid && stat.uid !== process.getuid()) return undefined;
	if (stat && readlinkSync(link) === target) return link;
	if (stat) unlinkSync(link);
	symlinkSync(target, link);
	return link;
}

/** The variable that names the quest a command's work is for. */
const QUEST_ENV = "PI_QUEST";

/**
 * What the loaded quest's commands carry: the quest's id, which the
 * machine reads to share CPU and disk by quest, its `TMPDIR`, and Go's
 * build and module caches in its workspace, so they go with the quest.
 * Left to themselves they sit in the account, where on 26 October they
 * held 6.4 GB that no quest owned. Cargo's needs no variable: its build
 * folder is in the project, so a tree's goes with the tree. The id
 * stays when the temp folder can't be made, since a command that keeps
 * its files elsewhere still does the quest's work.
 *
 * `scratchOf` is the quest whose scratch they write, where that is not
 * the loaded one: a fenced session's first (`ownScratchQuest` below). The id
 * named is still the loaded quest's, whose work the command does.
 */
export function questCommandEnvironment(
	workspaceRoot: string,
	questId: string | null,
	linkRoot: string = shortLinkRoot(),
	scratchOf: string | null = questId,
): Record<string, string> | undefined {
	if (!questId) return undefined;
	const scratch = scratchOf ?? questId;
	let tmp: string | undefined;
	try {
		tmp = questTempDir(workspaceRoot, scratch, linkRoot);
	} catch {
		tmp = undefined;
	}
	// Go's caches only beside a TMPDIR: a workspace that could not be
	// made for one could not hold them either.
	const dir = tmp ? workspaceDirOf(workspaceRoot, scratch) : undefined;
	return {
		[QUEST_ENV]: questId,
		...(tmp ? { TMPDIR: tmp } : {}),
		...(dir
			? {
					GOCACHE: path.join(dir, "cache", "go-build"),
					GOMODCACHE: path.join(dir, "cache", "go-mod"),
				}
			: {}),
	};
}

/**
 * Take away a quest's short links once its workspace is gone, when each
 * is still ours and points there: where links go now, and in the system
 * temp directory, where they went before.
 */
export function dropTempLink(
	questId: string,
	linkRoots: readonly string[] = [shortLinkRoot(), systemTemp()],
): void {
	for (const root of new Set(linkRoots)) dropLinkIn(root, questId);
}

/** Take away the quest's link in `linkRoot`, when it is ours and points there. */
function dropLinkIn(linkRoot: string, questId: string): void {
	const link = path.join(linkRoot, `${TEMP_LINK_PREFIX}${questId}`);
	try {
		const stat = lstatSync(link);
		if (!stat.isSymbolicLink()) return;
		if (process.getuid && stat.uid !== process.getuid()) return;
		if (!readlinkSync(link).includes(questId)) return;
		unlinkSync(link);
	} catch {
		// No link, or one gone since: nothing to take away.
	}
}

/**
 * The `TMPDIR` for a quest's commands, made on first need: a short link
 * to its workspace's `tmp/`, or the `tmp/` itself when the link cannot
 * be made. Undefined for an ID that names no workspace.
 */
export function questTempDir(
	workspaceRoot: string,
	questId: string | null,
	linkRoot: string = shortLinkRoot(),
	folders: WorkspaceFolders = btrfsFolders,
	jitiCache: string = path.join(tmpdir(), JITI_FOLDER),
): string | undefined {
	if (!questId || !workspaceDirOf(workspaceRoot, questId)) return undefined;
	const { dir, tmp } = questWorkspace(workspaceRoot, questId);
	makeWorkspace(dir, folders);
	mkdirSync(tmp, { recursive: true });
	shareJitiCache(tmp, jitiCache);
	const link = path.join(linkRoot, `${TEMP_LINK_PREFIX}${questId}`);
	try {
		const made = linkTo(link, tmp);
		if (made) {
			// Made again, so a later failure is a new one, and said.
			saidUnlinked.delete(link);
			return made;
		}
		sayUnlinked(link, tmp, "something not our link sits there");
	} catch (error) {
		// A temp directory we cannot write a link into still leaves the
		// workspace, whose long path is fine for everything but sockets.
		sayUnlinked(link, tmp, error instanceof Error ? error.message : error);
	}
	return tmp;
}

/** The links said to be unmade since each was last made, so each failure is said once. */
const saidUnlinked = new Set<string>();

/**
 * Say once on stderr, a host's journal, that a quest's `TMPDIR` is its
 * scratch's own `tmp/` since its link couldn't be made, so a dangling
 * setup is seen: the long path still works, but for sockets.
 */
function sayUnlinked(link: string, tmp: string, why: unknown): void {
	if (saidUnlinked.has(link)) return;
	saidUnlinked.add(link);
	process.stderr.write(
		`[quest-workflow] TMPDIR is ${tmp} itself, since its link ${link} couldn't be made: ${String(why)}\n`,
	);
}

/**
 * The quest whose scratch a session's commands write.
 *
 * For most sessions that is the loaded quest's: its commands are given
 * that quest's `TMPDIR`, and loading another moves the next command's
 * scratch with it.
 *
 * A fenced session keeps the scratch of the first quest it held. The
 * fence takes as a command's own the scratch its `TMPDIR` names
 * (lib/internal/sandbox/quest-folders.ts) and closes every other
 * quest's, since a quest's own sessions run what they find in theirs.
 * Followed through a load, that let one tool call open any quest's
 * scratch to a fenced command, which is the session that reads
 * strangers' text. The load itself stands: every seat on a machine
 * worked from afar is fenced, and one that puts a quest down and takes
 * up another does so there as it would anywhere. Its commands go on
 * writing the first quest's scratch until the session is started on
 * the other, which the load's answer says.
 *
 * The first quest is held for the process, across a reload, which a
 * tool call can ask for too.
 */

/** The first quest a fenced session held, once it has held one. */
export interface OwnScratch {
	quest?: string;
}

/**
 * What this session's process holds, kept across a reload. With no
 * `ref` it is the ambient session's, as when an extension starts: the
 * offer of a command's variables asks then and keeps what it is given,
 * since an offer that throws leaves its variables out.
 */
export const ownScratchHeld = (ref?: SessionRef): OwnScratch =>
	sessionSlot("agentic-harness.quest-workflow.own-scratch", ref, () => ({}));

/**
 * The quest whose scratch the next command writes, with `loaded` the
 * quest the session holds now: `loaded`, unless the session is fenced
 * and held another first. None while no quest is loaded.
 */
export function ownScratchQuest(
	loaded: string | null,
	fenced: boolean,
	held: OwnScratch,
): string | null {
	if (!fenced || loaded === null) return loaded;
	held.quest ??= loaded;
	return held.quest;
}

/**
 * What a load says where the session's commands keep writing `own`'s
 * scratch and not `loaded`'s: nothing where they are the same.
 */
export function ownScratchSaid(
	loaded: string | null,
	own: string | null,
): string {
	if (loaded === null || own === null || loaded === own) return "";
	return `This session is fenced, so its commands keep ${own}'s scratch and temp folder, and ${loaded}'s stays closed to them: a fenced command writes one quest's scratch, the first its session held. \`quest spawn id: ${loaded}\` starts a session whose commands write ${loaded}'s.`;
}
