/**
 * A quest made on a cloud room is shared from it as it is made.
 *
 * A room's quests live in its node's store, and the machine that made
 * the room takes one up only once the room's node shares it. Until this
 * a quest made on a room stayed there: a file its session pointed the
 * person at could not open where they sat, and somebody copied it over
 * by hand. Joel, 11 December 2026: "we really need to make the look
 * list work cleanly across any node that triggers them".
 *
 * So the session asks, the moment the quest exists: `mycelium share`
 * with the quest's id and nothing else, which on a room asks its own
 * node through the worker socket. The quests above it are asked first,
 * the top one first, since a quest shared after one below it stays
 * shared by its README alone. Asking again changes nothing, so a quest
 * shared already costs one answer.
 *
 * Nothing here stops a quest being made. A node from before a session
 * could ask says so, which is said once as "not yet" and ends the
 * asking; a node that gives no answer in time ends it too; any other
 * refusal is quoted beside the command that asks again. Off a room
 * nothing is asked and nothing is said.
 */

import type { Exec } from "../../../lib/core/exec/index.ts";
import { EXIT_TIMED_OUT, spawnExec } from "../../../lib/core/exec/index.ts";
import { shownLines } from "../../../lib/mesh/shown-line.ts";
import { workerSocket } from "../../../lib/mesh/worker-socket.ts";

/** How long one ask of the node has. */
const ASK_MS = 10_000;

/** How much of the node's own words one answer quotes. */
const MOST_SAID = 300;

/**
 * What a node says that was started before a session could ask it to
 * share: the node's own words, read wherever they stand in its answer.
 */
const BEFORE_THE_ASK = "was started before it took a seat's share of a quest";

/** What asks the node: `mycelium`, with no prompt and a bound. */
const askByMycelium: Exec = spawnExec({ timeoutMs: ASK_MS });

/** What sharing a new quest from where it was made came to. */
export interface SharedWhereMade {
	/** What the create's answer says of it, opening ". ", or nothing. */
	readonly clause: string;
	/** How it went, for the create's details; empty off a room. */
	readonly details: { readonly shared?: "shared" | "not-yet" | "refused" };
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
	| { readonly kind: "not-yet" }
	| { readonly kind: "silent" }
	| { readonly kind: "refused"; readonly why: string };

/** The node's sentence in the line a share prints, or none that reads. */
function sentence(stdout: string): string {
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
				return unstopped(shownLines(shared.said, MOST_SAID));
		} catch {
			// A line that isn't JSON says nothing of the share.
		}
	}
	return "";
}

/** `words` without the full stop they end on, since a clause adds its own. */
function unstopped(words: string): string {
	return words.replace(/[.\s]+$/u, "");
}

async function ask(asking: Exec, quest: string): Promise<Asked> {
	let code: number;
	let stdout: string;
	let stderr: string;
	try {
		({ code, stdout, stderr } = await asking("mycelium", ["share", quest]));
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		return { kind: "refused", why: unstopped(shownLines(why, MOST_SAID)) };
	}
	if (code === 0) return { kind: "shared", said: sentence(stdout) };
	if (`${stderr}\n${stdout}`.includes(BEFORE_THE_ASK))
		return { kind: "not-yet" };
	if (code === EXIT_TIMED_OUT) return { kind: "silent" };
	const why =
		shownLines(stderr, MOST_SAID) ||
		shownLines(stdout, MOST_SAID) ||
		`mycelium share exited ${code} and said nothing that shows`;
	return { kind: "refused", why: unstopped(why) };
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
 * as a clause of the create's answer. Never throws and never fails the
 * create; off a cloud room it asks nothing and says nothing. `asking`
 * runs the command: mycelium itself, unless a test stands in.
 */
export async function shareWhereMade(
	quest: string,
	above: readonly string[],
	asking: Exec = askByMycelium,
	env: NodeJS.ProcessEnv = process.env,
): Promise<SharedWhereMade> {
	if (workerSocket(env) === undefined) return { clause: "", details: {} };
	const order = [...above, quest];
	const missed: string[] = [];
	for (const [at, each] of order.entries()) {
		const asked = await ask(asking, each);
		if (asked.kind === "not-yet") {
			return {
				details: { shared: "not-yet" },
				clause: `. Not shared from this room yet: its node was started before a session could ask it to share a quest, so until the room runs a newer one this quest's files open only here; ${again(order.slice(at))}, and changes nothing once it is shared`,
			};
		}
		if (asked.kind === "silent") {
			return {
				details: { shared: "refused" },
				clause: `. Not shared from this room: its node gave no answer within ${ASK_MS / 1000} seconds when asked to share ${each}; ${again(order.slice(at))}`,
			};
		}
		if (each !== quest) {
			if (asked.kind === "refused")
				missed.push(
					`. ${each}, above it, was not shared whole, as its node said: ${asked.why}; ${again([each])}`,
				);
			continue;
		}
		if (asked.kind === "refused") {
			return {
				details: { shared: "refused" },
				clause: `. Not shared from this room, as its node said: ${asked.why}; ${again([quest])}${missed.join("")}`,
			};
		}
		const said = asked.said === "" ? "" : `: ${asked.said}`;
		return {
			details: { shared: "shared" },
			clause: `. Shared from this room as it was made${said}${missed.join("")}`,
		};
	}
	return { clause: "", details: {} };
}
