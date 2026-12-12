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
 * read whole, no session of it stands within the tree, and the machine
 * says nothing else does either: no process and no live session,
 * whoever's quest it is. Anything short of that is a release as it
 * always was, which a provider refuses where the tree holds work.
 *
 * Known wrong, each a read that fails toward the word: an entry of the
 * quest's sessions that won't parse is left out of a read that still
 * counts as whole; and at a sealing of several trees, which quests
 * track a tree is asked of a listing as old as the releases before
 * it took.
 */

import { lstatSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
	getTreeProvider,
	type ReleaseTreeInput,
	resolveTreeProvider,
	type TreeProvider,
} from "../../../lib/core/tree/index.ts";
import { busyAmong } from "../../../lib/core/work/busy-among.ts";
import { resolvedPath } from "../../../lib/core/work/in-use.ts";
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
	localProcessDeps,
	probeProcess,
} from "../../../lib/internal/quest/sessions/process-liveness.ts";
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

/**
 * Why a session that left the quest still counts as standing in a
 * tree, or nothing where no pi on this machine runs it or will.
 */
export type StillRuns = (session: QuestSession) => string | undefined;

/**
 * Asks the machine two ways, and a session stands by either.
 *
 * By the process the quest's record of it names: a pi swapped to
 * another session runs on under that process, and one that prints or
 * serves RPC keeps no other record.
 *
 * By the session's id, as an arrival does before it renames a
 * session's logs (carry/log-in-use.ts): every realm's record of it,
 * read by the process each names, which is believed gone only from
 * the pid namespace it was counted in. So a session started again
 * since it left the quest is found by the record it reopened, and one
 * a fence or a room's seat runs in a namespace of its own is not read
 * as gone from another. One held parked or kept on a host's roster
 * stands too, since its holder starts it again in the tree; so does
 * one of which nothing can be told.
 *
 * Known wrong: what can't be told may stay so, as of a record under a
 * name the machine no longer has, and then keeps its tree until the
 * release is forced, which keeps none of its work; the why is said so
 * a person can mend it. A pi that keeps no record of its own and was
 * started again since it left the quest is seen by neither way.
 */
function runsHere(): StillRuns {
	const registries = everyRealmsDir("state", "quest-workflow").map((of) =>
		join(of, "sessions"),
	);
	const unlisted = whyRealmsUnlisted("state");
	const deps = localProcessDeps();
	return (session) => {
		if (
			session.process !== undefined &&
			probeProcess(session.process, deps) === "matching"
		) {
			return "the process its record names still runs on this machine";
		}
		// It is joined into each registry's path, and a record can come
		// from another machine or a hand.
		if (basename(session.id) !== session.id) {
			return "its id names no record this machine could ask after";
		}
		const held = logInUseAmong(session.id, registries, unlisted);
		// What it holds of the session, without what that means for a log.
		return held?.why.split(", so ")[0];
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
 * whose session still `runs`, with why each of the second kind does.
 * A detached record keeps its folder, so counting every one kept each
 * tree a session ever worked in from being pruned, at a sealing and
 * at a release alike. But a record is detached with its session still
 * standing there whenever that session loads another quest, is
 * swapped for another or parks, so one a pi here still runs, or may,
 * still counts.
 *
 * Only the quest's own records are asked after here, so a session
 * of another quest, or of none, that stands in the tree keeps no
 * prune from being asked. The machine is asked of those before the
 * tree's provider is told its work has ended (`standsHere`), so such
 * a tree goes only as it always did, where it holds no work.
 */
function standingWithin(
	sessions: readonly QuestSession[],
	path: string,
	runs: StillRuns,
): Pick<Within, "attached" | "why"> {
	const why = new Map<string, string>();
	const attached = sessions.filter((session) => {
		if (!session.cwd || !isWithin(session.cwd, path)) return false;
		if (session.status !== "detached") return true;
		const stands = runs(session);
		if (stands === undefined) return false;
		why.set(session.id, stands);
		return true;
	});
	return { attached, why };
}

/** Who stands within a tree, and what else one read of the quest's record said. */
export interface Within {
	/** The sessions standing within it, as far as could be read. */
	attached: QuestSession[];
	/** Why each of them that left the quest still stands, by its id. */
	why: ReadonlyMap<string, string>;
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
		...standingWithin(read?.sessions ?? otherwise(), path, runs),
		whole: read !== undefined,
		sealed: read?.sealed === true,
	};
}

/**
 * Why the tree stands, said of the sessions standing `within` it, each
 * by its name and id, with the road that takes it: nothing takes a
 * folder from under a session, the one asking included, so each must
 * end first. An attached record whose session is already gone is taken
 * off by hand; one that left the quest has no record to take off, so
 * why it still counts is said beside it, and it frees the tree once
 * that no longer holds.
 */
export function whyItStands({
	attached: within,
	why,
}: Pick<Within, "attached" | "why">): string {
	const called = (session: QuestSession) =>
		session.name ? `${session.name} (${session.id})` : session.id;
	const reasoned = (session: QuestSession) => {
		const stands = why.get(session.id);
		return stands ? `${called(session)}, since ${stands}` : called(session);
	};
	const attached = within.filter((session) => session.status !== "detached");
	const left = within.filter((session) => session.status === "detached");
	const kept = [
		...(attached.length > 0
			? [
					`${noun(attached.length, "session")} attached within it: ${attached.map(called).join(", ")}`,
				]
			: []),
		...(left.length > 0
			? [
					`${noun(left.length, "session")} that left the quest and may still run within it: ${left.map(reasoned).join("; ")}`,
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
 * Whether anything on this machine stands within the tree at `path`,
 * whoever's quest it is: a process that works in it, runs from it or
 * holds a file of it open, or a live session whose folder lies in it,
 * as the sweep asks before it takes a tree (`busyAmong`). Nothing
 * where the machine can't say, as in a pid namespace of its own, on
 * a room or in a fence, or where the asking fails. Asked by the
 * tree's real path, which is what the kernel names a folder by.
 */
export async function standsHere(
	path: string,
	among: typeof busyAmong = busyAmong,
): Promise<boolean | undefined> {
	const real = resolvedPath(path);
	try {
		return (await among([real]))?.has(real);
	} catch {
		// A reading that failed names nobody, which is not nobody there.
		return undefined;
	}
}

/**
 * Why a tree no session of the quest stands within still isn't said
 * to have ended, by what `stands` says of it, or nothing where nothing
 * else on the machine stands there. A cell sprouted into a tree its
 * orchestrator's quest cut is a session of a quest of its own, which
 * tracks nothing: told the tree's work had ended, a provider would
 * put that cell's work aside and take its folder from under it.
 */
async function whyStoodIn(
	path: string,
	stands: NonNullable<QuestState["standsWithin"]>,
): Promise<string | undefined> {
	const stood = await stands(path);
	if (stood === undefined) {
		return "this machine couldn't say whether a process or a live session stands within it";
	}
	return stood
		? "a process or a live session on this machine stands within it, whoever's quest it is"
		: undefined;
}

/**
 * Why a release of `tree` by `provider` isn't told its work has ended
 * by what the quest's own record says, or nothing where that part of
 * the header above holds.
 */
function whyWithheld(
	state: QuestState,
	tree: QuestTree,
	provider: TreeProvider,
	within: Within,
): string | undefined {
	if (tree.origin !== "scaffolded") return "the quest didn't cut the tree";
	if (tree.providerId !== provider.id) {
		return `the tree's record doesn't name the provider asked, ${provider.id}`;
	}
	if (!within.whole) return "the quest's sessions couldn't be read whole";
	if (within.attached.length > 0) return "a session stands within it";
	const other = heldByAnotherQuest(state, tree.path);
	return other === undefined
		? undefined
		: `another live quest, ${other}, tracks the tree`;
}

/**
 * How a failed release says that its provider wasn't told the tree's
 * work had ended, so a person can mend that rather than force it.
 */
export function unsaidEnded(withheld: string | undefined): string {
	return withheld === undefined
		? ""
		: ` Its provider wasn't told that the tree's work has ended, so it kept nothing of it aside: ${withheld}.`;
}

/**
 * What a release of `tree` by `provider` is told beside its path:
 * that its work has ended, with a way to say a line, where the header
 * above holds, and nothing otherwise. `within` is who stands within
 * the tree, as `sessionsWithin` read it; the machine is asked who else
 * does only where nothing in the quest's own record withholds the
 * word, and last, so nothing but the release follows its answer.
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
export async function atItsEnd(
	state: QuestState,
	tree: QuestTree,
	provider: TreeProvider,
	within: Within,
	said: PruneSaid[],
): Promise<{
	told: Pick<ReleaseTreeInput, "ended" | "say">;
	settled: () => void;
	/** Why the provider is not told the tree's work has ended, where it isn't. */
	withheld?: string;
}> {
	const questDir = state.questDir;
	const withheld = questDir
		? (whyWithheld(state, tree, provider, within) ??
			(await whyStoodIn(tree.path, state.standsWithin ?? standsHere)))
		: "no quest is loaded";
	if (!questDir || withheld !== undefined) {
		return { told: {}, settled: () => undefined, withheld };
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
