/**
 * The host's own section of the package's config file, `host`: what a
 * person may turn off in the shared hosts, and the variables a launcher
 * gives a pi, which the host holds no name of itself. Read once as a
 * host starts, so a change takes effect at its next restart. A missing file or
 * section leaves every default; one that can't be read is said in the
 * journal and leaves them too, since a host refusing to start over its
 * settings would cost more than a default does.
 */
import {
	getSection,
	loadPackageConfig,
	type SectionParse,
} from "../../lib/internal/config/loader.ts";
import { isRecord } from "../../lib/internal/record.ts";

/** The config file's section the host reads. */
export const HOST_SECTION = "host";

/** What the host's section sets. */
export interface HostSettings {
	/** Give V8's pooled pages back once quiet (engine/quiet-collection.ts); on by default. */
	readonly collectWhenQuiet: boolean;
	/**
	 * The variables a launcher's provider reads its gateway key from, in
	 * the order the host reads its own from them. The host hands each
	 * conversation its key under these and the harness's own; none named
	 * leaves the harness's own alone.
	 */
	readonly keyVariables: readonly string[];
	/**
	 * The variable a launcher says in how it launched a pi, which the
	 * engine writes for each conversation (engine/harness-settings.ts);
	 * none named writes none.
	 */
	readonly launchSettingsVariable?: string;
}

const DEFAULTS: HostSettings = { collectWhenQuiet: true, keyVariables: [] };

/** A name a shell would take for a variable. */
const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

function isVariableName(value: unknown): value is string {
	return typeof value === "string" && VARIABLE_NAME.test(value);
}

/** Parse the host's section, its defaults for none. */
export const parseHostSection: SectionParse<HostSettings> = (value) => {
	if (value === undefined) return { ok: true, value: DEFAULTS };
	if (!isRecord(value)) return { ok: false, error: "must be an object" };
	const collect = value.collectWhenQuiet;
	if (collect !== undefined && typeof collect !== "boolean")
		return {
			ok: false,
			error: "has a collectWhenQuiet that isn't true or false",
		};
	const keys = value.keyVariables;
	if (
		keys !== undefined &&
		!(Array.isArray(keys) && keys.every(isVariableName))
	)
		return {
			ok: false,
			error: "has a keyVariables that isn't a list of variables' names",
		};
	const launch = value.launchSettingsVariable;
	if (launch !== undefined && !isVariableName(launch))
		return {
			ok: false,
			error: "has a launchSettingsVariable that isn't a variable's name",
		};
	return {
		ok: true,
		value: {
			collectWhenQuiet: collect ?? DEFAULTS.collectWhenQuiet,
			keyVariables: keys ?? DEFAULTS.keyVariables,
			...(launch === undefined ? {} : { launchSettingsVariable: launch }),
		},
	};
};

/**
 * What a host says once as it starts of the variables it goes by: the
 * names alone, never a value. `keyVariables` are those the key goes
 * under in every conversation, the harness's own among them
 * (engine/budget-keys.ts). A host told none of a launcher's says what
 * that costs and which setting cures it, since a provider reading its
 * key from a variable the host wasn't told reaches nothing.
 */
export function variablesSaid(
	settings: HostSettings,
	keyVariables: readonly string[],
	path: string,
): string {
	const section = `the ${HOST_SECTION} section of ${path}`;
	const key =
		settings.keyVariables.length > 0
			? `Each conversation's gateway key goes under ${keyVariables.join(", ")}, as ${section} names them.`
			: `Each conversation's gateway key goes under ${keyVariables.join(", ")} alone, since ${section} names no keyVariables: a provider that reads its key from another variable reaches nothing until keyVariables names it.`;
	const launch = settings.launchSettingsVariable
		? `Its launch settings go under ${settings.launchSettingsVariable}.`
		: "No conversation starts with launch settings, since no launchSettingsVariable is named there.";
	return `${key} ${launch}`;
}

/** Read the host's settings from the package's config file at `path`. */
export async function hostSettings(
	report: (said: string) => void,
	path?: string,
): Promise<HostSettings> {
	const loaded = await loadPackageConfig(path);
	if (!loaded.ok) {
		report(`${loaded.error}; the host keeps its defaults`);
		return DEFAULTS;
	}
	const section = getSection(loaded.config, HOST_SECTION, parseHostSection);
	if (section.warning)
		report(
			`The ${HOST_SECTION} section of ${loaded.path} ${section.warning}; the host keeps its defaults`,
		);
	return section.value;
}
