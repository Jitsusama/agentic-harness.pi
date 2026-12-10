/**
 * The trees this session holds, listed, and one given back: refused while
 * it holds uncommitted work, or when a quest holds it, or when the
 * provider that cut it isn't here to remove it; set aside whole when git
 * won't run in it to say what it holds.
 */

import { existsSync, lstatSync, readlinkSync, statSync } from "node:fs";
import {
	basename,
	dirname,
	isAbsolute,
	join,
	relative,
	resolve,
} from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { citeListing } from "../../../lib/core/result/listing.ts";
import { openSessionStore } from "../../../lib/core/result/location.ts";
import type { HeldTree, TreeBroker } from "../../../lib/core/work/broker.ts";
import {
	blocksRepoint,
	type WorkHistory,
} from "../../../lib/core/work/history.ts";
import { resolvedPath } from "../../../lib/core/work/in-use.ts";
import { RecordWent } from "../../../lib/core/work/memory.ts";
import { readPlain } from "../../../lib/core/work/plain-file.ts";
import {
	GUARD_WORDS,
	HAND_LOCKED,
	plainWords,
	StuckAside,
	setAsideWhole,
	strandedDir,
} from "../../../lib/core/work/stranded.ts";
import {
	branchesKeptForSession,
	KEPT_BRANCHES,
	type KeptBranch,
} from "../../../lib/core/work/sweep-kept-branches.ts";
import {
	awayFromRepository,
	lockState,
} from "../../../lib/core/work/tree-entries.ts";
import { refusalKind } from "../../../lib/internal/sandbox/refusal-kind.ts";
import { gitRules } from "../../../lib/internal/sandbox/sandbox.ts";
import {
	gitRun,
	namedGitFolder,
	real,
	within,
} from "../../../lib/internal/sandbox/tree-git.ts";
import { CARRIED } from "../../../lib/internal/work-records.ts";
import { displayPath } from "../../../lib/ui/path.ts";
import { treeDir } from "../broker.ts";
import { GLYPH, treeLine } from "../render.ts";
import { sweepLockPath, useSigns } from "../sweep.ts";
import { CLAIMED_PROVIDER } from "./held.ts";
import { type Answer, refuse, say } from "./shared.ts";

/**
 * The held trees that still stand, each this session holds held by it
 * still, and its use dated when `asked`, as an action naming one is: a
 * tree named there is read by path after. A listing names them all and
 * uses none, so it passes false: a session that listed its trees every
 * few hours kept every snapshot it ever cut from the idle sweep, 265 of
 * them for one session on 30 November, where a snapshot the sweep took
 * after four idle hours is cut again in seconds by asking for it. One a
 * sweep took meanwhile is left out. One whose holding is refused is
 * still listed, since it is still held and a listing never fails for it.
 *
 * Only this session's own are held: those it cut, and those whose
 * records name it, as a session resumed after a restart holds its
 * own. The broker lists every tree recorded on the machine, and holding
 * them all made the lister an owner of every tree, which no sweep could
 * then take; and each reads the whole record folder.
 *
 * A listing asks first which of its own already name it, in one reading
 * of the records, and holds only the rest one at a time: each of those
 * reads the whole folder three times, so on 5 December a session's
 * listing on a Mac holding 2,600 records took half an hour.
 */
export async function datedHeld(
	broker: Pick<TreeBroker, "used" | "heldHere" | "heldAlready">,
	held: readonly HeldTree[],
	asked = true,
): Promise<HeldTree[]> {
	const ours = await broker.heldHere(held).catch(() => new Set<string>());
	const already = asked
		? new Set<string>()
		: await broker
				.heldAlready(held.filter((tree) => ours.has(tree.path)))
				.catch(() => new Set<string>());
	const standing = await Promise.all(
		held.map(async (tree) => {
			if (!ours.has(tree.path) || already.has(tree.path)) return tree;
			try {
				return (await broker.used(tree, { asked })) ? tree : undefined;
			} catch {
				// Refused, as a held lock or a full disk does: still ours.
				return tree;
			}
		}),
	);
	return standing.filter((tree) => tree !== undefined);
}

/**
 * What to say of the worktrees the sweep took from this session, unused
 * a day with nothing only there: each branch at the head it kept, and
 * how to have it again. Nothing when none went.
 */
export function takenWhileIdle(went: readonly KeptBranch[]): string {
	if (went.length === 0) return "";
	const each = went
		.map((one) => `${one.branch} at ${one.commit.slice(0, 12)}`)
		.join(", ");
	return `${GLYPH.named} Taken while unused a day, nothing only there, each branch kept at its head: ${each}. Ask with action 'tree' and its branch to have one again as it was.`;
}

/**
 * Whether an arrival filed a tree's record for `session`: the record
 * says how the tree arrived, names the session among those holding
 * it and names no process. An arrival files the tree it makes so, as
 * the pi that runs the session has not started then, and the session
 * holds such a tree by this alone. The arrival's own word is asked
 * for, since a record naming a session and no process is no
 * arrival's by that alone: where the machine won't say when a
 * process started, the tree a helper works in is filed so, naming
 * the session that runs it too, and may hold work that session knows
 * nothing of. A record with a process on it is held by that process
 * or by none here.
 *
 * A record filed under the carry's own provider that says no such
 * word is an arrival's only where it names this session alone: an
 * arrival filed so before it began writing the word, and such a
 * record gains the word only when a session arrives at its place
 * again. A second arrival there joins the record that stands, and
 * the folder is then whichever of the two made it last. It gives a
 * session carried before the word its own tree unmarked, and costs
 * such a record naming two sessions that: it lists as an earlier
 * session's to both, and is worked in by name all the same. No
 * carried tree is given back from here, marked or not: a release
 * of one is refused. For some hours an arrival also filed
 * under that provider a tree it only found standing, so the path on
 * such a record is believed as said, not known as the arrival's own.
 *
 * A record is a file anybody can edit, so what it says of its
 * sessions and processes is read as said: sessions that are no list
 * name nobody, and processes said as anything but none keep the mark.
 */
function namedOn(tree: HeldTree, session: string | undefined): boolean {
	const { owners, sessions }: { owners?: unknown; sessions?: unknown } = tree;
	const unheld =
		owners === undefined || (Array.isArray(owners) && owners.length === 0);
	if (!unheld || !Array.isArray(sessions)) return false;
	if (tree.arrived !== undefined) return sessions.includes(session);
	return (
		tree.providerId === CARRIED &&
		sessions.length === 1 &&
		sessions[0] === session
	);
}

/**
 * List the trees the broker holds, one line each, dating none. A
 * tree is marked as an earlier session's unless this session holds
 * it or an arrival filed its record for this session, naming no
 * process: it gives a carried session its own tree unmarked, and
 * costs nothing read. A
 * tree whose record names this process is held by then, since dating
 * the listing takes each of those up, as it does for a session
 * resumed after a restart.
 */
export async function listHeld(
	broker: TreeBroker,
	ctx: ExtensionContext,
): Promise<Answer> {
	const held = await datedHeld(broker, broker.held(), false);
	const session = ctx.sessionManager?.getSessionId?.();
	const went =
		session === undefined
			? ""
			: takenWhileIdle(
					branchesKeptForSession(
						join(dirname(sweepLockPath()), KEPT_BRANCHES),
						session,
					),
				);
	if (held.length === 0) {
		return say(
			`${GLYPH.named} No trees held. Ask for one with action 'tree' or 'snapshot'.${went === "" ? "" : `\n${went}`}`,
			{ ok: true, held: 0 },
		);
	}
	return say(
		citeListing(openSessionStore(ctx), {
			// First, so a long listing's budget never cuts the telling off on
			// the machines holding the most trees, where it matters most.
			view: [
				...(went === "" ? [] : [went]),
				...held.map((one) =>
					treeLine(one, broker.cutHere(one.path) || namedOn(one, session)),
				),
			].join("\n"),
			records: [...held],
			unit: "trees",
			narrowing: "Query the stored result for the trees you need.",
		}),
		{ ok: true, held: held.length },
	);
}

/** Give a held tree back, once nothing in it would be lost. */
export async function releaseTree(
	broker: TreeBroker,
	history: WorkHistory,
	found: HeldTree,
	signal: AbortSignal | undefined,
): Promise<Answer> {
	// A tree a quest holds goes back through the quest, which
	// keeps its record and knows what pruning it means.
	if (found.providerId === CLAIMED_PROVIDER) {
		return refuse(
			`${GLYPH.refused} ${found.path} is held by a quest, not by this tool. Give it back with quest tree-release, passing it as cwd.`,
		);
	}

	// A carried tree's record is what its session's return finds the
	// tree by, and no provider is registered for one: before this it
	// was refused as waiting on a provider to load, or, where git
	// wouldn't run in it, set aside whole and its record forgotten.
	// Refusing gives the return its record, and costs a move by hand
	// once the session is done here; a record whose folder is gone is
	// dropped when next read. The folder may be filed twice, the tool's
	// own record beside the carry's, and the name asked by finds either.
	if (found.providerId === CARRIED || carriedThere(broker, found.path)) {
		return refuse(
			`${GLYPH.refused} ${found.identity.key} came here by a carry, and this tool gives no carried tree back: its record is what the session's return finds the tree by. It is still at ${displayPath(found.path)} and still listed. Once the session has gone on for good, move the tree out by hand, and its record goes with it.`,
		);
	}

	// Git won't run in it, so neither its status nor its provider's
	// removal can, and it had no way back but by hand. Only a tree cut
	// where this tool cuts them, and refused for itself rather than for
	// a repository above it: another provider's tree is its provider's
	// to take down, which a move behind its back would leave naming a
	// folder that is gone.
	const unread = unreadHere(found.path);
	if (unread?.kind === "away") {
		const where = displayPath(found.path);
		// The folder its .git names is a command's to choose, so it is
		// never said back; the checkout to repair from is wherever it
		// stands now, not where that .git says.
		return refuse(
			`${GLYPH.refused} Git won't run in ${where}: its .git names a worktree's git folder whose repository isn't there, as when the checkout that cut it moved or its volume isn't mounted. It is still there and still held. Mount its volume, or run \`git worktree repair ${found.path}\` from the checkout you cut it from where that stands now, never from a folder its .git names, which a sandboxed command could have written; then release it again. If that checkout is gone for good, move the tree aside by hand.`,
		);
	}
	if (unread !== undefined) {
		return await setUnreadAside(broker, found, unread.refused);
	}

	// The work inside is the caller's, and losing it is not
	// recoverable, so the same sentence that guards a repoint
	// guards this.
	const state = await history.status(found.path);
	const blocked = blocksRepoint(state);
	if (blocked) {
		return refuse(`${GLYPH.refused} ${blocked}`);
	}
	const gone = await broker.release(found, signal ? { signal } : {});
	if (gone.kind === "no-provider") {
		// Said as a refusal because nothing happened. This used to
		// report success, leaving a tree on disk, tracked by git, with
		// its record dropped and nothing able to name it again.
		const who =
			gone.registered.length === 0
				? "none are registered"
				: gone.registered.join(", ");
		return refuse(
			`${GLYPH.refused} ${found.identity.key} was cut by ${gone.wanted}, which is not registered here, so nothing can remove it. Registered: ${who}. The tree is still at ${displayPath(gone.path)} and still listed, so this can be retried once that provider loads.`,
		);
	}
	return say(`${GLYPH.named} Released ${found.identity.key}.`, {
		ok: true,
		released: found.identity.key,
	});
}

/**
 * Whether any record filed of the folder at `path` is a carry's,
 * by the path as written or as followed. Asked for the branch a
 * carried tree stands on among its own trees, the tool hands the
 * folder over as already cut and files it under its own key, and a
 * release by that key would take the folder and every record of it.
 */
function carriedThere(broker: Pick<TreeBroker, "filed">, path: string) {
	const folder = real(path);
	return broker
		.filed()
		.some(
			(one) =>
				one.providerId === CARRIED &&
				(one.path === path || real(one.path) === folder),
		);
}

/** Why a tree this tool cut is one git won't run in for itself. */
type Unread =
	/** Git's reason, to say beside the set-aside. */
	| { kind: "unread"; refused: string }
	/** Its `.git` names a worktree's git folder, `own`, that is away. */
	| { kind: "away" };

/**
 * Why git won't run in `path`, when it is a tree this tool cut that git
 * won't run in for itself, as opposed to one whose refusal comes from a
 * repository above it or one another provider cut somewhere else, or
 * nothing. A tree whose `.git` names a worktree's git folder that isn't
 * there, or whose repository isn't, is away rather than unread: the
 * checkout that cut it moved, or its volume isn't mounted, and `git
 * worktree repair` from where it is now brings the tree back, which a
 * move into the stranded folder would undo.
 */
function unreadHere(path: string): Unread | undefined {
	const run = gitRun(path, [], gitRules());
	// A refusal its own session can end from inside is git's to say, at
	// the command that meets it: the tree isn't one nothing can read.
	if (!("refused" in run) || run.curable) return undefined;
	if (real(run.top) !== real(path) || !within(path, treeDir())) {
		return undefined;
	}
	if (awayFromRepository(path)) return { kind: "away" };
	return { kind: "unread", refused: refusalWords(run.refused, run.top) };
}

/**
 * What the guard's refusal of the tree at `top` says, in words of its
 * kind alone, or the guard's general words for one that doesn't start
 * with that folder.
 */
function refusalWords(whole: string, top: string): string {
	return refusalKind(whole, top) ?? GUARD_WORDS;
}

/** What a tree's `.git` was, as far as saying where its commits are. */
type GitShape =
	/** A file naming a worktree entry that stands: its branch is the clone's. */
	| "entry"
	/** A repository of its own, or a link to one: its commits are in it. */
	| "repository"
	/** Nothing at all, so nothing was renamed. */
	| "none"
	/** Anything else, whose commits may be wherever it led. */
	| "unknown";

/**
 * What the tree at `path` has at `.git`, read without running git: a
 * link is followed only to say what it leads to, never by git.
 */
function gitShape(path: string): GitShape {
	const dotGit = join(path, ".git");
	if (isFolder(dotGit)) {
		return keepsItsOwn(dotGit) ? "repository" : "unknown";
	}
	if (!standsAt(dotGit)) return "none";
	try {
		if (lstatSync(dotGit).isSymbolicLink()) {
			// Only a repository inside the tree goes aside with it; one a
			// link leads out to keeps its commits where it stands, which
			// can't be told from here.
			const led = statSync(dotGit);
			return led.isDirectory() &&
				existsSync(join(dotGit, "objects")) &&
				keepsItsOwn(dotGit) &&
				within(dotGit, path)
				? "repository"
				: "unknown";
		}
	} catch {
		// A link that leads nowhere, or can't be looked at: its commits
		// can't be placed.
		return "unknown";
	}
	// Only an entry that names this tree back is its own, whose branch
	// the clone keeps; a `.git` may name anybody's, and a repository laid
	// out inside the tree goes aside with it, keeping no branch anywhere.
	const own = namedGitFolder(path);
	if (own === undefined || basename(dirname(own)) !== "worktrees") {
		return "unknown";
	}
	// Git takes the repository from the entry's commondir, so only one
	// naming the repository it lies in, outside the tree and standing,
	// keeps the branch there: a commondir naming a repository inside the
	// tree would have its commits go aside with it.
	const repository = dirname(dirname(own));
	const common = readPlain(join(own, "commondir"))?.trim();
	if (
		common === undefined ||
		real(resolve(own, common)) !== real(repository) ||
		within(repository, path) ||
		!standsAsFolder(join(repository, "objects"))
	) {
		return "unknown";
	}
	const back = readPlain(join(own, "gitdir"))?.trim();
	return back !== undefined &&
		real(resolve(own, back)) === real(join(path, ".git"))
		? "entry"
		: "unknown";
}

/**
 * Whether git keeps a repository's commits in the git folder `dir`
 * itself: a `commondir` standing there, a link or anything else, has git
 * take them from the folder it names instead.
 */
function keepsItsOwn(dir: string): boolean {
	try {
		lstatSync(join(dir, "commondir"));
		return false;
	} catch (error) {
		// Only nothing there at all leaves the commits in the folder; one
		// that can't be looked at may name another.
		const code =
			error instanceof Error && "code" in error ? error.code : undefined;
		return code === "ENOENT" || code === "ENOTDIR";
	}
}

/**
 * Where in the tree at `path` its `.git`, a link naming a folder inside
 * the tree by a whole path, leads, or nothing for any other `.git`. Set
 * aside, such a link names where the tree no longer is, so the answer
 * says where in what was set aside its repository went.
 */
function ledByWholePath(path: string): string | undefined {
	const dotGit = join(path, ".git");
	try {
		if (!isAbsolute(readlinkSync(dotGit)) || !within(dotGit, path)) {
			return undefined;
		}
		return relative(real(path), real(dotGit));
	} catch {
		// No link there, or one that can't be read: nothing to name.
		return undefined;
	}
}

/**
 * Why a tree git won't run in stays where a process works in it or
 * holds a file open there, as reclaim keeps one: moved, that process
 * would carry on in what was set aside, and anything naming the tree's
 * path would find nothing.
 */
const WORKED_IN_HELD =
	"something still works in it or holds a file open there, which may be a session started in it, this one included. End that, or release it from a session started elsewhere, then release it again";

/** What reclaim says of every tree it sets aside, said here too. */
const RUN_NO_GIT =
	"Run no git in it, nor in any repository inside it: a command in the sandbox may have written the settings and hooks git would run";

/**
 * Where a set-aside tree's commits are, by what its `.git` was, with a
 * snapshot's entry apart, since it kept no branch.
 */
const PARTED: Record<GitShape | "snapshot", string> = {
	entry:
		"Its .git was renamed so it no longer names git's entry for it. Its branch stays where it was, but that entry, with its index and HEAD, goes when the clone that cut it next cuts the name, or at `git worktree prune` there.",
	snapshot:
		"Its .git was renamed so it no longer names git's entry for it. It was a snapshot, on no branch, so anything committed in it is reachable only from that entry's HEAD, which goes when the clone that cut it next cuts the name, or at `git worktree prune` there: give such a commit a branch from that clone before then.",
	repository:
		"Its .git, a repository of its own rather than a worktree's, or a link to one, was renamed, and whatever was committed in it is there alone, on no branch of the checkout that cut it.",
	unknown:
		"Its .git was renamed. Where it led wasn't read, so whatever was committed in it may be there alone, on no branch of the checkout that cut it.",
	none: "It held no .git, so nothing was renamed. Git's entry for it, with its branch or a snapshot's commit, stays in the checkout that cut it until `git worktree prune` there: give such a commit a branch from that checkout before then.",
};

/** Whether anything stands at `path`, a link to nothing included. */
function standsAt(path: string): boolean {
	try {
		lstatSync(path);
		return true;
	} catch (error) {
		// Only a name that isn't there holds nothing; one that can't be
		// looked at is read as something whose commits can't be placed.
		return (error as NodeJS.ErrnoException).code !== "ENOENT";
	}
}

/**
 * Whether a folder stands at `path`, a link to one included, as the
 * guard reads a repository's objects.
 */
function standsAsFolder(path: string): boolean {
	try {
		return statSync(path).isDirectory();
	} catch {
		// Nothing there, or nothing that may be looked at.
		return false;
	}
}

/** Whether a folder stands at `path`, without following a link there. */
function isFolder(path: string): boolean {
	try {
		return lstatSync(path).isDirectory();
	} catch {
		// Nothing there, or nothing that may be looked at.
		return false;
	}
}

/**
 * Give back a tree git won't run in by setting it aside whole, where
 * reclaim sets the trees git can't read: what it holds can't be read,
 * so every file is kept. Only our share goes while another session
 * holds it too, as a release's does, and a tree whose git entry is
 * locked by hand stays, as reclaim leaves one, as does one something
 * still works in; both are judged only when it would move, so a session
 * sharing such a tree can still go.
 */
async function setUnreadAside(
	broker: TreeBroker,
	found: HeldTree,
	refused: string,
): Promise<Answer> {
	const where = displayPath(found.path);
	// Said in each answer, so a move for one refusal can't pass for another.
	const because = `Git's refusal: ${refused}`;
	// Read before the move, so the answer says where its commits are: a
	// repository of its own keeps them alone, not on the clone's branch.
	const read = gitShape(found.path);
	// Where in the tree the link led is never said: every folder name on
	// the way is the choice of whatever ran in it.
	const ledByPath =
		read === "repository" && ledByWholePath(found.path) !== undefined;
	const shape =
		// By what the record says it was cut as, never by its commit's
		// form: a snapshot cut at a short id or a ref's name is as
		// detached as one cut at a full id.
		read === "entry" &&
		found.identity.shareable &&
		found.identity.key.startsWith("snapshot-")
			? "snapshot"
			: read;
	let aside: string | undefined;
	const into = strandedDir(treeDir());
	// Asked before the record's lock is taken, since the machine's
	// processes take a while to read, and judged only when this release
	// would move it, as the hand lock is.
	const busy = await useSigns().busyAmong?.([resolvedPath(found.path)]);
	const worked = busy?.has(resolvedPath(found.path)) === true;
	let others = 0;
	let locked = false;
	let unseen: string | undefined;
	let unseenWhich =
		"git's entry for it, where its .git points, couldn't be looked at";
	let working = false;
	let tried = false;
	// The parting keeps the `.git` as `.git-was` unless the tree holds one
	// of its own, when it takes a free name past it; read just before.
	let ownWas = false;
	try {
		const outcome = await broker.setAside(found, (path) => {
			// A lock that won't be read is no hand lock: it may be a cut's,
			// still running, which unlocking by hand would cut across. Read
			// once, so a second read failing can't say the hand lock's words.
			const lock = lockState(path);
			if (lock?.kind === "unseen") {
				unseen = lock.code;
				if (lock.of === "git file") unseenWhich = "its .git couldn't be read";
				throw new Error(unseen);
			}
			if (lock?.kind === "hand") {
				locked = true;
				throw new Error(HAND_LOCKED);
			}
			if (worked) {
				working = true;
				throw new Error(WORKED_IN_HELD);
			}
			tried = true;
			ownWas = standsAt(join(path, ".git-was"));
			aside = setAsideWhole(path, into);
		});
		if (outcome.kind === "released") others = outcome.kept ?? 0;
	} catch (error) {
		if (unseen !== undefined) {
			return refuse(
				`${GLYPH.refused} Git won't run in ${where}, and ${unseenWhich} (${unseen}), so whether it is locked can't be told. Nothing moved, and it is still held: release it again once that can be read.`,
			);
		}
		if (locked) {
			return refuse(
				`${GLYPH.refused} ${where} is still held, and still there: ${HAND_LOCKED}.`,
			);
		}
		if (working) {
			return refuse(
				`${GLYPH.refused} Git won't run in ${where}, but nothing moved and it is still held: ${WORKED_IN_HELD}. ${because}.`,
			);
		}
		const why = plainWords(
			error instanceof Error ? error.message : String(error),
		);
		if (error instanceof StuckAside) {
			// The tree has left the path its hold and record named, so
			// both went: kept, they would name whatever stands there now.
			// Where it is is said whole, apart from the reasons shortened.
			return refuse(
				`${GLYPH.refused} Git won't run in ${where}, so it was set aside whole, but it is only half done: it is at ${displayPath(error.aside)}, every file in it, ${plainWords(error.reasons)}. It is no longer held here, and whatever stands at ${where} now is not it: deal with it where it stands by hand. ${RUN_NO_GIT}. ${because}.`,
			);
		}
		if (error instanceof RecordWent) {
			return refuse(
				`${GLYPH.refused} Git won't run in ${where}, but ${why}. Nothing moved.`,
			);
		}
		if (!tried) {
			return refuse(
				`${GLYPH.refused} Git won't run in ${where}, and who else holds it couldn't be read or written: ${why}. Nothing moved, and it is still held.`,
			);
		}
		if (aside !== undefined) {
			return refuse(
				`${GLYPH.refused} ${found.identity.key} was set aside whole at ${displayPath(aside)}, every file in it kept, but its record couldn't be forgotten: ${why}. It is no longer held here. ${RUN_NO_GIT}. ${because}.`,
			);
		}
		const still = existsSync(found.path)
			? "It is still there and still held."
			: "Nothing is there now, so nothing is left to hold.";
		return refuse(
			`${GLYPH.refused} Git won't run in ${where}, so it was to be set aside whole, but that was refused: ${why}. ${still} ${because}.`,
		);
	}
	if (aside === undefined) {
		const sessions =
			others === 1 ? "session still holds" : "sessions still hold";
		return say(
			`${GLYPH.named} Released ${found.identity.key}, though ${others} other ${sessions} it, so it stays at ${where} for them. Git won't run in it, so the last to release it sets it aside whole.`,
			{ ok: true, released: found.identity.key, kept: others },
		);
	}
	// Moved all the same when the machine can't say, since the person
	// asked for this tree to go, but said, so a process still in it is
	// looked for there.
	// A tree that held no .git had nothing to keep.
	const keptAs =
		shape === "none"
			? ""
			: ownWas
				? " Its .git is kept under a name beginning .git-was-, since the tree held a .git-was of its own."
				: " Its .git is kept as .git-was.";
	const unsure =
		busy === undefined
			? " This machine couldn't say whether anything still worked in it, so look there for anything that did."
			: "";
	return say(
		`${GLYPH.named} Released ${found.identity.key} by setting it aside whole at ${displayPath(aside)}: git won't run in it outside the sandbox, so what it holds couldn't be read, and every file in it was kept. ${PARTED[shape]}${keptAs}${ledByPath ? " Its link named that repository by a whole path, where the tree no longer is: the repository is a folder in what was set aside." : ""}${unsure} ${RUN_NO_GIT}. ${because}.`,
		{ ok: true, released: found.identity.key, aside },
	);
}
