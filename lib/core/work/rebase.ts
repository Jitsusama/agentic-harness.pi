/**
 * Replaying a branch onto a new base.
 *
 * The interesting outcome is not success, it is the halt. A rebase that stops
 * on a conflict leaves the tree in a state that is neither where it was nor
 * where it was going, and a tool that reports "failed" and says no more has
 * handed back a repository the caller now has to diagnose from scratch. So a
 * halt is a first-class answer that names the commit it stopped on, the paths
 * that disagree, and the two ways out.
 *
 * Nothing here decides for you. Continuing needs the conflicts resolved, which
 * is work only a person or an agent reading the code can do, and abandoning
 * throws away whatever replaying had achieved so far. Both are refusals to
 * guess rather than missing features.
 *
 * What resuming does take on is git's bookkeeping. A conflict is settled by
 * editing the file, and git also wants it added before it will carry on, a
 * step these tools give no way to take: a file edited clean but never added
 * halted resume again and again, until the agent left for raw git. So resume
 * stages a file that is plainly settled (see `settledIn`), and leaves every
 * other kind of conflict for the one resolving it to stage.
 *
 * The one conflict settled without being asked is two additions at the same
 * place in a Markdown file, which is how appended logs conflict on nearly
 * every replay (see `appends.ts`). A halt made only of those carries on by
 * itself, and says what it settled and which numbers it moved. A halt on a
 * commit whose change to those files the base already has keeps the base's
 * side of them instead, and says where the commit landed (see `landed.ts`).
 */

import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { isRecord } from "../../internal/record.ts";
import type { Exec } from "../exec/index.ts";
import {
	type Move,
	markedMarkdown,
	type SettledFile,
	type StaleCitation,
	settleAdditions,
	staleIn,
} from "./appends.ts";
import { keptLine, type Landed, landedAs } from "./landed.ts";
import {
	pathInTree,
	readPlain,
	readPlainAll,
	writePlain,
} from "./plain-file.ts";
import { ask, conflictedIn, remoteTrunk } from "./tree-git.ts";
import { unattended } from "./unattended.ts";

/**
 * The flag every replay passes so git skips its search of the base for
 * commits that already carry the branch's patches. That search reads
 * every commit the base gained since the branch left it: in World, on 21
 * November, a two-commit rebase read 83 GB over 16 minutes before its
 * first pick, and with this flag it reached it in seconds.
 *
 * So no commit is dropped for matching one upstream beforehand. One the
 * base holds unchanged applies empty, and git drops it as empty. One the
 * base has since edited halts, and one it has since reverted comes back, as
 * does one whose lines the base only moved clear of where the commit put
 * them: that merges cleanly, beside the base's copy.
 * In a Markdown file a halt like that would read as two additions, so
 * there the base's side is kept, edit or revert alike, and the answer
 * names the commit and where it landed (see `landed.ts`). A file whose
 * merge driver is `union` never halts, so one the base has since edited
 * comes back beside the edit, unsaid.
 */
export const REAPPLY_CHERRY_PICKS = "--reapply-cherry-picks";

/**
 * What a replay settled by itself on the way: files where both sides only
 * added (see `appends.ts`), files whose citations it rewrote for a number an
 * earlier halt moved, commits that had already landed, whose Markdown kept
 * the base's side, and, once it finished, lines the branch added that still
 * cite a number one of its entries moved off. Each is absent when there is
 * nothing to say.
 */
export interface Settling {
	settled?: readonly SettledFile[];
	recited?: readonly string[];
	stale?: readonly StaleCitation[];
	landed?: readonly Landed[];
}

/** Only what a replay's settling has to say, without its empty keys. */
export function settlingOf(carried: Settling): Settling {
	return {
		...(carried.settled ? { settled: carried.settled } : {}),
		...(carried.recited ? { recited: carried.recited } : {}),
		...(carried.stale ? { stale: carried.stale } : {}),
		...(carried.landed ? { landed: carried.landed } : {}),
	};
}

/** Where a replay got to. */
export type RebaseOutcome =
	| ({
			kind: "replayed";
			branch: string;
			onto: string;
			commits: number;
			trunk?: TrunkLeft;
			/** There was no remote trunk to judge by, so every commit was replayed. */
			unjudged?: true;
	  } & Settling)
	| { kind: "already-there"; branch: string; onto: string }
	| {
			kind: "halted";
			branch: string;
			onto: string;
			/** The commit being replayed when it stopped, when git says. */
			at?: string;
			trunk?: TrunkLeft;
			unjudged?: true;
			/** Paths that disagree, which is what has to be settled. */
			conflicted: readonly string[];
			settled?: readonly SettledFile[];
			recited?: readonly string[];
			landed?: readonly Landed[];
	  }
	| { kind: "refused"; reason: string };

/**
 * A replay started from trunk rather than where git would, since the base
 * lacks trunk commits the branch held: trunk's name, and how many of its
 * commits were left off the branch.
 */
export interface TrunkLeft {
	name: string;
	left: number;
}

/** How a halted replay ends. */
export type ResumeOutcome =
	| ({ kind: "replayed"; branch: string } & Settling)
	| {
			kind: "halted";
			/**
			 * Which branch stopped, and onto what, when git's replay state says.
			 *
			 * Optional because a halt is reported from a tree whose HEAD is detached,
			 * so this is read from the replay in progress rather than from the tree,
			 * and a state git has half torn down may no longer say. It went unread
			 * for a while and the second halt of a stack printed no branch at all,
			 * which is the moment a reader most needs to know which one.
			 */
			branch?: string;
			onto?: string;
			at?: string;
			conflicted: readonly string[];
			settled?: readonly SettledFile[];
			recited?: readonly string[];
			landed?: readonly Landed[];
	  }
	| { kind: "abandoned"; branch: string }
	| { kind: "refused"; reason: string };

/**
 * What a replay may ask of its caller: `freshenTrunk` fetches the remote
 * trunk named, and is asked only once the replay must judge which of the
 * branch's commits are trunk's, since a fetch of a large repository's
 * main costs minutes and most replays never need one.
 */
export interface RebaseOptions {
	freshenTrunk?: (trunk: string) => Promise<void>;
}

/** Replaying work in a tree. */
export interface WorkRebaser {
	rebase(
		treePath: string,
		onto: string,
		options?: RebaseOptions,
	): Promise<RebaseOutcome>;
	/** Carry on a halted replay, once the conflicts are settled. */
	resume(treePath: string): Promise<ResumeOutcome>;
	/** Put the tree back the way it was before the replay started. */
	abandon(treePath: string): Promise<ResumeOutcome>;
	/** Whether a replay is part-way through, which changes what is safe. */
	halted(treePath: string): Promise<boolean>;
}

/** A conflict marker git writes at the start of a line; `=======` alone is a heading underline too. */
const MARKER = /^(?:<{7}|>{7}|\|{7})(?:[ \t]|$)/m;

/** How far into a file git looks for a NUL to call it binary. */
const BINARY_SNIFF = 8000;

/**
 * Which of these unmerged paths are plainly settled in the working tree.
 *
 * Plainly means a text file both sides changed, which is the one conflict
 * git writes markers into, with every marker gone. Anything else has no
 * marker to remove, so its file says nothing about whether anyone settled
 * it: a binary file holds one side's bytes untouched, and when one side
 * deleted or added the file, what is left is one side's version as git
 * left it. Staging any of those would choose a side nobody chose. A file
 * removed from the tree is left too, since removing it is a choice to
 * make with git rather than one to read off the disk.
 */
async function settledIn(
	exec: Exec,
	treePath: string,
	conflicted: readonly string[],
): Promise<readonly string[]> {
	if (conflicted.length === 0) return [];
	const top = await ask(exec, treePath, ["rev-parse", "--show-toplevel"]);
	const listed = await exec("git", [
		"-C",
		treePath,
		"ls-files",
		"-u",
		"-z",
		"--full-name",
		"--",
		":(top)",
	]);
	if (top === undefined || listed.code !== 0) return [];

	// Each entry is `mode object stage\tpath`; stages 2 and 3 are the two sides.
	const sides = new Map<string, Set<string>>();
	for (const entry of listed.stdout.split("\0")) {
		const tab = entry.indexOf("\t");
		if (tab < 0) continue;
		const stage = entry.slice(0, tab).split(" ")[2] ?? "";
		const path = entry.slice(tab + 1);
		sides.set(path, (sides.get(path) ?? new Set()).add(stage));
	}

	return conflicted.filter((path) => {
		const stages = sides.get(path);
		if (!stages?.has("2") || !stages.has("3")) return false;
		// A link or a fifo at a conflicted path, or a link at a folder on
		// the way to it, is never settled by reading it: a link would read
		// outside the tree, a fifo hold the replay.
		const at = pathInTree(top, path);
		if (at === undefined) return false;
		const content = readPlainAll(at);
		if (content === undefined) return false;
		if (content.subarray(0, BINARY_SNIFF).includes(0)) return false;
		return !MARKER.test(content.toString("utf8"));
	});
}

/**
 * The file a halted replay keeps the name of what it is onto in.
 *
 * Git records only the commit, so a resumed halt had to guess the name back,
 * and guessed after whichever local branch sat there. Kept inside git's own
 * replay directory, the name lives exactly as long as the replay: git removes
 * the directory, and everything in it, when the replay ends either way.
 */
const ONTO_NAME = "agentic-harness-onto";

/**
 * Note the name a halted replay was started onto, so its resumed halts can
 * say it. Best-effort: a halt with the name unrecorded is named from the
 * commit, as before.
 */
export async function recordOnto(
	exec: Exec,
	treePath: string,
	onto: string,
): Promise<void> {
	const said = await ask(exec, treePath, [
		"rev-parse",
		"--git-path",
		"rebase-merge",
	]);
	if (said === undefined) return;
	const directory = isAbsolute(said) ? said : join(treePath, said);
	if (!existsSync(directory)) return;
	// Unrecorded is the fallback the halt already has. The replay's folder
	// is the tree's git folder, which whatever ran in the tree may write, so
	// a fifo there is refused rather than waited on.
	writePlain(join(directory, ONTO_NAME), `${onto}\n`);
}

/** Git's own directory for the replay in progress, when there is one. */
async function replayDirectory(
	exec: Exec,
	treePath: string,
): Promise<string | undefined> {
	const said = await ask(exec, treePath, [
		"rev-parse",
		"--git-path",
		"rebase-merge",
	]);
	if (said === undefined) return undefined;
	const directory = isAbsolute(said) ? said : join(treePath, said);
	return existsSync(directory) ? directory : undefined;
}

/**
 * The numbers a replay moved, kept beside the replay for the same reason the
 * onto name is: a halt can be settled by hand and resumed in another call,
 * and the lines still citing an old number are only known once it finishes.
 */
const MOVES_NOTE = "agentic-harness-moves.json";

/** The most of the moves note read: far past any replay's numbers. */
const MOVES_LIMIT = 1024 * 1024;

/** The moves noted so far, or none when nothing is noted or it will not read. */
function notedMoves(directory: string | undefined): Move[] {
	if (directory === undefined) return [];
	try {
		const read: unknown = JSON.parse(
			readPlain(join(directory, MOVES_NOTE), MOVES_LIMIT) ?? "[]",
		);
		return Array.isArray(read) ? read.filter(isMove) : [];
	} catch {
		return [];
	}
}

/**
 * The halt the noted moves were last applied at, by its commit, and the
 * files the settler rewrote there. A resume at that same halt applies none
 * of them to those files again: a line rewritten once may read as another
 * of the commit's own lines, as a citation moved from 2 to 3 reads as one
 * that moves from 3 to 4 (lean 000010 on #2713, A). Every other file, as
 * one left conflicted and settled by hand, still has them applied (lean
 * 000013 on #2714, A).
 */
const APPLIED_AT_NOTE = "agentic-harness-moves-applied-at.json";

/** The most of the applied-at note read: far past any halt's files. */
const APPLIED_LIMIT = 1024 * 1024;

/**
 * Note the moves beside the replay while git's directory still exists, so a
 * later resume knows them, and the halt they were applied at
 * ({@link APPLIED_AT_NOTE}). Unnoted, a later resume only names fewer stale
 * citations.
 */
async function noteMoves(
	exec: Exec,
	treePath: string,
	moves: readonly Move[],
	rewrote: ReadonlySet<string>,
): Promise<void> {
	if (moves.length === 0) return;
	const directory = await replayDirectory(exec, treePath);
	if (directory === undefined) return;
	writePlain(join(directory, MOVES_NOTE), JSON.stringify(moves));
	const at = await haltedAt(exec, treePath);
	if (at !== undefined)
		writePlain(
			join(directory, APPLIED_AT_NOTE),
			JSON.stringify({ at, paths: [...rewrote] }),
		);
}

/** The commit a replay halted at, or nothing where none is halted. */
function haltedAt(exec: Exec, treePath: string): Promise<string | undefined> {
	return ask(exec, treePath, ["rev-parse", "-q", "--verify", "REBASE_HEAD"]);
}

/**
 * The files the noted moves were already applied to at this halt
 * ({@link APPLIED_AT_NOTE}), or none where they were noted at another or
 * the note won't read.
 */
async function appliedHere(
	exec: Exec,
	treePath: string,
	directory: string | undefined,
): Promise<Set<string>> {
	if (directory === undefined) return new Set();
	let noted: unknown;
	try {
		noted = JSON.parse(
			readPlain(join(directory, APPLIED_AT_NOTE), APPLIED_LIMIT) ?? "null",
		);
	} catch {
		// Unreadable, it names no halt, so every move is applied as before.
		return new Set();
	}
	if (!isRecord(noted) || typeof noted.at !== "string") return new Set();
	const { paths } = noted;
	if (!Array.isArray(paths)) return new Set();
	if (noted.at !== (await haltedAt(exec, treePath))) return new Set();
	return new Set(paths.filter((path) => typeof path === "string"));
}

/** What a refused stage of settled files says, and what to do about it. */
function unstagedLine(unstaged: {
	joined: readonly string[];
	reconciled: readonly string[];
	cited: readonly string[];
	said: string;
}): string {
	const wrote = [
		...(unstaged.joined.length > 0
			? [`settled ${unstaged.joined.join(", ")} as additions on both sides`]
			: []),
		...(unstaged.reconciled.length > 0
			? [
					`settled ${unstaged.reconciled.join(", ")}, whose conflicts only an earlier halt's renumbering made`,
				]
			: []),
		...(unstaged.cited.length > 0
			? [`rewrote the moved numbers' citations in ${unstaged.cited.join(", ")}`]
			: []),
	];
	const conflicted = [...unstaged.joined, ...unstaged.reconciled];
	const held =
		conflicted.length > 0
			? `, so git still holds ${conflicted.join(", ")} conflicted though their markers are gone`
			: "";
	const said = wrote.join(", and ");
	return `${said.charAt(0).toUpperCase()}${said.slice(1)}, but git wouldn't stage them${held}: ${unstaged.said}. Once that's cleared, stage them and resume.`;
}

/** Whether a noted value is a move as `appends.ts` writes it. */
function isMove(value: unknown): value is Move {
	if (typeof value !== "object" || value === null) return false;
	const { path, prefix, from, to } = value as Record<string, unknown>;
	return (
		typeof path === "string" &&
		typeof prefix === "string" &&
		typeof from === "number" &&
		typeof to === "number"
	);
}

/** Bound on halts settled in one call, far past any branch's commit count. */
const CARRY_ON_LIMIT = 10_000;

/** How carrying on from a halt went. */
export type CarriedOn =
	/** Nothing could be settled without a judgement, so nothing was done. */
	| { kind: "untouched" }
	| ({ kind: "replayed" } & Settling)
	| {
			kind: "halted";
			conflicted: readonly string[];
			settled?: readonly SettledFile[];
			recited?: readonly string[];
			landed?: readonly Landed[];
	  }
	| { kind: "refused"; reason: string };

/**
 * Carry a halted replay on as far as it goes without anyone's judgement:
 * settle what only added, stage what was plainly settled, and continue,
 * halt after halt, until a conflict needs someone or the replay ends.
 *
 * `onlyIfSettled` is for a halt just reached, where carrying on is worth it
 * only when something was settled; a resume always carries on. A halt whose
 * commit already landed keeps the base's side of its Markdown, and says where
 * it landed, rather than settling it as additions (see `landed.ts`). Like the
 * settler, it rewrites only a file still holding git's markers: one whose
 * markers someone took out is theirs.
 */
export async function carryOn(
	exec: Exec,
	treePath: string,
	options: { onlyIfSettled: boolean },
): Promise<CarriedOn> {
	const first = await replayDirectory(exec, treePath);
	const moves = notedMoves(first);
	// Read before anything is settled or noted at this halt.
	let rewrote = await appliedHere(exec, treePath, first);
	const onto =
		first === undefined
			? undefined
			: readPlain(join(first, "onto"))?.trim() || undefined;
	const settled: SettledFile[] = [];
	const recited = new Set<string>();
	const landed: Landed[] = [];
	const some = () => ({
		...(settled.length > 0 ? { settled } : {}),
		...(recited.size > 0 ? { recited: [...recited] } : {}),
		...(landed.length > 0 ? { landed } : {}),
	});
	const refused = (reason: string): CarriedOn => ({
		kind: "refused",
		reason: [reason, ...landed.map(keptLine)].join("\n"),
	});

	for (let round = 0; round < CARRY_ON_LIMIT; round += 1) {
		// Asked of every halt, a resumed one too: git may have reached it by a
		// raw `git rebase --continue`, and one the tool asked about already
		// answers the same, its landed files no longer marked.
		const here = await landedHalt(exec, treePath, onto);
		if (here !== undefined) {
			const kept = await keepBaseSide(exec, treePath, here.paths);
			// Said with the landing, since the checkout may have rewritten some
			// of those files before it failed.
			if (kept !== undefined)
				return refused(
					`Could not keep the base's side of ${here.paths.join(", ")}, where ${here.commit} had already landed as ${here.as}: ${kept}`,
				);
			landed.push(here);
		}
		const now = await settleAdditions(exec, treePath, moves, rewrote);
		moves.push(...now.moves);
		for (const path of now.wrote) rewrote.add(path);
		// Noted at once, on every way out of this halt, since the files on
		// disk already carry the new numbers.
		await noteMoves(exec, treePath, moves, rewrote);
		// Written but not staged, they would read as a halt nothing touched,
		// their markers gone without a word.
		if (now.unstaged !== undefined) return refused(unstagedLine(now.unstaged));
		settled.push(...now.settled);
		for (const path of now.recited) recited.add(path);
		if (
			round === 0 &&
			options.onlyIfSettled &&
			here === undefined &&
			now.settled.length === 0 &&
			now.recited.length === 0
		)
			return { kind: "untouched" };

		const conflicted = await conflictedIn(exec, treePath);
		const plain = await settledIn(exec, treePath, conflicted);
		if (plain.length > 0) {
			const added = await exec("git", [
				"-C",
				treePath,
				"add",
				"--",
				...plain.map((path) => `:(top,literal)${path}`),
			]);
			if (added.code !== 0)
				return refused(added.stderr.trim() || `git add exited ${added.code}`);
		}
		const left =
			plain.length > 0 ? await conflictedIn(exec, treePath) : conflicted;

		if (left.length > 0) return { kind: "halted", conflicted: left, ...some() };

		// Continuing a conflicted pick commits with `-e`, so without this git
		// opens an editor on a stdin nobody is attached to and waits for a human
		// who will never arrive.
		const result = await exec(
			"git",
			unattended(["-C", treePath, "rebase", "--continue"]),
		);
		if (result.code === 0) {
			const stale =
				moves.length > 0 && onto !== undefined
					? staleIn(
							(await ask(exec, treePath, [
								"-c",
								"core.quotepath=off",
								"diff",
								"-U0",
								"--no-color",
								"--no-ext-diff",
								onto,
								"HEAD",
							])) ?? "",
							moves,
						)
					: [];
			return {
				kind: "replayed",
				...some(),
				...(stale.length > 0 ? { stale } : {}),
			};
		}
		const still = await conflictedIn(exec, treePath);
		if (still.length === 0)
			return refused(
				result.stderr.trim() || `git rebase --continue exited ${result.code}`,
			);
		// The next commit halted too; see whether it only added as well. None
		// of its files has had any move applied yet.
		rewrote = new Set();
	}
	return {
		kind: "halted",
		conflicted: await conflictedIn(exec, treePath),
		...some(),
	};
}

/**
 * Where the commit a replay halted on already landed, when a Markdown file
 * the settler would otherwise settle is still in conflict for it. The files
 * asked about are the settler's own, so a file already settled by hand, which
 * has lost its markers, is left out, since staging it is no judgement.
 */
async function landedHalt(
	exec: Exec,
	treePath: string,
	onto: string | undefined,
): Promise<Landed | undefined> {
	if (onto === undefined) return undefined;
	return landedAs(exec, treePath, onto, await markedMarkdown(exec, treePath));
}

/**
 * Take the base's side of files whose change the base already has, settled
 * and staged in one checkout: in a replay, `HEAD` is the base with what has
 * been replayed so far. The base's copy holds that change, or a later edit or
 * revert of it, so nothing is doubled, and the files read as git's own search
 * of the base left them before replays reapplied cherry-picks. One step, so a
 * refusal never leaves a file taken but unstaged, which a resume would stage
 * as settled by hand without a word. Answers why git refused, when it did.
 */
async function keepBaseSide(
	exec: Exec,
	treePath: string,
	paths: readonly string[],
): Promise<string | undefined> {
	const done = await exec("git", [
		"-C",
		treePath,
		"checkout",
		"HEAD",
		"--",
		...paths.map((path) => `:(top,literal)${path}`),
	]);
	if (done.code === 0) return undefined;
	return done.stderr.trim() || `git checkout exited ${done.code}`;
}

/** Whether git says `ancestor` is in the history of `of`. */
async function isAncestor(
	exec: Exec,
	treePath: string,
	ancestor: string,
	of: string,
): Promise<boolean> {
	const said = await exec("git", [
		"-C",
		treePath,
		"merge-base",
		"--is-ancestor",
		ancestor,
		of,
	]);
	return said.code === 0;
}

/** How many commits, merges left out since a replay drops them, git counts. */
async function counted(
	exec: Exec,
	treePath: string,
	revisions: readonly string[],
): Promise<number | undefined> {
	const said = await ask(exec, treePath, [
		"rev-list",
		"--count",
		"--no-merges",
		...revisions,
	]);
	const count = said === undefined ? Number.NaN : Number(said);
	return Number.isInteger(count) ? count : undefined;
}

/**
 * How a replay onto `onto` keeps trunk's commits off the branch.
 *
 * - `plain`: replay every commit the base lacks, as git does, since none
 *   of them is trunk's or there is no remote trunk to judge by;
 * - `cut`: replay only the commits trunk lacks too, from trunk itself,
 *   leaving off the `left` commits of trunk's the base lacks;
 * - `refused`: neither is right, and `reason` says why and what to do.
 */
type TrunkCut =
	| { kind: "plain"; unjudged?: true }
	| { kind: "cut"; trunk: string; name: string; own: number; left: number }
	| { kind: "refused"; reason: string };

/**
 * Whether a plain replay onto `onto` would carry trunk's commits along as
 * though they were the branch's own, and what to do instead.
 *
 * A replay takes every commit the base lacks. A base cut before trunk
 * merged some work lacks the merged commits, though it may hold copies of
 * them, and with cherry-picks reapplied (see `REAPPLY_CHERRY_PICKS`)
 * nothing matches the copies. On 23 November a core.nix branch sitting at
 * a merge on main, asked onto a branch holding that work's earlier copies,
 * "replayed 8 commits" and put seven of main's back, reverting main's later
 * edits to eight files.
 *
 * So when the base lacks trunk commits the branch holds, the replay starts
 * from trunk itself, which git reads as every commit trunk holds, however
 * many merge bases the two share. That is right only when everything the
 * branch shares with the base is trunk's too: a branch stacked on the base
 * that merged trunk shares the base's own commits, which a replay from
 * trunk would pick again, so it is refused with the order that works. So
 * is a branch with nothing of its own above trunk, which would become the
 * base. A trunk git can't judge by refuses rather than replaying whole.
 *
 * Trunk is fetched first, when the caller can, and then judged and
 * replayed from by its commit rather than its name, so a fetch another
 * session makes between the two can't change what is replayed. `ontoAt`
 * is the base's commit, for the same reason; `onto` is how it was named.
 */
async function trunkCut(
	exec: Exec,
	treePath: string,
	branch: string,
	onto: string,
	ontoAt: string,
	freshenTrunk?: (trunk: string) => Promise<void>,
): Promise<TrunkCut> {
	const trunkRef = await remoteTrunk(exec, treePath);
	if (trunkRef === undefined) return { kind: "plain", unjudged: true };
	await freshenTrunk?.(trunkRef);
	const trunkName = trunkRef.replace(/^refs\/remotes\//, "");
	const cannot = (what: string): TrunkCut => ({
		kind: "refused",
		reason: `git couldn't say ${what}, so ${branch} isn't replayed: a replay of everything ${onto} lacks could carry ${trunkName}'s commits as though they were its own.`,
	});
	const trunk = await ask(exec, treePath, [
		"rev-parse",
		"--verify",
		"--quiet",
		`${trunkRef}^{commit}`,
	]);
	if (trunk === undefined) return cannot(`which commit ${trunkName} is`);
	const all = await counted(exec, treePath, ["HEAD", `^${ontoAt}`]);
	const own = await counted(exec, treePath, [
		"HEAD",
		`^${ontoAt}`,
		`^${trunk}`,
	]);
	if (all === undefined || own === undefined) {
		return cannot(`which of ${branch}'s commits are ${trunkName}'s`);
	}
	const left = all - own;
	if (left === 0) return { kind: "plain" };
	if (own === 0) {
		return {
			kind: "refused",
			reason: `Every commit on ${branch} is already on ${trunkName}, and ${onto} lacks ${left} of them, so replaying would either carry ${trunkName}'s commits onto ${onto} or leave ${branch} as ${onto} itself. Cut a fresh branch from ${onto}, or replay onto ${trunkName}.`,
		};
	}
	const bases = await ask(exec, treePath, [
		"merge-base",
		"--all",
		"HEAD",
		ontoAt,
	]);
	if (bases === undefined) {
		return cannot(`where ${branch} and ${onto} meet`);
	}
	for (const base of bases.split("\n").filter((one) => one !== "")) {
		const held = await exec("git", [
			"-C",
			treePath,
			"merge-base",
			"--is-ancestor",
			base,
			trunk,
		]);
		if (held.code === 1) {
			return {
				kind: "refused",
				reason: `${branch} holds ${left} of ${trunkName}'s commits that ${onto} lacks, and shares commits with ${onto} that aren't on ${trunkName}, so no one replay carries only its own. Replay ${onto} onto ${trunkName} first, then ${branch} onto ${onto}.`,
			};
		}
		if (held.code !== 0) {
			return cannot(`whether ${onto}'s history is ${trunkName}'s`);
		}
	}
	return { kind: "cut", trunk, name: trunkName, own, left };
}

/** Replay with plain git. */
export function createGitRebaser(deps: { exec: Exec }): WorkRebaser {
	const { exec } = deps;

	async function isHalted(treePath: string): Promise<boolean> {
		// Git keeps a directory while a rebase is in progress, and asking for it
		// is cheaper and more certain than parsing status output.
		//
		// Looked at directly rather than through `test -d`. A subprocess runs in
		// the process's own working directory, and git reports this path relative
		// to the tree, so the probe was asking about a directory beside whatever
		// directory pi happened to be started in. It answered "not rebasing" for
		// a tree that was mid-rebase, which is the answer that makes resume and
		// abandon refuse to work at the exact moment they are needed.
		for (const what of ["rebase-merge", "rebase-apply"]) {
			const said = await ask(exec, treePath, ["rev-parse", "--git-path", what]);
			if (said === undefined) continue;
			if (existsSync(isAbsolute(said) ? said : join(treePath, said)))
				return true;
		}
		return false;
	}

	/**
	 * What the replay in progress is doing, as far as git's state says.
	 *
	 * Read from the replay rather than from the tree, because a tree part-way
	 * through one has a detached HEAD: every ordinary way of asking which branch
	 * you are on answers "HEAD", which is why this went unreported for so long.
	 * Git writes the answer down, so the fix is to read what it wrote.
	 *
	 * Every field is best-effort. Nothing here is worth failing a halt over: a
	 * halt with no branch named is thin, and a halt that errored while trying to
	 * name one is worse.
	 */
	async function replaying(treePath: string): Promise<{
		branch?: string;
		onto?: string;
		at?: string;
	}> {
		const read = async (what: string): Promise<string | undefined> => {
			const said = await ask(exec, treePath, [
				"rev-parse",
				"--git-path",
				`rebase-merge/${what}`,
			]);
			if (said === undefined) return undefined;
			const where = isAbsolute(said) ? said : join(treePath, said);
			// Unreadable, or no plain file, is the same as unsaid here: the
			// halt is still a halt.
			const text = readPlain(where)?.trim();
			return text === undefined || text === "" ? undefined : text;
		};

		const head = await read("head-name");
		const onto = await read("onto");
		const named = await read(ONTO_NAME);
		const at = await ask(exec, treePath, [
			"rev-parse",
			"--short",
			"REBASE_HEAD",
		]);
		return {
			// Git records the full ref; a reader wants the branch.
			...(head ? { branch: head.replace(/^refs\/heads\//, "") } : {}),
			...(onto ? { onto: await nameFor(treePath, onto, named) } : {}),
			...(at ? { at } : {}),
		};
	}

	/**
	 * What to call the commit a replay is heading for.
	 *
	 * Git records the target as a commit, because by then the ref that named it is
	 * beside the point: the replay is onto that commit whatever anybody does to the
	 * branch afterwards. But a halt reported from a resume then said "onto fc00dccd"
	 * where the same halt from starting the replay said "onto main", and the two are
	 * the same event to the person reading them.
	 *
	 * So a replay these tools started records the name it was given (see
	 * `recordOnto`), and that name is used, with the commit beside it once the ref
	 * has moved on, since the replay is still onto where the ref was.
	 *
	 * A replay started with raw git has no name recorded, so its commit is named
	 * after a branch when exactly one branch is sitting on it. Exactly one, because
	 * more than one is genuinely ambiguous, and picking one would be inventing the
	 * answer rather than reading it. The commit is the honest fallback, and it is
	 * what git had.
	 */
	async function nameFor(
		treePath: string,
		commit: string,
		named: string | undefined,
	): Promise<string> {
		const short = commit.slice(0, 8);
		if (named !== undefined) {
			const now = await ask(exec, treePath, [
				"rev-parse",
				"--verify",
				"--quiet",
				`${named}^{commit}`,
			]);
			return now === commit ? named : `${named} at ${short}`;
		}
		const said = await ask(exec, treePath, [
			"for-each-ref",
			"--format=%(refname:short)",
			"--points-at",
			commit,
			"refs/heads",
		]);
		if (said === undefined) return short;
		const names = said.split("\n").filter((one) => one !== "");
		return names.length === 1 && names[0] !== undefined ? names[0] : short;
	}

	return {
		halted: isHalted,

		async rebase(treePath, onto, options = {}) {
			if (await isHalted(treePath)) {
				return {
					kind: "refused",
					reason:
						"A replay is already part-way through in this tree. Settle it first: resume it once the conflicts are resolved, or abandon it to put the tree back.",
				};
			}

			// git reads a word opening with a dash as an option, and rebase's
			// --exec runs a shell command after each commit it replays.
			if (onto.startsWith("-")) {
				return {
					kind: "refused",
					reason: `${onto} opens with a dash, which git would read as an option rather than a commit to replay onto.`,
				};
			}

			const branch = await ask(exec, treePath, [
				"rev-parse",
				"--abbrev-ref",
				"HEAD",
			]);
			if (branch === undefined || branch === "HEAD") {
				return {
					kind: "refused",
					reason:
						"This tree is not on a branch, so there is nothing to replay.",
				};
			}

			// Uncommitted work and a rebase do not mix, and git's own autostash
			// would hide the problem rather than state it. A caller who wants
			// the changes kept should commit them; one who does not should say
			// so out loud.
			const dirty = await ask(exec, treePath, ["status", "--porcelain"]);
			if (dirty !== undefined) {
				return {
					kind: "refused",
					reason: `This tree has uncommitted changes, and replaying would have to move them. Record them first, or set them aside deliberately.\n\n${dirty}`,
				};
			}

			// Named by its commit from here on, so a base that isn't one is said
			// so, rather than read as trunk trouble further down, and a fetch
			// that moves the name mid-replay changes nothing.
			const ontoAt = await ask(exec, treePath, [
				"rev-parse",
				"--verify",
				"--quiet",
				`${onto}^{commit}`,
			]);
			if (ontoAt === undefined) {
				return {
					kind: "refused",
					reason: `${onto} isn't a commit git knows in this tree. Check how it's spelt, or fetch it first.`,
				};
			}

			// A base the branch already holds leaves nothing to replay, whatever
			// sits above it. git would leave a straight history as it is, and
			// flatten one holding a merge of trunk, which replays trunk's
			// commits onto the branch as its own. No commit of its own is not
			// the same as being there: a branch cut from main and asked onto a
			// branch built on main has none, yet the base holds commits it
			// lacks, and the rebase moves it up to them.
			if (await isAncestor(exec, treePath, ontoAt, "HEAD")) {
				return { kind: "already-there", branch, onto };
			}
			const above = await ask(exec, treePath, [
				"rev-list",
				"--count",
				`${ontoAt}..HEAD`,
			]);

			const cut = await trunkCut(
				exec,
				treePath,
				branch,
				onto,
				ontoAt,
				options.freshenTrunk,
			);
			if (cut.kind === "refused") return cut;
			// Merges aren't replayed, so they aren't counted; a count git can't
			// give falls back to every commit above the base, never to none.
			const before =
				cut.kind === "cut"
					? cut.own
					: ((await counted(exec, treePath, ["HEAD", `^${ontoAt}`])) ??
						(Number.parseInt(above ?? "0", 10) || 0));
			// What the answer says of trunk's commits left off, so a replay cut at
			// trunk never reads as the plain one.
			const trunk =
				cut.kind === "cut"
					? { trunk: { name: cut.name, left: cut.left } }
					: cut.unjudged
						? { unjudged: true as const }
						: {};
			const replay = ["-C", treePath, "rebase", REAPPLY_CHERRY_PICKS];
			replay.push(
				...(cut.kind === "cut" ? ["--onto", ontoAt, cut.trunk] : [ontoAt]),
			);
			const result = await exec("git", unattended(replay));
			if (result.code === 0) {
				// git drops a commit that is already upstream or left empty, so what
				// landed is counted afresh; the count before stands if git can't say.
				const landed =
					(await counted(exec, treePath, [`${ontoAt}..HEAD`])) ?? before;
				return { kind: "replayed", branch, onto, commits: landed, ...trunk };
			}

			const conflicted = await conflictedIn(exec, treePath);
			if (conflicted.length > 0 || (await isHalted(treePath))) {
				await recordOnto(exec, treePath, onto);
				const carried = await carryOn(exec, treePath, { onlyIfSettled: true });
				if (carried.kind === "replayed") {
					const { kind: _, ...settling } = carried;
					return {
						kind: "replayed",
						branch,
						onto,
						commits: before,
						...trunk,
						...settling,
					};
				}
				if (carried.kind === "refused") return carried;
				const at = await ask(exec, treePath, [
					"rev-parse",
					"--short",
					"REBASE_HEAD",
				]);
				return {
					kind: "halted",
					branch,
					onto,
					...(at === undefined ? {} : { at }),
					...trunk,
					...(carried.kind === "halted"
						? { conflicted: carried.conflicted, ...settlingOf(carried) }
						: { conflicted }),
				};
			}

			const said = [result.stderr.trim(), result.stdout.trim()]
				.filter((stream) => stream !== "")
				.join("\n");
			return {
				kind: "refused",
				reason: said || `git rebase exited ${result.code}`,
			};
		},

		async resume(treePath) {
			if (!(await isHalted(treePath))) {
				return {
					kind: "refused",
					reason: "No replay is part-way through in this tree.",
				};
			}
			const carried = await carryOn(exec, treePath, { onlyIfSettled: false });
			if (carried.kind === "halted") {
				return { ...carried, ...(await replaying(treePath)) };
			}
			if (carried.kind === "refused") return carried;
			const settling = carried.kind === "replayed" ? settlingOf(carried) : {};
			const branch =
				(await ask(exec, treePath, ["rev-parse", "--abbrev-ref", "HEAD"])) ??
				"HEAD";
			return { kind: "replayed", branch, ...settling };
		},

		async abandon(treePath) {
			if (!(await isHalted(treePath))) {
				return {
					kind: "refused",
					reason: "No replay is part-way through in this tree.",
				};
			}
			const result = await exec(
				"git",
				unattended(["-C", treePath, "rebase", "--abort"]),
			);
			if (result.code !== 0) {
				return {
					kind: "refused",
					reason:
						result.stderr.trim() || `git rebase --abort exited ${result.code}`,
				};
			}
			const branch =
				(await ask(exec, treePath, ["rev-parse", "--abbrev-ref", "HEAD"])) ??
				"HEAD";
			return { kind: "abandoned", branch };
		},
	};
}
