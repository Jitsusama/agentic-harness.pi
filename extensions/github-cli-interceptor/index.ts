/**
 * GitHub CLI Interceptor Extension
 *
 * Enforces the github-cli-convention skill's formatting rules
 * for gh pr/issue commands: an inline body goes through
 * `--body-file -` with a quoted heredoc, which the shell cannot
 * mangle. A body in a file and labels on a create go up as
 * written.
 *
 * Block messages say the form to use instead.
 */

import {
	type ExtensionAPI,
	isToolCallEventType,
	type ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";
import { checkGithubCli } from "../../lib/core/github-cli/index.ts";
import { refusalUnder } from "../../lib/guardian/apply.ts";
import { declareGuards, GUARDS } from "../../lib/internal/guardian/guards.ts";

export default function githubCliInterceptor(pi: ExtensionAPI) {
	declareGuards(GUARDS.githubCli);
	pi.on(
		"tool_call",
		async (event): Promise<ToolCallEventResult | undefined> => {
			if (!isToolCallEventType("bash", event)) return;

			const reason = checkGithubCli(event.input.command);
			return refusalUnder(
				GUARDS.githubCli.name,
				reason ? { block: true, reason } : undefined,
				"gh command shape",
			);
		},
	);
}
