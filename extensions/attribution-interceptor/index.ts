/**
 * Attribution Interceptor Extension
 *
 * Injects AI co-authorship attribution into commits, PRs, and
 * issues created through Pi. Makes AI involvement transparent
 * for analytics tooling.
 *
 * Runs before guardians (alphabetical load order), so the user
 * sees the injected attribution during review. Returns undefined
 * to let subsequent handlers proceed with the modified command.
 *
 * Runs whether or not there is a UI. Attribution is a silent
 * command rewrite with no panel, like the other interceptors,
 * and transparency matters most in the headless and subagent
 * runs nobody is watching. The rewrite is idempotent, so a
 * command that already carries attribution is left alone.
 *
 * This extension mutates `event.input.command` directly rather
 * than going through `registerGuardian`, because interceptors
 * are a sanctioned mutation site for silent command enrichment
 * (see docs/architecture.md "One Mutation Site for Command Rewriting").
 *
 * A gh entity command in a shape we cannot parse well enough to
 * attribute runs as written, and its result says what went up
 * without the footer and why: an issue for each of several things
 * the person asked for is their work, and a refusal turned it down.
 * With the `attribution` guard set to block it is refused, with a
 * reason that asks for a simpler form. A body file that can't be
 * read from here is refused unless the guard is off: no content
 * gate read it either, and naming a file that exists is one step.
 */

import {
	type ExtensionAPI,
	isToolCallEventType,
	type ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";
import { effectiveCwd } from "../../lib/command/cwd.ts";
import { tokenize } from "../../lib/command/tokenize.ts";
import type { Unfooted } from "../../lib/core/attribution/gh-footer.ts";
import { sessionEnv } from "../../lib/core/session/index.ts";
import { refusalUnder, sayUnder } from "../../lib/guardian/apply.ts";
import { guardMode } from "../../lib/guardian/policy.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import { saidOnResults } from "../../lib/guardian/said.ts";
import { bodyFiles } from "../../lib/internal/github/body-files.ts";
import { ensureCommitHook } from "../../lib/internal/guardian/commit-hook.ts";
import { coAuthorTrailer } from "../../lib/internal/guardian/commit-trailer.ts";
import { declareGuards, GUARDS } from "../../lib/internal/guardian/guards.ts";
import { processGlobal } from "../../lib/internal/process/process-global.ts";
import { attributeGh } from "./attribution.ts";

const GH_ENTITIES = ["pr", "issue"] as const;

/** The process's folders whose repo already has the hook, or has none. */
const HOOKED_REPOS = "agentic-harness.attribution.hooked-repos.v1";

/**
 * What an unfooted command's result says. It speaks of any body sent,
 * since the command may have failed, and names an edit, since a
 * create run again makes a second pull request or issue.
 */
function unfooted(entity: string, { cause, unread }: Unfooted): string {
	const gates = unread
		? " A line in this shape is read whole by no guard, so no content gate read it either: its title and body went unchecked."
		: "";
	return `Any body this gh ${entity} command sent went up without the footer that says an agent wrote it; the command was not held for that. Why: ${cause}.${gates} Tell the person so. To put the footer on, edit what it made, with the body in a quoted heredoc (--body-file -); do not run a create again.`;
}

/** A refusal the session's saying it again doesn't lift; off waves it. */
function held(
	verdict: { block: true; reason: string },
	title: string,
): ToolCallEventResult | undefined {
	const guard = GUARDS.attribution.name;
	if (guardMode(guard) === "off") return refusalUnder(guard, verdict, title);
	reportGuard({ guard, kind: "refused", title, body: verdict.reason });
	return verdict;
}

export default function attributionExtension(pi: ExtensionAPI) {
	declareGuards(GUARDS.attribution);
	const say = saidOnResults(pi);
	// The prepare-commit-msg hook is how every commit path pi cannot
	// intercept at the command (cherry-pick, revert, rebase, merge,
	// editor) gets attributed. Install it once per repo the process
	// touches, so coverage follows the agent as it cds between repos
	// rather than only the repo pi started in. Once per process rather
	// than per session: the hook is on disk, the same for every
	// conversation a host runs, and each wake started a fresh set.
	const hookedRepos = processGlobal(HOOKED_REPOS, () => new Set<string>());
	pi.on("session_start", async (_event, ctx) => {
		await ensureCommitHook(ctx.cwd, hookedRepos);
	});

	pi.on(
		"tool_call",
		async (event, ctx): Promise<ToolCallEventResult | undefined> => {
			if (!isToolCallEventType("bash", event)) return;

			const command = event.input.command;
			const modelId = ctx.model?.id ?? null;

			// Make sure the hook covers the repo this command runs in,
			// which may be one the agent cd'd into after startup.
			const cwd = effectiveCwd(tokenize(command), ctx.cwd);
			await ensureCommitHook("dir" in cwd ? cwd.dir : ctx.cwd, hookedRepos);

			// Carry the trailer to child git processes so the
			// prepare-commit-msg hook attributes every commit path,
			// typed or not, with the current model. The hook, not a
			// command rewrite, is the sole commit attribution path, so
			// the full command (cd, env, flags, chained commands) is
			// never reconstructed. PRs and issues splice their footer.
			sessionEnv(ctx).set("PI_CO_AUTHOR", coAuthorTrailer(modelId));

			// Each kind is footed where it can be, so a body the footer
			// joins never goes up bare beside one it can't.
			let footed = command;
			const lines: (() => string)[] = [];
			for (const entity of GH_ENTITIES) {
				const result = attributeGh(footed, entity, modelId, bodyFiles(ctx));
				if (result.kind === "rewritten") footed = result.command;
				if (result.kind !== "blocked") continue;
				const title = `Unattributed gh ${entity}`;
				const cannot = `Attribution cannot be applied to this gh ${entity} command: ${result.reason}.`;
				if (!result.unfooted) {
					const refusal = held(
						{
							block: true,
							reason: `${cannot} What this gives: no body goes up that neither a content gate nor the footer has read.`,
						},
						title,
					);
					if (refusal) return refusal;
					continue;
				}
				const unspliced = sayUnder(
					GUARDS.attribution.name,
					{
						block: true,
						reason: `${cannot} Reissue it in a simple form, without wrapping it in command substitution, a subshell or a pipe, so it can be reviewed and attributed.`,
					},
					title,
					unfooted(entity, result.unfooted),
				);
				if (unspliced.refusal) return unspliced.refusal;
				if (unspliced.say) lines.push(unspliced.say);
			}
			if (footed !== command)
				(event.input as { command: string }).command = footed;
			// Made as the result arrives: the guards that load after this
			// one have yet to read the call, and one they refuse ran
			// nothing, so the person is told of none.
			if (lines.length > 0)
				say(event.toolCallId, () => lines.map((line) => line()).join("\n\n"));
			return undefined;
		},
	);
}
