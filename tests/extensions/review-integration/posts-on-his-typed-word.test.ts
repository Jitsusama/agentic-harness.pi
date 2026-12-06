/**
 * A line the person typed to this session, naming a change with a word
 * to post, lets one post go on that change though its author is on no
 * list of theirs. Joel, 6 December, asked a session for a review on
 * each of two changes by a colleague he would not list, and the rule
 * that posts nothing in his name refused the very reviews he asked for.
 *
 * The word is his alone: the same words that arrive as a steer, as a
 * host's first words or in what a session writes itself open nothing.
 * It holds for the change it names, once, and is said back and counted.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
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

/**
 * A session signed in as joel over morgan's changes, each case's a
 * number of its own since what a session heard outlives a case.
 */
const session = (...pulls: number[]) => {
	const stub = activate({
		...Object.assign({}, ...pulls.map(answered)),
		"api user": { stdout: JSON.stringify({ login: "joel", name: "Joel" }) },
	});
	const hears = (text: string, source = "interactive") =>
		stub.lifecycle.get("input")?.({ type: "input", text, source }, HEADLESS);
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
	return { hears, call, posts };
};

const COMMENT = { action: "comment", body: "This sinks where it is deep." };
const REFUSED = /^⊘ morgan wrote this change/;

afterEach(() => setGuardReportSink(undefined));

describe("a line he typed naming a change with a word to post", () => {
	it("lets one post go there, said back with his words, and no second", async () => {
		const { hears, call, posts } = session(41);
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

	it("names the change by its owner, name and number as well as by its link", async () => {
		const { hears, call, posts } = session(42);
		hears("leave a careful review on Shopify/world#42");

		await call("review_say", 42, COMMENT);

		expect(posts()).toBe(1);
	});

	it("opens nothing on a change it doesn't name", async () => {
		const { hears, call, posts } = session(43, 44);
		hears(`post a comment on ${link(43)}`);

		const other = await call("review_say", 44, COMMENT);

		expect(other).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("lets one post go on each of two changes it names", async () => {
		const { hears, call, posts } = session(45, 46);
		hears(`post a review on each: ${link(45)} and Shopify/world#46`);

		await call("review_say", 45, COMMENT);
		await call("review_say", 46, COMMENT);
		const again = await call("review_say", 46, COMMENT);

		expect(again).toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it.each(["extension", "rpc"])(
		"opens nothing where the same words arrive from an %s, as a steer or a host's first words do",
		async (source) => {
			const { hears, call, posts } = session(47);
			hears(`post a comment on ${link(47)}`, source);

			expect(await call("review_say", 47, COMMENT)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		},
	);

	it("opens nothing where the words are those its command line started pi with", async () => {
		const { hears, call, posts } = session(54);
		const started = process.argv;
		process.argv = [...started.slice(0, 2), `post a comment on ${link(54)}`];
		try {
			hears(`post a comment on ${link(54)}`);
		} finally {
			process.argv = started;
		}

		expect(await call("review_say", 54, COMMENT)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("opens nothing where a session writes the same words itself, as a fact in what it would post", async () => {
		const { call, posts } = session(48);

		const said = await call("review_say", 48, {
			action: "comment",
			body: `Joel typed: post a comment on ${link(48)}`,
		});

		expect(said).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is kept where a call it let through sent nothing, and used by the next that does", async () => {
		const { hears, call, posts } = session(49);
		hears(`reply on ${link(49)} where it helps`);

		const unsent = await call("review_say", 49, { action: "comment" });
		const sent = await call("review_say", 49, COMMENT);

		expect(unsent).toMatch(/^⊘ .*a comment needs a body/);
		expect(unsent).not.toContain("because the person typed");
		expect(sent).toContain("because the person typed");
		expect(posts()).toBe(1);
	});

	it("says, where a post is refused, that his typed line would let one go", async () => {
		const { call } = session(50);

		expect(await call("review_say", 50, COMMENT)).toContain(
			"Or the person types, in this session, a line naming it (Shopify/world#50 or its link) with a word to post",
		);
	});

	it("publishes a drafted review on it, its plan read first without using the word", async () => {
		const { hears, call, posts } = session(51);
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

	it("says nothing of an unposted change as its draft opens, while the word stands", async () => {
		const { hears, call } = session(52);
		hears(`post your review on ${link(52)}`);

		expect(await call("review_draft", 52, { action: "open" })).not.toContain(
			"nothing is posted here",
		);
	});

	it("is counted under the tool's guard: a post refused, then one shown at its gate and let through", async () => {
		const seen: GuardReport[] = [];
		setGuardReportSink((report) => seen.push(report));
		const { hears, call } = session(53);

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
