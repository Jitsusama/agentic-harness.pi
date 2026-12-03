/**
 * Takes out of an index what a git of pi's staged there that it
 * shouldn't have: a repository a sandboxed command made in the
 * working folder, which an add names as a submodule
 * (`tree-git.ts`'s `stagedBack` says the answer).
 *
 * What the git staged is told from the index alone: the gitlinks it
 * names once the git has ended that it didn't name at the look the
 * guard made before the git ran. What stands in a folder by then says
 * nothing: a command hid its repository's `.git` as the look ran and
 * the add was answered as done, and a submodule the index already
 * named over an empty folder was taken out when its folder was
 * filled as pi's git ran (round 000002 on #2701, F1, F2, F9, F10,
 * F17, F18, F23). Nor is one left for reading as a submodule the
 * fence keeps: a command writes a `.git` file that names one's git
 * folder, and swaps its own repository in once pi has looked (round
 * 000003 on #2703, F10, F21). So pi's git stages no new submodule,
 * and a person stages their own.
 *
 * The names are read and given back to git as the bytes the index
 * spells them with, so one that isn't text is taken out like any
 * other (F16). Git is started here rather than through the caller's
 * own exec: the taking out must not end with the call that staged.
 */

import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { gitlinksNow, textOf } from "./index-gitlinks.ts";
import { type Planted, plantedLink } from "./planted-links.ts";

/** What the guard's look read of a repository a git that stages is let run in. */
export interface Staging {
	/** Its working folder. */
	readonly top: string;
	/** The git folder holding its index. */
	readonly gitDir: string;
	/** What names it to git, for a listing. */
	readonly naming: readonly string[];
	/** Git's words before its command, for a git that writes its index. */
	readonly takes: readonly string[];
	/** The gitlinks its index named at the look. */
	readonly named: readonly string[];
	/** The parts of its git folders sandboxed commands write. */
	readonly lent: readonly string[];
}

/** How the look behind a git that staged ended. */
export type Behind =
	/** The index gained no gitlink. */
	| { readonly kind: "none" }
	/** A link or a pipe stands where git would write, so none was run. */
	| { readonly kind: "planted"; readonly planted: Planted }
	/** The index couldn't be listed. */
	| { readonly kind: "unread" }
	/** Each gained gitlink was taken out: its name, where that is text. */
	| {
			readonly kind: "taken";
			readonly names: readonly Name[];
			readonly late: boolean;
	  }
	/** They couldn't be, or couldn't be seen to be. */
	| {
			readonly kind: "left";
			readonly names: readonly Name[];
			readonly why: Why;
			readonly late: boolean;
	  };

/**
 * `late` says a look behind an earlier git there was owed, so a git
 * before this one may have staged what was gained, and the repository
 * it staged may stand there no more (round 000007 on #2710, F2, F15).
 */

/**
 * Why a gitlink wasn't seen taken out: what git said as it failed;
 * that git ended well and the index names it still; that the index
 * couldn't be listed again to see; that pi ended the git, which ran
 * too long; or that none could be started.
 */
export type Why =
	| { readonly git: string }
	| "named"
	| "unlisted"
	| "ended"
	| "unstarted";

/** A gitlink's name as text, or nothing where its bytes spell none. */
export type Name = string | undefined;

/** How many indexes a look behind is owed for, the oldest going first. */
const OWED = 256;

/**
 * The gitlinks each index named before a git whose look behind didn't
 * finish, by its git folder: the next look behind there is made
 * against these, so what that git staged is taken out then, and
 * with it whatever else the index gained since by any hand, which
 * the index can't tell apart (F3, F11, F22, F26). Kept for this
 * process only: another's git, or this one once pi is loaded again,
 * looks behind from its own look (F25).
 */
const owed = new Map<string, readonly string[]>();

/** The look behind running in each git folder, which the next there waits for. */
const looking = new Map<string, Promise<unknown>>();

/**
 * How long the taking out may take, and how long git then has to
 * end, and take its lock on the index with it, once told to.
 */
const WAITS = { taking: 60_000, ending: 5_000 };

/**
 * How long a second try waits for a lock on the index to go: another
 * git's lasts as long as its write. Any time will do, and a lock that
 * stands longer leaves it owed.
 */
const LOCKED_MS = 250;

/**
 * Looks behind a git that staged in the repository `staging` was read
 * from, and takes out of its index each gitlink it gained. `waits`
 * is how long a taking out may run before it is ended.
 */
export function lookedBehind(staging: Staging, waits = WAITS): Promise<Behind> {
	// One at a time in a repository: two at once would each read and
	// write what is owed there around the other (F27).
	const earlier = looking.get(staging.gitDir) ?? Promise.resolve();
	const mine = earlier.then(() => lookedBehindAlone(staging, waits));
	looking.set(staging.gitDir, mine);
	return mine.finally(() => {
		if (looking.get(staging.gitDir) === mine) looking.delete(staging.gitDir);
	});
}

/**
 * That look, once no other runs in the repository. It ends as a look
 * whatever becomes of it: one that threw would end, unrun, every look
 * that waits behind it (round 000004 on #2705, F3, F19, F24).
 */
async function lookedBehindAlone(
	staging: Staging,
	waits: typeof WAITS,
): Promise<Behind> {
	const late = owed.has(staging.gitDir);
	const before = owed.get(staging.gitDir) ?? staging.named;
	const owing = <T extends Behind>(behind: T): T => {
		owed.delete(staging.gitDir);
		owed.set(staging.gitDir, before);
		const oldest = owed.keys().next();
		if (owed.size > OWED && !oldest.done) owed.delete(oldest.value);
		return behind;
	};
	try {
		return await lookedThrough(staging, waits, { before, late }, owing);
	} catch {
		// No git could be started, as where the machine is out of memory.
		return owing({ kind: "unread" });
	}
}

/** What that look finds and does, `owing` what it couldn't finish. */
async function lookedThrough(
	staging: Staging,
	waits: typeof WAITS,
	{ before, late }: { before: readonly string[]; late: boolean },
	owing: <T extends Behind>(behind: T) => T,
): Promise<Behind> {
	const gained = await gainedSince(staging, before);
	if (gained === undefined) return owing({ kind: "unread" });
	if ("planted" in gained) return owing({ kind: "planted", ...gained });
	if (gained.names.length === 0) {
		owed.delete(staging.gitDir);
		return { kind: "none" };
	}
	const names = gained.names.map((name) => textOf(name));
	let why: Why = "named";
	for (const locked of [0, LOCKED_MS]) {
		if (locked > 0) await wait(locked);
		const planted = plantedLink(staging.lent);
		if (planted !== undefined) return owing({ kind: "planted", planted });
		const out = await takenOut(staging, gained.names, waits);
		why = out.how ?? { git: out.said };
		const ended = out.how === "ended";
		if (out.code !== 0 && !ended) continue;
		// One pi ended is looked behind too: it may have written the
		// index before it hung (round 000006 on #2708, F8, F16).
		const left = await gainedSince(staging, before);
		if (left !== undefined && "planted" in left) {
			return owing({ kind: "planted", ...left });
		}
		if (left !== undefined && left.names.length === 0) {
			owed.delete(staging.gitDir);
			return { kind: "taken", names, late };
		}
		// And isn't tried again: a second would hold the repository's
		// looks as long once more (round 000005 on #2706, F4, F23).
		if (ended) break;
		why = left === undefined ? "unlisted" : "named";
	}
	return owing({ kind: "left", names, why, late });
}

/**
 * The gitlinks the index names now that aren't among `before`; what
 * stands where git would write, where something does; or nothing
 * where the index couldn't be listed.
 */
async function gainedSince(
	staging: Staging,
	before: readonly string[],
): Promise<
	{ readonly names: readonly Buffer[] } | { planted: Planted } | undefined
> {
	// The listing is a git too, which waits at a pipe put where it reads.
	const planted = plantedLink(staging.lent);
	if (planted !== undefined) return { planted };
	const now = await gitlinksNow(staging.naming);
	if (now === undefined) return undefined;
	const named = new Set(before);
	return {
		names: now.filter((name) => {
			const text = textOf(name);
			return text === undefined || !named.has(text);
		}),
	};
}

/**
 * Has git take `names` out of the index and nothing else, each given
 * on its input as the index spells it: no name is an option there,
 * and none needs to be text. Git reads no file in the working folder
 * for it and starts no program. It says what it says in its own
 * words, untranslated, and is told to end before it is made to: git
 * told to end takes its lock on the index with it (F28, F29).
 *
 * It runs in a process group of its own, which is told and then made
 * to end whole, and the wait ends with that: where the `git` first on
 * the path is a script that runs git, the script's own end would
 * leave git running and holding the pipe this reads, and every later
 * look behind in the repository waiting on it (round 000004 on #2705,
 * F23). `how` says it was ended so, or never started.
 */
function takenOut(
	staging: Staging,
	names: readonly Buffer[],
	waits: typeof WAITS,
): Promise<{ code: number | null; said: string; how?: "ended" | "unstarted" }> {
	return new Promise((resolve) => {
		const child = spawn(
			"git",
			[...staging.takes, "update-index", "-z", "--force-remove", "--stdin"],
			{
				detached: true,
				stdio: ["pipe", "ignore", "pipe"],
				env: { ...process.env, LC_ALL: "C" },
			},
		);
		const said: Buffer[] = [];
		let made: NodeJS.Timeout | undefined;
		let how: "ended" | "unstarted" | undefined;
		const end = (code: number | null) => {
			clearTimeout(clock);
			clearTimeout(made);
			resolve({
				code,
				said: Buffer.concat(said).toString("utf8").trim(),
				...(how === undefined ? {} : { how }),
			});
		};
		const told = (signal: NodeJS.Signals) => {
			how = "ended";
			try {
				if (child.pid !== undefined) process.kill(-child.pid, signal);
			} catch {
				// Gone already.
			}
		};
		const clock = setTimeout(() => {
			told("SIGTERM");
			made = setTimeout(() => {
				told("SIGKILL");
				end(null);
			}, waits.ending);
		}, waits.taking);
		child.stderr?.on("data", (chunk: Buffer) => said.push(chunk));
		// A git that ended before it read all of its input says why itself.
		child.stdin?.on("error", () => undefined);
		child.on("error", () => {
			how = "unstarted";
			end(null);
		});
		child.on("close", (code) => end(code));
		child.stdin?.end(
			Buffer.concat(names.flatMap((name) => [name, Buffer.from([0])])),
		);
	});
}
