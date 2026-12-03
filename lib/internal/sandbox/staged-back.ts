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
 * F17, F18, F23). Only a submodule the fence keeps, which no
 * sandboxed command makes, is left where the index gained it.
 *
 * The names are read and given back to git as the bytes the index
 * spells them with, so one that isn't text is taken out like any
 * other (F16). Git is started here rather than through the caller's
 * own exec: the taking out must not end with the call that staged.
 */

import { spawn } from "node:child_process";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { gitlinksNow, textOf } from "./index-gitlinks.ts";
import { keptAt } from "./nested-gits.ts";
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
	/** The `modules` folder the fence keeps, where it keeps one. */
	readonly modules?: string;
}

/** How the look behind a git that staged ended. */
export type Behind =
	/** The index gained no gitlink but a submodule the fence keeps. */
	| { readonly kind: "none" }
	/** A link or a pipe stands where git would write, so none was run. */
	| { readonly kind: "planted"; readonly planted: Planted }
	/** The index couldn't be listed. */
	| { readonly kind: "unread" }
	/** Each gained gitlink was taken out: its name, where that is text. */
	| { readonly kind: "taken"; readonly names: readonly Name[] }
	/**
	 * They couldn't be: `said` is what git said of it, or nothing where
	 * git ended as though it had and the index names them still.
	 */
	| {
			readonly kind: "left";
			readonly names: readonly Name[];
			readonly said?: string;
	  };

/** A gitlink's name as text, or nothing where its bytes spell none. */
export type Name = string | undefined;

/** How many indexes a look behind is owed for, the oldest going first. */
const OWED = 256;

/**
 * The gitlinks each index named before a git whose look behind didn't
 * finish, by its git folder: the next look behind there is made
 * against these, so what that git staged is taken out then. Kept for
 * this process only.
 */
const owed = new Map<string, readonly string[]>();

/** How long the taking out may take. */
const TAKING_MS = 60_000;

/**
 * How long a second try waits for a lock on the index to go: another
 * git's lasts as long as its write. Any time will do, and a lock that
 * stands longer leaves it owed.
 */
const LOCKED_MS = 250;

/**
 * Looks behind a git that staged in the repository `staging` was read
 * from, and takes out of its index each gitlink it gained.
 */
export async function lookedBehind(staging: Staging): Promise<Behind> {
	const before = owed.get(staging.gitDir) ?? staging.named;
	const owing = <T extends Behind>(behind: T): T => {
		owed.delete(staging.gitDir);
		owed.set(staging.gitDir, before);
		const oldest = owed.keys().next();
		if (owed.size > OWED && !oldest.done) owed.delete(oldest.value);
		return behind;
	};
	const gained = await gainedSince(staging, before);
	if (gained === undefined) return owing({ kind: "unread" });
	if ("planted" in gained) return owing({ kind: "planted", ...gained });
	if (gained.names.length === 0) {
		owed.delete(staging.gitDir);
		return { kind: "none" };
	}
	const names = gained.names.map((name) => textOf(name));
	let said: string | undefined;
	for (const waits of [0, LOCKED_MS]) {
		if (waits > 0) await wait(waits);
		const planted = plantedLink(staging.lent);
		if (planted !== undefined) return owing({ kind: "planted", planted });
		const out = await takenOut(staging, gained.names);
		said = out.said;
		if (out.code !== 0) continue;
		const left = await gainedSince(staging, before);
		if (left !== undefined && "names" in left && left.names.length === 0) {
			owed.delete(staging.gitDir);
			return { kind: "taken", names };
		}
		said = undefined;
	}
	return owing({
		kind: "left",
		names,
		...(said === undefined ? {} : { said }),
	});
}

/**
 * The gitlinks the index names now that aren't among `before` and
 * hold no submodule the fence keeps; what stands where git would
 * write, where something does; or nothing where the index couldn't be
 * listed.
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
			if (text === undefined) return true;
			return (
				!named.has(text) && !keptAt(join(staging.top, text), staging.modules)
			);
		}),
	};
}

/**
 * Has git take `names` out of the index and nothing else, each given
 * on its input as the index spells it: no name is an option there,
 * and none needs to be text. Git reads no file in the working folder
 * for it and starts no program.
 */
function takenOut(
	staging: Staging,
	names: readonly Buffer[],
): Promise<{ code: number | null; said: string }> {
	return new Promise((resolve) => {
		const child = spawn(
			"git",
			[...staging.takes, "update-index", "-z", "--force-remove", "--stdin"],
			{ stdio: ["pipe", "ignore", "pipe"] },
		);
		const said: Buffer[] = [];
		const end = (code: number | null, more = "") => {
			clearTimeout(clock);
			resolve({
				code,
				said: `${Buffer.concat(said).toString("utf8").trim()}${more}`,
			});
		};
		const clock = setTimeout(() => child.kill("SIGKILL"), TAKING_MS);
		child.stderr?.on("data", (chunk: Buffer) => said.push(chunk));
		// A git that ended before it read all of its input says why itself.
		child.stdin?.on("error", () => undefined);
		child.on("error", (error) => end(null, error.message));
		child.on("close", (code) => end(code));
		child.stdin?.end(
			Buffer.concat(names.flatMap((name) => [name, Buffer.from([0])])),
		);
	});
}
