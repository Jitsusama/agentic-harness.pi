/**
 * The interceptor's one setting: the workspace the machine's node
 * reads Slack for, as the node names it in a unit.
 *
 * Nothing on a machine tells that name, and the node matches a unit
 * byte for byte, so it is said once in the package's config:
 *
 *     "sections": { "slack-read-interceptor": { "workspace": "NAME" } }
 *
 * Left out, the interceptor does nothing, and says nothing. Written
 * where it can't be taken (a name that is no one part of a unit, a
 * section beside `sections`, a config that won't load), the window
 * is told as a session starts.
 */

import {
	type ConfigLoadResult,
	getSection,
	loadPackageConfig,
	type SectionParse,
} from "../../lib/internal/config/loader.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { isWorkspace } from "./reads.ts";

/** The section of the package's config the setting is in. */
export const SETTINGS_SECTION = "slack-read-interceptor";

/** What the section holds. */
export interface SlackReadSettings {
	/** The workspace, as the machine's node names it in a unit. */
	readonly workspace?: string;
}

/** Read the section, absent or not. */
export const parseSlackReadSettings: SectionParse<SlackReadSettings> = (
	value,
) => {
	if (value === undefined) return { ok: true, value: {} };
	if (!isRecord(value)) {
		return { ok: false, error: `${SETTINGS_SECTION} must be an object` };
	}
	const { workspace } = value;
	if (workspace === undefined) return { ok: true, value: {} };
	if (typeof workspace !== "string" || !isWorkspace(workspace)) {
		return {
			ok: false,
			error: `${SETTINGS_SECTION}.workspace must be one part of a unit: letters, digits, dots, dashes and underscores, opening with a letter or a digit`,
		};
	}
	return { ok: true, value: { workspace } };
};

/** What a machine's config settles: a workspace, or why none is taken. */
export interface Settled {
	readonly workspace?: string;
	/** What the window is told, where the config's workspace can't be taken. */
	readonly warning?: string;
}

/** What the window is told where the config gives no workspace it wrote. */
function warned(why: string): Settled {
	return {
		warning: `Slack read interceptor: ${why}; no Slack thread is watched.`,
	};
}

/**
 * The workspace the package's config names, where it names one, and
 * what to say where it tried to and none can be taken: a machine
 * believed set that is not would otherwise look like one never set.
 */
export async function settledWorkspace(
	load: () => Promise<ConfigLoadResult> = loadPackageConfig,
): Promise<Settled> {
	const loaded = await load();
	if (!loaded.ok) return warned(loaded.error);
	const section = getSection(
		loaded.config,
		SETTINGS_SECTION,
		parseSlackReadSettings,
	);
	if (section.warning !== undefined) {
		return warned(
			`the ${SETTINGS_SECTION} section of ${loaded.path} is not read: ${section.warning}`,
		);
	}
	const { workspace } = section.value;
	if (workspace !== undefined) return { workspace };
	return loaded.strays?.includes(SETTINGS_SECTION)
		? warned(
				`${SETTINGS_SECTION} is written beside "sections" in ${loaded.path}, not in it, where nothing reads it`,
			)
		: {};
}
