/**
 * Which kinds of refusal kept trees pi's git wouldn't run in, for a
 * sweep's log line.
 *
 * A sweep keeps a tree pi's git refuses, since it can't be judged, and
 * its line said only how many: on 9 December a run at home kept 27 for
 * that one reason, and nothing written said whether their `.git` was a
 * link, their repository stood unguarded or their folder held no `.git`
 * at all, which are mended in three different places. A refusal's words
 * name its folders, so no two read alike, and a folder's name is a
 * sandboxed command's to choose: a tree's `.git` file names its
 * repository. So each refusal is said as its kind, in the guard's fixed
 * words that name no path (lib/internal/sandbox/refusal-kind.ts), and
 * one of no kind kept there is counted without its words. The line
 * counts each kind and names the first tree of it, so one tree can be
 * asked for the rest.
 */

import { realpathSync } from "node:fs";
import { refusalKind } from "../../internal/sandbox/refusal-kind.ts";

/** A tree pi's git was refused in, with the refusal's words. */
export interface GitRefusal {
	readonly path: string;
	readonly said: string;
}

/**
 * The kinds of refusal among `refused`, the commonest first: how many
 * trees each kept and the first of them, or nothing when none was. The
 * kinds are few and fixed, so every one is named and the counts add up
 * to the trees.
 */
export function keptForGit(refused: readonly GitRefusal[] | undefined): {
	keptForGit?: Record<string, { count: number; first: string }>;
} {
	if (refused === undefined || refused.length === 0) return {};
	const kinds = new Map<string, { count: number; first: string }>();
	for (const { path, said } of refused) {
		const kind = kindOf(path, said);
		const met = kinds.get(kind);
		kinds.set(kind, {
			count: (met?.count ?? 0) + 1,
			first: met?.first ?? path,
		});
	}
	return {
		keptForGit: Object.fromEntries(
			[...kinds].sort(([, a], [, b]) => b.count - a.count),
		),
	};
}

/** What a refusal that came with no words is counted as. */
const SAID_NOTHING = "it said nothing";

/**
 * What a refusal of no kind kept is counted as: one of a repository
 * above the tree, or one the guard has gained since.
 */
const UNSAID =
	"a refusal of another kind, whose words name folders and are not repeated";

/**
 * The kind of the refusal `said` of the tree at `path`. A refusal opens
 * with the folder refused as it really lies, so a tree named through a
 * link is read by both names.
 */
function kindOf(path: string, said: string): string {
	const words = said.trim();
	if (words === "") return SAID_NOTHING;
	return (
		refusalKind(words, path) ?? refusalKind(words, reallyAt(path)) ?? UNSAID
	);
}

/** Where `path` really lies, or `path` itself where nothing can say. */
function reallyAt(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return path;
	}
}
