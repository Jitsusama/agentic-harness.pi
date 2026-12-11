/**
 * `ask` in a session started with no person: refused, whatever it
 * recommends, with nothing taken as decided.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ask from "../../../extensions/ask-workflow/index.ts";
import {
	comeBack,
	goAway,
	resetAway,
} from "../../../lib/internal/away/state.ts";
import {
	forgetNoPerson,
	learnNoPerson,
	NO_PERSON,
} from "../../../lib/internal/session/no-person.ts";

interface Tool {
	execute: (
		id: string,
		params: unknown,
		signal: undefined,
		onUpdate: undefined,
		ctx: unknown,
	) => Promise<{ content: { type: string; text: string }[] }>;
}

const QUESTION = {
	id: "scope",
	prompt: "Which scope?",
	recommended: "large",
	options: [
		{ value: "small", label: "Small" },
		{ value: "large", label: "Large" },
	],
};

async function asked(hasUI: boolean): Promise<string> {
	let tool: Tool | undefined;
	const pi = {
		on: () => undefined,
		registerTool: (definition: Tool) => {
			tool = definition;
		},
	};
	ask(pi as unknown as ExtensionAPI);
	const result = await tool?.execute(
		"t1",
		{ questions: [QUESTION] },
		undefined,
		undefined,
		{ hasUI },
	);
	return result?.content[0]?.text ?? "";
}

beforeEach(async () => {
	resetAway();
	forgetNoPerson();
	await learnNoPerson(
		{ MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" },
		async () => true,
	);
});

afterEach(() => {
	forgetNoPerson();
	resetAway();
});

describe("ask in a session started with no person", () => {
	it("is refused at a window, saying nobody is there and what to do", async () => {
		expect(await asked(true)).toContain(NO_PERSON);
	});

	it("is refused with no window the same way", async () => {
		expect(await asked(false)).toContain(NO_PERSON);
	});

	it("takes no recommendation as a decision while an absence stands", async () => {
		goAway();

		const text = await asked(true);

		expect(text).toContain(NO_PERSON);
		expect(text).not.toContain("took your recommendation");
		expect(comeBack()?.decided ?? []).toEqual([]);
	});
});
