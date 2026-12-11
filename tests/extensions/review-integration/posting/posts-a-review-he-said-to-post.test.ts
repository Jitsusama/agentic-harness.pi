/**
 * A review the person said to post before it was written goes on that
 * line. On 10 December he typed "land a new review" in a session's
 * window; the run his line began wrote the review, showed it and was
 * refused its publish, for want of a line typed after the showing:
 * the word he had given came before there was a draft to show. A
 * line that says to post a review is his word for the draft the run
 * it begins writes and shows, with no second line.
 *
 * What it still holds: a line that speaks of no review ("go ahead")
 * reaches no draft begun after it, the draft is shown in his window
 * first, in the run his line was typed in or began, and it goes once.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { steerText } from "../../../../extensions/mesh-workflow/steer.ts";
import { setGuardReportSink } from "../../../../lib/guardian/report.ts";
import {
	activate,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const REFUSED = /^⊘ morgan wrote this change/;

const started = process.argv;

beforeEach(() => {
	// What a session heard and showed is kept for the process: each
	// case starts as a pi just started with no words on its command line.
	for (const kept of [
		"pi:review-shown-and-typed",
		"pi:held-for-the-persons-word",
		"pi:review-asked:2",
		"pi:review-begun",
		"pi:persons-typed-lines",
		"agentic-harness.pi/first-prompt",
	]) {
		delete (globalThis as Record<symbol, unknown>)[Symbol.for(kept)];
	}
	process.argv = started.slice(0, 2);
});
afterEach(() => {
	process.argv = started;
	setGuardReportSink(undefined);
	vi.unstubAllEnvs();
});

const link = (pull: number) => `https://github.com/Shopify/world/pull/${pull}`;

/** The session's own window, where a person types and is told things. */
const WINDOW = { ...HEADLESS, hasUI: true, ui: { notify: () => {} } };

/**
 * A session signed in as joel over one open change by morgan. A draft
 * outlives a case, so each case has a change of its own.
 */
const session = (pull: number) => {
	const stub = activate({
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
				head: { ref: "topic", sha: "abc1234" },
				html_url: link(pull),
				created_at: "2026-08-01T00:00:00Z",
				updated_at: "2026-08-02T00:00:00Z",
			}),
		},
		"api user": { stdout: JSON.stringify({ login: "joel", name: "Joel" }) },
	});
	const hears = (text: string, streamingBehavior?: "followUp") =>
		stub.lifecycle.get("input")?.(
			{ type: "input", text, source: "interactive", streamingBehavior },
			WINDOW,
		);
	const call = async (params: object) => {
		const answer = (await toolNamed(stub, "review_draft").execute(
			"x",
			{ change: link(pull), ...params },
			undefined,
			undefined,
			WINDOW,
		)) as { content: { text: string }[] };
		return answer.content.map((part) => part.text).join("\n");
	};
	return {
		hears,
		drafts: (verdict = "comment") =>
			call({ action: "verdict", verdict, body: "Fine in the shallow end." }),
		shows: () => call({ action: "render" }),
		publishes: () => call({ action: "publish" }),
		runEnds: () =>
			stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW),
		/** A peer's words begin a run here. */
		hearsAPeer: () =>
			stub.lifecycle.get("input")?.(
				{
					type: "input",
					text: steerText(
						{ text: "review another change", from: "abc123", file: "f" },
						{ busy: false },
					),
					source: "extension",
				},
				WINDOW,
			),
		posts: () =>
			stub.commands.filter((command) => command.includes("POST")).length,
	};
};

describe("his line saying to post a review, typed before it was written", () => {
	it("posts the draft the run it began writes and shows, with no second line", async () => {
		const { hears, drafts, shows, publishes, posts } = session(931);
		hears("land a new review");
		await drafts();
		await shows();

		expect(await publishes()).toContain(
			'Posted a review on Shopify/world#931, as shown, because the person typed: "land a new review"',
		);
		expect(posts()).toBe(1);
	});

	// What he read is what his word was for: "post the review", typed
	// of a draft he was shown, lets no other form of it go.
	it("reaches no other form of a draft he had read when he typed", async () => {
		const { hears, drafts, shows, publishes, posts } = session(932);
		await drafts("comment");
		await shows();
		hears("post the review");
		await drafts("approve");
		await shows();

		expect(await publishes()).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("still posts a draft he had read as he read it", async () => {
		const { hears, drafts, shows, publishes, posts } = session(937);
		await drafts();
		await shows();
		hears("post the review");

		expect(await publishes()).toContain("because the person typed");
		expect(posts()).toBe(1);
	});

	// Queued behind a run under way, his line is read by the next: what
	// the run going writes was written without it.
	it("reaches no draft begun by a run it waits behind", async () => {
		const { hears, drafts, shows, publishes, runEnds, posts } = session(938);
		hears("land a new review", "followUp");
		await drafts();
		await shows();
		const before = await publishes();
		await runEnds();
		await drafts("approve");
		await shows();

		expect(before).toMatch(REFUSED);
		expect(await publishes()).toContain("because the person typed");
		expect(posts()).toBe(1);
	});

	// The run after the one going is begun by whatever waited first:
	// a peer's words there are no reading of his line.
	it("reaches no draft a run another's words began writes", async () => {
		const { hears, hearsAPeer, drafts, shows, publishes, runEnds, posts } =
			session(940);
		hears("land a new review", "followUp");
		await runEnds();
		await hearsAPeer();
		await drafts();
		await shows();

		expect(await publishes()).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	// A change keeps one draft for every review of it, so one that
	// went is no form of the next he has read.
	it("posts a new review of a change whose last review went from here", async () => {
		const { hears, drafts, shows, publishes, runEnds, posts } = session(941);
		hears("post a review of it");
		await drafts();
		await shows();
		await publishes();
		await runEnds();
		hears("land a new review");
		await drafts("request-changes");
		await shows();

		expect(await publishes()).toContain(
			'because the person typed: "land a new review"',
		);
		expect(posts()).toBe(2);
	});

	it("reaches no new review of such a change on a line that says to post none", async () => {
		const { hears, drafts, shows, publishes, runEnds, posts } = session(942);
		hears("post a review of it");
		await drafts();
		await shows();
		await publishes();
		await runEnds();
		hears("go ahead");
		await drafts("request-changes");
		await shows();

		expect(await publishes()).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is no line that asks a review and says to post nothing of it", async () => {
		const { hears, drafts, shows, publishes, posts } = session(939);
		hears("go ahead and review it");
		await drafts();
		await shows();

		expect(await publishes()).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("posts nothing the tool has not shown, and goes once it has", async () => {
		const { hears, drafts, shows, publishes, posts } = session(933);
		hears("land a new review");
		await drafts();

		const unshown = await publishes();
		await shows();
		const shown = await publishes();

		expect(unshown).toMatch(REFUSED);
		expect(unshown).toContain("show the person this draft");
		expect(shown).toContain("because the person typed");
		expect(posts()).toBe(1);
	});

	it("reaches no draft first shown once the run it began has ended", async () => {
		const { hears, drafts, shows, publishes, runEnds, posts } = session(934);
		hears("land a new review");
		await runEnds();
		await drafts();
		await shows();

		expect(await publishes()).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("goes once: a second publish on it takes another line", async () => {
		const { hears, drafts, shows, publishes, posts } = session(935);
		hears("post a review of it");
		await drafts();
		await shows();

		expect(await publishes()).toContain("because the person typed");
		expect(await publishes()).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is no line that speaks of no review, though it began the run", async () => {
		const { hears, drafts, shows, publishes, posts } = session(936);
		hears("send those");
		await drafts();
		await shows();

		expect(await publishes()).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});
