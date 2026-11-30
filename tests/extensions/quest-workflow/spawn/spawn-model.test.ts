import { describe, expect, it } from "vitest";
import {
	type ModelSource,
	modelWords,
	type NamedModel,
	spawnModelOf,
} from "../../../../extensions/quest-workflow/verbs/spawn-model.ts";

const opus = { provider: "anthropic", id: "claude-opus-5-5" };
const fable = { provider: "fable", id: "fable-5.2" };
const sharedOnRouter = { provider: "router", id: "claude-opus-5-5" };
const unkeyed = { provider: "nowhere", id: "quiet-1" };
const slashed = { provider: "router", id: "meta/llama-9" };

/** A registry holding `all`, of which `available` have credentials. */
function registry(
	all: readonly NamedModel[],
	available: readonly NamedModel[] = all,
): ModelSource {
	return { getAll: () => all, getAvailable: () => available };
}

const models = registry(
	[opus, fable, sharedOnRouter, unkeyed, slashed],
	[opus, fable, sharedOnRouter, slashed],
);
const current = { model: opus, thinkingLevel: "high" };

/** The model `asked` resolves to, failing the test on a refusal. */
function chosen(asked: Parameters<typeof spawnModelOf>[0]) {
	const result = spawnModelOf(asked, models, current);
	if (!result.ok) throw new Error(result.refusal);
	return result;
}

/** The refusal `asked` gets, failing the test when it resolves. */
function refusal(asked: Parameters<typeof spawnModelOf>[0]): string {
	const result = spawnModelOf(asked, models, current);
	if (result.ok) throw new Error(`resolved to ${modelWords(result)}`);
	return result.refusal;
}

describe("spawnModelOf", () => {
	it("runs a spawn that names nothing on the asking session's model, saying nothing of it", () => {
		const result = chosen({});
		expect(modelWords(result)).toBe("anthropic/claude-opus-5-5:high");
		expect(result.said).toBeUndefined();
	});

	it("runs the model named as provider/id, at the asking session's level", () => {
		const result = chosen({ model: "fable/fable-5.2" });
		expect(modelWords(result)).toBe("fable/fable-5.2:high");
		expect(result.said).toBe(
			"It runs on fable/fable-5.2 at high thinking, as the spawn named.",
		);
	});

	it("finds a model by an id only one provider with credentials has", () => {
		expect(modelWords(chosen({ model: "fable-5.2" }))).toBe(
			"fable/fable-5.2:high",
		);
	});

	it("takes the level from thinking, or from the model's :level ending", () => {
		expect(modelWords(chosen({ model: "fable-5.2", thinking: "low" }))).toBe(
			"fable/fable-5.2:low",
		);
		expect(modelWords(chosen({ model: "fable/fable-5.2:xhigh" }))).toBe(
			"fable/fable-5.2:xhigh",
		);
	});

	it("changes only the level when thinking alone is named", () => {
		const result = chosen({ thinking: "minimal" });
		expect(modelWords(result)).toBe("anthropic/claude-opus-5-5:minimal");
		expect(result.said).toContain("at minimal thinking");
	});

	it("reads an id holding a slash of its own", () => {
		expect(modelWords(chosen({ model: "meta/llama-9" }))).toBe(
			"router/meta/llama-9:high",
		);
		expect(modelWords(chosen({ model: "router/meta/llama-9" }))).toBe(
			"router/meta/llama-9:high",
		);
	});

	it("refuses an id several providers have, naming each", () => {
		const said = refusal({ model: "claude-opus-5-5" });
		expect(said).toContain("2 providers have");
		expect(said).toContain("anthropic/claude-opus-5-5");
		expect(said).toContain("router/claude-opus-5-5");
		expect(said).toContain("Nothing was opened.");
	});

	it("refuses a model no provider with credentials here has", () => {
		expect(refusal({ model: "nowhere/quiet-1" })).toContain(
			"no provider of it has credentials on this machine",
		);
	});

	it("refuses a model nothing here knows", () => {
		expect(refusal({ model: "anthropic/claude-opus-9" })).toContain(
			'No model "anthropic/claude-opus-9" is known here',
		);
	});

	it("refuses a thinking level pi doesn't take", () => {
		expect(refusal({ model: "fable-5.2", thinking: "huge" })).toContain(
			'not "huge"',
		);
	});

	it("refuses a model with a command, which names its own", () => {
		expect(refusal({ model: "fable-5.2", command: "pi" })).toContain(
			"can't go with command",
		);
		expect(refusal({ thinking: "low", command: "pi" })).toContain(
			"can't go with command",
		);
	});

	it("refuses a level with no model to carry it, rather than dropping it", () => {
		const result = spawnModelOf({ thinking: "low" }, models, {});
		expect(result).toMatchObject({ ok: false });
		if (result.ok) return;
		expect(result.refusal).toContain("name model too");
	});
});
