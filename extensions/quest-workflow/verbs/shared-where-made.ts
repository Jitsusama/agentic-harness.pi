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
import {
	EXIT_ABORTED,
	EXIT_TIMED_OUT,
	spawnExec,
} from "../../../lib/core/exec/index.ts";
import { isId, prefixOf } from "../../../lib/internal/quest/creation/id.ts";
import { discoverQuests } from "../../../lib/internal/quest/discovery/discovery.ts";
import { shownLines } from "../../../lib/mesh/shown-line.ts";
import { workerSocket } from "../../../lib/mesh/worker-socket.ts";
import type { QuestResult } from "./shared.ts";

/** How long one ask of the node has. */
const ASK_MS = 10_000;

/**
 * How long the asks of one create have between them: a node that
 * answers each just inside its own bound is not asked for every quest
 * above at that pace.
 */
const ALL_MS = 20_000;

/** How much of what the command said one answer quotes. */
const MOST_SAID = 300;

/** The variable whose `off` has no create ask a node anything. */
const SWITCH = "PI_QUEST_SHARE";

/**
 * What a room says whose mycelium is from before a session could ask,
 * read wherever it stands in the answer: a node's own sentence, and
 * what an older command says, which looks for the quest in the
 * account's own store, where a room doesn't keep it.
 */
const BEFORE_THE_ASK = [
	"was started before it took a seat's share of a quest",
	"isn't on this machine:",
];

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

/** What one ask of the node came to. */
type Asked =
	| { readonly kind: "shared"; readonly said: string }
	| { readonly kind: "unread" }
	| { readonly kind: "not-yet" }
	| { readonly kind: "silent" }
	| { readonly kind: "stopped" }
	| { readonly kind: "refused"; readonly why: string };

/**
 * Words the command said, as they would show and in marks, so where
 * they end is plain: they may be a node's or another machine's.
 */
function quoted(words: string): string {
	return `"${shownLines(words, MOST_SAID).replaceAll('"', "'")}"`;
}

/** The node's sentence in the line a share prints, or none that reads. */
function sentence(stdout: string): string | undefined {
	for (const line of stdout.split("\n")) {
		try {
			const said: unknown = JSON.parse(line);
			if (typeof said !== "object" || said === null || !("Ok" in said))
				continue;
			const ok: unknown = said.Ok;
			if (typeof ok !== "object" || ok === null || !("Shared" in ok)) continue;
			const shared: unknown = ok.Shared;
			if (typeof shared !== "object" || shared === null) continue;
			if ("said" in shared && typeof shared.said === "string")
				return shared.said;
		} catch {
			// A line that isn't JSON says nothing of the share.
		}
	}
	return undefined;
}

async function ask(asking: Exec, quest: string): Promise<Asked> {
	let code: number;
	let stdout: string;
	let stderr: string;
	try {
		({ code, stdout, stderr } = await asking("mycelium", ["share", quest]));
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		return { kind: "refused", why };
	}
	if (code === 0) {
		const said = sentence(stdout);
		return said === undefined ? { kind: "unread" } : { kind: "shared", said };
	}
	const words = `${stderr}\n${stdout}`;
	if (BEFORE_THE_ASK.some((said) => words.includes(said)))
		return { kind: "not-yet" };
	if (code === EXIT_TIMED_OUT) return { kind: "silent" };
	if (code === EXIT_ABORTED) return { kind: "stopped" };
	const why =
		shownLines(stderr, MOST_SAID) !== ""
			? stderr
			: shownLines(stdout, MOST_SAID) !== ""
				? stdout
				: `mycelium share exited ${code} and said nothing that shows`;
	return { kind: "refused", why };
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
	if (!asks(how.env ?? process.env)) return { said: "", details: {} };
	const now = how.now ?? Date.now;
	const asking =
		how.asking ??
		spawnExec({
			timeoutMs: ASK_MS,
			...(how.signal ? { signal: how.signal } : {}),
		});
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
		const asked = await ask(asking, each);
		if (asked.kind === "not-yet") {
			return ended(
				"not-yet",
				`Not shared from this room yet: its mycelium is from before a session could ask its node to share a quest, so this quest's files open only here. Asking again changes nothing until the room runs a newer one; then ${left}.`,
			);
		}
		if (asked.kind === "silent") {
			return ended(
				"unanswered",
				`Not known to be shared from this room: its node gave no answer within ${ASK_MS / 1000} seconds when asked to share ${each}, and may have taken the ask all the same; ${left}, and changes nothing where it is shared.`,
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
				missed += ` ${each}${ABOVE_MISSED} what came back: ${quoted(asked.why)}`;
			continue;
		}
		if (asked.kind === "refused") {
			return ended(
				"refused",
				`Not shared from this room; ${left}. What came back: ${quoted(asked.why)}`,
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
			`Shared from this room as it was made, as its node says: ${quoted(asked.said)}`,
		);
	}
	return { said: "", details: {} };
}

/** Whether a create here asks a node anything: on a room, the switch not off. */
function asks(env: NodeJS.ProcessEnv): boolean {
	return workerSocket(env) !== undefined && env[SWITCH] !== "off";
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
	if (!asks(how.env ?? process.env)) return { said: "", details: {} };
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
