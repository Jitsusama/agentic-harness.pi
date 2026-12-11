/**
 * The side model a machine names, so a side completion asks it rather
 * than guessing by a model's name.
 *
 * Without a setting the walk takes the first GLM-shaped model the
 * registry lists, and what comes first is whatever the provider's list
 * puts first: a retired model until 9 December 2026, the standard tier
 * at about eight times the cheap one's price since. So the model is
 * said once in the package's config:
 *
 *     "sections": { "completion": { "model": "PROVIDER/MODEL-ID" } }
 *
 * split at the first slash, since a model's id may hold slashes of its
 * own. A caller that names a model keeps it; the setting only takes the
 * place of the guess. Left out, the guess stands, as before.
 */

import {
	type ConfigLoadResult,
	getSection,
	loadPackageConfig,
	type SectionParse,
} from "../internal/config/loader.ts";
import { isRecord } from "../internal/record.ts";
import type { ModelTarget } from "./resolve.ts";

/** The section of the package's config the setting is in. */
export const COMPLETION_SECTION = "completion";

/** What the section holds. */
export interface CompletionSettings {
	/** The model side completions ask first, as a provider and an id. */
	readonly model?: { readonly provider: string; readonly model: string };
}

/** What a machine's config settles: a side model, or why none is taken. */
export interface SettledSideModel {
	readonly target?: ModelTarget;
	/** Why the config's side model can't be taken, where it named one. */
	readonly warning?: string;
}

/** Read the section, absent or not. */
export const parseCompletionSettings: SectionParse<CompletionSettings> = (
	value,
) => {
	if (value === undefined) return { ok: true, value: {} };
	if (!isRecord(value)) {
		return { ok: false, error: `${COMPLETION_SECTION} must be an object` };
	}
	const { model } = value;
	if (model === undefined) return { ok: true, value: {} };
	const slash = typeof model === "string" ? model.indexOf("/") : -1;
	if (typeof model !== "string" || slash <= 0 || slash === model.length - 1) {
		return {
			ok: false,
			error: `${COMPLETION_SECTION}.model must be a provider and a model id with a slash between, such as anthropic/claude-haiku-5-5`,
		};
	}
	return {
		ok: true,
		value: {
			model: { provider: model.slice(0, slash), model: model.slice(slash + 1) },
		},
	};
};

/**
 * The side model the package's config names, where it names one, and
 * why none is taken where it tried to name one and can't be read.
 */
export async function settledSideModel(
	load: () => Promise<ConfigLoadResult> = loadPackageConfig,
): Promise<SettledSideModel> {
	const loaded = await load();
	if (!loaded.ok) return { warning: loaded.error };
	const section = getSection(
		loaded.config,
		COMPLETION_SECTION,
		parseCompletionSettings,
	);
	if (section.warning !== undefined) {
		return {
			warning: `the ${COMPLETION_SECTION} section of ${loaded.path} is not read: ${section.warning}`,
		};
	}
	const { model } = section.value;
	return model === undefined ? {} : { target: model };
}

/**
 * `request` with the settled side model in place of the guess: where
 * the caller named neither a provider nor a model, and the config
 * names one. Anything else is left as it came.
 */
export function withSideModel<T extends ModelTarget>(
	request: T,
	settled: SettledSideModel,
): T {
	if (request.provider !== undefined || request.model !== undefined) {
		return request;
	}
	if (settled.target === undefined) return request;
	return {
		...request,
		provider: settled.target.provider,
		model: settled.target.model,
	};
}
