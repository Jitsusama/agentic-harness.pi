/**
 * The interceptor's one setting: the workspace the machine's node
 * reads Slack for.
 */

import type { SectionParse } from "../../lib/internal/config/loader.ts";

/** The section of the package's config the setting is in. */
export const SETTINGS_SECTION = "slack-read-interceptor";

/** What the section holds. */
export interface SlackReadSettings {
	/** The workspace, as the machine's node names it in a unit. */
	readonly workspace?: string;
}

/** Read the section, absent or not. */
export const parseSlackReadSettings: SectionParse<SlackReadSettings> = () => ({
	ok: true,
	value: {},
});
