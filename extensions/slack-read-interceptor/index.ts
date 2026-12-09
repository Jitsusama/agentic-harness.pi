/**
 * Slack Read Interceptor Extension
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** What the extension runs by, where a test stands in for the machine. */
export interface SlackReadFrom {
	/** The workspace the machine's node reads Slack for, where one is set. */
	readonly workspace?: () => Promise<string | undefined>;
	readonly env?: NodeJS.ProcessEnv;
}

export default function slackReadInterceptor(
	_pi: ExtensionAPI,
	_from: SlackReadFrom = {},
) {}
