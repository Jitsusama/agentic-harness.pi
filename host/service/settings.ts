/**
 * The host's own section of the package's config file, `host`: what a
 * person may turn off in the shared hosts, and the variables a launcher
 * gives a pi, which the host holds no name of itself. Read once as a
 * host starts, so a change takes effect at its next restart.
 *
 * Each field is read alone: one the host can't take is said in the
 * journal and keeps its default, and the rest are read, so a slip in
 * one never costs a conversation the key variables beside it. A file
 * that can't be read leaves every default and is said with what that
 * costs. The host starts either way: one refusing to start would end
 * every conversation it holds, where one told no variable still serves
 * each provider that reads the harness's own.
 */
import { loadPackageConfig } from "../../lib/internal/config/loader.ts";
import { packageConfigPath } from "../../lib/internal/paths.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { namesACredential } from "../../lib/internal/secrets/secrets.ts";
import { keyVariablesOf, OWN_KEY_VARIABLE } from "../engine/budget-keys.ts";
import { type GatewayKey, gatewayKey } from "./gateway-key.ts";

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

/** What the harness's own variables start with, which no launcher's may. */
const OWN_PREFIX = "PI_";

/** Variables every command leans on, which the host must never write over. */
const LEANT_ON: ReadonlySet<string> = new Set(["PATH", "HOME"]);

/** What the section gave, and each field of it the host couldn't take. */
interface SectionRead {
	readonly settings: HostSettings;
	/** Each refusal, as the words that follow "The host section of FILE". */
	readonly refused: readonly string[];
}

/**
 * Why `name` can't be a variable the gateway key goes under, or nothing
 * where it can. The key is written under each such name in every
 * conversation, request and subagent, so one the harness gives another
 * meaning is refused, and so is one whose name doesn't say it holds a
 * credential, since the scrubber judges a credential by its name.
 */
function keyRefusal(name: string): string | undefined {
	if (!VARIABLE_NAME.test(name)) return "isn't a variable's name";
	if (name.startsWith(OWN_PREFIX))
		return "is one of the harness's own variables";
	if (!namesACredential(name))
		return "doesn't say by its name that it holds a credential (as one ending _KEY or TOKEN does), so its value would go unscrubbed from what a command prints";
	return undefined;
}

/** The key variables `value` names that the host can take, in their order, each once. */
function keyVariablesIn(value: unknown, refused: string[]): readonly string[] {
	if (value === undefined) return DEFAULTS.keyVariables;
	if (!Array.isArray(value)) {
		refused.push("has a keyVariables that isn't a list of variables' names");
		return DEFAULTS.keyVariables;
	}
	const taken: string[] = [];
	for (const name of value) {
		// The harness's own is a key variable whatever is named.
		if (name === OWN_KEY_VARIABLE) continue;
		const why =
			typeof name === "string" ? keyRefusal(name) : "isn't a variable's name";
		if (why !== undefined)
			refused.push(
				`names ${JSON.stringify(name)} in keyVariables, which ${why}`,
			);
		else if (typeof name === "string" && !taken.includes(name))
			taken.push(name);
	}
	return taken;
}

/**
 * Why `name` can't be the variable launch settings are written under, or
 * nothing where it can. The engine writes it after a conversation's own
 * launch, so a name that means something else would be written over.
 */
function launchRefusal(
	name: unknown,
	keyVariables: readonly string[],
): string | undefined {
	if (typeof name !== "string" || !VARIABLE_NAME.test(name))
		return "isn't a variable's name";
	if (name.startsWith(OWN_PREFIX))
		return "is one of the harness's own variables";
	if (LEANT_ON.has(name)) return "is a variable every command leans on";
	if (keyVariables.includes(name)) return "is named in keyVariables too";
	if (namesACredential(name))
		return "says by its name that it holds a credential, which launch settings aren't";
	return undefined;
}

/** Read the host's section field by field: its defaults for none, and for each field refused. */
export function readHostSection(value: unknown): SectionRead {
	if (value === undefined) return { settings: DEFAULTS, refused: [] };
	if (!isRecord(value))
		return { settings: DEFAULTS, refused: ["must be an object"] };
	const refused: string[] = [];
	const collect = value.collectWhenQuiet;
	if (collect !== undefined && typeof collect !== "boolean")
		refused.push("has a collectWhenQuiet that isn't true or false");
	const keyVariables = keyVariablesIn(value.keyVariables, refused);
	const launch = value.launchSettingsVariable;
	const why =
		launch === undefined ? undefined : launchRefusal(launch, keyVariables);
	if (why !== undefined)
		refused.push(
			`names ${JSON.stringify(launch)} as its launchSettingsVariable, which ${why}`,
		);
	return {
		settings: {
			collectWhenQuiet:
				typeof collect === "boolean" ? collect : DEFAULTS.collectWhenQuiet,
			keyVariables,
			...(typeof launch === "string" && why === undefined
				? { launchSettingsVariable: launch }
				: {}),
		},
		refused,
	};
}

/**
 * What a host says once as it starts of the variables it goes by: the
 * names alone, never a value. `keyVariables` are those the key goes
 * under in every conversation, the harness's own among them
 * (engine/budget-keys.ts). A host told none of a launcher's says what
 * that costs and which setting cures it. It can't say such a provider
 * gets nothing: a variable the host's own environment holds reaches
 * each conversation as it was when the host started, which works until
 * that key lapses.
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
			: `Each conversation's gateway key goes under ${keyVariables.join(", ")} alone, since ${section} names no keyVariables. A provider that reads its key from another variable gets none from this host: it sends whatever the host's own environment held under that variable when the host started, never renewed, or nothing. Name the variable in keyVariables and restart the host.`;
	const launch = settings.launchSettingsVariable
		? `Its launch settings go under ${settings.launchSettingsVariable}.`
		: "The host writes no conversation's launch settings, since no launchSettingsVariable is named there: one a launcher wrote for the host itself reaches every conversation unchanged.";
	return `${key} ${launch}`;
}

/** Read the host's settings from the package's config file at `path`. */
export async function hostSettings(
	report: (said: string) => void,
	path?: string,
): Promise<HostSettings> {
	const loaded = await loadPackageConfig(path);
	if (!loaded.ok) {
		report(
			`${loaded.error}; the host keeps its defaults, so it is told none of a launcher's variables`,
		);
		return DEFAULTS;
	}
	if (loaded.strays?.includes(HOST_SECTION))
		report(
			`${loaded.path} holds a ${HOST_SECTION} section beside sections rather than in it, where nothing reads it; move it inside sections`,
		);
	const { settings, refused } = readHostSection(
		loaded.config.sections[HOST_SECTION],
	);
	for (const why of refused)
		report(
			`The ${HOST_SECTION} section of ${loaded.path} ${why}; the host keeps its default for that and reads the rest`,
		);
	return settings;
}

/** What a host starts on of its settings, each part from the one reading. */
export interface HostStart {
	readonly settings: HostSettings;
	/** What the service takes of them (run.ts): spread into its options. */
	readonly service: { readonly keyVariables: readonly string[] };
	/** What the engine takes of them (engine/contract.ts): spread into its options. */
	readonly engine: {
		readonly key: GatewayKey;
		readonly collectWhenQuiet: boolean;
		readonly launchSettingsVariable?: string;
	};
}

/**
 * Read the host's settings as it starts and say once, in the journal,
 * the names it goes by. The service, the host's own key and the engine
 * each take their part from this one reading, so none can go by a name
 * the others weren't told.
 */
export async function hostStart(options: {
	readonly env: NodeJS.ProcessEnv;
	readonly report: (said: string) => void;
	/** The config file, for tests; the package's own under `env` otherwise. */
	readonly path?: string;
}): Promise<HostStart> {
	const { env, report } = options;
	const path = options.path ?? packageConfigPath(env);
	const settings = await hostSettings(report, path);
	report(variablesSaid(settings, keyVariablesOf(settings.keyVariables), path));
	const { keyVariables, collectWhenQuiet, launchSettingsVariable } = settings;
	return {
		settings,
		service: { keyVariables },
		engine: {
			key: gatewayKey({ env, keyVariables }),
			collectWhenQuiet,
			...(launchSettingsVariable === undefined
				? {}
				: { launchSettingsVariable }),
		},
	};
}
