/**
 * Asking a room's node to share a quest with the machine that made
 * the room.
 *
 * A room's quests live in its node's store, and the machine that made
 * the room takes one up only once the room's node shares it. A session
 * asks by `mycelium share` with the quest's id and nothing else, which
 * on a room asks its own node through the worker socket. Asking again
 * changes nothing, so a quest shared already costs one answer.
 *
 * Two things ask: a create, of the quest it made (the quest tool), and
 * the laying of a look at a file, of the quest whose record holds the
 * file, since a quest made before its room could ask, or made
 * elsewhere, stood unshared and the person's row could not open the
 * file where they sat (12 December 2026). Off a room nothing is asked,
 * and `PI_QUEST_SHARE=off` asks nothing anywhere, which is how the
 * tests keep a made-up quest from a developer's own node.
 */

import type { Exec } from "../../core/exec/index.ts";
import {
	EXIT_ABORTED,
	EXIT_TIMED_OUT,
	spawnExec,
} from "../../core/exec/index.ts";
import { shownLines } from "../../mesh/shown-line.ts";
import { workerSocket } from "../../mesh/worker-socket.ts";

/** How long one ask of the node has. */
export const SHARE_ASK_MS = 10_000;

/** How much of what the command said one answer quotes. */
const MOST_SAID = 300;

/** The variable whose `off` has nothing ask a node to share. */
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

/** What one ask of the node came to. */
export type ShareAsked =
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
export function quotedShare(words: string): string {
	return `"${shownLines(words, MOST_SAID).replaceAll('"', "'")}"`;
}

/** Whether anything here asks a node to share: on a room, the switch not off. */
export function sharesFromHere(env: NodeJS.ProcessEnv = process.env): boolean {
	return workerSocket(env) !== undefined && env[SWITCH] !== "off";
}

/**
 * Whether `said`, a node's sentence of a share, says the machine that
 * made its room takes the quest up. Only a room's node says a quest
 * "is shared here"; a program from before a room could ask shares
 * within the worker's own account and says so in other words, with no
 * machine at the far end.
 */
export function takenHome(said: string): boolean {
	return said.includes(" is shared here");
}

/** The command that asks, bounded, stopped with `signal` where one is given. */
export function shareAsker(signal?: AbortSignal): Exec {
	return spawnExec({
		timeoutMs: SHARE_ASK_MS,
		...(signal ? { signal } : {}),
	});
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

/**
 * Ask this machine's node, through `asking`, to share `quest`, and
 * answer what came of it. Never throws. The caller holds `quest` to a
 * quest's id, since it goes to the command as an argument.
 */
export async function askShare(
	asking: Exec,
	quest: string,
): Promise<ShareAsked> {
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
