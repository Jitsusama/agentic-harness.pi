/**
 * Issue guardian: detects gh issue create/edit commands, parses
 * title and body, and presents them for review with markdown
 * rendering.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { runProseGate } from "../../lib/core/internal/guardian/prose-gate.ts";
import { runSectionGate } from "../../lib/core/internal/guardian/section-gate.ts";
import { runTitleGate } from "../../lib/core/internal/guardian/title-gate.ts";
import { ISSUE_SECTIONS } from "../../lib/core/sections/sanctioned.ts";
import { refusalUnder } from "../../lib/guardian/apply.ts";
import type {
	CommandGuardian,
	GuardianResult,
} from "../../lib/guardian/types.ts";
import { bodyReader } from "../../lib/internal/github/body-files.ts";
import { GUARDS } from "../../lib/internal/guardian/guards.ts";
import {
	type EntityReviewConfig,
	reviewMarkdownEntity,
} from "../../lib/internal/guardian/review-entity.ts";
import { sessionGateDeps } from "../../lib/internal/guardian/session-deps.ts";
import {
	type IssueCommand,
	isIssueCommand,
	parseIssueCommand,
} from "./parse.ts";

const ISSUE_SECTION_CONFIG = {
	sanctioned: ISSUE_SECTIONS,
	entityLabel: "issue",
	skill: "github-issue-format",
};

const ISSUE_TITLE_CONFIG = {
	entityLabel: "issue",
	skill: "github-issue-format",
};

const ISSUE_REVIEW_CONFIG: EntityReviewConfig = {
	createTitle: "New Issue",
	editTitle: "Issue Edit",
	entityLabel: "issue",
	guard: GUARDS.issue.name,
};

/**
 * Guardian that intercepts gh issue create/edit commands for
 * review.
 *
 * Built as a factory so the review closure can capture `pi` for
 * the prose gate's session-backed signature persistence.
 */
export function createIssueGuardian(
	pi: ExtensionAPI,
): CommandGuardian<IssueCommand> {
	return {
		detect(command) {
			return isIssueCommand(command);
		},

		parse(command, ctx) {
			// A body in a file is read too, so the gates see it.
			return parseIssueCommand(command, ctx && bodyReader(ctx));
		},

		async review(
			parsed: IssueCommand,
			ctx: ExtensionContext,
			mode = "block",
		): Promise<GuardianResult> {
			const deps = sessionGateDeps(ctx, pi);

			// Get the skeleton right before the prose. An invented or
			// missing section is a structural problem; there is no point
			// polishing the words in a section that should not exist, so
			// the section gate runs first.
			const sectionBlock = refusalUnder(
				GUARDS.sections.name,
				runSectionGate(deps, parsed.body, ISSUE_SECTION_CONFIG),
				"Issue sections",
			);
			if (sectionBlock) return sectionBlock;

			// The title carries its own convention (descriptive, not
			// conventional commit). Gate it before the body prose so a
			// wrong title is caught with the structure, not after.
			const titleBlock = refusalUnder(
				GUARDS.titles.name,
				runTitleGate(deps, parsed.title, ISSUE_TITLE_CONFIG),
				"Issue title",
			);
			if (titleBlock) return titleBlock;

			// Block on detectable prose violations before the human
			// gate, so the user reviews a clean issue body. The gate
			// relents to the human review on a repeat to avoid looping.
			const proseBlock = refusalUnder(
				GUARDS.prose.name,
				runProseGate(deps, parsed.body),
				"Issue prose",
			);
			if (proseBlock) return proseBlock;

			return reviewMarkdownEntity(ctx, parsed, ISSUE_REVIEW_CONFIG, mode);
		},
	};
}
