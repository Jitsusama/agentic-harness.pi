/**
 * Git CLI Interceptor Extension
 *
 * Two guards, because the rules here protect different things.
 *
 * `commit-shape` refuses a commit heredoc with an unquoted delimiter.
 * It is a redirect: there is a right form to retry with (a quoted
 * delimiter), so it blocks by default whatever the approvals do. It
 * refused an amend too, until 8 December: an amend is something the
 * person asks for, and the refusal had no way past.
 *
 * `git-cli` enforces the commit-format skill's "one concern per bash
 * call" rule, which exists so each review panel sees one command. It
 * follows the commit, pr and issue guards: while all of them report
 * there is no panel to protect, and the chain runs with a report.
 * Once any of them blocks, the chain is refused as before.
 *
 * Block messages state the corrective action rather than naming a
 * skill to read, so a retry needs nothing loaded.
 */

import {
	type ExtensionAPI,
	isToolCallEventType,
	type ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";
import {
	detectCompoundViolation,
	detectUnquotedCommitHeredoc,
} from "../../lib/core/git-cli/index.ts";
import { refusalUnder } from "../../lib/guardian/apply.ts";
import type { GuardianBlock } from "../../lib/guardian/types.ts";
import { declareGuards, GUARDS } from "../../lib/internal/guardian/guards.ts";
import { stripHeredocBodies, stripShellData } from "../../lib/shell/index.ts";

/** A reason as the refusal the policy applies its mode to. */
function refusal(reason: string | null): GuardianBlock | undefined {
	return reason ? { block: true, reason } : undefined;
}

export default function gitCliInterceptor(pi: ExtensionAPI) {
	declareGuards(GUARDS.commitShape, GUARDS.gitCli);
	pi.on(
		"tool_call",
		async (event): Promise<ToolCallEventResult | undefined> => {
			if (!isToolCallEventType("bash", event)) return;

			const command = event.input.command;
			const stripped = stripShellData(stripHeredocBodies(command));
			const shaped = refusalUnder(
				GUARDS.commitShape.name,
				refusal(detectUnquotedCommitHeredoc(stripped, command)),
				"Commit shape",
			);
			if (shaped) return shaped;
			return refusalUnder(
				GUARDS.gitCli.name,
				refusal(detectCompoundViolation(stripped)),
				"Chained guardable commands",
			);
		},
	);
}
