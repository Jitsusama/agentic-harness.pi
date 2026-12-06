/**
 * The soak's model: a local Anthropic-messages endpoint, as the parity
 * suite's is, answering every request from the soak's script without end,
 * so pi's real provider code serialises and parses each turn the host and
 * plain pi take. It answers by the latest soak prompt in the request: a
 * tool's result is acknowledged, a read reads `notes.txt`, a bash turn
 * echoes, a job runs bash in the background, a long turn answers in 120
 * lines, a steer turn runs bash and its steer's words are answered, an
 * abort turn's answer never comes, a summary request whose focus is a
 * compaction turn's is answered with a summary, and anything else is
 * echoed. Every turn's last answer ends in the prompt's tag, which the
 * soak waits for, but an abort's, which ends unanswered. The soak can
 * hold a turn's own answer until it lets it go or the request's client
 * goes, so a steer, an abort or a restart lands while the turn works,
 * as the parity suite holds one. Given a pace, each answer
 * takes a time drawn from it, its words arriving in pieces across that
 * time, each bash command waits a drawn time before it echoes, and a turn
 * has a drawn count of rounds, each before its own answer a tool call,
 * two bash to a read, as a real turn works before it answers. Without one
 * it answers at once, in one piece, bash echoes at once, and a turn is
 * only its own answer. Given somewhere to pass requests on to, as the
 * real-model slice gives it, it answers nothing itself, and a hold takes
 * a turn's first request, since a real model's rounds aren't the
 * script's. It binds 127.0.0.1 and takes no credential.
 */

import {
	createServer,
	type IncomingHttpHeaders,
	type ServerResponse,
} from "node:http";
import { setTimeout as later } from "node:timers/promises";
import { ANSWER_FIRST } from "../../../extensions/job-workflow/answer-first.ts";
import { isRecord } from "../../../lib/internal/record.ts";
import { atMost } from "../../support/processes.ts";
import {
	drawn,
	MOST_ROUNDS,
	type Percentiles,
	PIECE_EVERY_MS,
	piecesOf,
} from "./pace.ts";
import {
	acknowledged,
	asked,
	steeredIn,
	summaryOf,
	type Turn,
	type TurnKind,
} from "./turns.ts";

/** How long answers and tools take and how many rounds a turn has. */
export interface SoakPace {
	/** How long the model takes over each answer, in ms. */
	readonly answer?: Percentiles;
	/** How long each bash command runs, in ms. */
	readonly tool?: Percentiles;
	/** How many rounds a turn has, the model answering once in each. */
	readonly rounds?: Percentiles;
}

/** The turn kinds whose own answer is a tool call, so two rounds. */
const TOOL_KINDS: ReadonlySet<TurnKind> = new Set([
	"read",
	"bash",
	"job",
	"steer",
]);

/** How long a held request may take to arrive. */
const ARRIVAL_DEADLINE_MS = 120_000;

/** Of each three rounds before a turn's own, the one that reads. */
const READS_EVERY = 3;

/** The provider, while it listens. */
export interface SoakProvider {
	readonly endpoint: string;
	/** How many requests it has answered. */
	answered(): number;
	/**
	 * How many of them held a steer last said with the word to answer it
	 * first right behind it (job-workflow's answer-first.ts): one for
	 * each steer a hosted viewer types, and none for plain pi's.
	 */
	toldToAnswerFirst(): number;
	/** Hold the next request for `tag`'s own answer, until released or its client goes. */
	hold(tag: string): void;
	/** Resolves once the request held for `tag` has arrived, failing after `ms`. */
	held(tag: string, ms?: number): Promise<void>;
	/** Let the request held for `tag` be answered. */
	release(tag: string): void;
	close(): Promise<void>;
}

/**
 * Where a request goes in place of the script's answer: on to a real
 * model, its answer streamed back on `response`. `tag` names the turn it
 * is for, or nothing outside the script.
 */
export type PassOn = (
	body: Readonly<Record<string, unknown>>,
	headers: IncomingHttpHeaders,
	response: ServerResponse,
	tag: string | undefined,
) => Promise<void>;

/** A hold the soak armed on one turn's own answer. */
interface Hold {
	taken: boolean;
	readonly arrival: Promise<void>;
	readonly arrived: () => void;
	readonly released: Promise<void>;
	readonly release: () => void;
}

/** What a job's command prints once its moment's wait is over. */
export const JOB_SAYS = "soak job done";

/** What a job turn has bash run in the background: a moment's wait, then words. */
export const JOB = `${atMost(1)} tail -f /dev/null; echo ${JOB_SAYS}`;

/** How many lines a long answer has. */
const LONG_LINES = 120;

/** What a request with no soak prompt in it is answered with. */
const UNSCRIPTED = "soak mock";

/** One content block of a streamed answer. */
type Block =
	| { readonly type: "text"; readonly text: string }
	| {
			readonly type: "tool_use";
			readonly name: string;
			readonly input: Readonly<Record<string, unknown>>;
	  };

/** Listen on a free local port, answering at `pace`, or passing every request `through`. */
export async function soakProvider(
	pace: SoakPace = {},
	through?: PassOn,
): Promise<SoakProvider> {
	let answered = 0;
	let told = 0;
	const holds = new Map<string, Hold>();
	const server = createServer(async (request, response) => {
		let raw = "";
		for await (const chunk of request) raw += String(chunk);
		const body: unknown = JSON.parse(raw);
		const messages: unknown = isRecord(body) ? body.messages : undefined;
		answered += 1;
		const history = Array.isArray(messages) ? messages : [];
		if (toldToAnswerFirst(history)) told += 1;
		const own =
			through === undefined ? ownAnswerOf(history, pace) : firstAskOf(history);
		const hold = own === undefined ? undefined : holds.get(own);
		if (own !== undefined && hold !== undefined && !hold.taken) {
			hold.taken = true;
			hold.arrived();
			await Promise.race([
				hold.released,
				new Promise((gone) => response.on("close", gone)),
			]);
			holds.delete(own);
		}
		// A client that went while its answer was held takes none.
		if (response.destroyed) return;
		if (through !== undefined) {
			const tag = turnSoFar(history)?.turn.tag;
			await through(isRecord(body) ? body : {}, request.headers, response, tag);
			return;
		}
		await stream(
			response,
			answerTo(history, pace),
			answered,
			pace.answer === undefined ? 0 : drawn(pace.answer, drawKeyOf(history)),
		);
	});
	await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
	const address = server.address();
	if (address === null || typeof address === "string")
		throw new Error("The soak provider has no port");
	return {
		endpoint: `http://127.0.0.1:${address.port}`,
		answered: () => answered,
		toldToAnswerFirst: () => told,
		hold: (tag) => {
			holds.set(tag, holdOf());
		},
		held: (tag, ms = ARRIVAL_DEADLINE_MS) => {
			const hold = holds.get(tag);
			if (hold === undefined)
				return Promise.reject(new Error(`Nothing holds ${tag}`));
			return within(hold.arrival, ms, `${tag}'s held request didn't arrive`);
		},
		release: (tag) => {
			holds.get(tag)?.release();
			holds.delete(tag);
		},
		close: async () => {
			for (const hold of holds.values()) hold.release();
			holds.clear();
			server.closeAllConnections();
			await new Promise((done) => server.close(done));
		},
	};
}

/** A hold not yet taken by a request. */
function holdOf(): Hold {
	let arrived = () => {};
	const arrival = new Promise<void>((done) => {
		arrived = done;
	});
	let release = () => {};
	const released = new Promise<void>((done) => {
		release = done;
	});
	return { taken: false, arrival, arrived, released, release };
}

/** `work`, or a failure saying `what` once `ms` pass. */
async function within(
	work: Promise<void>,
	ms: number,
	what: string,
): Promise<void> {
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<never>((_, refuse) => {
		timer = setTimeout(() => refuse(new Error(`${what} in ${ms} ms`)), ms);
	});
	try {
		await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * The tag of the turn whose own answer the request whose messages are
 * `messages` asks for, at `pace`, or nothing when it asks for work
 * before it, for what comes after, or for no soak turn's.
 */
export function ownAnswerOf(
	messages: readonly unknown[],
	pace: SoakPace = {},
): string | undefined {
	if (steeredIn(textOf(lastSaid(messages))) !== undefined) return undefined;
	const sofar = turnSoFar(messages);
	if (sofar === undefined || sofar.turn.kind === "compact") return undefined;
	const own = sofar.round === roundsBefore(sofar.turn, pace.rounds);
	return own ? sofar.turn.tag : undefined;
}

/**
 * The tag of the turn whose first request `messages` are, or nothing for
 * a later one, a steer's or a compaction's: where a hold takes a turn a
 * real model answers, whose rounds the script can't foretell.
 */
export function firstAskOf(messages: readonly unknown[]): string | undefined {
	if (steeredIn(textOf(lastSaid(messages))) !== undefined) return undefined;
	const sofar = turnSoFar(messages);
	if (sofar === undefined || sofar.turn.kind === "compact") return undefined;
	return sofar.round === 0 ? sofar.turn.tag : undefined;
}

/**
 * Whether `messages` end on a steer with the word to answer it first
 * behind it and nothing said since: the request that first carries a
 * steer typed into a turn.
 */
export function toldToAnswerFirst(messages: readonly unknown[]): boolean {
	const at = lastSaidAt(messages);
	if (at < 0 || steeredIn(textOf(messages[at])) === undefined) return false;
	const behind = messages.slice(at + 1);
	return behind.length === 1 && textOf(behind[0]) === ANSWER_FIRST;
}

/** What the request whose messages are `messages` is answered with, at `pace`. */
export function answerTo(
	messages: readonly unknown[],
	pace: SoakPace = {},
): Block {
	const steered = steeredIn(textOf(lastSaid(messages)));
	if (steered !== undefined)
		return { type: "text", text: `steered, ${acknowledged(steered)}` };
	const sofar = turnSoFar(messages);
	if (sofar === undefined) return { type: "text", text: UNSCRIPTED };
	const { turn, round } = sofar;
	if (turn.kind === "compact")
		return { type: "text", text: summaryOf(turn.tag) };
	const runsMs = (key: string) =>
		pace.tool === undefined ? 0 : drawn(pace.tool, `${turn.tag} tool ${key}`);
	const before = roundsBefore(turn, pace.rounds);
	if (round < before) return workFor(turn.tag, round, runsMs(`${round}`));
	const ack = acknowledged(turn.tag);
	if (round > before) return { type: "text", text: `done, ${ack}` };
	return blockFor(turn.kind, turn.tag, ack, runsMs("own"));
}

/** The soak turn `messages` are of, and how many of its tools have answered. */
function turnSoFar(
	messages: readonly unknown[],
):
	| { readonly turn: Pick<Turn, "tag" | "kind">; readonly round: number }
	| undefined {
	const start = lastSaidAt(messages);
	const turn = start < 0 ? undefined : asked(textOf(messages[start]));
	if (turn === undefined) return undefined;
	const round = messages.slice(start + 1).filter(isToolResult).length;
	return { turn, round };
}

/** Where the last message the person said sits in `messages`, or -1 with none. */
function lastSaidAt(messages: readonly unknown[]): number {
	let at = messages.length - 1;
	while (at >= 0 && !said(messages[at])) at -= 1;
	return at;
}

/** The last message the person said in `messages`, or nothing with none. */
function lastSaid(messages: readonly unknown[]): unknown {
	return messages[lastSaidAt(messages)];
}

/** How many rounds of work come before `turn`'s own answer, at `rounds`. */
function roundsBefore(
	turn: Pick<Turn, "tag" | "kind">,
	rounds: Percentiles | undefined,
): number {
	if (rounds === undefined) return 0;
	const total = drawn(rounds, `${turn.tag} rounds`, MOST_ROUNDS);
	return Math.max(0, total - (TOOL_KINDS.has(turn.kind) ? 2 : 1));
}

/** Round `round` of a turn's work: two bash, then a read, over again. */
function workFor(tag: string, round: number, runsMs: number): Block {
	if (round % READS_EVERY === READS_EVERY - 1)
		return { type: "tool_use", name: "read", input: { path: "notes.txt" } };
	return {
		type: "tool_use",
		name: "bash",
		input: { command: `${waitFor(runsMs)}echo soak round ${round} ${tag}` },
	};
}

/**
 * What a request's time is drawn by: the turn it answers and its round,
 * the same on either side of the soak.
 */
function drawKeyOf(messages: readonly unknown[]): string {
	const sofar = turnSoFar(messages);
	if (sofar === undefined) return UNSCRIPTED;
	return `${sofar.turn.tag} answer ${sofar.round}`;
}

function blockFor(
	kind: TurnKind,
	tag: string,
	ack: string,
	runsMs: number,
): Block {
	switch (kind) {
		case "read":
			return { type: "tool_use", name: "read", input: { path: "notes.txt" } };
		case "bash":
			return {
				type: "tool_use",
				name: "bash",
				input: { command: `${waitFor(runsMs)}echo soak bash ${tag}` },
			};
		case "job":
			return {
				type: "tool_use",
				name: "bash",
				input: { command: JOB, background: true },
			};
		case "steer":
			return {
				type: "tool_use",
				name: "bash",
				input: { command: `echo soak steer ${tag}` },
			};
		case "long":
			return {
				type: "text",
				text: [
					...Array.from({ length: LONG_LINES - 1 }, (_, n) => `line ${n + 1}`),
					ack,
				].join("\n"),
			};
		// An abort's answer is held until the turn is aborted; one let go
		// answers as an echo does.
		case "abort":
		case "compact":
		case "echo":
			return { type: "text", text: `heard, ${ack}` };
	}
}

/** A command's wait of `ms` before it goes on, or none for no time. */
function waitFor(ms: number): string {
	return ms === 0 ? "" : `sleep ${(ms / MS_PER_SECOND).toFixed(3)}; `;
}

const MS_PER_SECOND = 1000;

/**
 * Whether a message is one the person said, rather than a tool's result
 * or the word the harness puts behind a line typed into a run
 * (job-workflow's answer-first.ts), which a hosted viewer's steer
 * carries and plain pi's, sent by its client, doesn't.
 */
function said(message: unknown): boolean {
	return (
		isRecord(message) &&
		message.role === "user" &&
		!isToolResult(message) &&
		textOf(message) !== ANSWER_FIRST
	);
}

/** Whether a message carries a tool's result, as Anthropic's API sends one. */
function isToolResult(message: unknown): boolean {
	const content = isRecord(message) ? message.content : undefined;
	return (
		Array.isArray(content) &&
		content.some((part) => isRecord(part) && part.type === "tool_result")
	);
}

/** A message's words: its content, or the text of its parts joined. */
export function textOf(message: unknown): string {
	const content = isRecord(message) ? message.content : undefined;
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((part) =>
			isRecord(part) && typeof part.text === "string" ? part.text : "",
		)
		.join("");
}

/**
 * Stream `block` as Anthropic's server-sent events, as answer `count`,
 * its words in pieces spread across `takesMs`.
 */
async function stream(
	response: ServerResponse,
	block: Block,
	count: number,
	takesMs: number,
): Promise<void> {
	const tool = block.type === "tool_use";
	response.writeHead(200, { "content-type": "text/event-stream" });
	const emit = (data: { type: string } & Record<string, unknown>) =>
		response.write(`event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`);
	emit({
		type: "message_start",
		message: {
			id: `msg_soak_${count}`,
			type: "message",
			role: "assistant",
			model: "mock",
			content: [],
			stop_reason: null,
			stop_sequence: null,
			usage: {
				input_tokens: 100,
				output_tokens: 0,
				cache_creation_input_tokens: 0,
				cache_read_input_tokens: 0,
			},
		},
	});
	emit({
		type: "content_block_start",
		index: 0,
		content_block: tool
			? {
					type: "tool_use",
					id: `call_soak_${count}`,
					name: block.name,
					input: {},
				}
			: { type: "text", text: "" },
	});
	const words = tool ? JSON.stringify(block.input) : block.text;
	const pieces = piecesOf(words, Math.floor(takesMs / PIECE_EVERY_MS));
	const gapMs = takesMs / pieces.length;
	for (const piece of pieces) {
		if (gapMs > 0) await later(gapMs);
		// A client that went away while the answer streamed takes no more.
		if (response.destroyed) return;
		emit({
			type: "content_block_delta",
			index: 0,
			delta: tool
				? { type: "input_json_delta", partial_json: piece }
				: { type: "text_delta", text: piece },
		});
	}
	emit({ type: "content_block_stop", index: 0 });
	emit({
		type: "message_delta",
		delta: {
			stop_reason: tool ? "tool_use" : "end_turn",
			stop_sequence: null,
		},
		usage: { output_tokens: 10 },
	});
	emit({ type: "message_stop" });
	response.end();
}
