/**
 * A review the person was shown posts on their plain yes, and their
 * word stands while the draft's own words do.
 *
 * On 11 December Joel typed "post both" for two approvals he had been
 * shown, and typed it three times before they went: his word was held
 * to the head commit of each change as well as to the draft, so the
 * drafts read as changed with not a word of them different, were
 * shown again, and only a line typed after that second showing
 * counted. "having to say post it again". His word is held to what he
 * read: the remarks, the verdict and the summary. Commits pushed
 * since are said where the review goes, and void nothing. And once a
 * draft has been shown, a yes is a word to post it, as "post it" is.
 */

import { describe, expect, it } from "vitest";
import {
	answered,
	REFUSED,
	session,
	told,
} from "../../support/asked-review.ts";

/** A session over morgan's changes that shows its drafts as the tool renders them. */
const over = (pulls: number[], more: object = {}) => {
	const made = session(pulls, more);
	const shows = (pull: number) =>
		made.call("review_draft", pull, { action: "render" });
	const remarks = (pull: number, body: string) =>
		made.call("review_draft", pull, {
			action: "verdict",
			verdict: "comment",
			body,
		});
	return { ...made, shows, remarks };
};

/** The host now answers `pull` from the same record with its head at `sha`. */
const pushes = (own: Record<string, { stdout: string }>, pull: number) => {
	for (const [key, pushed] of Object.entries(answered(pull, "def5678"))) {
		const kept = own[key];
		if (kept !== undefined) kept.stdout = pushed.stdout;
	}
};

const MOVED =
	"Commits were pushed to the change after the draft was shown, and the review went on the newer head.";

describe("his word to post a draft he was shown", () => {
	it("stands though the change took new commits since, which the answer says", async () => {
		const own = answered(601);
		const { hears, drafts, shows, publishes, posts } = over([], own);
		await drafts(601, "approve");
		await shows(601);
		hears("post it");
		pushes(own, 601);

		const posted = await publishes(601);

		expect(posted).toContain(
			'Posted an approval on Shopify/world#601, as shown, because the person typed: "post it"',
		);
		expect(posted).toContain(MOVED);
		expect(told.at(-1)).toContain("pushed to it since it was shown");
		expect(posts()).toBe(1);
	});

	it("says nothing of commits where none were pushed", async () => {
		const { hears, drafts, shows, publishes } = over([602]);
		await drafts(602);
		await shows(602);
		hears("post it");

		expect(await publishes(602)).not.toContain(MOVED);
	});

	it("stands through a second showing of the same words", async () => {
		const own = answered(603);
		const { hears, drafts, shows, publishes, posts } = over([], own);
		await drafts(603);
		await shows(603);
		hears("post it");
		pushes(own, 603);
		await shows(603);

		expect(await publishes(603)).toContain("because the person typed");
		expect(posts()).toBe(1);
	});

	it("does not reach a draft whose words changed since he read it, which is shown again", async () => {
		const { hears, drafts, shows, remarks, publishes, posts } = over([604]);
		await drafts(604);
		await shows(604);
		hears("post it");
		await remarks(604, "Sinks like a stone, in words never shown.");

		const refused = await publishes(604);

		expect(refused).toMatch(REFUSED);
		expect(refused).toContain(
			"The draft has changed since the person was shown it: show it again with review_draft render, and it goes once they then say yes to it.",
		);
		expect(posts()).toBe(0);
	});
});

describe("his plain yes, typed after a draft was shown", () => {
	it.each(["yes", "do it", "you have my word", "ok", "yes, both"])(
		"posts it as shown on %j",
		async (line) => {
			const { hears, drafts, shows, publishes, posts } = over([611]);
			await drafts(611, "approve");
			await shows(611);
			hears(line);

			expect(await publishes(611)).toContain(
				`Posted an approval on Shopify/world#611, as shown, because the person typed: "${line}"`,
			);
			expect(posts()).toBe(1);
		},
	);

	it("posts each draft shown before it", async () => {
		const { hears, drafts, shows, publishes, posts } = over([612, 613]);
		await drafts(612, "approve");
		await drafts(613, "approve");
		await shows(612);
		await shows(613);
		hears("yes");

		expect(await publishes(612)).toContain("because the person typed");
		expect(await publishes(613)).toContain("because the person typed");
		expect(posts()).toBe(2);
	});

	it("posts a draft shown again after its words changed", async () => {
		const { hears, drafts, shows, remarks, publishes, posts } = over([614]);
		await drafts(614);
		await shows(614);
		hears("post it");
		await remarks(614, "Sinks like a stone.");
		await publishes(614);
		await shows(614);
		hears("yes");

		expect(await publishes(614)).toContain('because the person typed: "yes"');
		expect(posts()).toBe(1);
	});
});

describe("a yes that posts nothing", () => {
	it("is one typed before the draft was shown, though the run it began shows it", async () => {
		const { hears, drafts, shows, publishes, posts } = over([621]);
		await drafts(621);
		hears("yes");
		await shows(621);

		expect(await publishes(621)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is one typed before the draft was written", async () => {
		const { hears, drafts, shows, publishes, posts } = over([622]);
		hears("ok");
		await drafts(622);
		await shows(622);

		expect(await publishes(622)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each(["yes, but soften the second remark first", "ok?", "no"])(
		"is %j",
		async (line) => {
			const { hears, drafts, shows, publishes, posts } = over([623]);
			await drafts(623);
			await shows(623);
			hears(line);

			expect(await publishes(623)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		},
	);

	it("is one of a draft never shown", async () => {
		const { hears, drafts, publishes, posts } = over([624]);
		await drafts(624);
		hears("yes");

		expect(await publishes(624)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});
