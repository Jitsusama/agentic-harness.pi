import { describe, expect, it } from "vitest";
import {
	parseCompletionSettings,
	settledSideModel,
	withSideModel,
} from "../../../lib/completion/settings.ts";
import {
	runSideCompletion,
	type SideCompletionRequest,
} from "../../../lib/completion/side.ts";
import type {
	CompleteSimple,
	CompletionRegistry,
} from "../../../lib/completion/types.ts";
import type { ConfigLoadResult } from "../../../lib/internal/config/loader.ts";

const named = "fireworks:accounts/fireworks/models/glm-5p3-flash";

/** A load of the package's config holding `sections`. */
function loads(
	sections: Record<string, unknown>,
): () => Promise<ConfigLoadResult> {
	return async () => ({
		ok: true,
		path: "/config.json",
		config: { version: 1, sections },
	});
}

describe("the side model the package's config names", () => {
	it("is read as a provider and a model, split at the first slash", async () => {
		const settled = await settledSideModel(
			loads({ completion: { model: `fireworks/${named}` } }),
		);

		expect(settled).toEqual({
			target: { provider: "fireworks", model: named },
		});
	});

	it("is nothing, said nowhere, when the config names none", async () => {
		expect(await settledSideModel(loads({}))).toEqual({});
	});

	it.each([
		["a name with no provider", { model: "glm-5p3-flash" }],
		["a name that isn't words", { model: 7 }],
		["a section that isn't an object", "fireworks/glm"],
	])("is refused, with why, for %s", async (_what, section) => {
		const settled = await settledSideModel(loads({ completion: section }));

		expect(settled.target).toBeUndefined();
		expect(settled.warning).toContain("completion");
	});

	it("says why when the config can't be read", async () => {
		const settled = await settledSideModel(async () => ({
			ok: false,
			path: "/config.json",
			error: "Could not parse package config at /config.json",
		}));

		expect(settled.target).toBeUndefined();
		expect(settled.warning).toContain("Could not parse");
	});

	it("reads an absent section as no setting", () => {
		expect(parseCompletionSettings(undefined)).toEqual({ ok: true, value: {} });
	});
});

describe("a side completion with a model named in settings", () => {
	const dead = { id: "glm-5.2", provider: "fireworks" };
	const standard = {
		id: "fireworks:accounts/fireworks/models/glm-5p3",
		provider: "fireworks",
	};
	const flash = { id: named, provider: "fireworks" };
	const registry: CompletionRegistry = {
		getAvailable: () => [dead, standard, flash],
		find: (provider, model) =>
			[dead, standard, flash].find(
				(m) => m.provider === provider && m.id === model,
			),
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

	// Since 10 December the first GLM in the proxy's list is GLM 5.3,
	// about eight times Flash's price a call, and the guess by name took
	// it: a setting is what says which cheap model is meant.
	it("asks that model before any guessed by its name", async () => {
		const tried: string[] = [];
		const complete: CompleteSimple = async (model) => {
			tried.push(model.id);
			return {
				content: [{ type: "text", text: "ok" }],
				usage,
				stopReason: "end",
			};
		};

		const request: SideCompletionRequest = { systemPrompt: "s", prompt: "hi" };

		await runSideCompletion(
			registry,
			withSideModel(request, {
				target: { provider: "fireworks", model: named },
			}),
			complete,
		);

		expect(tried).toEqual([named]);
	});

	it("leaves a model the caller named itself alone", () => {
		const request = {
			systemPrompt: "s",
			provider: "anthropic",
			model: "claude",
		};

		expect(
			withSideModel(request, {
				target: { provider: "fireworks", model: named },
			}),
		).toEqual(request);
	});
});
