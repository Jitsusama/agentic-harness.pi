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
 * attribute runs as written, and its result says it went up without
 * the footer and why: a pull request the person asked for is their
 * work, and a refusal turned it down. With the `attribution` guard
 * set to block it is refused, with a reason that asks for a simpler
 * form.
 */

import {
	type ExtensionAPI,
	isToolCallEventType,
	type ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";
import { effectiveCwd } from "../../lib/command/cwd.ts";
import { tokenize } from "../../lib/command/tokenize.ts";
import { sessionEnv } from "../../lib/core/session/index.ts";
import { sayUnder } from "../../lib/guardian/apply.ts";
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

/** What an unfooted command's result says: that it ran, and why bare. */
function unfooted(entity: string, reason: string): string {
	return `This gh ${entity} command ran without the footer that says an agent wrote it, and was not held for that. Why: ${reason}. Say so to the person, or send the body again in a simple form, which gets the footer.`;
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

			for (const entity of GH_ENTITIES) {
				const result = attributeGh(command, entity, modelId, bodyFiles(ctx));
				if (result.kind === "rewritten") {
					(event.input as { command: string }).command = result.command;
					return;
				}
				if (result.kind === "blocked") {
					const unspliced = sayUnder(
						GUARDS.attribution.name,
						{
							block: true,
							reason: `Attribution cannot be applied to this gh ${entity} command: ${result.reason}. Reissue it in a simple form, without wrapping it in command substitution, a subshell or a pipe, so it can be reviewed and attributed.`,
						},
						`Unattributed gh ${entity}`,
						unfooted(entity, result.reason),
					);
					if (unspliced.refusal) return unspliced.refusal;
					// Said before the guardians that load after this one
					// have read the call; one they block ends with no result,
					// and the line is dropped with it.
					if (unspliced.say) say(event.toolCallId, unspliced.say());
					return undefined;
				}
			}
			return undefined;
		},
	);
}
