/**
 * A line typed into a run, in real pi: what the model is sent with it.
 *
 * pi steers such a line into the run, and on 4 December a model that had
 * one before it made six more tool calls before it answered. So the model
 * is told behind the line to answer it first (job-workflow's
 * answer-first.ts). Here pi's own editor and queue carry the line, and
 * the faux model's requests say what reached it and in which order: the
 * line and that word in one request, whether pi reads every steer at
 * once, as the person's machines are set, or one a step; and both where
 * they stood in the request that follows, so the provider's cache of it
 * holds. A steer an extension sends, as the mesh does a peer's words,
 * comes alone.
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
}

/** What a request says to the model as a user: each such message's words, in order. */
function saidIn(messages: readonly Message[]): string[] {
	return messages
		.filter((message) => message.role === "user")
		.map((message) => contentText(message.content, ""));
}

/**
 * Boots pi with a run under way on the held call, the faux model set to
 * answer twice more, keeping what each of those requests said to it.
 */
async function working(): Promise<{ session: PiSession; sent: string[][] }> {
	vi.spyOn(console, "error").mockImplementation(() => {});
	const session = await bootPi({ extensions: [jobWorkflow, heldTool] });
	pi = session;
	const sent: string[][] = [];
	const answering = (words: string) => (context: { messages: Message[] }) => {
		sent.push(saidIn(context.messages));
		return fauxAssistantMessage(words);
	};
	session.faux.setResponses([
		fauxAssistantMessage(fauxToolCall("held", {})),
		answering("MARK-first reply"),
		answering("MARK-second reply"),
	]);
	await session.prompt(STARTED);
	await screenUntil("the held call to start", () => running);
	return { session, sent };
}

/** Types the line into the run, and waits until pi holds it queued. */
async function typeIntoRun(session: PiSession): Promise<void> {
	await session.prompt(TYPED);
	await screenUntil("pi to hold the typed line", () =>
		session.ctx().hasPendingMessages(),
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
	it("comes with the word to answer it first behind it, where pi reads every steer at once", async () => {
		const { session, sent } = await working();
		session.runtime.session.setSteeringMode("all");
		await typeIntoRun(session);
		finish();
		await screenUntil("the model's next request", () => sent.length > 0);

		expect(sent[0]).toEqual([STARTED, TYPED, ANSWER_FIRST]);
	});

	it("comes with that word in the same request, where pi reads one steer a step", async () => {
		const { session, sent } = await working();
		session.runtime.session.setSteeringMode("one-at-a-time");
		await typeIntoRun(session);
		finish();
		await screenUntil("the model's next request", () => sent.length > 0);

		expect(sent[0]).toEqual([STARTED, TYPED, ANSWER_FIRST]);
	});

	it("stands with that word where they stood, in the request that follows the run", async () => {
		const { session, sent } = await working();
		await typeIntoRun(session);
		finish();
		await screenUntil("the run to end", () => session.ctx().isIdle());
		await session.prompt("MARK-next what now?");
		await screenUntil("the next run's request", () => sent.length > 1);

		expect(sent[1]).toEqual([
			STARTED,
			TYPED,
			ANSWER_FIRST,
			"MARK-next what now?",
		]);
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

		expect(sent[0]).toEqual([STARTED, "MARK-mesh a peer's words"]);
	});
});
