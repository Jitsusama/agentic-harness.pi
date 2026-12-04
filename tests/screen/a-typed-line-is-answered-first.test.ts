/**
 * A line typed into a run, in real pi: what the model is sent with it.
 *
 * pi steers such a line into the run, and on 4 December a model that had
 * one before it made six more tool calls before it answered. So the model
 * is told behind the line to answer it first (job-workflow's
 * answer-first.ts). Here pi's own editor and queue carry the line, and
 * the faux model's requests say what reached it and in which order: the
 * line and that word in one request, whether pi reads every steer at
 * once, as the person's machines are set, or one a step; and every
 * later request opening with the whole of the one before it, in the
 * run, in the next run and after a reload, so the provider's cache of
 * it holds. A steer an extension sends, as the mesh does a peer's
 * words, comes alone.
 */

import {
	contentText,
	fauxAssistantMessage,
	fauxToolCall,
	type Message,
} from "@earendil-works/pi-ai";
import type {
	AgentToolResult,
	ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANSWER_FIRST } from "../../extensions/job-workflow/answer-first.ts";
import jobWorkflow from "../../extensions/job-workflow/index.ts";
import { bootPi, type PiSession, screenUntil } from "./pi-session.ts";

vi.setConfig({ testTimeout: 30_000 });

/** The line the person types into the run. */
const TYPED = "MARK-typed what am I saving?";

/** A second line typed behind it. */
const SECOND = "MARK-second and where?";

let pi: PiSession | undefined;
/** pi, as the extension holding the tool was given it. */
let api: ExtensionAPI | undefined;
/** Whether the held call has started. */
let running = false;
/** Ends the held call. */
let finish: () => void = () => {};

/** A tool whose call runs until the test ends it, so a steer waits on it. */
function heldTool(given: ExtensionAPI): void {
	api = given;
	given.registerTool({
		name: "held",
		label: "held",
		description: "Runs until it is told to stop.",
		parameters: Type.Object({}),
		execute: (_toolCallId, _params, signal) => {
			running = true;
			return new Promise<AgentToolResult<undefined>>((resolve) => {
				const done = () =>
					resolve({
						content: [{ type: "text", text: "held done" }],
						details: undefined,
					});
				finish = done;
				signal?.addEventListener("abort", done, { once: true });
			});
		},
	});
	given.registerTool({
		name: "quick",
		label: "quick",
		description: "Answers at once.",
		parameters: Type.Object({}),
		execute: async () => ({
			content: [{ type: "text", text: "quick done" }],
			details: undefined,
		}),
	});
}

/** What a request says to the model as a user: each such message's words, in order. */
function saidIn(messages: readonly Message[]): string[] {
	return messages
		.filter((message) => message.role === "user")
		.map((message) => contentText(message.content, ""));
}

/** Every message of a request as the provider keys its cache on it: who says what, in order. */
function whole(messages: readonly Message[]): unknown[] {
	return messages.map(({ role, content }) => ({ role, content }));
}

/** What the faux model answers a request with: words, or a call of the quick tool. */
type Answer = string | { readonly calls: "quick" };

/**
 * Boots pi with a run under way on the held call, the faux model set to
 * answer what follows with `answers`, keeping what each of those
 * requests sent it.
 */
async function working(
	answers: readonly Answer[] = ["MARK-first reply", "MARK-second reply"],
): Promise<{ session: PiSession; sent: Message[][] }> {
	vi.spyOn(console, "error").mockImplementation(() => {});
	const session = await bootPi({ extensions: [jobWorkflow, heldTool] });
	pi = session;
	const sent: Message[][] = [];
	const answering = (answer: Answer) => (context: { messages: Message[] }) => {
		sent.push([...context.messages]);
		return fauxAssistantMessage(
			typeof answer === "string" ? answer : fauxToolCall(answer.calls, {}),
		);
	};
	session.faux.setResponses([
		fauxAssistantMessage(fauxToolCall("held", {})),
		...answers.map(answering),
	]);
	await session.prompt(STARTED);
	await screenUntil("the held call to start", () => running);
	return { session, sent };
}

/** Types `lines` into the run, and waits until pi holds each queued. */
async function typeIntoRun(
	session: PiSession,
	...lines: string[]
): Promise<void> {
	const before = session.runtime.session.getSteeringMessages().length;
	for (const line of lines.length > 0 ? lines : [TYPED])
		await session.prompt(line);
	await screenUntil(
		"pi to hold what was typed",
		() =>
			session.runtime.session.getSteeringMessages().length ===
			before + Math.max(lines.length, 1),
	);
}

afterEach(async () => {
	finish();
	await pi?.stop();
	pi = undefined;
	api = undefined;
	running = false;
	vi.restoreAllMocks();
});

/** The prompt the run under way was started with. */
const STARTED = "start the held thing";

describe("a line typed into a run, as the model is sent it", () => {
	it("comes with the word to answer it first behind it, as does each of two, where pi reads every steer at once", async () => {
		const { session, sent } = await working();
		session.runtime.session.setSteeringMode("all");
		await typeIntoRun(session, TYPED, SECOND);
		finish();
		await screenUntil("the model's next request", () => sent.length > 0);

		expect(saidIn(sent[0] ?? [])).toEqual([
			STARTED,
			TYPED,
			ANSWER_FIRST,
			SECOND,
			ANSWER_FIRST,
		]);
	});

	it("comes with that word in the same request, and the second line a step on with its own, where pi reads one steer a step", async () => {
		const { session, sent } = await working();
		session.runtime.session.setSteeringMode("one-at-a-time");
		await typeIntoRun(session, TYPED, SECOND);
		finish();
		await screenUntil("the request a step on", () => sent.length > 1);

		const [first = [], second = []] = sent;
		expect(saidIn(first)).toEqual([STARTED, TYPED, ANSWER_FIRST]);
		expect(saidIn(second)).toEqual([
			STARTED,
			TYPED,
			ANSWER_FIRST,
			SECOND,
			ANSWER_FIRST,
		]);
		expect(whole(second).slice(0, first.length)).toEqual(whole(first));
	});

	// The provider caches a request by everything it opens with, so one
	// that opened otherwise would be paid for again from the line on.
	it("stands with that word where they stood: each later request, in the run and in the next, opens with the whole of the one before", async () => {
		const { session, sent } = await working([
			{ calls: "quick" },
			"MARK-first reply",
			"MARK-second reply",
		]);
		await typeIntoRun(session);
		finish();
		await screenUntil("the run to end", () => session.ctx().isIdle());
		await session.prompt("MARK-next what now?");
		await screenUntil("the next run's request", () => sent.length > 2);

		const [read = [], inRun = [], nextRun = []] = sent;
		expect(saidIn(read)).toEqual([STARTED, TYPED, ANSWER_FIRST]);
		expect(whole(inRun).slice(0, read.length), "in the run").toEqual(
			whole(read),
		);
		expect(whole(nextRun).slice(0, inRun.length), "in the next").toEqual(
			whole(inRun),
		);
		expect(saidIn(nextRun).at(-1)).toBe("MARK-next what now?");
	});

	// A reload starts the extension afresh, with nothing but the session's
	// log to say which lines were typed.
	it("stands with that word where they stood in the request that follows a reload", async () => {
		const { session, sent } = await working();
		await typeIntoRun(session);
		finish();
		await screenUntil("the run to end", () => session.ctx().isIdle());
		await session.type("/reload");
		await session.key("enter");
		await screenUntil("the reload", () =>
			session.onScreen("Reloaded keybindings"),
		);
		await session.prompt("MARK-next what now?");
		await screenUntil("the next run's request", () => sent.length > 1);

		const [before = [], after = []] = sent;
		expect(saidIn(before)).toEqual([STARTED, TYPED, ANSWER_FIRST]);
		expect(whole(after).slice(0, before.length)).toEqual(whole(before));
		expect(saidIn(after).at(-1)).toBe("MARK-next what now?");
	});
});

describe("a steer an extension sends into a run, as the model is sent it", () => {
	it("comes alone", async () => {
		const { session, sent } = await working();
		session.runtime.session.setSteeringMode("all");
		api?.sendUserMessage("MARK-mesh a peer's words", { deliverAs: "steer" });
		await screenUntil("pi to hold the steer", () =>
			session.ctx().hasPendingMessages(),
		);
		finish();
		await screenUntil("the model's next request", () => sent.length > 0);

		expect(saidIn(sent[0] ?? [])).toEqual([
			STARTED,
			"MARK-mesh a peer's words",
		]);
	});
});
