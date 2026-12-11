import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rememberGoneModels } from "../../../lib/completion/gone.ts";
import { runInvestigation } from "../../../lib/completion/investigate.ts";
import { runSideCompletion } from "../../../lib/completion/side.ts";
import { sayingOnce } from "../../../lib/completion/told.ts";
import type {
	CompleteSimple,
	CompletionRegistry,
} from "../../../lib/completion/types.ts";

const told = {
	id: "fireworks:accounts/fireworks/models/glm-5p3-flash",
	provider: "fireworks",
};
const guessed = { id: "glm-5.2", provider: "fireworks" };
const opus = { id: "claude-opus", provider: "anthropic" };
const notDeployed =
	'404 {"error":{"message":"Model not found, inaccessible, and/or not deployed"}}';

const usage = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

/** A registry listing `models`, finding each by provider and id. */
function listing(...models: (typeof told)[]): CompletionRegistry {
	return {
		getAvailable: () => models,
		find: (provider, id) =>
			models.find((m) => m.provider === provider && m.id === id),
		getApiKeyAndHeaders: async () => ({ ok: true, apiKey: "k" }),
	};
}

/** A backend where each model in `gone` answers 404 and the rest answer. */
function backend(...gone: string[]): CompleteSimple {
	return async (model) =>
		gone.includes(model.id)
			? { content: [], usage, stopReason: "error", errorMessage: notDeployed }
			: { content: [{ type: "text", text: "ok" }], usage, stopReason: "end" };
}

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "told-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("a side completion told to use a model that turns out gone", () => {
	it("says so once, naming the model, and asks the next", async () => {
		const said: string[] = [];
		const gone = rememberGoneModels(join(dir, "gone.json"));
		const request = {
			systemPrompt: "s",
			prompt: "hi",
			provider: told.provider,
			model: told.id,
			current: opus,
			gone,
			onNotice: (text: string) => said.push(text),
		};

		const first = await runSideCompletion(
			listing(told, opus),
			request,
			backend(told.id),
		);
		await runSideCompletion(listing(told, opus), request, backend(told.id));

		expect(first.model).toBe("claude-opus");
		expect(said).toHaveLength(1);
		expect(said[0]).toContain(`fireworks/${told.id}`);
		expect(said[0]).toContain("gone");
	});

	it("says so when the model isn't among those the session can reach", async () => {
		const said: string[] = [];

		await runSideCompletion(
			listing(opus),
			{
				systemPrompt: "s",
				provider: told.provider,
				model: told.id,
				current: opus,
				onNotice: (text) => said.push(text),
			},
			backend(),
		);

		expect(said).toHaveLength(1);
		expect(said[0]).toContain(`fireworks/${told.id}`);
		expect(said[0]).toContain("not among");
	});

	it("says nothing of a model it only guessed", async () => {
		const said: string[] = [];

		await runSideCompletion(
			listing(guessed, opus),
			{ systemPrompt: "s", current: opus, onNotice: (text) => said.push(text) },
			backend(guessed.id),
		);

		expect(said).toEqual([]);
	});

	it("says so for an investigation too", async () => {
		const said: string[] = [];

		await runInvestigation(
			listing(told, opus),
			{
				systemPrompt: "s",
				messages: [],
				tools: [],
				maxSteps: 1,
				provider: told.provider,
				model: told.id,
				current: opus,
				onNotice: (text) => said.push(text),
			},
			backend(told.id),
		);

		expect(said).toHaveLength(1);
		expect(said[0]).toContain(`fireworks/${told.id}`);
	});
});

describe("sayingOnce", () => {
	it("passes each notice on the first time alone", () => {
		const heard: string[] = [];
		const say = sayingOnce(new Set(), (text) => heard.push(text));

		say("a");
		say("b");
		say("a");

		expect(heard).toEqual(["a", "b"]);
	});
});
