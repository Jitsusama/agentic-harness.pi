/**
 * What a session is told of an absence it didn't hear begin: one the
 * machine's word, or the person's own machine, sent it into, and one
 * it started or arrived in.
 */

import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import awayWorkflow from "../../../extensions/away-workflow/index.ts";
import {
	comeBack,
	goAway,
	resetAway,
} from "../../../lib/internal/away/state.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

/** What a run's start hands pi, as far as these cases read it. */
interface RunStart {
	readonly messageType: string;
	readonly systemPromptOptions: { sections: Record<string, string> };
}

const disposers: (() => unknown)[] = [];

/**
 * A session nobody sits at, so nothing of the machine's moves it: each
 * case says the absence itself, as the machine's word would.
 */
function session({ talking = true } = {}) {
	const handlers = new Map<string, Handler[]>();
	// One under way holds a message; one not yet talking holds none.
	const entries: unknown[] = talking ? [{ type: "message", id: "m1" }] : [];
	const pi = {
		events: createEventBus(),
		on: (name: string, handler: Handler) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: () => {},
		registerTool: () => {},
		sendMessage: () => {},
		appendEntry: (customType: string, data: unknown) =>
			entries.push({ type: "custom", customType, data }),
	};
	const ctx = {
		hasUI: false,
		cwd: "/work/live",
		isIdle: () => true,
		sessionManager: {
			getBranch: () => entries,
			getEntries: () => entries,
			getSessionId: () => "live",
		},
		ui: { setStatus: () => {}, notify: () => {} },
	};
	awayWorkflow(pi as unknown as ExtensionAPI);
	const fire = async (name: string, event: unknown = {}) => {
		const answers: unknown[] = [];
		for (const handler of handlers.get(name) ?? [])
			answers.push(await handler(event, ctx));
		return answers;
	};
	disposers.push(() => fire("session_shutdown"));
	/** A run starts: what is said with it, and its prompt's sections. */
	const runStarts = async () => {
		const event: RunStart = {
			messageType: "user",
			systemPromptOptions: { sections: {} },
		};
		const said = (await fire("before_agent_start", event)).flatMap((answer) =>
			isSaid(answer) ? [answer.message.content] : [],
		);
		return {
			said,
			sections: Object.values(event.systemPromptOptions.sections),
		};
	};
	return { fire, runStarts };
}

/** Whether a handler answered with a message for the run. */
function isSaid(answer: unknown): answer is { message: { content: string } } {
	if (typeof answer !== "object" || answer === null) return false;
	if (!("message" in answer)) return false;
	const { message } = answer;
	return (
		typeof message === "object" &&
		message !== null &&
		"content" in message &&
		typeof message.content === "string"
	);
}

beforeEach(() => {
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	resetAway();
});

afterEach(async () => {
	for (const dispose of disposers.splice(0)) await dispose();
	vi.unstubAllEnvs();
	resetAway();
});

describe("a session sent away by another's word", () => {
	// A seat that arrived on another machine on 11 December was told of
	// its trees and its READMEs and nothing of the person being away.
	it("is told so once, as its next run starts", async () => {
		const { fire, runStarts } = session();
		await fire("session_start");
		expect((await runStarts()).said, "nobody has left yet").toEqual([]);

		goAway();
		const first = await runStarts();
		const second = await runStarts();

		expect(first.said).toHaveLength(1);
		expect(first.said[0]).toContain("The user is away");
		expect(first.said[0]).toContain("`Done:`, `Blocked:` or `Waiting:`");
		expect(first.sections, "a prompt under way is left as it was").toEqual([]);
		expect(second.said, "said once").toEqual([]);
	});

	it("is told once that they are back", async () => {
		const { fire, runStarts } = session();
		await fire("session_start");
		goAway();
		await runStarts();

		comeBack();
		const back = await runStarts();

		expect(back.said).toHaveLength(1);
		expect(back.said[0]).toContain("the user is here");
		// The goal, the calls held and what was decided are said beside it
		// and stand: only the one fact is taken back.
		expect(back.said[0]).toContain(
			"This supersedes what was said earlier of whether the user is away.",
		);
		expect((await runStarts()).said, "said once").toEqual([]);
	});

	it("is told again where they leave once more", async () => {
		const { fire, runStarts } = session();
		await fire("session_start");
		goAway();
		await runStarts();
		comeBack();
		await runStarts();

		goAway();
		const again = await runStarts();

		expect(again.said).toHaveLength(1);
		expect(again.said[0]).toContain("The user is away");
	});
});

describe("a session that starts while the person is away", () => {
	it("has it in its prompt, and no message", async () => {
		const { fire, runStarts } = session({ talking: false });
		await fire("session_start");
		goAway();

		const first = await runStarts();

		expect(first.sections).toHaveLength(1);
		expect(first.sections[0]).toContain("The user is away");
		expect(first.said).toEqual([]);
		expect((await runStarts()).sections, "the same bytes each run").toEqual(
			first.sections,
		);
	});
});

describe("a session where nobody left", () => {
	it("is told nothing of away mode, in its prompt or beside it", async () => {
		const { fire, runStarts } = session({ talking: false });
		await fire("session_start");

		const first = await runStarts();

		expect(first.said).toEqual([]);
		expect(first.sections).toEqual([]);
	});
});
