/**
 * The model and thinking level a spawn names for its new session,
 * resolved before anything starts. Naming neither, the session runs on
 * the asking one's. A model is named as provider/id, or by an id only
 * one provider with credentials here has; one unknown, without
 * credentials, or that several providers have, is refused, since a pi
 * started on it exits at once and the spawn would answer for a session
 * already dead (WCJQSG a63a6954: two of its starts were lost so).
 */

import {
	isThinkingLevel,
	THINKING_LEVELS,
} from "../../../lib/thinking/index.ts";

/** A model as a spawn carries it. */
export interface NamedModel {
	readonly provider: string;
	readonly id: string;
}

/** Where the models a spawn may name are read from: pi's model registry. */
export interface ModelSource {
	getAll(): readonly NamedModel[];
	getAvailable(): readonly NamedModel[];
}

/** What a spawn asked for, of the parameters it was called with. */
export interface ModelAsked {
	readonly model?: string;
	readonly thinking?: string;
	readonly command?: string;
}

/** The asking session's own model and thinking level. */
export interface ModelCurrent {
	readonly model?: NamedModel;
	readonly thinkingLevel?: string;
}

/** The model a spawn's session runs on, and the words saying so when named. */
export type SpawnModel =
	| {
			readonly ok: true;
			readonly model?: NamedModel;
			readonly thinkingLevel?: string;
			readonly said?: string;
	  }
	| { readonly ok: false; readonly refusal: string };

/** How many providers' names a refusal of a shared id lists. */
const PROVIDERS_NAMED = 8;

/**
 * The model and level `asked` names, resolved against `models`, or the
 * asking session's where it names neither; refused, starting nothing,
 * when either can't be run.
 */
export function spawnModelOf(
	asked: ModelAsked,
	models: ModelSource,
	current: ModelCurrent,
): SpawnModel {
	const given = asked.model?.trim() || undefined;
	const thinking = asked.thinking?.trim() || undefined;
	if (given === undefined && thinking === undefined) {
		return { ok: true, ...current };
	}
	if (asked.command?.trim()) {
		return {
			ok: false,
			refusal:
				"model and thinking can't go with command, which starts what it says; name them in it (pi --model provider/id:level), or leave command out. Nothing was opened.",
		};
	}
	const [name, suffix] = splitLevel(given);
	const level = thinking ?? suffix;
	if (level !== undefined && !isThinkingLevel(level)) {
		return {
			ok: false,
			refusal: `thinking is one of ${THINKING_LEVELS.join(", ")}, not "${level}". Nothing was opened.`,
		};
	}
	const model = name === undefined ? current.model : undefined;
	const found = name === undefined ? undefined : resolved(name, models);
	if (found !== undefined && "refusal" in found) {
		return { ok: false, refusal: found.refusal };
	}
	const runs = found?.model ?? model;
	// The level rides on the model as provider/id:level, the one form every
	// way of starting reads, so with no model there is nothing to carry it.
	if (runs === undefined) {
		return {
			ok: false,
			refusal:
				"This session runs on no model to carry a thinking level; name model too. Nothing was opened.",
		};
	}
	const thinkingLevel = level ?? current.thinkingLevel;
	return {
		ok: true,
		model: runs,
		...(thinkingLevel ? { thinkingLevel } : {}),
		said: `It runs on ${runs.provider}/${runs.id}${thinkingLevel ? ` at ${thinkingLevel} thinking` : ""}, as the spawn named.`,
	};
}

/**
 * The model as `pi --model` takes it, as `anthropic/claude-opus-5-5:high`;
 * undefined when there is none to carry.
 */
export function modelWords(
	chosen: Extract<SpawnModel, { ok: true }>,
): string | undefined {
	const { model, thinkingLevel } = chosen;
	if (!model) return undefined;
	const named = `${model.provider}/${model.id}`;
	return thinkingLevel ? `${named}:${thinkingLevel}` : named;
}

/** `given` and the thinking level its `:level` ending names, if it has one. */
function splitLevel(
	given: string | undefined,
): [string | undefined, string | undefined] {
	if (given === undefined) return [undefined, undefined];
	const colon = given.lastIndexOf(":");
	if (colon <= 0) return [given, undefined];
	const level = given.slice(colon + 1);
	return isThinkingLevel(level)
		? [given.slice(0, colon), level]
		: [given, undefined];
}

/**
 * The one model with credentials here that `name` names, as provider/id
 * or, failing that, as an id alone; or why none can be started.
 */
function resolved(
	name: string,
	models: ModelSource,
): { model: NamedModel } | { refusal: string } {
	const available = matching(name, models.getAvailable());
	const [only, ...more] = available;
	if (only !== undefined && more.length === 0) return { model: only };
	if (only !== undefined) {
		const named = available
			.slice(0, PROVIDERS_NAMED)
			.map((model) => `${model.provider}/${model.id}`);
		const others =
			available.length > PROVIDERS_NAMED
				? ` and ${available.length - PROVIDERS_NAMED} more`
				: "";
		return {
			refusal: `"${name}" is a model ${available.length} providers have: ${named.join(", ")}${others}. Name one as provider/id. Nothing was opened.`,
		};
	}
	const known = matching(name, models.getAll());
	if (known.length > 0) {
		return {
			refusal: `"${name}" is known here, but no provider of it has credentials on this machine, so a pi started on it couldn't run. Nothing was opened.`,
		};
	}
	return {
		refusal: `No model "${name}" is known here; name one as provider/id. Nothing was opened.`,
	};
}

/**
 * The models `name` names: as provider/id where that is one, else by
 * id alone, since an id may hold a slash of its own.
 */
function matching(name: string, models: readonly NamedModel[]): NamedModel[] {
	const slash = name.indexOf("/");
	if (slash > 0) {
		const provider = name.slice(0, slash);
		const id = name.slice(slash + 1);
		const exact = models.filter(
			(model) => model.provider === provider && model.id === id,
		);
		if (exact.length > 0) return exact;
	}
	return models.filter((model) => model.id === name);
}
