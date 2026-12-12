/**
 * What a quest tells a tree's provider once the tree's work has
 * ended: that it has, and a way to say what the release did beyond
 * removing the tree, kept in the quest's Journey as it is said.
 *
 * A provider that hears `ended` may move a tree's uncommitted work to
 * files of its own and remove the tree, where it would otherwise
 * refuse. So the word is said only where all of this holds: the quest
 * scaffolded the tree, no other live quest tracks it, the provider
 * asked is the one the tree's record names, the quest's sessions were
 * read whole, and no session of it stands within the tree. Anything
 * short of that is a release as it always was, which a provider
 * refuses where the tree holds work.
 *
 * Known wrong, each a read that fails toward the word: an entry of the
 * quest's sessions that won't parse is left out of a read that still
 * counts as whole; and on a host, a `tree-release` asks which quests
 * track the tree of a listing up to a minute old.
 */

import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	getTreeProvider,
	type ReleaseTreeInput,
	resolveTreeProvider,
	type TreeProvider,
} from "../../../lib/core/tree/index.ts";
import { oneLine } from "../../../lib/core/work/stranded.ts";
import { logInUseAmong } from "../../../lib/internal/carry/log-in-use.ts";
import {
	everyRealmsDir,
	whyRealmsUnlisted,
} from "../../../lib/internal/paths.ts";
import { discoverQuests } from "../../../lib/internal/quest/discovery/discovery.ts";
import { appendJourneyByPath } from "../../../lib/internal/quest/documents/append-journey.ts";
import { parseQuestFrontMatter } from "../../../lib/internal/quest/documents/frontmatter.ts";
import {
	readSeatSessions,
	seatKeepsSessions,
	seatSessionsPath,
	withSeatSessions,
} from "../../../lib/internal/quest/sessions/seat-sessions.ts";
import { isSealedStatus } from "../../../lib/internal/quest/status.ts";
import {
	canonicalPath,
	isWithin,
} from "../../../lib/internal/quest/workspace/git-signals.ts";
import { treesHere } from "../../../lib/internal/quest/workspace/tree-place.ts";
import type { QuestSession, QuestTree } from "../../../lib/quest/index.ts";
import { noun } from "../../../lib/ui/count.ts";
import type { QuestState } from "../state.ts";

/** The most of a provider's line the record keeps. */
const LINE_MOST = 400;

/** The most lines the record keeps of one tree's release. */
const LINES_MOST = 8;

/** What a provider said it did with one tree, beyond removing it. */
export interface PruneSaid {
	/** The tree it was said of. */
	path: string;
	/** What was said, as one bounded line with no closing full stop. */
	line: string;
}

/** Whether a pi on this machine still runs a session, or may. */
export type StillRuns = (session: QuestSession) => boolean;

/**
 * Asks the machine by the session's id, as an arrival does before it
 * renames a session's logs (carry/log-in-use.ts): every realm's record
 * of it, read by the process each names, which is believed gone only
 * from the pid namespace it was counted in. So a session started
 * again since it left the quest is found by the record it reopened,
 * and one a fence or a room's seat runs in a namespace of its own is
 * not read as gone from another.
 *
 * It stands where a pi here runs it, or where that can't be told. One
 * no record names, one whose own pi wrote that it ended, and one only
 * held parked or kept on a host's roster with no pi running it stand
 * nowhere: nothing of theirs runs in the tree.
 */
function runsHere(): StillRuns {
	const registries = everyRealmsDir("state", "quest-workflow").map((of) =>
		join(of, "sessions"),
	);
	const unlisted = whyRealmsUnlisted("state");
	return (session) => {
		const held = logInUseAmong(session.id, registries, unlisted);
		return held !== undefined && (held.runs === true || !held.answers);
	};
}

/** Whether something lies at `path`, a thing that can't be looked at counting as there. */
function liesAt(path: string): boolean {
	try {
		lstatSync(path);
		return true;
	} catch (error) {
		return !(
			error instanceof Error &&
			"code" in error &&
			error.code === "ENOENT"
		);
	}
}

/**
 * The loaded quest's sessions and whether it is sealed, by one read
 * of its README, or nothing where its README, its front matter or,
 * on a room, what this machine keeps beside it can't be read: a read
 * that failed names nobody, which is not the same as nobody being
 * there. On a room a file that lies there and holds no record of its
 * sessions is unread too, since a room's sessions are written nowhere
 * else.
 */
function readWhole(
	state: QuestState,
): { sessions: QuestSession[]; sealed: boolean } | undefined {
	const dir = state.questDir;
	if (!dir) return;
	try {
		const text = readFileSync(join(dir, "README.md"), "utf8");
		const parsed = parseQuestFrontMatter(text);
		if (!parsed) return;
		const { sessions: readme, status } = parsed.frontMatter;
		const sealed = isSealedStatus(status);
		if (!seatKeepsSessions()) return { sessions: [...readme], sealed };
		const seat = readSeatSessions(dir);
		if (seat === undefined && liesAt(seatSessionsPath(dir))) return;
		return { sessions: withSeatSessions(readme, seat), sealed };
	} catch {
		// Unread, so nothing is known of who is attached.
		return undefined;
	}
}

/**
 * The sessions that stand within the tree at `path`: those whose
 * folder is the tree or under it, and whose record is attached or
 * whose session still `runs`. A detached record keeps its folder, so
 * counting every one kept each tree a session ever worked in from
 * being pruned, at a sealing and at a release alike. But a record is
 * detached with its session still standing there whenever that
 * session loads another quest, so one a pi here still runs, or may,
 * still counts.
 *
 * Known wrong: only the quest's own records are asked after, so a
 * session of another quest, or of none, that stands in the tree is
 * not seen.
 */
function standingWithin(
	sessions: readonly QuestSession[],
	path: string,
	runs: StillRuns,
): QuestSession[] {
	return sessions.filter(
		(session) =>
			session.cwd !== undefined &&
			session.cwd !== "" &&
			isWithin(session.cwd, path) &&
			(session.status !== "detached" || runs(session)),
	);
}

/** Who stands within a tree, and what else one read of the quest's record said. */
export interface Within {
	/** The sessions standing within it, as far as could be read. */
	attached: QuestSession[];
	/** Whether the quest's sessions were read whole, so nobody else is. */
	whole: boolean;
	/** Whether that same read found the quest sealed; never where it wasn't whole. */
	sealed: boolean;
}

/**
 * Who of the loaded quest stands within the tree at `path`, read now,
 * with whether the quest is sealed by that same read, so the two are
 * one look. Where its sessions can't be read whole, those `otherwise`
 * gives still count, so a tree is kept by what a failed read shows,
 * and the answer says it was not whole, so nothing is concluded from
 * who it doesn't show.
 */
export function sessionsWithin(
	state: QuestState,
	path: string,
	otherwise: () => readonly QuestSession[],
	runs: StillRuns = state.sessionRuns ?? runsHere(),
): Within {
	const read = readWhole(state);
	return {
		attached: standingWithin(read?.sessions ?? otherwise(), path, runs),
		whole: read !== undefined,
		sealed: read?.sealed === true,
	};
}

/**
 * Why the tree stands, said of the sessions standing `within` it, each
 * by its name and id, with the road that takes it: nothing takes a
 * folder from under a session, the one asking included, so each must
 * end first. An attached record whose session is already gone is taken
 * off by hand; one that left the quest has no record to take off, and
 * frees the tree once no pi here runs it.
 */
export function whyItStands(within: readonly QuestSession[]): string {
	const named = (sessions: readonly QuestSession[]) =>
		sessions
			.map((session) =>
				session.name ? `${session.name} (${session.id})` : session.id,
			)
			.join(", ");
	const attached = within.filter((session) => session.status !== "detached");
	const left = within.filter((session) => session.status === "detached");
	const kept = [
		...(attached.length > 0
			? [
					`${noun(attached.length, "session")} attached within it: ${named(attached)}`,
				]
			: []),
		...(left.length > 0
			? [
					`${noun(left.length, "session")} that left the quest and may still run within it: ${named(left)}`,
				]
			: []),
	].join("; ");
	const each = within.length === 1 ? "it has" : "each has";
	const stale =
		attached.length > 0
			? "; `session-detach` with its id takes off the record of an attached one that is already gone"
			: "";
	return `${kept}. Once ${each} ended, run \`tree-release\` on the tree from a session outside it${stale}`;
}

/**
 * The id of another live quest that tracks a tree at `root` on this
 * machine, or nothing when only the loaded quest (or no quest) does.
 * Paths are canonicalized so a /var versus /private/var spelling
 * still matches.
 */
export function heldByAnotherQuest(
	state: QuestState,
	root: string,
): string | undefined {
	const target = canonicalPath(root);
	const { index } = discoverQuests(state.questsRoot);
	for (const entry of index.quests.values()) {
		const fm = entry.doc.frontMatter;
		if (fm.id === state.questId) continue;
		// Only a live quest is a competing claim. The guard exists because
		// two quests holding one checkout make a fresh session resolve to
		// an arbitrary one, and a sealed quest cannot magnetize a session:
		// the cwd resolver prefers a live quest over a sealed one wherever
		// both match. Counting a finished quest's claim strands the
		// checkout instead, because the only quest that could release it
		// is the one that is over.
		if (isSealedStatus(fm.status)) continue;
		// Another machine's tree that reads as this path is no claim on
		// the checkout here.
		for (const tree of treesHere(fm.trees ?? [])) {
			if (canonicalPath(tree.path) === target) return fm.id;
		}
	}
	return undefined;
}

/**
 * The provider that releases `tree`: the one its record names, so a
 * release reaches the provider that cut it whatever the registry's
 * order has become since, and otherwise the one that applies to its
 * repository.
 */
export function releaserOf(tree: QuestTree): TreeProvider | undefined {
	return (
		(tree.providerId ? getTreeProvider(tree.providerId) : undefined) ??
		resolveTreeProvider(tree.repoRoot ?? tree.path)
	);
}

/**
 * A provider's line as the record keeps it: text, on one line, its
 * closing full stops gone, and cut at a bound with a mark that it
 * was, so a path cut short doesn't read as a whole one; or nothing
 * where it is no text or says nothing. A provider is untyped at run
 * time, and its line may carry a name a repository chose.
 */
function kept(line: unknown): string | undefined {
	if (typeof line !== "string") return;
	// Bounded before it is read through, then cut by character, so no
	// half of a pair is left at the cut.
	const flat = [...oneLine(line.slice(0, 8 * LINE_MOST)).replace(/\.+$/, "")];
	if (flat.length === 0) return;
	return flat.length > LINE_MOST
		? `${flat.slice(0, LINE_MOST).join("")}... (cut)`
		: flat.join("");
}

/** What a provider said of a tree, as a sentence naming the tree. */
function pruneSaid({ path, line }: PruneSaid): string {
	return `Pruning the tree at ${path}: ${line}.`;
}

/** Everything providers said, as sentences, or nothing where none said anything. */
export function prunesSaid(said: readonly PruneSaid[]): string | undefined {
	return said.length > 0 ? said.map(pruneSaid).join(" ") : undefined;
}

/**
 * What a release of `tree` by `provider` is told beside its path:
 * that its work has ended, with a way to say a line, where the header
 * above holds, and nothing otherwise. `within` is who stands within
 * the tree, as `sessionsWithin` read it.
 *
 * Each line is kept in `said` and written to the Journey of the quest
 * loaded as this is asked, the moment it is said, so it stands
 * whatever the release or the session then does. Where the Journey
 * can't take it, `say` throws, the line still in `said` for the
 * answer: the provider has then told nobody for good, and a line said
 * again is written again. A ninth line of one tree's release throws
 * too, as does one that is no text or says nothing, since what it
 * says would be lost. A line the Journey already
 * took of this release, and one said once the release has settled,
 * are not heard: `settled` closes it.
 */
export function atItsEnd(
	state: QuestState,
	tree: QuestTree,
	provider: TreeProvider,
	within: Within,
	said: PruneSaid[],
): {
	told: Pick<ReleaseTreeInput, "ended" | "say">;
	settled: () => void;
} {
	const questDir = state.questDir;
	if (
		!questDir ||
		tree.origin !== "scaffolded" ||
		tree.providerId !== provider.id ||
		!within.whole ||
		within.attached.length > 0 ||
		heldByAnotherQuest(state, tree.path) !== undefined
	) {
		return { told: {}, settled: () => undefined };
	}
	let open = true;
	const lines: string[] = [];
	return {
		told: {
			ended: true,
			say: (line) => {
				if (!open) return;
				const one = kept(line);
				if (one === undefined) {
					throw new Error(
						`What was said of the tree at ${tree.path} is no text, or says nothing, so nothing of it is kept.`,
					);
				}
				if (lines.includes(one)) return;
				if (lines.length >= LINES_MOST) {
					throw new Error(
						`Only ${LINES_MOST} lines are kept of one tree's release, so what more was said of the tree at ${tree.path} is kept nowhere.`,
					);
				}
				const heard = { path: tree.path, line: one };
				// In the answer whether or not the Journey takes it, and once.
				if (!said.some((had) => had.path === heard.path && had.line === one)) {
					said.push(heard);
				}
				if (!appendJourneyByPath(questDir, pruneSaid(heard))) {
					throw new Error(
						`The Journey of the quest at ${questDir} didn't take what was said of the tree at ${tree.path}.`,
					);
				}
				lines.push(one);
			},
		},
		settled: () => {
			open = false;
		},
	};
}
