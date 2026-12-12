/**
 * What a quest tells a tree's provider once the tree's work has
 * ended: that it has, and a way to say what the release did beyond
 * removing the tree, kept in the quest's Journey as it is said.
 *
 * A provider that hears `ended` may move a tree's uncommitted work to
 * files of its own and remove the tree, where it would otherwise
 * refuse. So the word is said only where all of this holds: the quest
 * scaffolded the tree, the provider asked is the one the tree's record
 * names, the quest's sessions were read whole, and none of them is
 * attached within the tree. Anything short of that is a release as it
 * always was, which a provider refuses where the tree holds work.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	getTreeProvider,
	type ReleaseTreeInput,
	resolveTreeProvider,
	type TreeProvider,
} from "../../../lib/core/tree/index.ts";
import { oneLine } from "../../../lib/core/work/stranded.ts";
import { parseQuestFrontMatter } from "../../../lib/internal/quest/documents/frontmatter.ts";
import {
	readSeatSessions,
	seatKeepsSessions,
	withSeatSessions,
} from "../../../lib/internal/quest/sessions/seat-sessions.ts";
import { isWithin } from "../../../lib/internal/quest/workspace/git-signals.ts";
import type { QuestSession, QuestTree } from "../../../lib/quest/index.ts";
import { appendJourneyEntry } from "../lifecycle.ts";
import type { QuestState } from "../state.ts";

/** The most of a provider's line the record keeps. */
const LINE_MOST = 400;

/** What a provider said it did with one tree, beyond removing it. */
export interface PruneSaid {
	/** The tree it was said of. */
	path: string;
	/** What was said, as one bounded line with no closing full stop. */
	line: string;
}

/**
 * The loaded quest's sessions, read whole, or nothing where its
 * README, its front matter or, on a room, what this machine keeps
 * beside it can't be read: a read that failed names nobody, which is
 * not the same as nobody being there.
 */
function sessionsReadWhole(state: QuestState): QuestSession[] | undefined {
	if (!state.questDir) return;
	try {
		const text = readFileSync(join(state.questDir, "README.md"), "utf8");
		const parsed = parseQuestFrontMatter(text);
		if (!parsed) return;
		const readme = parsed.frontMatter.sessions;
		if (!seatKeepsSessions()) return [...readme];
		return withSeatSessions(readme, readSeatSessions(state.questDir));
	} catch {
		// Unread, so nothing is known of who is attached.
		return undefined;
	}
}

/**
 * The sessions attached within the tree at `path`: those whose folder
 * is the tree or under it and whose record isn't detached. A detached
 * record keeps its folder, so counting it kept every tree a session
 * ever worked in from being pruned, at a sealing and at a release
 * alike, and `session-detach`, the road the refusal named, changed
 * nothing. Detached is a word a record carries and no proof its
 * process is gone: a session detached by hand that still sits in the
 * tree loses its folder.
 */
function attachedWithin(
	sessions: readonly QuestSession[],
	path: string,
): QuestSession[] {
	return sessions.filter(
		(session) =>
			session.status !== "detached" &&
			session.cwd !== undefined &&
			session.cwd !== "" &&
			isWithin(session.cwd, path),
	);
}

/** Who is attached within a tree, and whether that was read whole. */
export interface Within {
	/** The sessions attached within it, as far as could be read. */
	attached: QuestSession[];
	/** Whether the quest's sessions were read whole, so nobody else is. */
	whole: boolean;
}

/**
 * Who of the loaded quest is attached within the tree at `path`, read
 * now. Where its sessions can't be read whole, those `otherwise` gives
 * still count, so a tree is kept by what a failed read shows, and the
 * answer says it was not whole, so nothing is concluded from who it
 * doesn't show.
 */
export function sessionsWithin(
	state: QuestState,
	path: string,
	otherwise: () => readonly QuestSession[],
): Within {
	const whole = sessionsReadWhole(state);
	return {
		attached: attachedWithin(whole ?? otherwise(), path),
		whole: whole !== undefined,
	};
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
 * A provider's line as the record keeps it: text, on one line, cut at
 * a bound, its closing full stops gone; or nothing where it is no
 * text or says nothing. A provider is untyped at run time, and its
 * line may carry a name a repository chose.
 */
function kept(line: unknown): string | undefined {
	if (typeof line !== "string") return;
	const flat = oneLine(line).slice(0, LINE_MOST).replace(/\.+$/, "");
	return flat === "" ? undefined : flat;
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
 * above holds, and nothing otherwise. `within` is who is attached
 * within the tree, as `sessionsWithin` read it.
 *
 * Each line is kept in `said` and written to the quest's Journey the
 * moment it is said, so it stands whatever the release or the quest
 * then does. A line said once the release has settled is not heard:
 * `settled` closes it.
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
	if (
		tree.origin !== "scaffolded" ||
		tree.providerId !== provider.id ||
		!within.whole ||
		within.attached.length > 0
	) {
		return { told: {}, settled: () => undefined };
	}
	let open = true;
	return {
		told: {
			ended: true,
			say: (line) => {
				const one = kept(line);
				if (!open || one === undefined) return;
				const heard = { path: tree.path, line: one };
				said.push(heard);
				appendJourneyEntry(state, pruneSaid(heard));
			},
		},
		settled: () => {
			open = false;
		},
	};
}
