/**
 * One carried tree put in place on the machine it arrives on, as
 * [`arrive.ts`](arrive.ts) asks for each tree its done file names.
 *
 * A tree is cloned from its origin where it isn't, borrowing the objects
 * of a repository beside it with the same origin ([`twin.ts`](twin.ts)),
 * or cut as a worktree of a checkout the fence guards; or fetched where
 * it already is. It is then given what the bundle left out from the
 * remotes it names, the bundle's commits, checked out on its branch at
 * its head, and given its changes. A folder already there with another
 * origin or work of its own is refused, never written over; and so is a
 * branch here holding commits the carried one lacks. A tree that already
 * stands as carried is left as it is, so arriving again does no harm.
 *
 * A tree placed in the trees a room's sessions share is made another
 * way, from the room's own store ([`room-tree.ts`](room-tree.ts)), and
 * the one its session left there before makes way for it whole
 * ([`earlier-tree.ts`](earlier-tree.ts)).
 *
 * Once a tree stands, the .pi code the carry brought that its
 * repository's trunk doesn't hold is read
 * ([`brought-code.ts`](../fence/brought-code.ts)) and handed to the
 * caller's marking, and the tree's line says what a plain pi started
 * there then leaves out. That refuses no tree: one that can't be
 * marked arrived all the same, and its line says so.
 */

import { existsSync, lstatSync, realpathSync, renameSync } from "node:fs";
import { join } from "node:path";
import type { Exec, ExecResult } from "../../core/exec/index.ts";
import {
	type Brought,
	codeBrought,
	namedBrought,
} from "../fence/brought-code.ts";
import { within } from "../sandbox/tree-git.ts";
import { placeJudged, placeRefused } from "./arrival-place.ts";
import { andLeft, claimed, letGoOf } from "./clone-aside.ts";
import { type Cut, cutFrom, holderOf, uncut } from "./cut.ts";
import { flagIn, type HandedTree, underHome } from "./handover.ts";
import { messageOf } from "./message.ts";
import {
	BOUNDED,
	gitIn,
	type Held,
	holdToOrigin,
	saidOf,
	takeView,
	timed,
	type ViewGit,
} from "./origin-view.ts";
import { type Room, readingRoomTree, roomTree } from "./room-tree.ts";
import {
	checkOut,
	heldBack,
	standsAsCarried,
	takeBundle,
} from "./settle-tree.ts";
import { standSparse } from "./sparse.ts";
import { cloningAt, guardedCheckoutOf, twinOf } from "./twin.ts";

/**
 * How long a tree has to clone or fetch its origin and fetch the commits
 * it needs, all told, over any transport. A tree far
 * behind a big trunk on a slow link takes long, so this only stops a
 * fetch that would never end; `BOUNDED` stops an http link that stalls
 * well before.
 */
export const CATCHING_UP = 3600;

/** What arriving says of one tree, as `pi-carry arrive` prints it. */
export interface TreeLine {
	readonly kind: "tree";
	readonly path: string;
	readonly branch: string;
	readonly did: "cloned" | "fetched" | "refused";
	readonly why?: string;
	/**
	 * For a tree that arrived, why it claims less of origin than
	 * origin holds, so a carry onward may bundle more.
	 */
	readonly unsure?: string;
	/**
	 * For a tree that arrived, what a plain pi started there leaves out
	 * of its .pi for the code the carry brought, and how the person
	 * loads it; or that what was brought couldn't be marked.
	 */
	readonly piCode?: string;
	/**
	 * For a tree that arrived, why the work broker's records don't say
	 * its session holds it, and what that costs (arrival-holds.ts).
	 */
	readonly unheld?: string;
	/**
	 * For a tree made in a room's shared trees, where the tree its
	 * session left there before was put aside whole to make way for it.
	 */
	readonly earlier?: string;
	/**
	 * For a tree refused in a room's shared trees, where a folder that
	 * isn't its session's lies: moved as the session's earlier tree was
	 * to be put aside, and not moved back.
	 */
	readonly stranded?: string;
}

/**
 * Marks a tree that arrived with what the carry brought of its .pi
 * code, answering what a plain pi started at its root would be told of
 * it, or nothing where it would be told nothing.
 */
export type MarksBrought = (
	tree: string,
	brought: Brought,
) => Brought | undefined;

/**
 * A tree's line as it came, and, for one made in a room's shared
 * trees, which folder was made (stands-as.ts): for the records alone,
 * so it is taken off before the line is said.
 */
type Came = TreeLine & { readonly stood?: string };

/** git run in one tree, three ways of hearing it, and its refs set. */
type TreeGit = ViewGit;

/** How a tree stood before it was given its commits. */
type Readied =
	| { readonly kind: "cloned"; readonly unsure?: string }
	/** Cut as a worktree of a checkout the fence guards. */
	| ({ readonly kind: "cut" } & Cut)
	| { readonly kind: "fetched" | "already" }
	| { readonly kind: "refused"; readonly why: string };

/** Where a tree arrives, and the seconds it has left to reach origin in. */
interface Here {
	readonly home: string;
	readonly trees: string;
	readonly left: () => number;
	/** On a room, the trees its sessions share and the store they borrow. */
	readonly room?: Room;
	/** Where given, each tree that came is read for what it brought. */
	readonly brought?: MarksBrought;
	/**
	 * Why the tree the records name `named`, standing at `at` in a
	 * room's shared trees, isn't the arriving session's own to put
	 * aside, or nothing where it is; left out where no session arrives.
	 * `seen` is the folder looked at there that a move is held to.
	 */
	readonly notOwn?: (
		named: string,
		at: string,
		seen?: string,
	) => string | undefined;
}

/** The whole seconds left of `seconds` from now, as `clock` reads it. */
export function secondsLeft(
	clock: { now(): number },
	seconds: number,
): () => number {
	const ends = clock.now() + seconds * 1000;
	return () => Math.ceil((ends - clock.now()) / 1000);
}

/** Why a call to origin isn't made: its tree's time ran out. */
const OUT_OF_TIME = `the ${CATCHING_UP} seconds its tree had to reach origin all told ran out`;

/** The seconds origin has to say which branch is its trunk. */
const ASKING = 60;

/** What a plain pi leaves out of a tree's .pi where it is answered no. */
const UNTIL_APPROVED =
	"a plain pi started there loads none of the folder's own extensions, settings, skills or prompts until it is started with --approve.";

/**
 * What a tree's line says of the .pi code the carry brought, once it
 * stands as carried: read against its repository's trunk, marked by
 * `marks`, and said as a plain pi there would find it. A tree that
 * can't be marked still arrived, so that is said and nothing refused.
 * `how` says how the tree stands: whether the arrival made it, the
 * carried head where its checkout ended partway, and whether it may
 * keep the trunk origin names.
 */
async function piCodeOf(
	git: TreeGit,
	path: string,
	patch: string | undefined,
	marks: MarksBrought,
	how: { made: boolean; carried?: string; keeps: boolean },
): Promise<string | undefined> {
	let told: Brought | undefined;
	try {
		told = marks(
			path,
			await codeBrought(
				git.run,
				patch,
				(...args) => git.within(ASKING).run(...BOUNDED, ...args),
				{ ...how, stands: (file) => standsAt(join(path, file)) },
			),
		);
	} catch (error) {
		return `What the carry brought of its .pi code couldn't be marked (${messageOf(error)}), so a plain pi started there loads its .pi as pi's trust store says.`;
	}
	if (told === undefined) return undefined;
	if ("files" in told && told.files.length === 0) return undefined;
	return "whole" in told
		? `The carry may have brought the code its .pi holds: ${told.whole}. So ${UNTIL_APPROVED}`
		: `The carry brought .pi code its repository's trunk doesn't hold (${namedBrought(told.files)}), so ${UNTIL_APPROVED}`;
}

/** Whether anything stands at `path`, a link that leads nowhere included. */
function standsAt(path: string): boolean {
	try {
		return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
	} catch {
		// Unreadable counts as there: pi may still load what lies behind it.
		return true;
	}
}

/** One tree put in place here, or refused with why. */
export async function arriveTree(
	exec: Exec,
	tree: HandedTree,
	from: string,
	here: Here,
): Promise<Came> {
	const { line, stands, made } = await placeTree(exec, tree, from, here);
	// A tree refused once its checkout ran holds the carried code too.
	if (!stands || here.brought === undefined) return line;
	// A fenced command can write the settings of a tree a room's sessions
	// share, and this git runs outside any fence and writes nothing there.
	const shared = here.room !== undefined && within(line.path, here.room.trees);
	const reading =
		shared && here.room !== undefined
			? readingRoomTree(exec, line.path, here.room)
			: exec;
	const piCode = await piCodeOf(
		gitIn(reading, line.path),
		line.path,
		tree.patch === undefined ? undefined : join(from, tree.patch),
		here.brought,
		{
			made,
			// One refused once its checkout was tried may not be on the
			// carried head, whose files that checkout wrote all the same.
			...(line.did === "refused" ? { carried: tree.head } : {}),
			keeps: !shared,
		},
	);
	return piCode === undefined ? line : { ...line, piCode };
}

/**
 * A tree's line before what it brought is read; whether the tree
 * stands at its place and may hold carried files: so for each tree
 * that came, and for one refused once its checkout was tried and left
 * where it was; and whether this arrival made the tree.
 */
interface Placed {
	readonly line: Came;
	readonly stands: boolean;
	readonly made: boolean;
}

/** The tree put in place, as its line says before what it brought is read. */
async function placeTree(
	exec: Exec,
	tree: HandedTree,
	from: string,
	here: Here,
): Promise<Placed> {
	const path = underHome(tree.path, here.home);
	const git = gitIn(exec, path);
	const line = { kind: "tree" as const, path, branch: tree.branch };
	const refused = (why: string, stands = false, made = false): Placed => ({
		line: { ...line, did: "refused", why },
		stands,
		made,
	});
	const flag = flagIn(tree);
	if (flag !== undefined) {
		return refused(
			`Its done file names ${flag}, which git could read as an option, so it isn't given to git.`,
		);
	}
	const judge = () =>
		placeJudged(path, here.home, here.trees, undefined, here.room?.trees);
	const placed = judge();
	if ("refused" in placed) return refused(placed.refused);
	if (here.room !== undefined && placed.lies === "room") {
		// The tree is made where its place leads now, and put there only
		// while its place still leads there and is still taken.
		const astray = () => {
			const again = judge();
			if ("refused" in again) return again.refused;
			return again.at === placed.at
				? undefined
				: "Its place came to lead elsewhere while it was made, so it isn't put there.";
		};
		const { notOwn } = here;
		const came = await roomTree(
			exec,
			tree,
			from,
			placed.at,
			here.room,
			astray,
			notOwn === undefined
				? undefined
				: (seen) => notOwn(path, placed.at, seen),
		);
		// One refused there was taken out again, or was never this carry's.
		return {
			line: { ...line, ...came },
			stands: came.did !== "refused",
			made: came.did === "cloned",
		};
	}
	const readied = await readyTree(exec, git, tree, from, path, here);
	if (readied.kind === "refused") return refused(readied.why);
	if (readied.kind === "already") {
		return { line: { ...line, did: "fetched" }, stands: true, made: false };
	}
	const made = readied.kind === "cloned" || readied.kind === "cut";
	// Only a tree made here takes the sparse checkout it left in; one
	// already here keeps its own.
	const unsparse =
		made && tree.sparse !== undefined
			? await standSparse(git.run, tree.sparse)
			: undefined;
	const settled =
		unsparse === undefined
			? await settleTree(git, tree, from, here.left)
			: { why: unsparse, out: false };
	const why = settled.why;
	if (why === undefined) {
		const came: TreeLine =
			readied.kind === "cut"
				? { ...line, did: "cloned" }
				: readied.kind === "cloned" && readied.unsure !== undefined
					? { ...line, did: readied.kind, unsure: readied.unsure }
					: { ...line, did: readied.kind };
		return { line: came, stands: true, made };
	}
	// A tree made here holds nothing of anyone's, so arriving again starts
	// afresh; one cut leaves the checkout's branch where it stood.
	if (readied.kind === "cut") {
		// Cut on no branch, it is on its own only once settling checked it
		// out there, so a branch another brought to the head stays.
		const on = await git.run("symbolic-ref", "-q", "HEAD");
		const onItsOwn =
			on.code === 0 && on.stdout.trim() === `refs/heads/${tree.branch}`
				? tree.head
				: undefined;
		const cutLeft = await uncut(exec, readied, path, tree.branch, onItsOwn);
		const left = [unreadHead(on, tree, readied.before), cutLeft].filter(
			(one) => one !== undefined,
		);
		if (left.length > 0) return refused(andLeft(why, ...left));
	}
	// A clone left at the tree's own place is what the next arrival finds
	// there, whether it refuses it or takes it up: say to take it out first.
	const atPlace =
		readied.kind === "cloned"
			? letGoOf(
					path,
					"take it out before arriving again, since the next arrival finds it there",
				)
			: undefined;
	// A tree cut was taken out again, and lay among the broker's trees,
	// which a plain pi runs no code of in any case; a clone stands only
	// where it couldn't be taken out.
	const stands =
		settled.out &&
		(readied.kind === "cloned"
			? atPlace !== undefined
			: readied.kind !== "cut");
	return refused(andLeft(why, atPlace), stands, made);
}

/**
 * Why the branch a cut tree settled may be left at the carried head,
 * where git couldn't say which branch the tree was on, with where it
 * stood `before` the cut, or that it wasn't there, so it can be put
 * back by hand; nothing where git said, or the tree stood on no branch,
 * which `-q` answers with 1 alone. spawnExec answers for a git a
 * signal stopped with 137, saying so (#2119), never 1 alone, so one
 * reads as unsaid, not as on no branch.
 */
function unreadHead(
	on: ExecResult,
	tree: HandedTree,
	before: string | undefined,
): string | undefined {
	if (on.code === 0 || (on.code === 1 && on.stderr.trim() === "")) {
		return undefined;
	}
	const said = on.stderr.trim() || `git exited ${on.code}`;
	const stood =
		before === undefined
			? "though there was no such branch before"
			: `where it stood at ${before} before`;
	return `its branch ${tree.branch} may be left at ${tree.head}, ${stood}, since git couldn't say which branch the tree was on: ${said}`;
}

/**
 * The tree cloned where nothing is, or fetched where it already stands
 * with the same origin and nothing of its own changed; or why not.
 */
async function readyTree(
	exec: Exec,
	git: TreeGit,
	tree: HandedTree,
	from: string,
	path: string,
	here: Here,
): Promise<Readied> {
	const no = (why: string): Readied => ({ kind: "refused", why });
	if (!existsSync(path)) {
		// The tree isn't there yet: within judges it where it would be made.
		if (within(path, here.trees)) {
			const checkout = await guardedCheckoutOf(
				exec,
				path,
				tree.origin,
				here.home,
			);
			if (checkout !== undefined) {
				const holder = await holderOf(exec, checkout, tree.branch);
				if (holder !== undefined) {
					return no(
						`Its branch ${tree.branch} is checked out at ${holder}, which shares its branches, so it isn't moved from under it.`,
					);
				}
				const cut = await cutFrom(exec, checkout, path, tree.branch);
				return "why" in cut ? no(cut.why) : { kind: "cut", ...cut };
			}
		}
		const twin = await twinOf(exec, path, tree.origin);
		if (twin === undefined && here.left() <= 0) {
			return no(`It wasn't cloned, since ${OUT_OF_TIME}.`);
		}
		// Into a name of its own beside the tree's, renamed into place once
		// whole and, from a twin, held to origin, so a failed or killed clone
		// is only ever what it made itself, beside the tree, never a
		// half-made tree at its place. The name is taken first, so what is
		// taken out after is a folder this arrival made, never one that
		// stood at that name already.
		const cloning = cloningAt(path, Date.now());
		const unclaimed = claimed(cloning);
		if (unclaimed !== undefined) return no(unclaimed);
		const cloned =
			twin === undefined
				? await cloneOrigin(exec, tree, cloning, here.left())
				: await cloneTwin(exec, twin, tree, cloning);
		if (cloned.kind === "refused") {
			return no(andLeft(cloned.why, letGoOf(cloning)));
		}
		if (existsSync(path)) {
			return no(
				andLeft(
					"Something arrived there while it was cloned.",
					letGoOf(cloning),
				),
			);
		}
		// Judged again, since a link above it may have moved while it cloned.
		const astray = placeRefused(path, here.home, here.trees);
		if (astray !== undefined) return no(andLeft(astray, letGoOf(cloning)));
		try {
			renameSync(cloning, path);
		} catch (error) {
			return no(
				andLeft(
					`Its clone couldn't be put in place: ${messageOf(error)}`,
					letGoOf(cloning),
				),
			);
		}
		// git's own words may name the clone's folder, now at the tree's place.
		return cloned.kind !== "cloned" || cloned.unsure === undefined
			? cloned
			: { ...cloned, unsure: cloned.unsure.replaceAll(cloning, () => path) };
	}
	const top = await git.said("rev-parse", "--show-toplevel");
	if (top === undefined || realpathSync(top) !== realpathSync(path)) {
		return no("Something is already there that isn't a git tree of its own.");
	}
	const origin = await git.said("config", "--get", "remote.origin.url");
	if (origin !== tree.origin) {
		return no(
			`The tree already there has another origin, ${origin ?? "none"}.`,
		);
	}
	if (await standsAsCarried(git, tree, from)) return { kind: "already" };
	if (
		(await git.said("status", "--porcelain", "--untracked-files=all")) !== ""
	) {
		return no(
			"The tree already there has changes of its own, which arriving would write over.",
		);
	}
	if (here.left() <= 0)
		return no(`It didn't fetch its origin, since ${OUT_OF_TIME}.`);
	const fetched = await git
		.within(here.left())
		.run(...BOUNDED, "fetch", "-q", "origin");
	return fetched.code === 0
		? { kind: "fetched" }
		: no(`git couldn't fetch its origin: ${saidOf(fetched)}`);
}

/** The tree's origin cloned at `cloning`, within the `left` seconds it has. */
async function cloneOrigin(
	exec: Exec,
	tree: HandedTree,
	cloning: string,
	left: number,
): Promise<Readied> {
	const cloned = await timed(left, () =>
		exec("git", [
			...BOUNDED,
			"clone",
			"-q",
			"--no-checkout",
			"--",
			tree.origin,
			cloning,
		]),
	);
	return cloned.code === 0
		? { kind: "cloned" }
		: {
				kind: "refused",
				why: `git couldn't clone ${tree.origin}: ${saidOf(cloned)}`,
			};
}

/**
 * The tree cloned from its twin here at `cloning`, never writing to it, then pointed
 * at its own origin, so the commits it needs come from there one branch
 * at a time.
 *
 * Not a clone of the origin with the twin as a reference: that still
 * asks the origin for every branch, and Delta refused one for World on
 * 23 November, as asking for 519,886 objects at once past its bound of
 * 200,000. A clone from the twin asks the network for nothing.
 *
 * A plain local clone, which hardlinks the twin's objects on one volume,
 * not `--shared`: a shared clone keeps needing the twin's objects, and
 * a gc in the twin after it deletes a branch leaves it broken. And its
 * branches are the twin's view of origin, not the twin's own branches,
 * which a clone would name as origin's: carrying it on would then leave
 * out commits only the twin holds, as though a remote had them.
 */
async function cloneTwin(
	exec: Exec,
	twin: string,
	tree: HandedTree,
	cloning: string,
): Promise<Readied> {
	const cloned = await exec("git", [
		"clone",
		"-q",
		"--no-checkout",
		"--",
		twin,
		cloning,
	]);
	if (cloned.code !== 0) {
		return {
			kind: "refused",
			why: `git couldn't clone ${twin}: ${cloned.stderr.trim()}`,
		};
	}
	const held = await asOrigin(gitIn(exec, cloning), twin, tree.origin);
	if (held.why === undefined) {
		return held.unsure === undefined
			? { kind: "cloned" }
			: { kind: "cloned", unsure: held.unsure };
	}
	return { kind: "refused", why: held.why };
}

/**
 * A tree cloned from `twin` made to hold only what `origin` holds: its
 * origin branches the twin's view of origin, held to origin's own list,
 * no branch of its own, and `origin` its remote. A twin with no view of
 * origin, such as a bare clone, lends its own branches as the view, since
 * origin's list then keeps only those that match. Answers why not, or
 * why it claims less of origin than origin holds, or nothing.
 */
async function asOrigin(
	git: TreeGit,
	twin: string,
	origin: string,
): Promise<Held> {
	// The one branch a clone makes, the twin's own, goes; checking out
	// the carried branch later makes it again from the carried head.
	const own = await git.said("symbolic-ref", "-q", "HEAD");
	if (
		own !== undefined &&
		(await git.said("rev-parse", "-q", "--verify", own))
	) {
		const dropped = await git.run("update-ref", "-d", own);
		if (dropped.code !== 0) {
			return {
				why: `git couldn't drop the twin's branch: ${dropped.stderr.trim()}`,
			};
		}
	}
	// The clone's pointer to the twin's own branch, which goes with it.
	await git.run("symbolic-ref", "-q", "-d", "refs/remotes/origin/HEAD");
	const why = await takeView(git, twin);
	if (why !== undefined) return { why };
	const pointed = await git.run("remote", "set-url", "origin", origin);
	if (pointed.code !== 0) {
		return {
			why: `git couldn't point it at ${origin}: ${pointed.stderr.trim()}`,
		};
	}
	return holdToOrigin(git);
}

/**
 * Gives the tree its commits, its branch at its head and its changes;
 * answers why not, or nothing once it stands as carried, and whether
 * its checkout was tried, so that the tree may hold carried files.
 */
async function settleTree(
	git: TreeGit,
	tree: HandedTree,
	from: string,
	left: () => number,
): Promise<{ why?: string; out: boolean }> {
	const unbrought = await takeCommits(git, tree, from, left);
	if (unbrought !== undefined) return { why: unbrought, out: false };
	const held = await heldBack(git, tree);
	if (held !== undefined) return { why: held, out: false };
	// Once its checkout is tried the tree may hold carried files, though
	// it failed: git writes them before it moves the head.
	const why = await checkOut(git, tree, from);
	return why === undefined ? { out: true } : { why, out: true };
}

/**
 * Brings the commits the tree needs: what the bundle left out, from the
 * remote branch each was on, within the `left` seconds its tree has,
 * then the bundle's own. Answers why not, or nothing once its head is
 * here.
 */
async function takeCommits(
	git: TreeGit,
	tree: HandedTree,
	from: string,
	left: () => number,
): Promise<string | undefined> {
	const has = (commit: string) =>
		git.ok("cat-file", "-e", `${commit}^{commit}`);
	for (const need of tree.needs) {
		if (await has(need.commit)) continue;
		const needs = `It needs ${need.commit}${need.on ? ` from ${need.on}` : ""}`;
		const [remote, ...branch] = (need.on ?? "").split("/");
		if (
			!remote ||
			branch.length === 0 ||
			!(await git.ok("remote", "get-url", "--", remote))
		) {
			return `${needs}, which no remote here gave.`;
		}
		if (left() <= 0) {
			return `${needs}, but ${OUT_OF_TIME} before it was asked for.`;
		}
		// Past `--`, so neither reads as a flag, though arrival already
		// refuses a tree naming one that would.
		const fetched = await git
			.within(left())
			.run(...BOUNDED, "fetch", "-q", "--", remote, branch.join("/"));
		if (await has(need.commit)) continue;
		return fetched.code === 0
			? `${needs}, which no remote here gave.`
			: `${needs}, but git couldn't fetch it: ${saidOf(fetched)}`;
	}
	return takeBundle(git, tree, from);
}
