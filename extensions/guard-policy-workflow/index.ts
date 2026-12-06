/**
 * Guard Policy Workflow Extension
 *
 * One place to see and switch every guard. Each guard declares a
 * class and a default mode (off, redirect or block) with the policy in
 * `lib/guardian/policy.ts`; this extension reads the package config's
 * `guards` section, keeps the session's overrides, draws reports in the
 * transcript, counts them in the machine's tally and registers `/guards`.
 *
 * Without it every guard keeps its declared default, and reports have
 * nowhere to go, so a guard that is off lets the action through
 * unseen. A redirect still reaches the agent, since its refusal is the
 * tool result.
 */

import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	guardMode,
	listGuards,
	restoreSessionModes,
	selectorKeys,
	setSessionMode,
} from "../../lib/guardian/policy.ts";
import {
	GUARD_REPORT_ENTRY,
	setGuardReportSink,
} from "../../lib/guardian/report.ts";
import {
	countedBy,
	forgetOld,
	tallied,
	tally,
	tallyState,
} from "../../lib/guardian/tally.ts";
import { list } from "../../lib/internal/guardian/registry.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { leaveInParentLog } from "../../lib/internal/session/rollover.ts";
import { expandable } from "../../lib/ui/expandable.ts";
import { view } from "../../lib/ui/panel.ts";
import { guardsCompletions, parseGuardsCommand } from "./command.ts";
import { loadModes, saveModes } from "./lifecycle.ts";
import { drawnReport, guardReportLines, guardTableLines } from "./render.ts";

/** Where the machine's tally of guard reports is kept, a file a day. */
const tallyFolder = () => join(stateDir("guard-policy-workflow"), "tally");

export default function guardPolicyWorkflow(pi: ExtensionAPI) {
	// A report is shown where it was written and never read back.
	leaveInParentLog(GUARD_REPORT_ENTRY);

	pi.registerEntryRenderer(GUARD_REPORT_ENTRY, (entry, options, theme) => {
		const report = drawnReport(entry.data);
		if (!report) return undefined;
		return expandable(entry, options.expanded, (width, expanded) =>
			guardReportLines(report, theme, width, expanded),
		);
	});

	pi.on("session_start", async (_event, ctx) => {
		const session = ctx.sessionManager.getSessionId();
		setGuardReportSink((report) => {
			pi.appendEntry(GUARD_REPORT_ENTRY, report);
			// Counted for `/guards` in any session; never waited on. The
			// mode is this conversation's, which a report is made in.
			void tally(tallyFolder(), {
				at: new Date().toISOString(),
				guard: report.guard,
				kind: report.kind,
				mode: guardMode(report.guard),
				session,
			});
		}, ctx);
		await loadModes(ctx);
		void forgetOld(tallyFolder(), Date.now());
	});

	pi.on("session_shutdown", async (_event, ctx) => {
		setGuardReportSink(undefined, ctx);
	});

	pi.registerCommand("guards", {
		description:
			"List every guard, its mode and what it did this week, or set one for this session: /guards <name|group|class|all> <off|redirect|block>, /guards reset",
		getArgumentCompletions: (argumentText) =>
			guardsCompletions(argumentText, selectorKeys()).map((value) => ({
				value,
				label: value,
			})),
		handler: async (args, ctx) => {
			const command = parseGuardsCommand(args, selectorKeys());
			switch (command.kind) {
				case "error":
					ctx.ui.notify(command.message, "warning");
					return;
				case "reset":
					restoreSessionModes({}, ctx);
					saveModes(pi, ctx);
					ctx.ui.notify("Guards are back to config and defaults.", "info");
					return;
				case "set":
					setSessionMode(command.key, command.mode, ctx);
					saveModes(pi, ctx);
					ctx.ui.notify(
						`${command.key}: ${command.mode} for this session.`,
						"info",
					);
					return;
				case "list": {
					const outcomes = new Map(
						list(ctx).map((entry) => [entry.name, entry.lastOutcome]),
					);
					const now = Date.now();
					const counts = countedBy(await tallied(tallyFolder(), now), now);
					const state = await tallyState(tallyFolder(), now);
					await view(ctx, {
						title: "Guards",
						content: (theme, width) =>
							guardTableLines(
								listGuards(ctx),
								outcomes,
								theme,
								width,
								counts,
								state,
							),
					});
					return;
				}
			}
		},
	});
}
