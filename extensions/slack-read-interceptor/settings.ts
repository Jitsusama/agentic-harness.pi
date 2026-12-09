/**
 * The interceptor's one setting: the workspace the machine's node
 * reads Slack for, as the node names it in a unit.
 *
 * Nothing on a machine tells that name, and the node matches a unit
 * byte for byte, so it is said once in the package's config:
 *
 *     "sections": { "slack-read-interceptor": { "workspace": "NAME" } }
 *
 * Left out, the interceptor does nothing.
 */

import {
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

/** The workspace the package's config names, where it names one. */
export async function settledWorkspace(): Promise<string | undefined> {
	const loaded = await loadPackageConfig();
	if (!loaded.ok) return undefined;
	return getSection(loaded.config, SETTINGS_SECTION, parseSlackReadSettings)
		.value.workspace;
}
