/**
 * Issue command parsing: re-exports the shared gh issue parsing
 * utilities from agentic-harness.core's github/cli for the issue
 * guardian.
 *
 * Editing an issue body for attribution is done by splicing in
 * place (lib/internal/github/attribution-edit.ts), not by rebuilding
 * the command, so there is no rebuild helper here.
 */

export {
	type IssueCommand,
	isIssueCommand,
	parseIssueCommand,
} from "../../lib/core/internal/github/cli.ts";
