import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	isModelGone,
	rememberGoneModels,
} from "../../../lib/completion/gone.ts";
import { runInvestigation } from "../../../lib/completion/investigate.ts";
import { runSideCompletion } from "../../../lib/completion/side.ts";
import type {
	CompleteSimple,
	CompletionRegistry,
} from "../../../lib/completion/types.ts";

const dead = { id: "glm-5.2", provider: "fireworks" };
const flash = { id: "glm-5p3-flash", provider: "fireworks" };
const notDeployed =
	'404 {"error":{"message":"Model not found, inaccessible, and/or not deployed"}}';

const registry: CompletionRegistry = {
	getAvailable: () => [dead, flash],
	find: () => undefined,
	getApiKeyAndHeaders: async () => ({ ok: true, apiKey: "k" }),
};

const usage = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

/** A backend where `dead` answers `deadSays` and every other model answers. */
function backend(tried: string[], deadSays = notDeployed): CompleteSimple {
	return async (model) => {
		tried.push(model.id);
		if (model.id === dead.id) {
			return {
				content: [],
				usage,
				stopReason: "error",
				errorMessage: deadSays,
			};
		}
		return {
			content: [{ type: "text", text: "ok" }],
			usage,
			stopReason: "end",
		};
	};
}

let dir: string;
let file: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "gone-models-"));
	file = join(dir, "gone-models.json");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("a side completion that was told a model is gone", () => {
	// On the Mac from 30 October to 9 December, every advisor review
	// asked two retired models first and got a 404 from each: 59,032
	// failed calls, the same two models every time.
	it("never asks that model again in the same session", async () => {
		const gone = rememberGoneModels(file);
		const tried: string[] = [];

		await runSideCompletion(
			registry,
			{ systemPrompt: "s", prompt: "a", gone },
			backend(tried),
		);
		await runSideCompletion(
			registry,
			{ systemPrompt: "s", prompt: "b", gone },
			backend(tried),
		);

		expect(tried).toEqual(["glm-5.2", "glm-5p3-flash", "glm-5p3-flash"]);
	});

	it("never asks it again in a later session, until the memory runs out", async () => {
		let now = Date.parse("2026-12-11T12:00:00Z");
		const clock = () => now;
		const tried: string[] = [];
		await runSideCompletion(
			registry,
			{
				systemPrompt: "s",
				prompt: "a",
				gone: rememberGoneModels(file, { now: clock }),
			},
			backend(tried),
		);

		const later = rememberGoneModels(file, { now: clock });
		await runSideCompletion(
			registry,
			{ systemPrompt: "s", prompt: "b", gone: later },
			backend(tried),
		);
		now += 25 * 60 * 60 * 1000;
		await runSideCompletion(
			registry,
			{ systemPrompt: "s", prompt: "c", gone: later },
			backend(tried),
		);

		expect(tried).toEqual([
			"glm-5.2",
			"glm-5p3-flash",
			"glm-5p3-flash",
			"glm-5.2",
			"glm-5p3-flash",
		]);
	});

	it("does the same for an investigation", async () => {
		const gone = rememberGoneModels(file);
		const tried: string[] = [];
		const request = { systemPrompt: "s", messages: [], tools: [], maxSteps: 2 };

		await runInvestigation(registry, { ...request, gone }, backend(tried));
		await runInvestigation(registry, { ...request, gone }, backend(tried));

		expect(tried).toEqual(["glm-5.2", "glm-5p3-flash", "glm-5p3-flash"]);
	});

	it("keeps asking a model whose credentials were refused, since a budget's key can change", async () => {
		const gone = rememberGoneModels(file);
		const tried: string[] = [];

		for (const prompt of ["a", "b"]) {
			await runSideCompletion(
				registry,
				{ systemPrompt: "s", prompt, gone },
				backend(tried, "401 unauthorized"),
			);
		}

		expect(tried).toEqual([
			"glm-5.2",
			"glm-5p3-flash",
			"glm-5.2",
			"glm-5p3-flash",
		]);
	});

	it("says which models it passed over when none is left to ask", async () => {
		const gone = rememberGoneModels(file);
		const only: CompletionRegistry = {
			...registry,
			getAvailable: () => [dead],
		};
		await runSideCompletion(
			only,
			{ systemPrompt: "s", prompt: "a", gone },
			backend([]),
		);

		const tried: string[] = [];
		const result = await runSideCompletion(
			only,
			{ systemPrompt: "s", prompt: "b", gone },
			backend(tried),
		);

		expect(tried).toEqual([]);
		expect(result).toMatchObject({ ok: false });
		expect(result.error).toContain("fireworks/glm-5.2");
		expect(result.error).toContain("gone");
	});
});

describe("the memory of gone models", () => {
	it("reads a file it can't parse as nothing remembered, and writes it afresh", () => {
		writeFileSync(file, "not json");
		const gone = rememberGoneModels(file);

		expect(gone.isGone(dead), "a broken file remembers nothing").toBe(false);
		gone.markGone(dead, notDeployed);
		expect(
			rememberGoneModels(file).isGone(dead),
			"the file was written afresh",
		).toBe(true);
	});

	it("keeps what another session remembered when it remembers one of its own", () => {
		rememberGoneModels(file).markGone(dead, notDeployed);
		rememberGoneModels(file).markGone(flash, notDeployed);

		const kept = JSON.parse(readFileSync(file, "utf8")) as Record<
			string,
			unknown
		>;
		expect(Object.keys(kept).sort()).toEqual([
			"fireworks/glm-5.2",
			"fireworks/glm-5p3-flash",
		]);
	});
});

describe("isModelGone", () => {
	it.each([
		notDeployed,
		"404 Not Found",
		'{"error":{"code":"model_not_found"}}',
		"The model `glm-5.2` does not exist",
	])("reads %s as gone", (error) => {
		expect(isModelGone(error), `${error} reads as gone`).toBe(true);
	});

	it.each([
		"401 unauthorized",
		"403 forbidden",
		"429 rate limited",
		"500 internal error",
	])("does not read %s as gone", (error) => {
		expect(isModelGone(error), `${error} does not read as gone`).toBe(false);
	});
});
