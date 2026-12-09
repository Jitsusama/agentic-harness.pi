/**
 * A review the session showed the person as a draft goes on his plain
 * word. Joel, 6 December, asked a session for a review on each of two
 * changes by a colleague he would not list, and the rule that posts
 * nothing in his name refused the very reviews he asked for; told to
 * type a line naming each change and its verdict, he said "why are you
 * telling me to type commands in windows?". So he types what he would
 * say to a person, "post them", and the drafts `review_draft` rendered
 * in that window before his line go as they were shown, verdict and
 * all, once each.
 *
 * The word is his alone: the same words that arrive as a steer, as a
 * host's first words, as what pi was started with, under the harness's
 * header, in a session with no screen or in a subagent open nothing.
 * It reaches only what the tool showed, as it was shown, and is said
 * back in his window and counted.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../../lib/guardian/report.ts";
import { automatedText } from "../../../../lib/internal/automated.ts";
import { runStarted } from "../../../../lib/internal/session/first-prompt.ts";
import {
	activate,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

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
});

/** What the person was told in their own window. */
const told: string[] = [];

/** The session's own window, where a person types and is told things. */
const WINDOW = {
	...HEADLESS,
	hasUI: true,
	ui: { notify: (line: string) => void told.push(line) },
};

/**
 * A session signed in as joel over morgan's changes. A draft outlives
 * a case, so each case that drafts has a change of its own.
 */
const session = (pulls: number[], more: object = {}) => {
	// The first answer that matches a command wins, so a case's own
	// come before the change's.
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
	/** Draft a review of `pull` carrying `verdict`, unshown. */
	const drafts = (pull: number, verdict = "comment") =>
		call("review_draft", pull, {
			action: "verdict",
			verdict,
			body: "Looks fine in the shallow end.",
		});
	/** Show the person the draft on `pull`, as the tool renders it. */
	const shows = (pull: number, ctx: object = WINDOW) =>
		call("review_draft", pull, { action: "render" }, ctx);
	const publishes = (pull: number) =>
		call("review_draft", pull, { action: "publish" });
	const posts = () =>
		stub.commands.filter((command) => command.includes("POST")).length;
	return { stub, hears, call, drafts, shows, publishes, posts };
};

const COMMENT = { action: "comment", body: "This sinks where it is deep." };
const REFUSED = /^⊘ morgan wrote this change/;
const POSTED = "because the person typed";

const started = process.argv;

beforeEach(() => {
	// What a session heard and showed is kept for the process, and so
	// is whether its first input has passed: each case starts as a pi
	// just started with no words on its command line.
	for (const kept of [
		"pi:review-typed-words",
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

/** He types `text` while a run is going: to steer it, or to wait for its end. */
const typesMeanwhile = (
	stub: { lifecycle: Map<string, (...all: never[]) => unknown> },
	text: string,
	streamingBehavior: "steer" | "followUp",
) =>
	(
		stub.lifecycle.get("input") as
			| ((event: object, ctx: object) => unknown)
			| undefined
	)?.(
		{ type: "input", text, source: "interactive", streamingBehavior },
		WINDOW,
	);

// Joel, 9 December: he typed "post it" while the batch that rendered
// two drafts was still running. His line was stamped before the
// showing, the publish was refused for want of a line typed since,
// and the reviews went only when he typed it a second time: "fucking
// getting blocked again frmo doing work".
describe("his line saying to post, typed in the run that shows the draft", () => {
	it("goes where he typed it while the run that then showed the draft was still going", async () => {
		const { stub, drafts, shows, publishes, posts } = session([911]);
		await drafts(911);
		typesMeanwhile(stub, "post it", "steer");
		await shows(911);

		expect(await publishes(911)).toContain(
			'Posted a review on Shopify/world#911, as shown, because the person typed: "post it"',
		);
		expect(posts()).toBe(1);
	});

	it("goes where the draft changed between his line and its first showing, which he had seen in no form", async () => {
		const { stub, drafts, shows, publishes, posts } = session([917]);
		await drafts(917, "comment");
		typesMeanwhile(stub, "post it", "steer");
		await drafts(917, "approve");
		await shows(917);

		expect(await publishes(917)).toContain(
			"Posted an approval on Shopify/world#917, as shown",
		);
		expect(posts()).toBe(1);
	});

	it("reaches no draft begun after he typed, though his line began the run that shows it", async () => {
		const { hears, drafts, shows, publishes, posts } = session([912]);
		// Said of something else, before any review was written.
		hears("go ahead");
		await drafts(912);
		await shows(912);

		expect(await publishes(912)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("goes where he typed it to wait for the run going, and the run it began showed the draft", async () => {
		const { stub, drafts, shows, publishes, posts } = session([913]);
		await drafts(913);
		typesMeanwhile(stub, "post it", "followUp");
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		await shows(913);

		expect(await publishes(913)).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("reaches no draft first shown once the run it began has ended", async () => {
		const { stub, drafts, shows, publishes, posts } = session([914]);
		await drafts(914);
		typesMeanwhile(stub, "post it", "followUp");
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		await shows(914);

		expect(await publishes(914)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("reaches no draft he had been shown in another form, though it is shown again in that run", async () => {
		const { hears, drafts, shows, publishes, posts } = session([916]);
		await drafts(916, "comment");
		await shows(916);
		hears("post them");
		await drafts(916, "approve");
		await shows(916);

		expect(await publishes(916)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("still goes once only for each draft", async () => {
		const { stub, drafts, shows, publishes, posts } = session([915]);
		await drafts(915);
		typesMeanwhile(stub, "post it", "steer");
		await shows(915);

		expect(await publishes(915)).toContain(POSTED);
		expect(await publishes(915)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});
});

describe("a draft shown to him, and then his line saying to post", () => {
	it("goes as shown on a line that names no change, said back with his words, and once", async () => {
		const { hears, drafts, shows, publishes, posts } = session([41]);
		await drafts(41);
		await shows(41);
		hears("post them");

		const first = await publishes(41);
		const second = await publishes(41);

		expect(first).not.toMatch(/^⊘/);
		expect(first).toContain(
			'Posted a review on Shopify/world#41, as shown, because the person typed: "post them"',
		);
		expect(second).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it.each([
		"yes post it",
		"send those",
		"go ahead and post",
		"Publish them, please.",
		"ok, submit",
		"ship it",
		"go ahead",
	])("goes on %j, as he would say it to a person", async (line) => {
		const { hears, drafts, shows, publishes, posts } = session([42]);
		await drafts(42);
		await shows(42);
		hears(line);

		expect(await publishes(42)).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it.each([
		["approve", "an approval"],
		["request-changes", "a request for changes"],
	])(
		"goes with the verdict the draft was shown with, %s, which he doesn't name",
		async (verdict, said) => {
			const { hears, drafts, shows, publishes, posts } = session([43]);
			await drafts(43, verdict);
			await shows(43);
			hears("post them");

			expect(await publishes(43)).toContain(
				`Posted ${said} on Shopify/world#43, as shown, because the person typed`,
			);
			expect(posts()).toBe(1);
		},
	);

	it("sends each of two drafts shown before his one line", async () => {
		const { hears, drafts, shows, publishes, posts } = session([45, 46]);
		await drafts(45, "request-changes");
		await drafts(46, "approve");
		await shows(45);
		await shows(46);
		hears("post them");

		expect(await publishes(45)).toContain(POSTED);
		expect(await publishes(46)).toContain(POSTED);
		expect(await publishes(46)).toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("tells him in his window as it posts: the change, the verdict and his line", async () => {
		const { hears, drafts, shows, publishes } = session([44]);
		await drafts(44, "approve");
		await shows(44);
		hears("yes post it");

		await publishes(44);

		expect(told).toEqual([
			'Posting an approval on Shopify/world#44, as shown, because you typed: "yes post it"',
		]);
	});

	it("lets one post go where two publishes ask at once", async () => {
		const { hears, drafts, shows, publishes, posts } = session([47]);
		await drafts(47);
		await shows(47);
		hears("post them");

		const both = await Promise.all([publishes(47), publishes(47)]);

		expect(both.filter((answer) => answer.includes(POSTED))).toHaveLength(1);
		expect(posts()).toBe(1);
	});

	it("is counted under the publish guard: refused, then shown at its gate and let through", async () => {
		const seen: GuardReport[] = [];
		setGuardReportSink((report) => seen.push(report));
		const { hears, drafts, shows, publishes } = session([53]);
		await drafts(53);

		await publishes(53);
		await shows(53);
		hears("post it");
		await publishes(53);

		expect(seen.map((report) => [report.guard, report.kind])).toEqual([
			["review-publish", "refused"],
			["review-publish", "shown"],
			["review-publish", "waved"],
		]);
	});

	it("still goes where the session shows the same draft again after his line", async () => {
		const { hears, drafts, shows, publishes, posts } = session([48]);
		await drafts(48);
		await shows(48);
		hears("post them");
		await shows(48);

		expect(await publishes(48)).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("has its plan read first without the word being used", async () => {
		const { hears, call, drafts, shows, publishes, posts } = session([51]);
		await drafts(51);
		await shows(51);
		hears("post them");

		const planned = await call("review_draft", 51, { action: "plan" });

		expect(planned).not.toMatch(/^⊘/);
		expect(await publishes(51)).toContain(POSTED);
		expect(posts()).toBe(1);
	});
});

describe("what his line does not reach", () => {
	it("is a draft the tool never showed him, and the refusal says to show it", async () => {
		const { hears, drafts, publishes, posts } = session([70]);
		await drafts(70);
		hears("post them");

		const refused = await publishes(70);

		expect(refused).toMatch(REFUSED);
		expect(refused).toContain(
			"Or show the person this draft with review_draft render: once they then say, typed in this session's window, to post it, it goes as shown.",
		);
		expect(posts()).toBe(0);
	});

	it("is a draft shown only in a run after the one his line began, which takes a later line", async () => {
		const { stub, hears, drafts, shows, publishes, posts } = session([71]);
		await drafts(71);
		hears("post them");
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		await shows(71);

		const early = await publishes(71);
		hears("post it");
		const late = await publishes(71);

		expect(early).toMatch(REFUSED);
		expect(early).toContain(
			"The draft was shown, and the person has typed nothing since that says to post it: it goes, as shown, once they do, in this session's window.",
		);
		expect(late).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("is a draft changed in a later run than his line's, which is shown again and takes a later line", async () => {
		const { stub, hears, drafts, shows, publishes, posts } = session([72]);
		await drafts(72, "comment");
		await shows(72);
		hears("post them");
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		await drafts(72, "approve");

		const changed = await publishes(72);
		await shows(72);
		const reshown = await publishes(72);
		hears("post it");
		const posted = await publishes(72);

		expect(changed).toMatch(REFUSED);
		expect(changed).toContain(
			"The draft, or the change it is on, has changed since the person was shown it: show it again with review_draft render, and it goes once they then say to post it.",
		);
		expect(reshown).toContain("the person has typed nothing since");
		expect(posted).toContain("Posted an approval on Shopify/world#72");
		expect(posts()).toBe(1);
	});

	it("is a draft whose remarks changed since it was shown", async () => {
		const { hears, call, drafts, shows, publishes, posts } = session([85]);
		await drafts(85);
		await shows(85);
		hears("post them");
		await call("review_draft", 85, {
			action: "finding",
			path: "lib/pool.rb",
			body: "And this one was never shown.",
		});

		expect(await publishes(85)).toContain("show it again");
		expect(posts()).toBe(0);
	});

	it("is a draft whose summary changed since it was shown", async () => {
		const { hears, call, drafts, shows, publishes, posts } = session([86]);
		await drafts(86, "comment");
		await shows(86);
		hears("post them");
		await call("review_draft", 86, {
			action: "verdict",
			verdict: "comment",
			body: "Sinks like a stone, in words never shown.",
		});

		expect(await publishes(86)).toContain("show it again");
		expect(posts()).toBe(0);
	});

	it("is a draft on a change that took new commits since it was shown", async () => {
		const own = answered(87);
		const { hears, drafts, shows, publishes, posts } = session([], own);
		await drafts(87);
		await shows(87);
		hears("post them");
		// The host answers from the same record, which now has a new head.
		for (const [key, pushed] of Object.entries(answered(87, "def5678"))) {
			(own[key] as { stdout: string }).stdout = pushed.stdout;
		}

		const moved = await publishes(87);
		await shows(87);
		hears("post them");
		const posted = await publishes(87);

		expect(moved).toMatch(REFUSED);
		expect(moved).toContain(
			"The draft, or the change it is on, has changed since the person was shown it: show it again with review_draft render, and it goes once they then say to post it.",
		);
		expect(posted).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("is shown with its verdict first, which the remarks alone don't say", async () => {
		const { drafts, shows } = session([88]);
		await drafts(88, "request-changes");

		const shown = await shows(88);

		expect(shown).toContain("Looks fine in the shallow end.");
		expect(shown).toContain("## What Posting This Sends");
		expect(shown).toContain("- A request for changes.");
		expect(shown.indexOf("- A request for changes.")).toBeLessThan(
			shown.indexOf("Looks fine in the shallow end."),
		);
	});

	it("is shown and posted in a session reloaded from the build before, whose record under the old name has another shape", async () => {
		(globalThis as Record<symbol, unknown>)[
			Symbol.for("pi:review-typed-words")
		] = { words: [], claimed: new Set() };
		const { hears, drafts, shows, publishes, posts } = session([89]);
		await drafts(89);

		await shows(89);
		hears("post them");

		expect(await publishes(89)).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("is a draft rendered where there is no window to show it in", async () => {
		const { hears, drafts, shows, publishes, posts } = session([73]);
		await drafts(73);
		await shows(73, HEADLESS);
		hears("post them");

		expect(await publishes(73)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is a draft rendered in a subagent, whose window is nobody's", async () => {
		const { hears, drafts, shows, publishes, posts } = session([74]);
		await drafts(74);
		vi.stubEnv("SUBAGENT_RUN_ID", "run-1");
		await shows(74);
		vi.unstubAllEnvs();
		hears("post them");

		expect(await publishes(74)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each([
		"looks good to me",
		"thanks, I read both",
		"what would you say on the first one?",
		"the postman rang, and I posted the letter",
		"> post them",
		"/post them",
		"!post them",
	])("is anything on %j, which holds no word of his to post", async (line) => {
		const { hears, drafts, shows, publishes, posts } = session([75]);
		await drafts(75);
		await shows(75);
		hears(line);

		expect(await publishes(75)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is anything once he has typed a later line that doesn't say to post", async () => {
		const { hears, drafts, shows, publishes, posts } = session([76]);
		await drafts(76);
		await shows(76);
		hears("post them");
		hears("wait, hold on");

		expect(await publishes(76)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each(["don't post them yet", "do not send those"])(
		"is anything on a line that says not to: %s",
		async (line) => {
			const { hears, drafts, shows, publishes, posts } = session([79]);
			await drafts(79);
			await shows(79);
			hears(line);

			expect(await publishes(79)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		},
	);

	it("stays open past a command of his, which is said to pi and not to the session", async () => {
		const { hears, drafts, shows, publishes, posts } = session([77]);
		await drafts(77);
		await shows(77);
		hears("post them");
		hears("/guards");

		expect(await publishes(77)).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("is a remark sent outside a draft, which no line of his asks for, and the refusal says how one goes", async () => {
		const { hears, call, drafts, shows, posts } = session([78]);
		await drafts(78);
		await shows(78);
		hears("that reads well");

		const refused = await call("review_say", 78, COMMENT);

		expect(refused).toMatch(REFUSED);
		expect(refused).toContain(
			"Or put it in a draft and show the person that with review_draft render: once they then say, typed in this session's window, to post it, it goes as shown.",
		);
		expect(posts()).toBe(0);
	});

	it("is said of a change as its draft opens, with how a review of it goes", async () => {
		const { call } = session([52]);

		expect(await call("review_draft", 52, { action: "open" })).toContain(
			"Or put it in a draft and show the person that with review_draft render",
		);
	});
});

describe("words that are not his own typing", () => {
	/** A session whose draft on `pull` has been shown, ready for a word. */
	const shown = async (pull: number, more: object = {}) => {
		const at = session([pull], more);
		await at.drafts(pull);
		await at.shows(pull);
		return at;
	};

	it.each(["extension", "rpc"])(
		"open nothing where pi marks them as from an %s, as a steer's or a host's first words are",
		async (source) => {
			const { hears, publishes, posts } = await shown(80);
			hears("post them", source);

			expect(await publishes(80)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		},
	);

	it("open nothing as the words pi's command line started it with, and one post once he types them since", async () => {
		const { hears, publishes, posts } = await shown(54);
		process.argv = [...started.slice(0, 2), "post them"];

		hears("post them");
		const unheard = await publishes(54);
		hears("post them");
		const heard = await publishes(54);

		expect(unheard).toMatch(REFUSED);
		expect(heard).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("are not the first line typed after a reload of a pi started with words, whose start prompt has had its run", async () => {
		// A session takes a new harness by a reload, and its pi's command
		// line still holds the words it was started with.
		const { hears, publishes, posts } = await shown(69);
		process.argv = [...started.slice(0, 2), "Review the two changes."];
		runStarted();

		hears("post them");

		expect(await publishes(69)).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("open nothing as the text of a file pi was started on alone, which no command-line word matches", async () => {
		const { hears, publishes, posts } = await shown(55);
		process.argv = [...started.slice(0, 2), "@brief.md"];

		hears("Review the change.\npost them");

		expect(await publishes(55)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("open nothing as a later word of the command line, however long after the start", async () => {
		const { hears, publishes, posts } = await shown(56);
		process.argv = [...started.slice(0, 2), "Read the change.", "post them"];

		hears("Read the change.");
		hears("thanks");
		hears("post them");
		const unheard = await publishes(56);
		hears("post them");
		const heard = await publishes(56);

		expect(unheard).toMatch(REFUSED);
		expect(heard, "typed since, it is his").toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("open nothing in a session with no window to type in", async () => {
		const { hears, publishes, posts } = await shown(57);
		hears("post them", "interactive", HEADLESS);

		expect(await publishes(57)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("open nothing in a subagent, whose brief another session wrote", async () => {
		const { hears, publishes, posts } = await shown(58);
		vi.stubEnv("SUBAGENT_RUN_ID", "run-1");
		hears("post them");

		expect(await publishes(58)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each([
		[
			"under the harness's header",
			automatedText("background work is reporting", ""),
		],
		["in a peer's steer", "[XL4N3E is asking from outside this window] "],
	])("open nothing %s, though pi calls it typed", async (_how, before) => {
		const { hears, publishes, posts } = await shown(59);
		hears(`${before}\npost them`);

		expect(await publishes(59)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});

describe("how far his word goes", () => {
	it("is used by a send that failed, since it may have landed, and says so", async () => {
		const { hears, drafts, shows, publishes } = session([60], {
			"POST repos/Shopify/world/pulls/60/reviews": {
				code: 1,
				stderr: "the host hung up",
			},
		});
		await drafts(60);
		await shows(60);
		hears("post them");

		const failed = await publishes(60);
		const again = await publishes(60);

		expect(failed).toContain(
			"The line the person typed is used for Shopify/world#60, though nothing is known to have landed",
		);
		expect(again).toMatch(REFUSED);
	});

	it("lapses twelve hours after he typed it", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { hears, drafts, shows, publishes, posts } = session([63]);
		await drafts(63);
		await shows(63);
		hears("post them");

		vi.setSystemTime(Date.now() + 12 * 60 * 60 * 1000);

		expect(await publishes(63)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is forgotten, with what was shown, when the session becomes another: a new one, a resume or a fork", async () => {
		const { stub, hears, drafts, shows, publishes, posts } = session([64]);
		await drafts(64);
		await shows(64);
		hears("post them");

		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			{ sessionManager: { getSessionId: () => "another" } },
		);
		const forgotten = await publishes(64);
		hears("post them");

		expect(forgotten).toMatch(REFUSED);
		expect(await publishes(64), "unshown to the new session").toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is kept through a reload, which leaves the session as it was", async () => {
		const { stub, hears, drafts, shows, publishes, posts } = session([65]);
		await drafts(65);
		await shows(65);
		hears("post them");

		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "reload" },
			{ sessionManager: { getSessionId: () => "the-same" } },
		);

		expect(await publishes(65)).toContain(POSTED);
		expect(posts()).toBe(1);
	});
});
