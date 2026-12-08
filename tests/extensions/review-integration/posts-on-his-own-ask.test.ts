/**
 * A review the person asked for themselves is posted when it is ready.
 *
 * Joel, 6 December, asked for "a quality review on each" of two changes
 * by a colleague he would not list. The reviews were ready within the
 * hour and then waited on him twice more: once to be shown, once for a
 * word to post. "why do we have stuff blocking me from getting shit
 * done?" The guard on his name exists to stop a session posting with no
 * word from him, and his ask is that word. So a line he types in the
 * session's window that names a change and asks for a review of it lets
 * that session post its review of that change, with whatever verdict it
 * reached, once, and tells him what went.
 *
 * What the program holds it to: the change he named and no other; one
 * review for each ask; the head the session read is the head it posts
 * on; he is told after; and the ask is one the process itself heard,
 * never the session's account of it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { automatedText } from "../../../lib/internal/automated.ts";
import { activate, HEADLESS, toolNamed } from "../support/review-extension.ts";

const link = (pull: number) => `https://github.com/Shopify/world/pull/${pull}`;

/** One open change by morgan, as its host answers it, its head at `sha`. */
const answered = (pull: number, sha = "abc1234") => ({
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
const told: string[] = [];

/** The session's own window, where a person types and is told things. */
const WINDOW = {
	...HEADLESS,
	hasUI: true,
	ui: { notify: (line: string) => void told.push(line) },
};

/** A session signed in as joel over morgan's changes, each its own. */
const session = (pulls: number[], more: object = {}) => {
	const stub = activate({
		...more,
		...Object.assign({}, ...pulls.map((pull) => answered(pull))),
		"api user": { stdout: JSON.stringify({ login: "joel", name: "Joel" }) },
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

const REFUSED = /^⊘ morgan wrote this change/;
const ASKED = "because the person asked for a review of it";

const started = process.argv;

beforeEach(() => {
	// What a session heard is kept for the process, and so is whether
	// its first input has passed: each case starts as a pi just started
	// with no words on its command line.
	for (const kept of [
		"pi:review-shown-and-typed",
		"pi:review-asked:2",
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

describe("a review the person asked for, typed in the session's window", () => {
	it("posts when it is ready, with no showing and no word to post", async () => {
		const { hears, reviews, posts } = session([200]);
		hears(`leave a quality review on ${link(200)}`);

		const posted = await reviews(200, "request-changes");

		expect(posted).toContain(
			`Posted a request for changes on Shopify/world#200 ${ASKED}: "leave a quality review on ${link(200)}".`,
		);
		expect(posts()).toBe(1);
	});

	it("tells them in their window what is going and what went, with its link", async () => {
		const { hears, reviews } = session([201]);
		hears(`review ${link(201)} for me`);

		await reviews(201, "request-changes");

		expect(told).toEqual([
			`Posting a request for changes on Shopify/world#201, because you asked for a review of it: "review ${link(201)} for me"`,
			`Posted a request for changes on Shopify/world#201, with no remarks on its lines: ${link(201)}`,
		]);
	});

	it("posts an approval the same way, since the verdict is the review's", async () => {
		const { hears, reviews, posts } = session([202]);
		hears(`please review ${link(202)}`);

		expect(await reviews(202, "approve")).toContain(
			"Posted an approval on Shopify/world#202",
		);
		expect(posts()).toBe(1);
	});

	it("takes a change named as its host labels it, in any case", async () => {
		const { hears, reviews, posts } = session([203]);
		hears("Review shopify/WORLD#203 when you can");

		expect(await reviews(203)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("takes each change one line names", async () => {
		const { hears, reviews, posts } = session([204, 205]);
		hears(`leave a quality review on each:\n${link(204)}\n${link(205)}`);

		expect(await reviews(204)).toContain(ASKED);
		expect(await reviews(205)).toContain(ASKED);
		expect(posts()).toBe(2);
	});

	it("says back the newest of two asks that name the change", async () => {
		const { hears, reviews } = session([211]);
		hears(`review ${link(211)}`);
		hears(`give me feedback on ${link(211)} today`);

		expect(await reviews(211)).toContain(
			`${ASKED}: "give me feedback on ${link(211)} today".`,
		);
	});

	it("is counted under the publishing guard as let through", async () => {
		const reports: GuardReport[] = [];
		setGuardReportSink((report) => void reports.push(report));
		const { hears, reviews } = session([206]);
		hears(`review ${link(206)}`);

		await reviews(206);

		// Beside the publish gate's own report of what it showed.
		expect(
			reports
				.filter((report) => report.kind === "waved")
				.map((report) => [report.guard, report.title]),
		).toEqual([
			[
				"review-publish",
				"Posted a review on Shopify/world#206 on the person's own ask for a review",
			],
		]);
	});

	it("posts one review for each ask: a second waits for a new ask, or a showing and their word", async () => {
		const { hears, reviews, drafts, publishes, posts } = session([207]);
		hears(`review ${link(207)}`);
		await reviews(207);
		await drafts(207, "approve");

		const second = await publishes(207);
		hears(`review ${link(207)} again please`);
		const third = await publishes(207);

		expect(second).toMatch(REFUSED);
		expect(third).toContain("Posted an approval on Shopify/world#207");
		expect(posts()).toBe(2);
	});

	it("posts one review however many lines asked before it: the post settles each", async () => {
		const { hears, reviews, drafts, publishes, posts } = session([212]);
		hears(`review ${link(212)}`);
		hears(`how is the review of ${link(212)} going?`);
		await reviews(212);
		await drafts(212, "approve");

		expect(await publishes(212)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("posts one review whichever way the change is spelled to the tool", async () => {
		const own = answered(213);
		const { stub, hears, reviews, posts } = session([], {
			...own,
			"shopify/world/pulls/213": own["Shopify/world/pulls/213"],
		});
		hears(`review ${link(213)}`);
		await reviews(213);
		const respelled = async (tool: string, params: object) => {
			const answer = (await toolNamed(stub, tool).execute(
				"x",
				{ change: "shopify/world#213", ...params },
				undefined,
				undefined,
				WINDOW,
			)) as { content: { text: string }[] };
			return answer.content.map((part) => part.text).join("\n");
		};
		await respelled("review_see", { action: "diff" });
		await respelled("review_draft", {
			action: "verdict",
			verdict: "approve",
			body: "Fine at the deep end too.",
		});

		const second = await respelled("review_draft", { action: "publish" });

		expect(second).toMatch(/^⊘ morgan wrote this change/);
		expect(posts()).toBe(1);
	});

	it("tells their window when the send fails, so a posting said is not left standing", async () => {
		const { hears, reviews } = session([214], {
			"--method POST repos/Shopify/world/pulls/214/reviews": {
				code: 1,
				stderr: "HTTP 422",
			},
		});
		hears(`review ${link(214)}`);

		await reviews(214);

		expect(told.at(-1)).toBe(
			"Nothing of the review on Shopify/world#214 is known to have posted: its send failed.",
		);
	});

	it("is used by a send that failed, since it may have landed", async () => {
		const { hears, reviews, publishes, posts } = session([215], {
			"--method POST repos/Shopify/world/pulls/215/reviews": {
				code: 1,
				stderr: "HTTP 422",
			},
		});
		hears(`review ${link(215)}`);
		await reviews(215);

		expect(await publishes(215)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("posts one review where two publishes of one change, spelled two ways, ask at once", async () => {
		const own = answered(216);
		const { stub, hears, reads, drafts, publishes, posts } = session([], {
			...own,
			"shopify/world/pulls/216": own["Shopify/world/pulls/216"],
		});
		const respelled = (params: object) =>
			toolNamed(stub, "review_draft").execute(
				"x",
				{ change: "shopify/world#216", ...params },
				undefined,
				undefined,
				WINDOW,
			);
		hears(`review ${link(216)}`);
		await reads(216);
		await drafts(216);
		await respelled({
			action: "verdict",
			verdict: "approve",
			body: "Fine at the deep end too.",
		});

		await Promise.all([publishes(216), respelled({ action: "publish" })]);

		expect(posts()).toBe(1);
	});

	it("holds a read to the change however it is spelled: read by its link, posted by its label", async () => {
		const own = answered(217);
		const { stub, hears, reads, posts } = session([], {
			...own,
			"shopify/world/pulls/217": own["Shopify/world/pulls/217"],
		});
		const respelled = async (params: object) => {
			const answer = (await toolNamed(stub, "review_draft").execute(
				"x",
				{ change: "shopify/world#217", ...params },
				undefined,
				undefined,
				WINDOW,
			)) as { content: { text: string }[] };
			return answer.content.map((part) => part.text).join("\n");
		};
		hears(`review ${link(217)}`);
		await reads(217);
		await respelled({
			action: "verdict",
			verdict: "comment",
			body: "Fine at the deep end too.",
		});

		expect(await respelled({ action: "publish" })).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("posts nothing outside the review: a remark sent by itself is still refused", async () => {
		const { hears, reads, call, posts } = session([208]);
		hears(`review ${link(208)}`);
		await reads(208);

		const said = await call("review_say", 208, {
			action: "comment",
			body: "This sinks where it is deep.",
		});

		expect(said).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("says no refusal on a first read of the change they asked a review of", async () => {
		const { hears, call } = session([209, 210]);
		hears(`review ${link(209)}`);

		expect(await call("review_see", 209, { action: "change" })).not.toContain(
			"⊘",
		);
		expect(await call("review_see", 210, { action: "change" })).toContain(
			"⊘ morgan wrote this change",
		);
	});
});

/**
 * Joel, 8 December, typed "take a look at" and a link to a message
 * that asked him to review a colleague's change. The review was
 * written, and then held for a second line from him, since his line
 * named no change and said no "review". What points the session at a
 * change is his ask for it, whatever the verb; and where his line
 * points at a message, the change is the one the session reads in
 * answering that line.
 */
describe("a line that points the session at a change, whatever its verb", () => {
	const message = "https://chat.example/archives/C1/p1796742949475689";

	it("is their ask where it says to take a look at the change", async () => {
		const { hears, reviews, posts } = session([260]);
		hears(`take a look at ${link(260)}`);

		expect(await reviews(260, "approve")).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is their ask for the change the session reads next, where it points at a message", async () => {
		const { hears, reviews, posts } = session([261]);
		hears(`take a look at ${message}`);

		expect(await reviews(261, "approve")).toContain(
			`Posted an approval on Shopify/world#261 ${ASKED}: "take a look at ${message}".`,
		);
		expect(posts()).toBe(1);
	});

	it("is their ask for each change read in answering it, once each", async () => {
		const { hears, reviews, publishes, drafts, posts } = session([262, 263]);
		hears(`review what ${message} asks for`);

		expect(await reviews(262)).toContain(ASKED);
		expect(await reviews(263)).toContain(ASKED);
		await drafts(262);
		const second = await publishes(262);
		expect(second).toMatch(REFUSED);
		expect(second, "a second review is not one more read away").not.toContain(
			"publish again",
		);
		expect(posts()).toBe(2);
	});

	it("says no refusal on a read of a change while that line is their last", async () => {
		const { hears, call } = session([264]);
		hears(`take a look at ${message}`);

		expect(await call("review_see", 264, { action: "change" })).not.toContain(
			"⊘",
		);
	});

	it("says to read the diff where a review is published with none read since", async () => {
		const { hears, reads, drafts, publishes, posts } = session([265]);
		await reads(265);
		hears(`take a look at ${message}`);
		await drafts(265);

		const unread = await publishes(265);

		expect(unread).toMatch(REFUSED);
		expect(unread).toContain(
			"read its diff with review_see diff and publish again: nothing more is asked of the person.",
		);
		expect(posts()).toBe(0);
	});

	it("reaches no change read after their next line", async () => {
		const { hears, reviews, posts } = session([266]);
		hears(`take a look at ${message}`);
		hears("and tell me what the build did");

		expect(await reviews(266)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("still reaches a change read before their next line", async () => {
		const { hears, reads, drafts, publishes, posts } = session([267]);
		hears(`take a look at ${message}`);
		await reads(267);
		hears("be thorough");
		await drafts(267);

		expect(await publishes(267)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is forgotten as the session becomes another", async () => {
		const { stub, hears, reviews } = session([270]);
		hears(`take a look at ${message}`);
		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			{ sessionManager: { getSessionId: () => "another" } },
		);

		expect(await reviews(270)).not.toContain("publish again");
	});

	it("is taken back by a later line that says not to post", async () => {
		const { hears, reads, drafts, publishes, posts } = session([268]);
		hears(`take a look at ${message}`);
		await reads(268);
		hears("don't post it yet");
		await drafts(268);

		expect(await publishes(268)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each([
		["holds no link", "take a look"],
		["asks for nothing of the link", `see ${message}`],
	])("is no ask where it %s", async (_what, line) => {
		const { hears, reviews, posts } = session([269]);
		hears(line);

		expect(await reviews(269)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});

describe("what is no ask of theirs for a review of this change", () => {
	it("is an ask that names another change", async () => {
		const { hears, reviews, posts } = session([220, 221]);
		hears(`review ${link(220)}`);

		expect(await reviews(221)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is a change of the same number in another repository, or on another host", async () => {
		const { hears, reviews, posts } = session([222]);
		hears("review Shopify/else#222");
		hears("review https://example.test/Shopify/world/pull/222");

		expect(await reviews(222)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is an ask they took back: a later line that says not to review it settles the ask", async () => {
		const { hears, reviews, posts } = session([224]);
		hears(`review ${link(224)}`);
		hears(`don't review ${link(224)} after all`);

		expect(await reviews(224)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is an ask they took back without naming it: every ask standing is settled", async () => {
		const { hears, reviews, posts } = session([228]);
		hears(`review ${link(228)}`);
		hears("stop the review");

		expect(await reviews(228)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each(["don't post it yet", "I don't want you to post them"])(
		"is an ask they took the posting back from: %s",
		async (line) => {
			const { hears, reviews, posts } = session([241]);
			hears(`review ${link(241)}`);
			hears(line);

			expect(await reviews(241)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		},
	);

	it("is no ask where the line that asks says not to post it yet", async () => {
		const { hears, reviews, posts } = session([242]);
		hears(`review ${link(242)}, but don't post it yet`);

		expect(await reviews(242)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each([
		"don't review the generated files",
		"actually don't review the diff yet, wait for my push",
	])(
		"is an ask a later line that names no change took back: %s",
		async (line) => {
			const { hears, reviews, posts } = session([243]);
			hears(`review ${link(243)}`);
			hears(line);

			expect(await reviews(243)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		},
	);

	it.each(["don't post it yet", "On reflection, stop the review."])(
		"is no ask where a later line of the same words turns it down: %s",
		async (line) => {
			const { hears, reviews, posts } = session([244]);
			hears(`review ${link(244)}\n${line}`);

			expect(await reviews(244)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		},
	);

	it("stands again once they ask anew after taking one back", async () => {
		const { hears, reviews, posts } = session([229]);
		hears(`review ${link(229)}`);
		hears(`don't review ${link(229)} after all`);
		hears(`ok, review ${link(229)} now`);

		expect(await reviews(229)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it.each([
		["names the change and asks for no review", (at: string) => `see ${at}`],
		["asks for a review and names no change", () => "review it please"],
		["asks only in a line it quotes", (at: string) => `> review ${at}\nok`],
	])("is a line that %s", async (_what, line) => {
		const { hears, reviews, posts } = session([223]);
		hears(line(link(223)));

		expect(await reviews(223)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each([
		["as an extension's message", "extension", WINDOW, ""],
		["over rpc", "rpc", WINDOW, ""],
		["in a session with no window", "interactive", HEADLESS, ""],
		[
			"under the harness's header",
			"interactive",
			WINDOW,
			automatedText("background work is reporting", ""),
		],
		[
			"in a peer's steer",
			"interactive",
			WINDOW,
			"[XL4N3E is asking from outside this window] ",
		],
	])("is the same words %s", async (_how, source, ctx, before) => {
		const { hears, reviews, posts } = session([224]);
		hears(`${before}\nreview ${link(224)}`.trim(), source, ctx);

		expect(await reviews(224)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is the same words typed in a subagent, whose window is nobody's", async () => {
		const { hears, reviews, posts } = session([225]);
		vi.stubEnv("SUBAGENT_RUN_ID", "run-1");
		hears(`review ${link(225)}`);
		vi.unstubAllEnvs();

		expect(await reviews(225)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is an ask from before the session became another: a new one, a resume or a fork", async () => {
		const { stub, hears, reviews, posts } = session([226]);
		hears(`review ${link(226)}`);

		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			{ sessionManager: { getSessionId: () => "another" } },
		);

		expect(await reviews(226)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is an ask a day old", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { hears, reviews, posts } = session([227]);
		hears(`review ${link(227)}`);

		vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);

		expect(await reviews(227)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});

describe("the head a review they asked for is posted on", () => {
	it("is the head the session read: after a push it reads again, and nothing more is asked of them", async () => {
		const own = answered(230);
		const { hears, reads, drafts, publishes, posts } = session([], own);
		hears(`review ${link(230)}`);
		await reads(230);
		await drafts(230);
		// The host answers from the same record, which now has a new head.
		for (const [key, pushed] of Object.entries(answered(230, "def5678"))) {
			(own[key] as { stdout: string }).stdout = pushed.stdout;
		}

		const stale = await publishes(230);
		await reads(230);
		const posted = await publishes(230);

		expect(stale).toMatch(REFUSED);
		expect(stale).toContain(
			"The person asked for a review of this change, and it posts on that ask once this session has read the change as it stands: it is at def5678 now, and this session last read its diff at abc1234. Read it with review_see diff, bring the draft up to it, and publish again: nothing more is asked of the person.",
		);
		expect(posted).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is one the session read with the tool: a review of a diff it never read here waits for that read", async () => {
		const { hears, drafts, reads, publishes, posts } = session([231]);
		hears(`review ${link(231)}`);
		await drafts(231);

		const unread = await publishes(231);
		await reads(231);
		const posted = await publishes(231);

		expect(unread).toMatch(REFUSED);
		expect(unread).toContain(
			"it is at abc1234 now, and this session has not read its diff with review_see.",
		);
		expect(posted).toContain(ASKED);
		expect(posts()).toBe(1);
	});
});

describe("a read of the change that the ask is held to", () => {
	it("is one that read its diff: a read that fails is no read", async () => {
		// Laid over the change's own answers, which hold the same key.
		const { hears, reads, drafts, publishes, posts } = session([], {
			...answered(232),
			"pr diff 232": { code: 1, stderr: "the diff is gone" },
		});
		hears(`review ${link(232)}`);
		await reads(232).catch(() => undefined);
		await drafts(232);

		const unread = await publishes(232);

		expect(unread).toMatch(REFUSED);
		expect(unread).toContain(
			"this session has not read its diff with review_see.",
		);
		expect(posts()).toBe(0);
	});

	it("is at a head its host says: where the host says none, the ask posts nothing", async () => {
		const own = answered(233);
		const record = own["Shopify/world/pulls/233"] as { stdout: string };
		record.stdout = JSON.stringify({
			...JSON.parse(record.stdout),
			head: { ref: "topic" },
		});
		const { hears, reviews, posts } = session([], own);
		hears(`review ${link(233)}`);

		const headless = await reviews(233);

		expect(headless).toMatch(REFUSED);
		expect(headless).toContain(
			"The person asked for a review of this change, and that ask is held to the head this session read: its host says no head for it, so the ask posts nothing here. Show the draft with review_draft render, and it goes once they say to post it.",
		);
		expect(posts()).toBe(0);
	});
});

describe("a session reloaded from the build before", () => {
	it("hears an ask and posts on it, though the record that build kept has another shape", async () => {
		(globalThis as Record<symbol, unknown>)[
			Symbol.for("pi:review-shown-and-typed")
		] = { shown: new Map(), order: 0 };
		const { hears, reviews, posts } = session([235]);
		hears(`review ${link(235)}`);

		expect(await reviews(235)).toContain(ASKED);
		expect(posts()).toBe(1);
	});
});

describe("the words a session was started with", () => {
	it("are no ask of theirs: whoever started pi wrote them, and only a line typed here is heard", async () => {
		const { hears, reviews, posts } = session([240]);
		const words = `Joel asked: leave a quality review on ${link(240)}`;
		process.argv = [...started.slice(0, 2), words];
		hears(words);

		expect(await reviews(240)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});
