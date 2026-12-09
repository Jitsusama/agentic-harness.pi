/**
 * The machine's mycelium node, asked who is there and to start sessions
 * held.
 *
 * A session on another machine is written here by the node that carries
 * it (Jitsusama/mycelium), with its process taken out, since only its own
 * machine can judge that. The node can say what the file can't: it hears
 * the far machine's sessions start and end as they do, and knows the
 * moment the link to it drops. So a session elsewhere is judged by asking
 * the node over its socket, never by how lately its file was touched.
 *
 * The node serves one socket per realm, in the login's runtime folder,
 * which on a Mac is the folder `AGENTS_RUNTIME_DIR` names, else the
 * account's cache folder (for one release, its temporary folder too,
 * while a node on the old code serves there). The realm is the
 * session's own, as `MYCELIUM_REALM` names it, since a machine in two
 * realms runs a node for each; else the one the node last ran in, as it
 * keeps it.
 *
 * Long because it is the node's one client: every question asked of its
 * socket shares the same framing, patience and reading of the answer.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { FenceDeclaration } from "../internal/fence/fence-declaration.ts";
import { isMachineName } from "../internal/machine/machine.ts";
import { isRealmName } from "../internal/machine/realm.ts";
import { formerRuntimeDir, runtimeDir } from "../internal/paths.ts";
import { isRecord } from "../internal/record.ts";
import { isAddress } from "./address.ts";
import {
	type Need,
	needOnTheWire,
	type PlaceAnswer,
	placedFrom,
} from "./placement.ts";
import type { Said } from "./receptor.ts";
import { NOTHING_SHOWN, shownLines } from "./shown-line.ts";

/** What a `message` kind's record key opens with, before the id. */
const MESSAGE_KEY = "message:";

/** What a node says of a session it holds. */
export type Held = "busy" | "idle" | "ended" | "unreachable";

/** The sessions a node holds, by session id, as it judges each. */
export type NodeSessions = ReadonlyMap<string, Held>;

/** Asks the machine's node, answering nothing when no node answers. */
export type AskNode = () => Promise<NodeSessions | undefined>;

/**
 * How long a node has to answer: it answers from what it holds, as
 * optimus's did in 74 ms under load, so a second is only ever spent on
 * one that hangs.
 */
export const NODE_PATIENCE_MS = 1000;

const HELD: readonly Held[] = ["busy", "idle", "ended", "unreachable"];

/** Every session the machine's node holds, or nothing when none answers. */
export const askNode: AskNode = () => sessionsAt(nodeSocket());

/**
 * Every session the node serving `socket` holds, or nothing when none
 * answers there within `patience`.
 */
export async function sessionsAt(
	socket: string | undefined,
	patience: number = NODE_PATIENCE_MS,
): Promise<NodeSessions | undefined> {
	const line = await askAt(socket, "Sessions", patience);
	return line === undefined ? undefined : sessionsFrom(line);
}

/**
 * How long a start has to answer: its holder says it holds the program
 * within 10 s, and a start on another machine is answered over its link
 * within 30 s, but a loaded node took over 45 s to reach either on 19
 * November, and the start still landed. A start not answered in this
 * may still land, so it is asked again under its name.
 */
export const START_PATIENCE_MS = 120_000;

/**
 * How long a placement has to answer: the node measures its own machine
 * afresh and the others from what their links last said, which takes
 * well under a second even on a loaded machine.
 */
export const PLACE_PATIENCE_MS = 5000;

/**
 * The work placement weighs, as the node reads it: what a machine must
 * be, and the fence the work says it runs in, which the node judges
 * where it may go by. A node that knows no fence ignores it, as it
 * ignores any field of work it doesn't know, so the spawn starts as
 * before rather than not at all.
 */
function workOnTheWire(
	needs: readonly Need[],
	fence: FenceDeclaration | undefined,
): Record<string, unknown> {
	return {
		needs: needs.map(needOnTheWire),
		...(fence ? { fence: { kind: fence.kind, from: fence.from } } : {}),
	};
}

/**
 * Asks the node serving `socket` where work needing `needs` goes, without
 * starting anything, answering the machine it chose or its reasons.
 */
export function placeAt(
	socket: string | undefined,
	needs: readonly Need[],
	patience: number = PLACE_PATIENCE_MS,
	fence?: FenceDeclaration,
): Promise<PlaceAnswer> {
	return placeAsking("Place", socket, needs, patience, fence);
}

/**
 * Asks the node serving `socket` where work needing `needs` goes, for a
 * spawn that starts it here itself when the node answers this machine,
 * and through the node's start anywhere else. The node counts an answer
 * of this machine as a start placed here, so a burst of spawns spreads
 * rather than each being told the machine the last one was. A node too
 * old to know that request is asked where, as before.
 */
export async function placeToStartAt(
	socket: string | undefined,
	needs: readonly Need[],
	patience: number = PLACE_PATIENCE_MS,
	fence?: FenceDeclaration,
): Promise<PlaceAnswer> {
	const answer = await placeAsking(
		"PlaceToStart",
		socket,
		needs,
		patience,
		fence,
	);
	return !answer.ok && answer.reason.startsWith(UNKNOWN_PLACE_TO_START)
		? placeAt(socket, needs, patience, fence)
		: answer;
}

/** How a node too old to know an ask to start says it can't read one. */
const UNKNOWN_PLACE_TO_START = "not a request: unknown variant `PlaceToStart`";

async function placeAsking(
	request: "Place" | "PlaceToStart",
	socket: string | undefined,
	needs: readonly Need[],
	patience: number,
	fence: FenceDeclaration | undefined,
): Promise<PlaceAnswer> {
	if (socket === undefined) {
		return {
			ok: false,
			reason: "no mycelium realm is named here, so there is no node to ask",
		};
	}
	const asked = { [request]: workOnTheWire(needs, fence) };
	const line = await askAt(socket, asked, patience);
	if (line === undefined) {
		return { ok: false, reason: `no mycelium node answered at ${socket}` };
	}
	return placedFrom(line);
}

/**
 * Who asked for a start: the cell at an address, or the person by
 * their own hand. Never the hand that wrote the ask as such: a seat
 * starting one for another cell names that cell.
 */
export type Maker = { readonly cell: string } | "person";

/**
 * `maker` as a node takes it on a start: a cell's address in upper
 * case, as the node writes one; nothing for a cell that names no
 * address, which a node would read as none said.
 */
function makerOnTheWire(maker: Maker | undefined): Maker | undefined {
	if (maker === undefined || maker === "person") return maker;
	return isAddress(maker.cell) ? { cell: maker.cell.toUpperCase() } : undefined;
}

/** A program to start held on a machine, through the node. */
export interface NodeStart {
	/** The machine it must start on, as its node names it. */
	readonly machine: string;
	/**
	 * What else it needs of that machine, which the node checks again as
	 * it starts it, so a machine that changed since it was chosen refuses.
	 */
	readonly needs?: readonly Need[];
	/** The fence it says it runs in, which the node judges it by. */
	readonly fence?: FenceDeclaration;
	/**
	 * The folder it begins in there: a full path, or one within that
	 * machine's home. Its node begins it in its home when this names none
	 * or no folder there.
	 */
	readonly folder?: string;
	/** The program and its words, run through the login shell there. */
	readonly command: readonly string[];
	/**
	 * The asker's name for this one start, at most 64 characters, given
	 * again when asking again after no answer came, so the node answers
	 * the start already landing rather than starting another. A node that
	 * knows no such name starts each ask.
	 */
	readonly once?: string;
	/**
	 * Who asked for it, which the node's book of starts keeps beside who
	 * started it (mycelium #1157). A node from before the word passes
	 * over it, so it is said to any node.
	 */
	readonly madeBy?: Maker;
}

/** A program the node started held, and how to join it. */
export interface NodeStarted {
	readonly machine: string;
	/** The id its holder keeps it by there. */
	readonly held: string;
	/** The folder it began in there. */
	readonly folder: string;
	/** The words that join it from a terminal here, to be run as given. */
	readonly attach: readonly string[];
}

/** What a start comes to: started, or why not, as the node says it. */
export type StartAnswer =
	| { readonly ok: true; readonly started: NodeStarted }
	| {
			readonly ok: false;
			readonly reason: string;
			/**
			 * The node took the ask and answered nothing in time, sent it on
			 * to a machine that answered it nothing, or began it and left it
			 * running with no session of it seen, so the start may still land,
			 * and asking again under its name joins it.
			 */
			readonly mayLand?: true;
			/**
			 * The node says it began the start and left it: its answer came,
			 * naming where it runs, so it is no start that went unanswered.
			 */
			readonly began?: true;
			/**
			 * Nothing began: the node refused in its own words, or no node was
			 * there to ask. An answer this harness can't read says neither,
			 * since a newer node may have started it and said so otherwise.
			 */
			readonly nothingStarted?: true;
			/**
			 * No node was there to ask, so none ruled on it: what the node
			 * refuses in its own words, such as no seat being free, is its
			 * ruling and never this.
			 */
			readonly unreached?: true;
	  };

/**
 * Asks the node serving `socket` to start `start` held, answering where
 * and how to join it, or why it didn't.
 */
export async function startAt(
	socket: string | undefined,
	start: NodeStart,
	patience: number = START_PATIENCE_MS,
): Promise<StartAnswer> {
	if (socket === undefined) {
		return {
			ok: false,
			reason: "no mycelium realm is named here, so there is no node to ask",
			nothingStarted: true,
			unreached: true,
		};
	}
	const maker = makerOnTheWire(start.madeBy);
	const asked = {
		Start: {
			work: workOnTheWire(
				[
					...(start.needs ?? []).filter((need) => need.kind !== "machine"),
					{ kind: "machine", value: start.machine },
				],
				start.fence,
			),
			...(start.folder !== undefined ? { folder: start.folder } : {}),
			command: start.command,
			...(start.once !== undefined ? { once: start.once } : {}),
			...(maker !== undefined ? { made_by: maker } : {}),
		},
	};
	const heard = await hearAt(socket, asked, patience);
	if (heard.kind === "silent") {
		return {
			ok: false,
			reason: heard.hungUp
				? `the node at ${socket} took the ask and hung up before it answered`
				: `the node at ${socket} took the ask and answered nothing within ${patience / 1000} s`,
			mayLand: true,
		};
	}
	if (heard.kind === "unreached") {
		return {
			ok: false,
			reason: `no mycelium node answered at ${socket}`,
			nothingStarted: true,
			unreached: true,
		};
	}
	return startedFrom(heard.line);
}

/**
 * The most characters of a start's answer quoted: the node's reason, or
 * a reply this harness can't read. Each is quoted as it shows
 * (shownLines), since the node's words may relay a peer's, or as
 * NOTHING_SHOWN where nothing of it shows, so a refusal never reads as
 * having no reason when one was withheld.
 */
const MOST_REASON = 500;
const MOST_UNREAD = 200;

/**
 * The answer to a reply this harness can't read, `text` quoted as it
 * shows, so it never reads as having no words when they were withheld.
 */
export function unreadAnswer(text: string): StartAnswer {
	return {
		ok: false,
		reason: `the node answered what this harness can't read: ${shownLines(text, MOST_UNREAD) || NOTHING_SHOWN}`,
	};
}

/**
 * What a node says of a start it sent on to another machine that took
 * it and answered nothing: its link dropped, or its time ran out
 * (mycelium's src/link/starts.rs, `unanswered`). The node says both as
 * a refusal, though the start may have landed there, and it keeps the
 * start's name so an ask under it joins that start. On 4 December two
 * starts on a room were answered "the link dropped before it answered",
 * read here as nothing started, asked again, and four pis ran.
 */
const SENT_UNANSWERED = [
	/\bdropped before it answered\b/,
	/\bdidn't answer within\b/,
];

/**
 * What a node says of a start it began whose session never showed
 * (mycelium's `never_present`, and its worker's `present` for a lane
 * beside): it says where it started and as which hold, anywhere in the
 * refusal, since a node that passes another's words on may open with
 * its own.
 */
const BEGAN = /\bit started (?:on \S+ )?as \S+/;

/**
 * The node's words for one it began and left running. They are looked
 * for first and win, since what follows "so ending it failed: " is a
 * holder's own error, which may hold any words, an ending's among them.
 */
const BEGAN_AND_LEFT = [
	/, so it is left on\b/,
	/, so ending it (?:failed|stopped)\b/,
	/: it may yet be\b/,
];

/** The node's words for one it began that ended, or that it ended. */
const BEGAN_AND_ENDED = [
	/, so it was ended\b/,
	/\bbefore a session of it was present\b/,
];

/**
 * Whether a refusal's words say a start the node began that may still
 * run: one it says it left, or one whose ending its words don't say.
 */
function beganAndMayRun(refused: string): boolean {
	if (!BEGAN.test(refused)) return false;
	if (BEGAN_AND_LEFT.some((said) => said.test(refused))) return true;
	return !BEGAN_AND_ENDED.some((said) => said.test(refused));
}

/** A start's answer read: started, or the node's reason it didn't. */
export function startedFrom(line: string): StartAnswer {
	let reply: unknown;
	try {
		reply = JSON.parse(line);
	} catch {
		// Fall through to the answer this reader can't read.
	}
	const refused = isRecord(reply) ? reply.Err : undefined;
	if (typeof refused === "string") {
		const reason = shownLines(refused, MOST_REASON);
		if (beganAndMayRun(refused)) {
			return { ok: false, reason, mayLand: true, began: true };
		}
		if (SENT_UNANSWERED.some((said) => said.test(refused))) {
			return { ok: false, reason, mayLand: true };
		}
		return {
			ok: false,
			reason: reason || `the node refused and said ${NOTHING_SHOWN}`,
			nothingStarted: true,
		};
	}
	const started =
		isRecord(reply) && isRecord(reply.Ok) ? reply.Ok.Started : undefined;
	if (
		isRecord(started) &&
		typeof started.machine === "string" &&
		typeof started.held === "string" &&
		Array.isArray(started.attach) &&
		started.attach.every((word) => typeof word === "string")
	) {
		return {
			ok: true,
			started: {
				machine: started.machine,
				held: started.held,
				folder: typeof started.folder === "string" ? started.folder : "",
				attach: started.attach,
			},
		};
	}
	return unreadAnswer(line);
}

/**
 * Asks the node serving `socket` one request, answering its one line, or
 * nothing when none answers there within `patience`.
 */
export async function askAt(
	socket: string | undefined,
	request: unknown,
	patience: number,
): Promise<string | undefined> {
	const heard = await hearAt(socket, request, patience);
	return heard.kind === "answered" ? heard.line : undefined;
}

/**
 * What asking a node comes to: its line, silence once it took the ask, or
 * no node reached.
 */
export type Heard =
	| { readonly kind: "answered"; readonly line: string }
	| { readonly kind: "silent"; readonly hungUp: boolean }
	| { readonly kind: "unreached" };

/**
 * Asks the node serving `socket` one request, as {@link askAt} does,
 * telling a node that took the ask and said nothing within `patience`
 * from none there: what it was asked may still be done. A `signal`
 * that stops ends the wait at once, as silence or as no node reached.
 */
export function hearAt(
	socket: string | undefined,
	request: unknown,
	patience: number,
	signal?: AbortSignal,
): Promise<Heard> {
	if (socket === undefined) return Promise.resolve({ kind: "unreached" });
	return new Promise((resolve) => {
		let said = "";
		let settled = false;
		let sent = false;
		const asking = connect(socket);
		const settle = (heard: Heard) => {
			if (settled) return;
			settled = true;
			clearTimeout(waiting);
			signal?.removeEventListener("abort", stopped);
			asking.destroy();
			resolve(heard);
		};
		const unanswered = (hungUp: boolean): Heard =>
			sent ? { kind: "silent", hungUp } : { kind: "unreached" };
		const stopped = () => settle(unanswered(false));
		const waiting = setTimeout(stopped, patience);
		if (signal?.aborted) stopped();
		else signal?.addEventListener("abort", stopped, { once: true });
		asking.setEncoding("utf8");
		asking.on("connect", () => {
			asking.write(`${JSON.stringify(request)}\n`);
			sent = true;
		});
		asking.on("data", (chunk: string) => {
			said += chunk;
			const end = said.indexOf("\n");
			if (end >= 0) settle({ kind: "answered", line: said.slice(0, end) });
		});
		// No node there, or one that went away before it answered: one that
		// hung up after taking the ask may still have done it.
		asking.on("error", () => settle(unanswered(true)));
		asking.on("close", () => settle(unanswered(true)));
	});
}

/** The window a node says a held session is shown in. */
export interface NodeWindow {
	readonly terminal: string;
	readonly id: string;
	readonly within?: string;
}

/**
 * The window the node serving `socket` says the session it holds as
 * `held` is shown in, or nothing when none answers or none is joined.
 */
export async function heldWindowAt(
	socket: string | undefined,
	held: string,
	patience: number = NODE_PATIENCE_MS,
): Promise<NodeWindow | undefined> {
	const line = await askAt(socket, "Sessions", patience);
	return line === undefined ? undefined : heldWindowFrom(line, held);
}

/** The window a node's answer gives the session held as `held`. */
export function heldWindowFrom(
	line: string,
	held: string,
): NodeWindow | undefined {
	let reply: unknown;
	try {
		reply = JSON.parse(line);
	} catch {
		// Not an answer this reader knows, so no window is named.
		return undefined;
	}
	const sessions =
		isRecord(reply) && isRecord(reply.Ok) ? reply.Ok.Sessions : undefined;
	if (!Array.isArray(sessions)) return undefined;
	const one: unknown = sessions.find(
		(each) => isRecord(each) && each.held === held,
	);
	const window = isRecord(one) ? one.window : undefined;
	if (
		!isRecord(window) ||
		typeof window.terminal !== "string" ||
		typeof window.id !== "string"
	) {
		return undefined;
	}
	return {
		terminal: window.terminal,
		id: window.id,
		...(typeof window.within === "string" ? { within: window.within } : {}),
	};
}

/** The sessions a node's answer names, or nothing when it names none. */
export function sessionsFrom(line: string): NodeSessions | undefined {
	let reply: unknown;
	try {
		reply = JSON.parse(line);
	} catch {
		// Not an answer this reader knows, so the node is taken as not
		// answering rather than as holding nobody.
		return undefined;
	}
	const sessions =
		isRecord(reply) && isRecord(reply.Ok) ? reply.Ok.Sessions : undefined;
	if (!Array.isArray(sessions)) return undefined;
	const held = new Map<string, Held>();
	for (const one of sessions) {
		if (!isRecord(one) || typeof one.id !== "string") continue;
		const state = HELD.find((each) => each === one.state);
		if (state) held.set(one.id, state);
	}
	return held;
}

/**
 * One session a node holds, with the machine it is on and its state,
 * both as the node said them, so a reader that judges by them can treat
 * a state it doesn't know, or a missing machine, as it must.
 */
export interface NodeSession {
	readonly id: string;
	/** The address its messages sign, where the node says it. */
	readonly address?: string;
	/** The machine it is on, where the node says it. */
	readonly machine?: string;
	/** Its state as the node named it, as `idle`, or `unknown` for none. */
	readonly state: string;
	/** The pi host it runs in, as `work-background`, where it runs in one. */
	readonly host?: string;
	/** The holder that holds it, by its id, where a holder does. */
	readonly held?: string;
	/**
	 * The words that join it from a terminal on this machine, run as
	 * given, where it is held and its machine is in reach.
	 */
	readonly attach?: readonly string[];
}

/**
 * Every session the node serving `socket` holds, with the machine each
 * is on, or nothing when none answers there within `patience`.
 */
export async function nodeSessionsAt(
	socket: string | undefined,
	patience: number = NODE_PATIENCE_MS,
): Promise<NodeSession[] | undefined> {
	const line = await askAt(socket, "Sessions", patience);
	return line === undefined ? undefined : nodeSessionsFrom(line);
}

/**
 * The sessions a node's answer names, each with its machine, or nothing
 * when it names none. Only a session without an id is passed over; one
 * without a machine or a state is kept without them.
 */
export function nodeSessionsFrom(line: string): NodeSession[] | undefined {
	let reply: unknown;
	try {
		reply = JSON.parse(line);
	} catch {
		// Not an answer this reader knows, so the node is taken as not
		// answering rather than as holding nobody.
		return undefined;
	}
	const sessions =
		isRecord(reply) && isRecord(reply.Ok) ? reply.Ok.Sessions : undefined;
	if (!Array.isArray(sessions)) return undefined;
	return sessions.flatMap((one: unknown): NodeSession[] => {
		if (!isRecord(one)) return [];
		const { id, address, machine, state, host, held, attach } = one;
		return [
			{
				// A row with no id is still a session there, never nobody.
				id: typeof id === "string" ? id : "",
				...(typeof address === "string" ? { address } : {}),
				...(typeof machine === "string" ? { machine } : {}),
				state: typeof state === "string" ? state : "unknown",
				...(isNamed(host) ? { host } : {}),
				...(isNamed(held) ? { held } : {}),
				...(isWords(attach) ? { attach } : {}),
			},
		];
	});
}

/** Whether a row's field is words to run: a list of strings, not empty. */
function isWords(value: unknown): value is string[] {
	return (
		Array.isArray(value) &&
		value.length > 0 &&
		value.every((word) => typeof word === "string")
	);
}

/** Whether a row's field names something: a string with words in it. */
function isNamed(value: unknown): value is string {
	return typeof value === "string" && value.trim() !== "";
}

/**
 * Whether a declared agent command starts pi itself, by its bare name or
 * by a path to it, as optimus names its windowed pi so its node never
 * resolves a bare `pi` to tec's (4 December), and not another agent in
 * pi's place, such as pi-claude. Only its program is read, so a word
 * after it, as `pi-claude --home /srv/pi`, is never taken for pi.
 */
export function agentIsPi(agent: string): boolean {
	const [program = ""] = agent.trim().split(/\s+/);
	return program.split("/").pop() === "pi";
}

/**
 * Whether `runs` starts what `asked` does: the same command, or pi
 * named by a path in place of the bare word, with the rest as it was.
 * Anything else a realm's agent put in pi's place is another agent.
 */
export function runsAsAsked(asked: string, runs: string): boolean {
	if (runs === asked) return true;
	const [program = "", ...rest] = runs.trim().split(/\s+/);
	const [word = "", ...wanted] = asked.trim().split(/\s+/);
	return (
		word === "pi" && agentIsPi(program) && rest.join(" ") === wanted.join(" ")
	);
}

/**
 * The command each machine starts an agent session with in this realm,
 * as its node declares it (`declared.agents`), by machine: pi-claude in
 * the realm Joel's own Claude plan works in, pi elsewhere. A machine
 * that declares none is left out, so its caller keeps plain pi. Nothing
 * when no node answers.
 */
export async function agentsAt(
	socket: string | undefined,
	patience: number = PLACE_PATIENCE_MS,
): Promise<ReadonlyMap<string, string> | undefined> {
	const line = await askAt(socket, "Machines", patience);
	return line === undefined ? undefined : agentsFrom(line);
}

/**
 * The agent command each machine in a node's answer declares. A node
 * tells only its own realm's entry, so a machine's is the one it names;
 * one naming several, which no node sends, is left out rather than
 * guessed at.
 */
export function agentsFrom(line: string): ReadonlyMap<string, string> {
	const agents = new Map<string, string>();
	let reply: unknown;
	try {
		reply = JSON.parse(line);
	} catch {
		// Not an answer this reader knows: no machine declares anything.
		return agents;
	}
	const machines =
		isRecord(reply) && isRecord(reply.Ok) ? reply.Ok.Machines : undefined;
	if (!Array.isArray(machines)) return agents;
	for (const machine of machines) {
		if (!isRecord(machine) || typeof machine.name !== "string") continue;
		const declared = isRecord(machine.declared)
			? machine.declared.agents
			: undefined;
		if (!isRecord(declared)) continue;
		const commands = Object.values(declared);
		const [command] = commands;
		if (commands.length === 1 && typeof command === "string" && command) {
			agents.set(machine.name, command);
		}
	}
	return agents;
}

/** A tie the node keeps between a cell and another, faded to now. */
export interface Tie {
	/** The other end, as the node names it: the address its messages sign. */
	readonly other: string;
	/** How strong it is now: one a message, halving every two hours. */
	readonly strength: number;
	/** This cell's messages on it and the other's, in the last hour. */
	readonly hour: readonly [number, number];
	/** This cell's messages on it and the other's, in the last day. */
	readonly today: readonly [number, number];
	/** The intents its messages had, sorted. */
	readonly intents: readonly string[];
}

/** How long a tie's strength takes to halve, as the node fades it. */
export const TIE_HALF_LIFE_MS = 2 * 60 * 60 * 1000;

/**
 * How long the node has to list its ties: every tie of the realm comes
 * back, 50,000 at the node's ceiling, so more than a sessions answer.
 */
export const TIES_PATIENCE_MS = 2000;

/**
 * The fields a tie is read by, so its groups and the rest stay off the
 * wire. The node adds only `key` and `kind`: asked without `heard`, it
 * answered 1268 ties on 17 November and every one was dropped unfaded.
 */
const TIE_FIELDS = ["hour", "today", "intents", "strength", "heard"];

/**
 * The ties of the cell going by any of `cells`, strongest first, from
 * the node serving `socket` (Jitsusama/mycelium's `tie` kind); nothing
 * when no node answers or it keeps no ties, as before mycelium #245.
 * Asked once a call, never watched, since a reader wants them now.
 */
export async function tiesAt(
	socket: string | undefined,
	cells: readonly string[],
	now: number = Date.now(),
	patience: number = TIES_PATIENCE_MS,
): Promise<Tie[] | undefined> {
	const line = await askDaemon(
		socket,
		{ ask: "list", kind: "tie", fields: TIE_FIELDS },
		patience,
	);
	return line === undefined ? undefined : tiesFrom(line, cells, now);
}

/**
 * The ties of the cell going by any of `cells` from the first of
 * `sockets` whose node lists its ties, as {@link tiesAt} reads one:
 * on a worker machine the door its node serves its sessions comes
 * first, then the node's own socket, which a node from before the door
 * listed ties still answers where a session can open it. A door that
 * lists none has answered, and nothing further is asked.
 */
export async function tiesAmong(
	sockets: readonly (string | undefined)[],
	cells: readonly string[],
	now: number = Date.now(),
): Promise<Tie[] | undefined> {
	for (const socket of sockets) {
		if (socket === undefined) continue;
		const ties = await tiesAt(socket, cells, now);
		if (ties !== undefined) return ties;
	}
	return undefined;
}

/**
 * The ties in a node's list of its `tie` kind that hold one of `cells`
 * at an end, each faded to `now` by 2^-((now - heard) / 2 h) and
 * strongest first; nothing for an answer that lists no records, such
 * as a node refusing a kind it doesn't know.
 */
export function tiesFrom(
	line: string,
	cells: readonly string[],
	now: number,
): Tie[] | undefined {
	let answer: unknown;
	try {
		answer = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (!isRecord(answer) || !Array.isArray(answer.records)) return undefined;
	const mine = new Set(cells.map((cell) => cell.toUpperCase()));
	const ties = answer.records.flatMap((record: unknown): Tie[] => {
		if (!isRecord(record) || typeof record.key !== "string") return [];
		// A cell's own talk, `tie:<A>`, names no other end.
		const ends = record.key.replace(/^tie:/, "").split("~");
		const [first, second] = ends;
		if (ends.length !== 2 || first === undefined || second === undefined) {
			return [];
		}
		const at = mine.has(first) ? 0 : mine.has(second) ? 1 : undefined;
		const hour = pair(record.hour);
		const today = pair(record.today);
		const { strength, heard } = record;
		if (at === undefined || !hour || !today) return [];
		if (typeof strength !== "number" || typeof heard !== "number") return [];
		// A tie heard after now, as a clock stepped back says, fades from
		// now rather than growing, which would lift it over every other.
		const age = Math.max(0, now - heard);
		const faded = strength * 2 ** (-age / TIE_HALF_LIFE_MS);
		// A strength no number can weigh, as JSON's 1e309 reads, is no tie,
		// and nor is one below nothing.
		if (!Number.isFinite(faded) || faded < 0) return [];
		const ours = (counts: [number, number]): [number, number] =>
			at === 0 ? counts : [counts[1], counts[0]];
		return [
			{
				other: at === 0 ? second : first,
				strength: faded,
				hour: ours(hour),
				today: ours(today),
				intents: Array.isArray(record.intents)
					? record.intents.filter((one) => typeof one === "string")
					: [],
			},
		];
	});
	return ties.sort((a, b) => b.strength - a.strength);
}

/**
 * The node's list of one kind of record, with only `fields` beside the
 * key and kind it always adds, as its one answer line; nothing
 * when no node answers within `patience`. A node that holds no such kind
 * answers with an error, which its reader takes as none.
 */
export function listAt(
	socket: string | undefined,
	kind: string,
	fields: readonly string[],
	patience: number,
): Promise<string | undefined> {
	return askDaemon(socket, { ask: "list", kind, fields }, patience);
}

/**
 * What the node serving `socket` serves of the messages `ids`, by id, as
 * its `message` kind's records: what it took, which for a receptor's
 * name is only what it said itself (Jitsusama/mycelium #267). Nothing
 * when no node answers, so a caller vouching for a message vouches for
 * none.
 */
export async function servedAt(
	socket: string | undefined,
	ids: readonly string[],
	patience: number = NODE_PATIENCE_MS,
): Promise<ReadonlyMap<string, Said> | undefined> {
	if (ids.length === 0) return new Map();
	const line = await askDaemon(
		socket,
		{ ask: "get", keys: ids.map((id) => `${MESSAGE_KEY}${id}`) },
		patience,
	);
	return line === undefined ? undefined : servedFrom(line);
}

/**
 * The messages a node's `get` answer holds, by id, each with its sender,
 * text and time, and what it asks or answers where its record says, or
 * nothing for an answer that lists no records, such as a refusal. A
 * record missing any of the first three is left out, as no message. A
 * `get` answers records whole (PROTOCOL.md, The Daemon Interface), so
 * nothing need be asked for by name.
 */
export function servedFrom(
	line: string,
): ReadonlyMap<string, Said> | undefined {
	let answer: unknown;
	try {
		answer = JSON.parse(line);
	} catch {
		// Not an answer this reader knows, so nothing is served.
		return undefined;
	}
	if (!isRecord(answer) || !Array.isArray(answer.records)) return undefined;
	return new Map(
		answer.records.flatMap((record: unknown): [string, Said][] => {
			if (
				!isRecord(record) ||
				typeof record.key !== "string" ||
				!record.key.startsWith(MESSAGE_KEY)
			) {
				return [];
			}
			const said = saidIn(record);
			return said ? [[record.key.slice(MESSAGE_KEY.length), said]] : [];
		}),
	);
}

/**
 * A served message record as what the node holds of it, or nothing for
 * one without a sender, text and time.
 */
function saidIn(record: Record<string, unknown>): Said | undefined {
	const text = (field: string): string | undefined => {
		const value = record[field];
		return typeof value === "string" ? value : undefined;
	};
	const from = text("from");
	const said = text("text");
	const at = text("at");
	if (from === undefined || said === undefined || at === undefined) {
		return undefined;
	}
	const groups = record.groups;
	return {
		from,
		text: said,
		at,
		...(Array.isArray(groups) &&
		groups.every((group) => typeof group === "string")
			? { groups }
			: {}),
		...(text("intent") !== undefined ? { intent: text("intent") } : {}),
		...(text("re") !== undefined ? { re: text("re") } : {}),
		...(text("supersedes") !== undefined
			? { supersedes: text("supersedes") }
			: {}),
		...(record.endsHold === true ? { endsHold: true } : {}),
		...(text("fromRealm") !== undefined
			? { fromRealm: text("fromRealm") }
			: {}),
	};
}

/** Two counts, as a tie says each end's, or nothing for anything else. */
function pair(said: unknown): [number, number] | undefined {
	if (!Array.isArray(said) || said.length !== 2) return undefined;
	const [a, b]: unknown[] = said;
	return isCount(a) && isCount(b) ? [a, b] : undefined;
}

/**
 * Whether `said` is a count: a finite number of none or more, since a
 * count no number can hold, as JSON's 1e309 reads, counts nothing, and
 * one below nothing would make one end's share more than the whole tie.
 */
function isCount(said: unknown): said is number {
	return typeof said === "number" && Number.isFinite(said) && said >= 0;
}

/**
 * Asks the node serving `socket` one request in its daemon interface,
 * which a client opens with `hello` before any other ask, answering the
 * request's one line, or nothing when none answers within `patience`.
 */
function askDaemon(
	socket: string | undefined,
	request: Record<string, unknown>,
	patience: number,
): Promise<string | undefined> {
	if (socket === undefined) return Promise.resolve(undefined);
	return new Promise((resolve) => {
		let said = "";
		let settled = false;
		const asking = connect(socket);
		const settle = (answer: string | undefined) => {
			if (settled) return;
			settled = true;
			clearTimeout(waiting);
			asking.destroy();
			resolve(answer);
		};
		const waiting = setTimeout(() => settle(undefined), patience);
		asking.setEncoding("utf8");
		asking.on("connect", () =>
			asking.write(`${JSON.stringify({ id: 1, ask: "hello" })}\n`),
		);
		asking.on("data", (chunk: string) => {
			said += chunk;
			for (let end = said.indexOf("\n"); end >= 0; end = said.indexOf("\n")) {
				const line = said.slice(0, end);
				said = said.slice(end + 1);
				const id = answerId(line);
				if (id === 1) {
					asking.write(`${JSON.stringify({ id: 2, ...request })}\n`);
				} else if (id === 2) {
					settle(line);
				} else {
					// A node that speaks no daemon interface answers no id.
					settle(undefined);
				}
			}
		});
		// No node there, or one that went away: either way none answers.
		asking.on("error", () => settle(undefined));
		asking.on("close", () => settle(undefined));
	});
}

/** The id an answer in the daemon interface carries, or nothing. */
function answerId(line: string): unknown {
	try {
		const answer: unknown = JSON.parse(line);
		return isRecord(answer) ? answer.id : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Every machine the node's realm holds, by name, whether or not any
 * session is on it; nothing when no node answers.
 */
export async function machineNamesAt(
	socket: string | undefined,
	patience: number = NODE_PATIENCE_MS,
): Promise<string[] | undefined> {
	const line = await askAt(socket, "Machines", patience);
	return line === undefined ? undefined : machineNamesFrom(line);
}

/**
 * The machines a node's `Machines` answer names, or nothing for an
 * answer naming none, so a refusal is no answer rather than no machine.
 * A name no machine could have is left out, since an empty one would
 * match any word a machine's name is looked for in.
 */
export function machineNamesFrom(line: string): string[] | undefined {
	let reply: unknown;
	try {
		reply = JSON.parse(line);
	} catch {
		// Not an answer this reader knows: it names no machine.
		return undefined;
	}
	const machines =
		isRecord(reply) && isRecord(reply.Ok) ? reply.Ok.Machines : undefined;
	if (!Array.isArray(machines)) return undefined;
	return machines.flatMap((machine: unknown) =>
		isRecord(machine) && isMachineName(machine.name) ? [machine.name] : [],
	);
}

/**
 * The socket the machine's node serves, or nothing when no realm is
 * named. On a Mac whose node serves from the folder the runtime folder
 * moved from, that one, when nothing in the new folder was bound later.
 */
export function nodeSocket(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	const realm = realmOf(env);
	if (!realm) return undefined;
	const base = runtimeDir(env);
	if (!base) return undefined;
	const socket = join(base, "mycelium", `${realm}.sock`);
	const former = formerRuntimeDir(env);
	if (!former) return socket;
	return laterBound(socket, join(former, "mycelium", `${realm}.sock`));
}

/**
 * Of a socket in the runtime folder and one in the folder it moved from,
 * the one bound last. A bind makes a new file, so the older is one a
 * node left behind when it ended: a Mac's cache folder outlasts a
 * reboot, so one left there after a node ended must not hide a node
 * serving in the temporary folder since. The runtime folder's on a tie,
 * or when neither is there.
 */
function laterBound(socket: string, kept: string): string {
	const keptAt = boundAt(kept);
	if (keptAt === undefined) return socket;
	const at = boundAt(socket);
	return at === undefined || keptAt > at ? kept : socket;
}

/** When a socket's file was made, or nothing when there is none. */
function boundAt(socket: string): number | undefined {
	try {
		return statSync(socket).mtimeMs;
	} catch {
		// No file: no node bound it, so it is never the later.
		return undefined;
	}
}

/**
 * The socket of the node of the machine's home realm, `PI_HOME_REALM`,
 * whatever the session's own realm or the node's kept one; unset, the
 * session's own realm is home, as {@link sessionRealm} reads it.
 */
export function homeNodeSocket(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	const home = env.PI_HOME_REALM?.trim();
	if (!home) return nodeSocket(env);
	return isRealmName(home)
		? nodeSocket({ ...env, MYCELIUM_REALM: home })
		: undefined;
}

/**
 * The socket of every realm's node on this machine: the session's own
 * realm's first, though its node hasn't started, then each other realm
 * a socket is served for. A machine in two realms runs a node for each,
 * and a reboot ends the sessions of both. None when no realm is named.
 */
export function nodeSockets(env: NodeJS.ProcessEnv = process.env): string[] {
	const own = nodeSocket(env);
	if (own === undefined) return [];
	// A realm's node serves in the runtime folder, or on a Mac still in
	// the one it moved from: a realm in both is read from the socket
	// bound later, as the own realm's is.
	const base = runtimeDir(env);
	const former = formerRuntimeDir(env);
	const byName = new Map<string, string>([[basename(own), own]]);
	const moved = base ? join(base, "mycelium") : undefined;
	for (const name of moved ? socketsIn(moved) : [])
		if (moved && !byName.has(name)) byName.set(name, join(moved, name));
	const left = former ? join(former, "mycelium") : undefined;
	for (const name of left ? socketsIn(left) : []) {
		if (!left || name === basename(own)) continue;
		const kept = join(left, name);
		const seen = byName.get(name);
		byName.set(name, seen === undefined ? kept : laterBound(seen, kept));
	}
	const others = [...byName.entries()]
		.filter(([name]) => name !== basename(own))
		.sort(([a], [b]) => (a < b ? -1 : Number(a > b)))
		.map(([, socket]) => socket);
	return [own, ...others];
}

/** The sockets' names in a node folder, or none when no node served there. */
function socketsIn(folder: string): string[] {
	try {
		return readdirSync(folder).filter((name) => name.endsWith(".sock"));
	} catch {
		// No node has served a socket here yet, so there are none to list.
		return [];
	}
}

/** What a socket nothing serves answers a connection with. */
const NOTHING_SERVES = new Set(["ECONNREFUSED", "ENOENT", "ENOTSOCK"]);

/**
 * Whether a node serves `socket`: false only when the socket refuses
 * the connection, as one a node left behind when it ended does; true
 * when one connects, or when the socket can't say, so a node that is
 * there but slow still counts as one.
 */
export function nodeServes(
	socket: string,
	patience: number = NODE_PATIENCE_MS,
): Promise<boolean> {
	return new Promise((resolve) => {
		const trying = connect(socket);
		const settle = (serves: boolean) => {
			clearTimeout(waiting);
			trying.destroy();
			resolve(serves);
		};
		const waiting = setTimeout(() => settle(true), patience);
		trying.on("connect", () => settle(true));
		trying.on("error", (error: NodeJS.ErrnoException) =>
			settle(!NOTHING_SERVES.has(error.code ?? "")),
		);
	});
}

/**
 * The realm the machine's node is asked in, or nothing when none is
 * named, or the one named is no name a socket's file may carry; a
 * caller that would otherwise ask the machine's first realm tells the
 * two apart with {@link realmNamed}.
 */
export function realmOf(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	// The session's own first: the node's kept realm is the machine's
	// first, and a session in its second realm would ask the wrong node.
	// A session naming one no folder carries finds no node by its name.
	if (env.MYCELIUM_REALM) {
		const own = env.MYCELIUM_REALM.trim();
		return isRealmName(own) ? own : undefined;
	}
	const state = env.XDG_STATE_HOME || join(homedir(), ".local", "state");
	try {
		const kept = readFileSync(join(state, "mycelium", "realm"), "utf8").trim();
		if (kept) return isRealmName(kept) ? kept : undefined;
	} catch {
		// No node has run here yet, and the login names no realm.
	}
	return undefined;
}

/**
 * Whether `env` names a realm at all, as {@link realmOf} reads one,
 * though the one named may be no name a socket's file can carry: a
 * guard that fails closed off the mesh asks this, so a malformed name
 * finds no node and refuses, rather than reading as no mesh.
 */
export function realmNamed(env: NodeJS.ProcessEnv = process.env): boolean {
	if (env.MYCELIUM_REALM) return true;
	const state = env.XDG_STATE_HOME || join(homedir(), ".local", "state");
	try {
		return readFileSync(join(state, "mycelium", "realm"), "utf8").trim() !== "";
	} catch {
		return false;
	}
}
