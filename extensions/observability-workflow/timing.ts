/**
 * Each model call's timing, and each message the person typed, kept in
 * the session's own log as entries the model is never sent.
 *
 * pi's log says when a call's request started and how long it ran, but
 * not when its first token came, nor which user messages were typed
 * rather than sent by an extension, a steer or the mesh (7QEY1S, 12
 * November, for the latency pass). So after each assistant message the
 * log gains a `harness-call` entry, and at each typed message a
 * `harness-typed` one.
 *
 * pi hands an assistant's message_end to extensions before it saves the
 * message, so a call's entry lands just before the message it times,
 * and names it by the request's start, the message's own `timestamp`.
 * A typed entry lands at Enter, before the message it marks; a message
 * typed while a run goes on is saved only when it is delivered, so the
 * entry says how it was queued, and its length to match it by.
 *
 * A prompt passed as the session started is not typed in it, though
 * pi sends it as it sends a typed line: a program that starts a session
 * passes one, and so can a person at a shell, and nothing here tells
 * the two apart. It gets a `harness-start-prompt` entry, so the typed
 * mark says only what was typed in the session. On 7 December 14 of 19
 * typed marks on one room sat on prompts a program had passed. A plain
 * pi is started with its prompts on its command line; a hosted
 * conversation is handed its first words by its host.
 *
 * Nothing in the process reads any of the three back, so all stay
 * behind in the log with the turns they time: a kept view or a
 * rollover leaves out those from before its first kept entry. Held,
 * they cost a long conversation's view 2.1 MB (a 68 MB log with 7,068
 * call entries).
 */

import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI, InputEvent } from "@earendil-works/pi-coding-agent";
import {
	hosted,
	type SessionRef,
	sessionSlot,
} from "../../lib/core/session/index.ts";
import { startPrompts } from "../../lib/internal/session/first-prompt.ts";
import { firstPromptSlot } from "../../lib/internal/session/first-prompt-slot.ts";
import { leaveInParentLog } from "../../lib/internal/session/rollover.ts";

/** The custom type of a model call's timing entry. */
export const CALL_ENTRY = "harness-call";

/** The custom type of the entry marking a typed message. */
export const TYPED_ENTRY = "harness-typed";

/** The custom type of the entry marking a prompt passed at the start. */
export const START_PROMPT_ENTRY = "harness-start-prompt";

/** Where a plain pi keeps what its command line has yet to send on. */
const START_LEFT = "agentic-harness.pi/start-prompts-left";

/** One model call's timing, as its entry keeps it. */
interface CallTiming {
	readonly v: 1;
	/** The request's start, as the assistant message's `timestamp` (ms). */
	readonly of: number;
	/** When the turn began, before the harness prepared the request. */
	readonly turnAt: string;
	/** From the turn's start to the request's: the harness's own share. */
	readonly preparedMs: number;
	/** From the request's start to its first streamed token, when one came. */
	readonly firstTokenMs?: number;
	/** From the request's start to its end, as pi measured it. */
	readonly durationMs?: number;
	readonly stopReason: AssistantMessage["stopReason"];
}

/** A typed message, as its entry keeps it. */
interface Typed {
	readonly v: 1;
	/** When the person pressed Enter. */
	readonly at: string;
	/** Typed in the terminal, or sent by a client over RPC. */
	readonly source: "interactive" | "rpc";
	/** How a message typed mid-run was queued; none when typed idle. */
	readonly queued?: "steer" | "followUp";
	/** The message's length, to match it to the user message saved later. */
	readonly chars: number;
}

/** A prompt passed as the process started, as its entry keeps it. */
interface StartPrompt {
	readonly v: 1;
	/** When pi sent it on. */
	readonly at: string;
	/** The prompt's length, to match it to the user message saved later. */
	readonly chars: number;
}

/** What a plain pi's command line gave it that it has yet to send on. */
interface StartLeft {
	/** Its first prompt: a message, a file's text, or both joined. */
	first: boolean;
	/** The messages after the first, each sent on whole. */
	later: string[];
}

/** A call under way: when its turn began, and its first token. */
interface Under {
	readonly turnAt: number;
	firstTokenAt?: number;
}

/**
 * Keep every model call's timing and every typed message in the log.
 * `argv` is what the process was started with, after its program's
 * name: a prompt among it is marked as the start's when pi sends it on.
 */
export function timeCalls(
	pi: ExtensionAPI,
	argv: readonly string[] = process.argv.slice(2),
): void {
	leaveInParentLog(CALL_ENTRY);
	leaveInParentLog(TYPED_ENTRY);
	leaveInParentLog(START_PROMPT_ENTRY);
	let under: Under | undefined;
	pi.on("turn_start", async () => {
		under = { turnAt: Date.now() };
	});
	pi.on("message_update", async (event) => {
		if (event.message.role === "assistant" && under && !under.firstTokenAt)
			under.firstTokenAt = Date.now();
	});
	pi.on("message_end", async (event) => {
		if (event.message.role !== "assistant" || !under) return;
		pi.appendEntry(CALL_ENTRY, callTiming(event.message, under));
		under = undefined;
	});
	pi.on("input", async (event, ctx) => {
		const now = new Date();
		if (fromStart(event, argv, ctx)) {
			const prompt: StartPrompt = {
				v: 1,
				at: now.toISOString(),
				chars: event.text.length,
			};
			pi.appendEntry(START_PROMPT_ENTRY, prompt);
			return { action: "continue" as const };
		}
		const typed = typedOf(event, now);
		if (typed) pi.appendEntry(TYPED_ENTRY, typed);
		return { action: "continue" as const };
	});
}

/**
 * Whether a message is a prompt its session was started with.
 *
 * A plain pi sends each prompt of its command line once, idle, from
 * its terminal side, before it reads a line from the person. The
 * first is whatever idle line comes first, since pi joins a file's
 * text to it and no argument then holds its words; each one after is
 * a line in the very words of a message not yet sent, and none is
 * looked for once an idle line in other words has come. A line queued
 * under a run is the person's, typed while a start's prompt ran, and
 * leaves the rest still to come. The command line is read as pi reads
 * it (lib/internal/session/first-prompt.ts), so a flag's value is no
 * prompt. What is left to send is kept for the process, since a reload
 * loads this anew with the same command line; and loaded first once a
 * run has started, as by a reload onto it, it looks for none, the
 * start's prompt having had its run.
 *
 * A host's command line is no conversation's. It hands a conversation
 * its first words over RPC, admitted before its extensions load and
 * pending until pi holds them: so one is what comes over RPC meanwhile,
 * and a line typed in its window never is. The conversation is the one
 * `session` names, since pi calls an input hook outside the host's
 * wrapping of its conversation.
 *
 * Two are left wrong. Where pi refused its first prompt, the first
 * idle line typed after is marked in its place; and what was piped in
 * with no prompt on the command line is marked as typed.
 */
function fromStart(
	event: Pick<InputEvent, "source" | "text" | "streamingBehavior">,
	argv: readonly string[],
	session: SessionRef,
): boolean {
	if (hosted()) {
		if (event.source !== "rpc") return false;
		const first = firstPromptSlot(session);
		return first.hasInitialWords === true && !first.ran;
	}
	if (event.source !== "interactive" || event.streamingBehavior) return false;
	const left = sessionSlot<StartLeft>(START_LEFT, undefined, () => {
		if (firstPromptSlot().ran) return { first: false, later: [] };
		const given = startPrompts(argv);
		return { first: given.first, later: [...given.later] };
	});
	if (left.first) {
		left.first = false;
		return true;
	}
	const at = left.later.indexOf(event.text);
	if (at < 0) {
		left.later = [];
		return false;
	}
	left.later.splice(at, 1);
	return true;
}

/** A finished call's timing, from its message and what was seen of it. */
function callTiming(
	message: AssistantMessage,
	seen: { readonly turnAt: number; readonly firstTokenAt?: number },
): CallTiming {
	return {
		v: 1,
		of: message.timestamp,
		turnAt: new Date(seen.turnAt).toISOString(),
		preparedMs: Math.max(0, message.timestamp - seen.turnAt),
		...(seen.firstTokenAt === undefined
			? {}
			: { firstTokenMs: Math.max(0, seen.firstTokenAt - message.timestamp) }),
		...(message.durationMs === undefined
			? {}
			: { durationMs: message.durationMs }),
		stopReason: message.stopReason,
	};
}

/** A message the person typed, or nothing for one an extension sent. */
function typedOf(
	event: Pick<InputEvent, "source" | "text" | "streamingBehavior">,
	now: Date,
): Typed | undefined {
	if (event.source === "extension") return undefined;
	return {
		v: 1,
		at: now.toISOString(),
		source: event.source,
		...(event.streamingBehavior ? { queued: event.streamingBehavior } : {}),
		chars: event.text.length,
	};
}
