/**
 * A line the person typed to this session, naming a change and asking
 * for a post on it, lets one post go on that change though its author
 * is on no list of theirs. Joel, 6 December, asked a session for a
 * review on each of two changes by a colleague he would not list, and
 * the rule that posts nothing in his name refused the very reviews he
 * asked for.
 *
 * The word is his alone: the same words that arrive as a steer, as a
 * host's first words, as what pi was started with, under the harness's
 * header, in a session with no screen or in a subagent open nothing.
 * It holds for the change it names, once, for what it asked, until he
 * takes it back, and is said back and counted.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { automatedText } from "../../../lib/internal/automated.ts";
import { runStarted } from "../../../lib/internal/session/first-prompt.ts";
import { activate, HEADLESS, toolNamed } from "../support/review-extension.ts";

const link = (pull: number) => `https://github.com/Shopify/world/pull/${pull}`;

/** One open change by morgan, as its host answers it. */
const answered = (pull: number) => ({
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
	const stub = activate({
		...Object.assign({}, ...pulls.map(answered)),
		"api user": { stdout: JSON.stringify({ login: "joel", name: "Joel" }) },
		...more,
	});
	const hears = (text: string, source = "interactive", ctx: object = WINDOW) =>
		stub.lifecycle.get("input")?.({ type: "input", text, source }, ctx);
	const call = async (tool: string, pull: number, params: object) => {
		const answer = (await toolNamed(stub, tool).execute(
			"x",
			{ change: link(pull), ...params },
			undefined,
			undefined,
			HEADLESS,
		)) as { content: { text: string }[] };
		return answer.content.map((part) => part.text).join("\n");
	};
	const posts = () =>
		stub.commands.filter((command) => command.includes("POST")).length;
	return { stub, hears, call, posts };
};

const COMMENT = { action: "comment", body: "This sinks where it is deep." };
const REFUSED = /^⊘ morgan wrote this change/;
const POSTED = "because the person typed";

const started = process.argv;

beforeEach(() => {
	// What a session heard is kept for the process, and so is whether
	// its first input has passed: each case starts as a pi just started
	// with no words on its command line.
	for (const kept of [
		"pi:review-typed-words",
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

describe("a line he typed asking for a post on a change it names", () => {
	it("lets one post go there, said back with his words, and no second", async () => {
		const { hears, call, posts } = session([41]);
		hears(`post a comment on ${link(41)} about the deep end`);

		const first = await call("review_say", 41, COMMENT);
		const second = await call("review_say", 41, COMMENT);

		expect(first).not.toMatch(/^⊘/);
		expect(first).toContain(
			`Posted on Shopify/world#41 because the person typed: "post a comment on ${link(41)} about the deep end"`,
		);
		expect(second).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("tells him in his window that it was heard, and for which changes", () => {
		const { hears } = session([41]);

		hears(`post a comment on ${link(41)} and Shopify/world#42`);

		expect(told).toEqual([
			`Heard: one post may go on ${link(41)} and Shopify/world#42 on this line.`,
		]);
	});

	it("names the change by its owner, name and number as well as by its link", async () => {
		const { hears, call, posts } = session([42]);
		hears("leave a careful review on Shopify/world#42");

		await call("review_say", 42, COMMENT);

		expect(posts()).toBe(1);
	});

	it("opens nothing on a change it doesn't name", async () => {
		const { hears, call, posts } = session([43, 44]);
		hears(`post a comment on ${link(43)}`);

		expect(await call("review_say", 44, COMMENT)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("lets one post go on each of two changes it names", async () => {
		const { hears, call, posts } = session([45, 46]);
		hears(`post a review on each: ${link(45)} and Shopify/world#46`);

		await call("review_say", 45, COMMENT);
		await call("review_say", 46, COMMENT);
		const again = await call("review_say", 46, COMMENT);

		expect(again).toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("lets one post go where two calls ask at once", async () => {
		const { hears, call, posts } = session([47]);
		hears(`post a comment on ${link(47)}`);

		const both = await Promise.all([
			call("review_say", 47, COMMENT),
			call("review_say", 47, COMMENT),
		]);

		expect(both.filter((answer) => answer.includes(POSTED))).toHaveLength(1);
		expect(both.filter((answer) => REFUSED.test(answer))).toHaveLength(1);
		expect(posts()).toBe(1);
	});

	it("says, where a post is refused, the line that would let one go", async () => {
		const { call } = session([50]);

		expect(await call("review_say", 50, COMMENT)).toContain(
			"Or the person types, in this session, a line that asks for it by name, as `post on Shopify/world#50`: one post then goes here on their word.",
		);
	});

	it("is counted under the tool's guard: a post refused, then one shown at its gate and let through", async () => {
		const seen: GuardReport[] = [];
		setGuardReportSink((report) => seen.push(report));
		const { hears, call } = session([53]);

		await call("review_say", 53, COMMENT);
		hears(`comment on ${link(53)}`);
		await call("review_say", 53, COMMENT);

		expect(seen.map((report) => [report.guard, report.kind])).toEqual([
			["review-say", "refused"],
			["review-say", "shown"],
			["review-say", "waved"],
		]);
	});
});

describe("words that are not his own typing", () => {
	it.each(["extension", "rpc"])(
		"open nothing where pi marks them as from an %s, as a steer's or a host's first words are",
		async (source) => {
			const { hears, call, posts } = session([47]);
			hears(`post a comment on ${link(47)}`, source);

			expect(await call("review_say", 47, COMMENT)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		},
	);

	it("open nothing as the words pi's command line started it with, and one post once he types them since", async () => {
		const { hears, call, posts } = session([54]);
		process.argv = [...started.slice(0, 2), `post a comment on ${link(54)}`];

		hears(`post a comment on ${link(54)}`);
		const unheard = await call("review_say", 54, COMMENT);
		hears(`post a comment on ${link(54)}`);
		const heard = await call("review_say", 54, COMMENT);

		expect(unheard).toMatch(REFUSED);
		expect(heard).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("are not the first line typed after a reload of a pi started with words, whose start prompt has had its run", async () => {
		// A session takes a new harness by a reload, and its pi's command
		// line still holds the words it was started with.
		const { hears, call, posts } = session([69]);
		process.argv = [...started.slice(0, 2), "Review the two changes."];
		runStarted();

		hears(`post a comment on ${link(69)}`);

		expect(await call("review_say", 69, COMMENT)).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("open nothing as the text of a file pi was started on alone, which no command-line word matches", async () => {
		const { hears, call, posts } = session([55]);
		process.argv = [...started.slice(0, 2), "@brief.md"];

		hears(`Review the change.\npost a comment on ${link(55)}`);

		expect(await call("review_say", 55, COMMENT)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("open nothing as a later word of the command line, however long after the start", async () => {
		const { hears, call, posts } = session([56]);
		process.argv = [
			...started.slice(0, 2),
			"Read the change.",
			`post a comment on ${link(56)}`,
		];

		hears("Read the change.");
		hears("thanks");
		hears(`post a comment on ${link(56)}`);
		const unheard = await call("review_say", 56, COMMENT);
		hears(`post a comment on ${link(56)}`);
		const heard = await call("review_say", 56, COMMENT);

		expect(unheard).toMatch(REFUSED);
		expect(heard, "typed since, it is his").toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("open nothing in a session with no window to type in", async () => {
		const { hears, call, posts } = session([57]);
		hears(`post a comment on ${link(57)}`, "interactive", HEADLESS);

		expect(await call("review_say", 57, COMMENT)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("open nothing in a subagent, whose brief another session wrote", async () => {
		vi.stubEnv("SUBAGENT_RUN_ID", "run-1");
		const { hears, call, posts } = session([58]);
		hears(`post a comment on ${link(58)}`);

		expect(await call("review_say", 58, COMMENT)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each([
		[
			"under the harness's header",
			automatedText("background work is reporting", ""),
		],
		["in a peer's steer", "[XL4N3E is asking from outside this window] "],
	])("open nothing %s, though pi calls it typed", async (_how, before) => {
		const { hears, call, posts } = session([59]);
		// On a line of its own, where it reads as asking.
		hears(`${before}\npost a comment on ${link(59)}`);

		expect(await call("review_say", 59, COMMENT)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});

describe("how far his word goes", () => {
	it("is kept where a call it let through tried no send, and used by the next that does", async () => {
		const { hears, call, posts } = session([49]);
		hears(`reply on ${link(49)} where it helps`);

		const unsent = await call("review_say", 49, { action: "comment" });
		const sent = await call("review_say", 49, COMMENT);

		expect(unsent).toMatch(/^⊘ .*a comment needs a body/);
		expect(unsent).not.toContain(POSTED);
		expect(unsent).not.toContain("is used");
		expect(sent).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("is used by a send that failed, since it may have landed, and says so", async () => {
		const { hears, call } = session([60], {
			"POST repos/Shopify/world/issues/60/comments": {
				code: 1,
				stderr: "the host hung up",
			},
		});
		hears(`post a comment on ${link(60)}`);

		const failed = await call("review_say", 60, COMMENT);
		const again = await call("review_say", 60, COMMENT);

		expect(failed).toContain("the host hung up");
		expect(failed).toContain(
			"The line the person typed for Shopify/world#60 is used, though nothing is known to have landed",
		);
		expect(again).toMatch(REFUSED);
	});

	it("publishes a drafted review on it, its plan read first without using the word", async () => {
		const { hears, call, posts } = session([51]);
		await call("review_draft", 51, {
			action: "verdict",
			verdict: "comment",
			body: "Looks fine in the shallow end.",
		});
		hears(`publish your review on ${link(51)}`);

		const planned = await call("review_draft", 51, { action: "plan" });
		const published = await call("review_draft", 51, { action: "publish" });
		const again = await call("review_say", 51, COMMENT);

		expect(planned).not.toMatch(/^⊘/);
		expect(published).toContain(
			"Posted on Shopify/world#51 because the person typed",
		);
		expect(again).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("approves only where his line says approve", async () => {
		const { hears, call, posts } = session([61]);
		await call("review_draft", 61, {
			action: "verdict",
			verdict: "approve",
			body: "Ship it.",
		});
		hears(`comment on ${link(61)}`);

		const refused = await call("review_draft", 61, { action: "publish" });
		hears(`approve ${link(61)}`);
		const approved = await call("review_draft", 61, { action: "publish" });

		expect(refused).toMatch(REFUSED);
		expect(refused).toContain(
			"The line the person typed for it doesn't say to approve",
		);
		expect(approved).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("requests changes only where his line says to", async () => {
		const { hears, call, posts } = session([66]);
		await call("review_draft", 66, {
			action: "verdict",
			verdict: "request-changes",
			body: "It still sinks.",
		});
		hears(`post your review on ${link(66)}`);

		const refused = await call("review_draft", 66, { action: "publish" });
		hears(`request changes on ${link(66)}`);
		const requested = await call("review_draft", 66, { action: "publish" });

		expect(refused).toContain(
			"The line the person typed for it doesn't say to request changes",
		);
		expect(requested).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("keeps his newest twenty lines, an older one opening nothing", async () => {
		const { hears, call, posts } = session([67, 68]);
		hears(`post a comment on ${link(67)}`);
		for (let more = 0; more < 19; more += 1) {
			hears(`post a comment on Shopify/else#${more}`);
		}
		hears(`post a comment on ${link(68)}`);

		expect(await call("review_say", 67, COMMENT)).toMatch(REFUSED);
		expect(await call("review_say", 68, COMMENT)).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("is taken back by a later line that says not to, which he is told", async () => {
		const { hears, call, posts } = session([62]);
		hears(`post a comment on ${link(62)}`);
		hears(`don't post on ${link(62)} after all`);

		expect(await call("review_say", 62, COMMENT)).toMatch(REFUSED);
		expect(told.at(-1)).toBe(
			`Heard: nothing is posted on ${link(62)} on an earlier line of yours.`,
		);
		expect(posts()).toBe(0);
	});

	it("lapses twelve hours after he typed it", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { hears, call, posts } = session([63]);
		hears(`post a comment on ${link(63)}`);

		vi.setSystemTime(Date.now() + 12 * 60 * 60 * 1000);

		expect(await call("review_say", 63, COMMENT)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is forgotten when the session becomes another, by a new one, a resume or a fork", async () => {
		const { stub, hears, call, posts } = session([64]);
		hears(`post a comment on ${link(64)}`);

		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			{ sessionManager: { getSessionId: () => "another" } },
		);

		expect(await call("review_say", 64, COMMENT)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is kept through a reload, which leaves the session as it was", async () => {
		const { stub, hears, call, posts } = session([65]);
		hears(`post a comment on ${link(65)}`);

		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "reload" },
			{ sessionManager: { getSessionId: () => "the-same" } },
		);

		expect(await call("review_say", 65, COMMENT)).toContain(POSTED);
		expect(posts()).toBe(1);
	});

	it("says nothing of an unposted change as its draft opens, while the word stands", async () => {
		const { hears, call } = session([52]);
		hears(`post your review on ${link(52)}`);

		expect(await call("review_draft", 52, { action: "open" })).not.toContain(
			"nothing is posted here",
		);
		expect(
			await call("review_say", 52, COMMENT),
			"the read used nothing",
		).toContain(POSTED);
	});
});
