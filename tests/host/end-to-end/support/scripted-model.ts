/**
 * The scripted model every E check runs on, whichever pi serves it: the
 * host's engine registers it in the host's process, and a plain pi
 * opening a hosted conversation's log registers it through
 * scripted-provider.ts. Both take pi-ai's faux provider from the pi
 * built with the host's patches, under one fixed api, so the seal's
 * models.json names it for both.
 *
 * The model reads each turn's transcript rather than playing a fixed
 * list, since one provider answers every conversation a host holds and
 * their turns interleave as the mesh delivers:
 *
 * - told `ping <address>`, it asks that peer `ping` over the mesh;
 * - handed a mesh question saying `ping`, it answers `pong` to it;
 * - handed `pong`, it says `pong heard`;
 * - told `store`, it loads spend, which is deferred, through tool_search,
 *   then asks it for fifty rows, two shown, so the rest are stored under
 *   a handle;
 * - told `query <handle>`, it asks result_query for every stored row;
 * - told `account`, it has bash print what the conversation is billed
 *   and credited as, then commit once and print the commit's message;
 * - told `load <quest>`, it loads that quest;
 * - told `spawn <quest>`, it spawns that quest's session into the
 *   realm's attended host;
 * - told `plain spawn <quest>`, it spawns that quest's session naming
 *   no host, so the spawnHost setting decides where it opens;
 * - told `end <address>`, it loads mesh_end, which is deferred, through
 *   tool_search, then ends that peer;
 * - told `fleet <cwd> <extension>`, it runs two subagents in that folder,
 *   each with that extension loaded and told `whoami`;
 * - told `fleet-carry <cwd> <extension>`, it loads subagent through
 *   tool_search, then runs a background fleet there, one subagent told
 *   `nap` and one `long nap`, so a move lands while it runs;
 * - told `whoami`, it says the pid, node and arguments of the pi it
 *   answers in, which for a subagent is the subagent's own;
 * - told `dawdle`, it has bash run a command that never ends by
 *   itself, so only a Stop ends it;
 * - told `fenced`, it has bash print whether the command may gain
 *   privileges, and the mount namespace it runs in;
 * - told `spin`, it has bash pause by spinning a core, which the
 *   harness's sleep guard refuses;
 * - told `linger`, it has bash run, in the background from the start, a
 *   command that ends by itself a while after the turn does;
 * - told `carry`, it has bash run, in the background from the start, a
 *   command that runs long enough for the session to move under it, then
 *   says a word of its own;
 * - told `go away`, it switches on away mode with a goal whose second
 *   line is `wait a while`, so each run away mode sends back runs a tool;
 * - told `reopen`, it asks quest which lost sessions it would reopen;
 * - asked, as a session being ended, for its necromass, it writes the
 *   line alone;
 * - after any other tool's result, it says `sent`.
 *
 * A host process and a plain pi import this by path, under node's own
 * type stripping, so it holds nothing node can't strip.
 */

import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type {
	ProviderConfig,
	ProviderModelConfig,
} from "@earendil-works/pi-coding-agent";
import { isRecord } from "../../../../lib/internal/record.ts";
import { atMost } from "../../../support/processes.ts";

/** The api the scripted provider answers under, in every pi. */
export const SCRIPTED_API = "sealed-faux";

/** The scripted provider and model a conversation is opened on. */
export const SCRIPTED = { provider: "sealed-faux", id: "faux-1" } as const;

/** A second model of the same provider, answering the same way. */
export const SCRIPTED_TOO = { provider: "sealed-faux", id: "faux-2" } as const;

/** Where the scripted provider says it is, which nothing ever reaches. */
export const SCRIPTED_URL = "http://faux.invalid";

/** The models the scripted provider serves, as models.json lists them. */
export const SCRIPTED_MODELS: ProviderModelConfig[] = [
	SCRIPTED,
	SCRIPTED_TOO,
].map((model) => ({
	id: model.id,
	name: "Scripted",
	reasoning: false,
	input: ["text"],
	contextWindow: 128_000,
	maxTokens: 16_384,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
}));

/** What a conversation is told to store rows under a handle. */
export const STORE = "store";

/** What a conversation is told to say what it is billed and credited as. */
export const ACCOUNT = "account";

/** What a conversation is told to start a tool only a Stop ends. */
export const DAWDLE = "dawdle";

/** What a conversation is told to say whether its commands run fenced. */
export const FENCED = "fenced";

/**
 * What bash runs for `fenced`: the kernel's word on whether the command
 * may gain privileges, and the mount namespace it runs in. The fence's
 * bubblewrap takes away the first and gives the command mounts of its
 * own, the two marks the fence census reads; a command run as it is
 * keeps both. Neither names a socket or a path the fence hides. The
 * time ends it, so no two answers read the same.
 */
const FENCING =
	'grep \'^NoNewPrivs:\' /proc/self/status; echo "mounts: $(readlink /proc/self/ns/mnt)"; echo "at: $(date +%s%N)"';

/** What a conversation is told to try a command a guard refuses. */
export const SPIN = "spin";

/** What bash is asked to run for `spin`, and the sleep guard refuses. */
export const SPINNING = "read -t 1 < /dev/zero";

/**
 * What bash runs for `dawdle`: a follow of a file nothing writes, which
 * never ends by itself. Not a long sleep, which the harness refuses.
 */
export const DAWDLING = "tail -f /dev/null";

/** What a conversation is told to start a tool that ends by itself, after a while. */
export const WAIT_A_WHILE = "wait a while";

/** What that tool prints once it has waited, so its end can be told from a cut. */
export const WAITED = "waited-out";

/**
 * What bash runs for `wait a while`: the endless follow, ended by
 * `timeout` after long enough for a case to act on its neighbour while
 * it runs, then a word its result shows.
 */
export const WAITING = `${atMost(20)} tail -f /dev/null; echo ${WAITED}`;

/** What a conversation is told to leave a background job running past its turn. */
export const LINGER = "linger";

/**
 * What bash runs in the background for `linger`: the endless follow,
 * ended by `timeout` once a case has seen the job outlive its turn, since
 * the harness refuses a long sleep and nothing else is left to stop it.
 */
export const LINGERING = `${atMost(20)} tail -f /dev/null`;

/** What a conversation is told to leave a job running long enough to move it. */
export const CARRY = "carry";

/** What the carried job prints as it ends, so its result can be told apart. */
export const CARRIED_END = "carried-job-ended";

/**
 * What bash runs in the background for `carry`: the endless follow for
 * long enough that a move under way can't wait it out, then a word its
 * result shows.
 */
export const CARRYING = `${atMost(45)} tail -f /dev/null; echo ${CARRIED_END}`;

/** What a conversation is told to leave a job running until its case ends it. */
export const CARRY_ON = "carry on";

/** The file in the command's home whose arrival ends `carry on`'s follow. */
export const CARRY_RELEASE = "carry-released";

/**
 * The follow `carry on` runs: a wait, looking five times a second, for
 * {@link CARRY_RELEASE}, which its case writes once it has seen the
 * command outlive a move. No double quotes, which a session file holds
 * escaped, so its cases still find the command there as it reads.
 */
export const CARRIED_FOLLOW = `until [ -e ~/${CARRY_RELEASE} ]; do sleep 0.2; done`;

/**
 * What bash runs in the background for `carry on`: the follow, so no
 * wait before its release, however slow a loaded builder makes it, can
 * see it end of itself, and then a word its result shows. Released
 * rather than killed, it ends as a plain exit 0, with nothing a signal
 * makes bash print. `timeout` only bounds a follow a failed case leaves.
 */
export const CARRYING_ON = `${atMost(600)} bash -c '${CARRIED_FOLLOW}'; echo ${CARRIED_END}`;

/** The run id of the fleet `fleet-carry` dispatches, so its summary can be found. */
export const CARRIED_FLEET = "e21-fleet";

/** What a subagent is told to end soon, as a move is under way. */
export const NAP = "nap";

/** What a subagent is told to end only well after a move has landed. */
export const LONG_NAP = "long nap";

/**
 * What bash runs for `nap` and `long nap`: the endless follow, ended by
 * `timeout` within a move's time or well past it.
 */
const NAPPING = `${atMost(10)} tail -f /dev/null; echo napped`;
const LONG_NAPPING = `${atMost(50)} tail -f /dev/null; echo napped`;

/** What a conversation is told to list the sessions it would reopen. */
export const REOPEN = "reopen";

/** How many answers the scripted model has in it, more than any check asks. */
const ANSWERS = 200;

/** How many characters each streamed token holds. */
export const TOKEN_SIZE = { min: 2, max: 2 } as const;

/** Fifty rows from SQLite alone, whatever the ledger holds. */
export const FIFTY_ROWS = `SELECT value FROM json_each('${JSON.stringify(
	Array.from({ length: 50 }, (_, at) => at + 1),
)}')`;

/**
 * What bash runs for `account`: the budget and its variable, the
 * session, the commit credit and the host runtime's own tools and pi,
 * then a commit in the conversation's repository and the message it was
 * given. Each variable is printed by name as `NAME: value`, neither read
 * out of `env` nor printed as `NAME=value`: five lines setting variables
 * read as a printing of the environment, whose values the secret scrub
 * hides.
 */
const ACCOUNTING = [
	"printf 'PI_BUDGET: %s\\nE3_KEY: %s\\nPI_SESSION_ID: %s\\nPI_CO_AUTHOR: %s\\n'" +
		' "$PI_BUDGET" "$E3_KEY" "$PI_SESSION_ID" "$PI_CO_AUTHOR"',
	"printf 'AI_PROXY_HEADERS_BIN: %s\\nWORKTRAIL_BIN: %s\\nPI_PACKAGE_DIR: %s\\n'" +
		' "$AI_PROXY_HEADERS_BIN" "$WORKTRAIL_BIN" "$PI_PACKAGE_DIR"',
	"printf 'PI_IMAGE_PROTOCOL: %s\\nPI_TRUE_COLOR: %s\\nPI_HYPERLINKS: %s\\n'" +
		' "$PI_IMAGE_PROTOCOL" "$PI_TRUE_COLOR" "$PI_HYPERLINKS"',
	"git commit --quiet --allow-empty -m 'test(e3): credit this model'",
	"git log -1 --format=%B",
].join("; ");

/** What the scripted model uses of pi-ai's faux provider. */
export interface Faux {
	createFauxCore(options: object): FauxCore;
	fauxAssistantMessage(content: unknown, options?: object): unknown;
	fauxToolCall(name: string, args: object, options?: { id?: string }): unknown;
}

/** A faux provider's core: its streams, and the answers it gives. */
export interface FauxCore {
	readonly api: string;
	readonly stream: unknown;
	readonly streamSimple: NonNullable<ProviderConfig["streamSimple"]>;
	setResponses(responses: readonly unknown[]): void;
}

/** One message of a transcript, as the provider is handed it. */
interface Said {
	readonly role: string;
	readonly content?: unknown;
	readonly toolName?: string;
}

/** A pi module as this uses it: pi's JavaScript carries no types here. */
function piModule<T>(module: unknown): T {
	return module as T;
}

/** pi-ai's faux provider, from the pi `packageDir` names. */
export async function fauxOf(packageDir: string): Promise<Faux> {
	return piModule<Faux>(
		await import(
			pathToFileURL(
				join(
					packageDir,
					"node_modules/@earendil-works/pi-ai/dist/providers/faux.js",
				),
			).href
		),
	);
}

/** The scripted model's core, under its api, answering as it says above. */
export function scriptedCore(faux: Faux): FauxCore {
	const core = faux.createFauxCore({
		api: SCRIPTED_API,
		provider: SCRIPTED.provider,
		models: SCRIPTED_MODELS,
		tokenSize: TOKEN_SIZE,
	});
	core.setResponses(
		Array.from(
			{ length: ANSWERS },
			() => (context: { messages: readonly Said[] }) =>
				answer(faux, context.messages),
		),
	);
	return core;
}

/** A message's words, whatever shape its content takes. */
function wordsOf(message: Said | undefined): string {
	const content = message?.content;
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((part: { type?: string; text?: string }) =>
			part.type === "text" ? (part.text ?? "") : "",
		)
		.join("");
}

/** What a subagent is told, to say which pi it runs in. */
export const WHOAMI = "whoami";

/**
 * The pi this model answers in, as `<pid> <node> <entry> <arguments>`.
 * Read from the process itself: pi sets its title to `pi`, which
 * overwrites what /proc and ps show of its command line.
 */
function ownPi(): string {
	return [process.pid, process.execPath, ...process.argv.slice(1)].join(" ");
}

/** The word to switch on away mode, as `away` with AWAY_GOAL. */
export const GO_AWAY = "go away";

/**
 * The goal GO_AWAY's absence keeps: its second line is the word for a
 * tool that ends by itself, so each run away mode sends back runs one
 * and away mode never stops for want of tool calls.
 */
export const AWAY_GOAL = `keep at it\n${WAIT_A_WHILE}`;

/** What `fleet <cwd> <extension>` says: run two subagents there. */
const FLEET = /^fleet (\S+) (\S+)$/m;

/** What `fleet-carry <cwd> <extension>` says: run a background fleet there. */
const CARRIED = /^fleet-carry (\S+) (\S+)$/m;

/** What `end <address>` says, naming the peer to end. */
const ENDING = /^end ([0-9A-Z]+)$/m;

/** What a session being ended is asked, by mesh_end or its quest's end. */
const ASKED_FOR_NECROMASS = /leave your necromass for the next cell/;

/** The necromass line the model writes when asked for it. */
export const NECROMASS_LINE =
	'necromass: {"learnt": ["scripted"], "undone": []}';

/** Whether `words` hold `told` as a line of its own. */
function toldTo(words: string, told: string): boolean {
	return new RegExp(`^${told}$`, "m").test(words);
}

/**
 * The words of the user messages since the model's last answer, joined:
 * the harness puts its own notes, such as the quest context, beside what
 * was said, so the words to act on needn't be the last of them. Asked
 * again on a turn it already answered, as a carried run's continue may
 * ask, it has nothing new to act on: reading back past its answer ran
 * `carry` twice in h2353 on 27 November.
 */
function latestWords(heard: readonly Said[]): string {
	const said: string[] = [];
	for (const one of [...heard].reverse()) {
		if (one.role !== "user") break;
		said.unshift(wordsOf(one));
	}
	return said.join("\n");
}

/**
 * The words of the turn still running: `latestWords` before the tool
 * calls and results the model has made since, so a second step after
 * tool_search reads what started the turn. A turn the model ended with
 * an answer holds none, as `latestWords` says.
 */
function turnWords(heard: readonly Said[]): string {
	let end = heard.length;
	while (end > 0) {
		const one = heard[end - 1];
		if (one?.role !== "toolResult" && !callsTool(one)) break;
		end -= 1;
	}
	return latestWords(heard.slice(0, end));
}

/** Whether `one` is the model's message calling a tool. */
function callsTool(one: Said | undefined): boolean {
	return (
		one?.role === "assistant" &&
		Array.isArray(one.content) &&
		one.content.some(
			(part: unknown) => isRecord(part) && part.type === "toolCall",
		)
	);
}

/**
 * The scripted model's answer to a transcript. System messages are passed
 * over: the harness appends one when the tool list changes, after
 * tool_search, and a model answers what was said, not that.
 */
function answer(faux: Faux, messages: readonly Said[]): unknown {
	const heard = messages.filter((one) => one.role !== "system");
	const last = heard.at(-1);
	if (last?.role === "toolResult") {
		const told = turnWords(heard);
		const ending = ENDING.exec(told)?.[1];
		if (last.toolName === "tool_search" && toldTo(told, STORE))
			return toolCall(faux, "spend", { query: FIFTY_ROWS, limit: 2 });
		if (last.toolName === "tool_search" && ending)
			return toolCall(faux, "mesh_end", { peer: ending });
		const fleet = FLEET.exec(told);
		if (last.toolName === "tool_search" && fleet?.[1] && fleet[2])
			return fleetOf(faux, fleet[1], fleet[2]);
		const carried = CARRIED.exec(told);
		if (last.toolName === "tool_search" && carried?.[1] && carried[2])
			return carriedFleetOf(faux, carried[1], carried[2]);
		return answerOf(faux, "sent");
	}
	const words = latestWords(heard);
	const delivered =
		/Mesh message \[([0-9a-f]+)\] \(question\)[^\n]*:\n\nping/.exec(words);
	if (delivered?.[1])
		return toolCall(faux, "mesh_send", {
			re: delivered[1],
			intent: "fyi",
			text: "pong",
		});
	if (ASKED_FOR_NECROMASS.test(words)) return answerOf(faux, NECROMASS_LINE);
	if (/Mesh message \[[0-9a-f]+\][^\n]*:\n\npong/.test(words))
		return answerOf(faux, "pong heard");
	const ping = /^ping (\S+)$/m.exec(words);
	if (ping?.[1])
		return toolCall(faux, "mesh_send", {
			to: ping[1],
			intent: "question",
			text: "ping",
		});
	if (toldTo(words, STORE))
		return toolCall(faux, "tool_search", { query: "spend" });
	if (toldTo(words, ACCOUNT))
		return toolCall(faux, "bash", { command: ACCOUNTING });
	if (toldTo(words, WHOAMI)) return answerOf(faux, ownPi());
	if (toldTo(words, DAWDLE))
		return toolCall(faux, "bash", { command: DAWDLING });
	if (toldTo(words, FENCED))
		return toolCall(faux, "bash", { command: FENCING });
	if (toldTo(words, SPIN)) return toolCall(faux, "bash", { command: SPINNING });
	if (toldTo(words, GO_AWAY))
		return toolCall(faux, "away", { goal: AWAY_GOAL });
	if (toldTo(words, WAIT_A_WHILE))
		return toolCall(faux, "bash", { command: WAITING });
	if (toldTo(words, LINGER))
		return toolCall(faux, "bash", { command: LINGERING, background: true });
	if (toldTo(words, CARRY))
		return toolCall(faux, "bash", { command: CARRYING, background: true });
	if (toldTo(words, CARRY_ON))
		return toolCall(faux, "bash", { command: CARRYING_ON, background: true });
	if (toldTo(words, NAP)) return toolCall(faux, "bash", { command: NAPPING });
	if (toldTo(words, LONG_NAP))
		return toolCall(faux, "bash", { command: LONG_NAPPING });
	if (toldTo(words, REOPEN))
		return toolCall(faux, "quest", { action: "reopen-sessions" });
	// subagent is deferred, so it is loaded first, as a model would.
	if (FLEET.test(words) || CARRIED.test(words))
		return toolCall(faux, "tool_search", { query: "subagent" });
	const plainly = /^plain spawn (QEST-[0-9]{8}-[0-9A-Z]{6})$/m.exec(words);
	if (plainly?.[1])
		return toolCall(faux, "quest", { action: "spawn", id: plainly[1] });
	const quest = /^(load|spawn) (QEST-[0-9]{8}-[0-9A-Z]{6})$/m.exec(words);
	if (quest?.[1] === "load")
		return toolCall(faux, "quest", { action: "load", id: quest[2] });
	if (quest?.[1] === "spawn")
		return toolCall(faux, "quest", {
			action: "spawn",
			id: quest[2],
			host: "attended",
		});
	if (ENDING.test(words))
		return toolCall(faux, "tool_search", { query: "mesh_end" });
	const handle = /^query (result-[0-9a-f]{16})$/m.exec(words);
	if (handle?.[1])
		return toolCall(faux, "result_query", {
			handle: handle[1],
			expression: "$[*]",
		});
	return answerOf(faux, "ok");
}

/**
 * A turn that runs a background fleet in `cwd`, each subagent loading
 * `extension`: one that ends soon and one that outlasts a move.
 */
function carriedFleetOf(faux: Faux, cwd: string, extension: string): unknown {
	return toolCall(faux, "subagent", {
		runId: CARRIED_FLEET,
		background: true,
		jobs: [
			{ id: "one", userPrompt: NAP },
			{ id: "two", userPrompt: LONG_NAP },
		].map((job) => ({ ...job, cwd, extraExtensions: [extension] })),
	});
}

/** A turn that runs two subagents in `cwd`, each loading `extension`. */
function fleetOf(faux: Faux, cwd: string, extension: string): unknown {
	return toolCall(faux, "subagent", {
		jobs: ["one", "two"].map((id) => ({
			id,
			cwd,
			userPrompt: WHOAMI,
			extraExtensions: [extension],
		})),
	});
}

/**
 * A turn that says `text` and stops. The stop is said, not left to the
 * faux's default: the host cases take the faux from the pi built with the
 * host's patches, which this script's own tests don't load, and their
 * waits count only an answer that stopped.
 */
function answerOf(faux: Faux, text: string): unknown {
	return faux.fauxAssistantMessage(text, { stopReason: "stop" });
}

/** A turn that calls the tool `name` with `args`. */
function toolCall(faux: Faux, name: string, args: object): unknown {
	return faux.fauxAssistantMessage([faux.fauxToolCall(name, args)], {
		stopReason: "toolUse",
	});
}
