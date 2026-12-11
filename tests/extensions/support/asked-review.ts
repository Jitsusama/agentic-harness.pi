/**
 * A session over a colleague's changes, as the cases on a review the
 * person asked for drive one: what it hears typed, what it reads,
 * drafts and publishes, and what its person is told. Each case starts
 * as a pi just started, with nothing heard.
 */

import { afterEach, beforeEach, vi } from "vitest";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import { activate, HEADLESS, toolNamed } from "./review-extension.ts";

export const link = (pull: number) =>
	`https://github.com/Shopify/world/pull/${pull}`;

/** One open change by morgan, as its host answers it, its head at `sha`. */
export const answered = (pull: number, sha = "abc1234") => ({
	[`Shopify/world/pulls/${pull}`]: {
		stdout: JSON.stringify({
			number: pull,
			title: "Teach the widget to swim",
			body: "It sinks today.",
			state: "open",
			draft: false,
			merged_at: null,
			user: { login: "morgan" },
			base: { ref: "main" },
			head: { ref: "topic", sha },
			html_url: link(pull),
			created_at: "2026-08-01T00:00:00Z",
			updated_at: "2026-08-02T00:00:00Z",
		}),
	},
	[`pr diff ${pull}`]: {
		stdout: [
			"diff --git a/lib/pool.rb b/lib/pool.rb",
			"index 1111111..2222222 100644",
			"--- a/lib/pool.rb",
			"+++ b/lib/pool.rb",
			"@@ -1 +1 @@",
			"-sinks",
			"+floats",
			"",
		].join("\n"),
	},
});

/** What the person was told in their own window. */
export const told: string[] = [];

/** The session's own window, where a person types and is told things. */
export const WINDOW = {
	...HEADLESS,
	hasUI: true,
	ui: { notify: (line: string) => void told.push(line) },
};

/** A session signed in as joel over morgan's changes, each its own. */
export const session = (pulls: number[], more: object = {}) => {
	const stub = activate({
		...more,
		...Object.assign({}, ...pulls.map((pull) => answered(pull))),
		"api user": { stdout: JSON.stringify({ login: "joel", name: "Joel" }) },
		// No other change is open beside those a case lists itself.
		"pr list": { stdout: "[]" },
	});
	const hears = (text: string, source = "interactive", ctx: object = WINDOW) =>
		stub.lifecycle.get("input")?.({ type: "input", text, source }, ctx);
	const call = async (
		tool: string,
		pull: number,
		params: object,
		ctx: object = WINDOW,
	) => {
		const answer = (await toolNamed(stub, tool).execute(
			"x",
			{ change: link(pull), ...params },
			undefined,
			undefined,
			ctx,
		)) as { content: { text: string }[] };
		return answer.content.map((part) => part.text).join("\n");
	};
	/** Read `pull`'s diff, as a review of it begins. */
	const reads = (pull: number) => call("review_see", pull, { action: "diff" });
	/** Draft a review of `pull` carrying `verdict`, shown to nobody. */
	const drafts = (pull: number, verdict = "comment") =>
		call("review_draft", pull, {
			action: "verdict",
			verdict,
			body: "Looks fine in the shallow end.",
		});
	const publishes = (pull: number) =>
		call("review_draft", pull, { action: "publish" });
	/** Read `pull`, draft a review of it and publish that. */
	const reviews = async (pull: number, verdict = "comment") => {
		await reads(pull);
		await drafts(pull, verdict);
		return publishes(pull);
	};
	const posts = () =>
		stub.commands.filter((command) => command.includes("POST")).length;
	return { stub, hears, call, reads, drafts, publishes, reviews, posts };
};

export const REFUSED = /^⊘ morgan wrote this change/;
export const ASKED = "because the person asked for a review of it";

const started = process.argv;

beforeEach(() => {
	// What a session heard is kept for the process, and so is whether
	// its first input has passed: each case starts as a pi just started
	// with no words on its command line.
	for (const kept of [
		"pi:review-shown-and-typed",
		"pi:review-asked:2",
		"pi:review-begun",
		"pi:review-started-ask",
		"pi:held-for-the-persons-word",
		"agentic-harness.pi/first-prompt",
	]) {
		delete (globalThis as Record<symbol, unknown>)[Symbol.for(kept)];
	}
	process.argv = started.slice(0, 2);
	told.length = 0;
});
afterEach(() => {
	process.argv = started;
	setGuardReportSink(undefined);
	vi.unstubAllEnvs();
	vi.useRealTimers();
});
