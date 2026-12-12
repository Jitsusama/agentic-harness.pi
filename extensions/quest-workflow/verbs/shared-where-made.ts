/**
 * A quest made on a cloud room is shared from it as it is made.
 *
 * A room's quests live in its node's store, and the machine that made
 * the room takes one up only once the room's node shares it. Until this
 * a quest made on a room stayed there, and a file its session pointed
 * the person at could not open where they sat. Joel, 11 December 2026:
 * "we really need to make the look list work cleanly across any node
 * that triggers them".
 *
 * So the quest tool asks once a create has made the quest: `mycelium
 * share` with the quest's id and nothing else, which on a room asks its
 * own node through the worker socket. The quests above it are asked
 * first, the top one first, since a quest shared after one below it
 * stays shared by its README alone. Asking again changes nothing, so a
 * quest shared already costs one answer.
 *
 * It asks after the create's turn has ended, so a slow node holds no
 * other conversation's quest calls, and nothing here stops a quest
 * being made. A room whose mycelium is from before a session could ask
 * says so, which is said once as "not yet" and ends the asking; so does
 * a node that gives no answer in time, a call that is stopped, and asks
 * that together pass their bound. Any other refusal is quoted, in
 * marks and last, since the words may be another machine's. Off a room
 * nothing is asked and nothing is said, and `PI_QUEST_SHARE=off` asks
 * nothing anywhere, which is how the tests keep a made-up quest from a
 * developer's own node.
 */

import type { Exec } from "../../../lib/core/exec/index.ts";
import { isId, prefixOf } from "../../../lib/internal/quest/creation/id.ts";
import { discoverQuests } from "../../../lib/internal/quest/discovery/discovery.ts";
import {
	askShare,
	quotedShare,
	SHARE_ASK_MS,
	shareAsker,
	sharesFromHere,
} from "../../../lib/internal/quest/share-asked.ts";
import type { QuestResult } from "./shared.ts";

/**
 * How long the asks of one create have between them: a node that
 * answers each just inside its own bound is not asked for every quest
 * above at that pace.
 */
const ALL_MS = 20_000;

/** How a share's asking is done, each left out for the real thing. */
export interface ShareAsking {
	/** Runs the command: mycelium, bounded, unless a test stands in. */
	readonly asking?: Exec;
	/** The session's environment, which names a room's worker socket. */
	readonly env?: NodeJS.ProcessEnv;
	/** Reads the clock, in milliseconds. */
	readonly now?: () => number;
	/** The call's signal: a call stopped stops the asking. */
	readonly signal?: AbortSignal;
}

/**
 * What is said after a quest above that was refused, while the asking
 * went on: a quest heard shared with this beside it is not shared
 * whole.
 */
export const ABOVE_MISSED = ", above it, was not shared;";

/** How sharing a new quest went, as the create's details say it. */
type Shared = "shared" | "not-yet" | "unanswered" | "refused";

/** What sharing a new quest from where it was made came to. */
export interface SharedWhereMade {
	/**
	 * What the create's answer says of it: whole sentences, the last
	 * ending on its own stop or on a quote's closing mark; nothing where
	 * nothing was asked.
	 */
	readonly said: string;
	/** How it went, for the create's details; empty where nothing was asked. */
	readonly details: { readonly shared?: Shared };
}

/**
 * The quests above a new one whose parent is `parent`, the top one
 * first: the order a room's node is asked in. `known` answers a quest
 * this machine holds; the walk ends at one it doesn't, and at one met
 * twice.
 */
export function aboveTopFirst(
	parent: string | null,
	known: (quest: string) => { parent?: string | null } | undefined,
): string[] {
	const chain: string[] = [];
	let at = parent;
	while (at && !chain.includes(at)) {
		const held = known(at);
		if (held === undefined) break;
		chain.push(at);
		at = held.parent ?? null;
	}
	return chain.reverse();
}

/** The commands that ask again for `quests`, in the order to run them. */
function again(quests: readonly string[]): string {
	const commands = quests.map((quest) => `\`mycelium share ${quest}\``);
	return commands.length === 1
		? `${commands[0]} asks again`
		: `${commands.join(", then ")} ask again, in that order`;
}

/**
 * Asks this machine's node to share `quest`, just made, after each of
 * the quests `above` it, the top one first, and says what came of it
 * in sentences for the create's answer. Never throws; off a cloud room,
 * and where the switch is off, it asks nothing and says nothing. Only
 * an id of a quest's shape is asked for, since it goes to the command
 * as an argument.
 */
export async function shareWhereMade(
	quest: string,
	above: readonly string[],
	how: ShareAsking = {},
): Promise<SharedWhereMade> {
	if (!sharesFromHere(how.env ?? process.env)) return { said: "", details: {} };
	const now = how.now ?? Date.now;
	const asking = how.asking ?? shareAsker(how.signal);
	const order = [...above, quest].filter(
		(each) => isId(each) && prefixOf(each) === "QEST",
	);
	// What was refused of a quest above, said after whatever ends the asking.
	let missed = "";
	const ended = (shared: Shared, said: string): SharedWhereMade => ({
		details: { shared },
		said: `${said}${missed}`,
	});
	const began = now();
	for (const [at, each] of order.entries()) {
		const left = again(order.slice(at));
		if (now() - began >= ALL_MS) {
			return ended(
				"unanswered",
				`Not shared from this room: its node took more than ${ALL_MS / 1000} seconds over the quests asked before ${each}; ${left}.`,
			);
		}
		const asked = await askShare(asking, each);
		if (asked.kind === "not-yet") {
			return ended(
				"not-yet",
				`Not shared from this room yet: its mycelium is from before a session could ask its node to share a quest, so this quest's files open only here. Asking again changes nothing until the room runs a newer one; then ${left}.`,
			);
		}
		if (asked.kind === "silent") {
			return ended(
				"unanswered",
				`Not known to be shared from this room: its node gave no answer within ${SHARE_ASK_MS / 1000} seconds when asked to share ${each}, and may have taken the ask all the same; ${left}, and changes nothing where it is shared.`,
			);
		}
		if (asked.kind === "stopped") {
			return ended(
				"unanswered",
				`Not shared from this room: the call was stopped while it asked to share ${each}; ${left}.`,
			);
		}
		if (each !== quest) {
			if (asked.kind === "refused")
				missed += ` ${each}${ABOVE_MISSED} what came back: ${quotedShare(asked.why)}`;
			continue;
		}
		if (asked.kind === "refused") {
			return ended(
				"refused",
				`Not shared from this room; ${left}. What came back: ${quotedShare(asked.why)}`,
			);
		}
		if (asked.kind === "unread") {
			return ended(
				"unanswered",
				`Asked of this room's node to share, and the command ended well with an answer that did not read, so whether it is shared is not known; ${left}, and changes nothing where it is.`,
			);
		}
		return ended(
			"shared",
			`Shared from this room as it was made, as its node says: ${quotedShare(asked.said)}`,
		);
	}
	return { said: "", details: {} };
}

/**
 * What sharing `quest`, made a moment ago in the store at `questsRoot`,
 * came to: the quests that store holds above it are asked for first.
 * Nothing is read or asked off a room. A create through the tool asks
 * by it, and so does a road that makes a quest round the tool, as a
 * sprout's start does.
 */
export async function shareMade(
	questsRoot: string,
	quest: string,
	how: ShareAsking = {},
): Promise<SharedWhereMade> {
	if (!sharesFromHere(how.env ?? process.env)) return { said: "", details: {} };
	// The walk collects what it can't read rather than throwing, so a
	// store gone unreadable since the make reads as holding nothing above
	// and the quest, made by then, is still asked for and answered.
	const { index } = discoverQuests(questsRoot);
	const held = (one: string) => index.quests.get(one)?.doc.frontMatter;
	return shareWhereMade(
		quest,
		aboveTopFirst(held(quest)?.parent ?? null, held),
		how,
	);
}

/**
 * What a call of the quest tool came to, with what sharing its new
 * quest came to said after it: for a `create` that made one, on a
 * room, and for nothing else. Called once the call's turn has ended.
 */
export async function sharedOnceMade(
	questsRoot: string,
	action: string,
	made: QuestResult,
	how: ShareAsking = {},
): Promise<QuestResult> {
	if (action !== "create" || !made.ok) return made;
	const id = made.details?.id;
	if (typeof id !== "string") return made;
	const shared = await shareMade(questsRoot, id, how);
	if (shared.said === "") return made;
	const stop = made.message.endsWith(".") ? "" : ".";
	return {
		ok: true,
		message: `${made.message}${stop} ${shared.said}`,
		details: { ...made.details, ...shared.details },
	};
}
