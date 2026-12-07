/**
 * Whether anything may be posted in the person's name on a change: on
 * their own, always; on another's, only where its author is on the list
 * they keep, within what the entry is scoped to. Joel, 6 December, after
 * a session approved a colleague's change overnight in his name: "that
 * could have been something that I really wouldn't want to land", and
 * of comments, "it can give them hope that i support the work in some
 * way".
 *
 * And the list as the `review` section says it: an author as the host
 * names them, and where its entry holds, a repository and the paths a
 * change must stay inside. An entry that doesn't read is said and
 * dropped, never read as wider than it was written.
 */

import { describe, expect, it } from "vitest";
import { parseReviewSection } from "../../../lib/core/review/config.ts";
import {
	actingOn,
	type PostingFacts,
	postingOn,
	typedWords,
} from "../../../lib/core/review/posting.ts";

/** A change by `author` in World, touching `paths`, read as joel. */
const change = (
	author: string,
	paths: readonly string[] = ["areas/core/shop/app.rb"],
	more: Partial<PostingFacts> = {},
): PostingFacts => ({
	author,
	signedIn: "joel",
	repo: "delta:shop/world",
	paths: async () => [...paths],
	...more,
});

const PROJECT = "areas/platforms/their-project";

describe("posting in the person's name on a change", () => {
	it("may on their own change, whatever the list says", async () => {
		expect(await postingOn(change("Joel"), [])).toEqual({ may: true });
	});

	it("may not on another's with no list kept, and says who wrote it", async () => {
		const posting = await postingOn(change("morgan"), []);

		expect(posting).toEqual({
			may: false,
			why: "morgan wrote this change, which the list of authors whose changes are posted on in the person's name (review.posting.authors) doesn't cover, so nothing is posted here: no verdict, finding, reply or reaction. Read it, and write for the person alone: review_draft's render shows a draft as a document.",
		});
	});

	it("may on a change by an author listed with no scope, in any repository", async () => {
		const listed = [{ author: "Robin" }];

		expect(await postingOn(change("robin"), listed)).toEqual({ may: true });
		expect(
			await postingOn(
				change("robin", [], { repo: "github:Shopify/else" }),
				listed,
			),
		).toEqual({ may: true });
	});

	it("may on a listed author's change only inside the paths its entry names", async () => {
		const listed = [
			{ author: "sasha", repos: ["shop/world"], paths: [`${PROJECT}/`] },
		];
		const inside = change("sasha", [
			`${PROJECT}/node/main.rs`,
			`${PROJECT}/README.md`,
		]);
		const straying = change("sasha", [
			`${PROJECT}/node/main.rs`,
			"areas/core/shop/app.rb",
		]);
		const beside = change("sasha", [`${PROJECT}-tools/x.rs`]);

		expect(await postingOn(inside, listed)).toEqual({ may: true });
		expect((await postingOn(straying, listed)).may, "one file outside").toBe(
			false,
		);
		expect((await postingOn(beside, listed)).may, "a folder beside").toBe(
			false,
		);
	});

	it("says, of a listed author's change outside its entry's paths, that it strays", async () => {
		const listed = [{ author: "sasha", paths: [PROJECT] }];

		expect(
			await postingOn(change("sasha", ["areas/core/shop/app.rb"]), listed),
		).toEqual({
			may: false,
			why: "sasha wrote this change, and their entry in the list of authors whose changes are posted on (review.posting.authors) holds only for changes that stay inside its paths, which this one doesn't, so nothing is posted here: no verdict, finding, reply or reaction. Read it, and write for the person alone: review_draft's render shows a draft as a document.",
		});
	});

	it("says so where a scoped entry's change shows no paths to judge it by, its diff unread", async () => {
		const listed = [{ author: "sasha", paths: [PROJECT] }];
		const unread = change("sasha", []);

		expect(await postingOn(unread, listed)).toEqual({
			may: false,
			why: "sasha wrote this change, and their entry in the list of authors whose changes are posted on (review.posting.authors) holds only for changes that stay inside its paths, and this one shows no paths to judge it by, so nothing is posted here: no verdict, finding, reply or reaction. Read it, and write for the person alone: review_draft's render shows a draft as a document.",
		});
	});

	it("may where an entry names the one file a change touches", async () => {
		const listed = [{ author: "sasha", paths: [`${PROJECT}/README.md`] }];

		expect(
			await postingOn(change("sasha", [`${PROJECT}/README.md`]), listed),
		).toEqual({ may: true });
	});

	it("may not where a scoped entry's change shows no paths, which can't be judged", async () => {
		const listed = [{ author: "sasha", paths: [PROJECT] }];

		const posting = await postingOn(change("sasha", []), listed);

		expect(posting.may, "unjudged").toBe(false);
	});

	it("may not on a listed author's change in a repository its entry doesn't name", async () => {
		const listed = [{ author: "sasha", repos: ["shop/world"] }];
		const elsewhere = change("sasha", [], { repo: "github:Shopify/else" });

		expect((await postingOn(elsewhere, listed)).may, "elsewhere").toBe(false);
		expect((await postingOn(change("sasha"), listed)).may, "in it").toBe(true);
	});

	it("reads an entry's repository as the whole of one, in any case, never as part of another's name", async () => {
		const short = [{ author: "sasha", repos: ["shop/world"] }];
		const whole = [{ author: "sasha", repos: ["delta:shop/world"] }];
		const inRepo = (repo: string, listed: typeof short) =>
			postingOn(change("sasha", [], { repo }), listed).then(({ may }) =>
				may ? "may" : "may not",
			);

		expect(await inRepo("DELTA:Shop/World", short)).toBe("may");
		expect(await inRepo("delta:shop/world-tools", short)).toBe("may not");
		expect(await inRepo("delta:workshop/world", short)).toBe("may not");
		expect(await inRepo("delta:shop/world", whole)).toBe("may");
		expect(await inRepo("github:shop/world", whole)).toBe("may not");
	});

	it("reads no paths for an entry that names none, or an author it doesn't name", async () => {
		let read = 0;
		const counted = (author: string) =>
			change(author, [], {
				paths: async () => {
					read += 1;
					return [];
				},
			});

		await postingOn(counted("robin"), [{ author: "robin" }]);
		await postingOn(counted("morgan"), [{ author: "sasha", paths: [PROJECT] }]);
		await postingOn(counted("joel"), [{ author: "joel", paths: [PROJECT] }]);

		expect(read).toBe(0);
	});

	it("may not where its host names no author, even to one signed in under no name", async () => {
		const posting = await postingOn(change("", [], { signedIn: "" }), [
			{ author: "robin" },
		]);

		expect(posting).toEqual({
			may: false,
			why: "This change's host didn't say who wrote it, so it can't be told from the person's own, and nothing is posted here. Read it, and write for the person alone: review_draft's render shows a draft as a document.",
		});
	});

	it("may not where its host can't say who is signed in, since whose change it is can't be told", async () => {
		const posting = await postingOn(
			change("joel", [], { signedIn: undefined }),
			[],
		);

		expect(posting).toEqual({
			may: false,
			why: "This change's host didn't say who is signed in, so it can't be told from the person's own, and nothing is posted here. Read it, and write for the person alone: review_draft's render shows a draft as a document.",
		});
	});

	it("says why its host didn't say who is signed in, where the host gave a reason", async () => {
		const posting = await postingOn(
			change("joel", [], { signedIn: undefined, unsaid: "HTTP 401" }),
			[],
		);

		expect(posting).toEqual({
			may: false,
			why: "This change's host didn't say who is signed in (HTTP 401), so it can't be told from the person's own, and nothing is posted here. Read it, and write for the person alone: review_draft's render shows a draft as a document.",
		});
	});
});

describe("what the person typed about posting on a change", () => {
	const LINK = "https://github.com/Shopify/world/pull/31";
	const ASKS = { says: "post", approves: false, requestsChanges: false };

	it("is a line that asks for a post and names a change, by its link or its owner, name and number", () => {
		expect(
			typedWords(`post your review on ${LINK}, and on Shopify/world#32.`),
		).toEqual([
			{
				...ASKS,
				line: `post your review on ${LINK}, and on Shopify/world#32.`,
				names: [LINK, "Shopify/world#32"],
			},
		]);
	});

	it.each([
		"publish it on Shopify/world#31",
		"submit the review to Shopify/world#31",
		"comment on Shopify/world#31",
		"reply on Shopify/world#31",
		"respond to them on Shopify/world#31",
		"leave a quality review on Shopify/world#31",
		"please post on Shopify/world#31",
		"ok, go ahead and post on Shopify/world#31",
		"you can post your review on Shopify/world#31 now",
		"give Shopify/world#31 a careful look and then leave a review",
	])("reads %j as asking for a post", (line) => {
		expect(typedWords(line)).toEqual([
			{ ...ASKS, line, names: ["Shopify/world#31"] },
		]);
	});

	it("says which of them ask to approve or to request changes, which a word to post alone does not", () => {
		expect(typedWords("approve Shopify/world#31")).toMatchObject([
			{ says: "post", approves: true, requestsChanges: false },
		]);
		expect(typedWords("request changes on Shopify/world#31")).toMatchObject([
			{ says: "post", approves: false, requestsChanges: true },
		]);
		expect(
			typedWords("post an approving review on Shopify/world#31"),
		).toMatchObject([{ says: "post", approves: false }]);
	});

	it.each([
		["names no change", "post your review when it is ready"],
		["names one by a bare number", "post your review on #31"],
		["asks only for a look", `review ${LINK} and tell me what you think`],
		["asks only for a draft", `draft a comment on ${LINK}`],
		["asks a question", `should I approve ${LINK}?`],
		["asks by its mark alone", `approve ${LINK}?`],
		["asks what was said", "did anyone reply on Shopify/world#31 yet?"],
		[
			"speaks of a comment",
			"what does the top comment on Shopify/world#31 say",
		],
		["says he will himself", "I'll post my review on Shopify/world#31 myself"],
		["denies asking", "i didnt ask you to comment on Shopify/world#31"],
		["advises against", "you shouldnt approve Shopify/world#31"],
		["puts it off", `post on ${LINK} once I've read the draft`],
		["makes it wait on a check", `post on ${LINK} if CI is green`],
		["narrows it", `only post on ${LINK} if CI is green`],
		["says it of a merge", "post-merge cleanup for Shopify/world#31"],
		["quotes another", `morgan said "please approve ${LINK}"`],
		["is quoted from another", `> ok, post your review on ${LINK}`],
		[
			"has its only such word inside the link",
			"look at https://host.example/reply/31",
		],
		[
			"runs past what a typed instruction does",
			`post on ${LINK} ${"again ".repeat(80)}`,
		],
	])("is nothing for a line that %s", (_why, line) => {
		expect(typedWords(line)).toEqual([]);
	});

	it.each([
		`don't post on ${LINK}`,
		`do not comment on ${LINK} yet`,
		`never approve ${LINK}`,
		`stop, leave ${LINK} alone`,
		`hold off on ${LINK}`,
		`wait for me before posting on ${LINK}`,
		`ok, cancel the review on ${LINK}`,
	])("reads %j as taking a word back", (line) => {
		expect(typedWords(line)).toMatchObject([{ says: "stop", names: [LINK] }]);
	});

	it("takes the asking and the name only together, on one line of several", () => {
		expect(
			typedWords(`Have a look at ${LINK}\nthen post what you found`),
		).toEqual([]);
		expect(
			typedWords(`First read it.\nThen post your review on ${LINK}`),
		).toEqual([
			{ ...ASKS, line: `Then post your review on ${LINK}`, names: [LINK] },
		]);
	});
});

describe("whether a change may be acted on in the person's name, beyond its conversation", () => {
	const BY_HAND =
		"Its title and body, its state, its reviewers, its checks and its merge are the person's to do by hand.";

	it("may on their own change, the host naming them in another case", () => {
		expect(actingOn({ author: "Joel ", signedIn: "joel" })).toEqual({
			may: true,
		});
	});

	it("may not on another's, and says the list changes nothing", () => {
		expect(actingOn({ author: "morgan", signedIn: "joel" })).toEqual({
			may: false,
			why: `morgan wrote this change, so nothing is done to it in the person's name, whatever the list of authors whose changes are posted on says. ${BY_HAND}`,
		});
	});

	it("may not where its host didn't say who wrote it", () => {
		expect(actingOn({ author: " ", signedIn: "joel" })).toEqual({
			may: false,
			why: `This change's host didn't say who wrote it, so it can't be told from the person's own, and nothing is done to it here. ${BY_HAND}`,
		});
	});

	it("may not where its host failed to say who is signed in, and leaves it to be asked again", () => {
		expect(
			actingOn({ author: "joel", signedIn: undefined, unsaid: "HTTP 401" }),
		).toEqual({
			may: false,
			why: "This change's host didn't say who is signed in (HTTP 401), so it can't be told from the person's own, and nothing is done to it here until it does.",
		});
	});
});

/** Parse a `review` section holding just this list. */
const read = (authors: unknown) => parseReviewSection({ posting: { authors } });

describe("reading the repositories the person lists as their own", () => {
	it("keeps each name, and none where the section names none", () => {
		expect(
			parseReviewSection({ own: ["Jitsusama/widgets", "github:shop/world"] }),
		).toEqual({
			config: { own: ["Jitsusama/widgets", "github:shop/world"] },
			problems: [],
		});
		expect(parseReviewSection({})).toEqual({ config: {}, problems: [] });
	});

	it("refuses a list that is none, or holds what is no name, rather than reading part of it", () => {
		expect(parseReviewSection({ own: "shop/world" })).toEqual({
			config: {},
			problems: ["review.own should be a list of repository names."],
		});
		expect(parseReviewSection({ own: ["shop/world", ""] })).toEqual({
			config: {},
			problems: ["review.own should be a list of repository names."],
		});
	});
});

describe("reading the authors whose changes are posted on", () => {
	it("keeps an author alone, and one scoped to a repository and paths", () => {
		const { config, problems } = read([
			{ author: "robin" },
			{
				author: "sasha",
				repos: ["shop/world"],
				paths: ["areas/platforms/their-project"],
			},
		]);

		expect(problems).toEqual([]);
		expect(config.posting).toEqual([
			{ author: "robin" },
			{
				author: "sasha",
				repos: ["shop/world"],
				paths: ["areas/platforms/their-project"],
			},
		]);
	});

	it("keeps no list where the section names none", () => {
		expect(parseReviewSection({}).config.posting).toBeUndefined();
	});

	it("refuses an entry with no author, saying which", () => {
		const { config, problems } = read([
			{ repos: ["shop/world"] },
			{ author: " " },
		]);

		expect(config.posting).toBeUndefined();
		expect(problems).toEqual([
			'review.posting.authors[0] needs a non-empty "author" string.',
			'review.posting.authors[1] needs a non-empty "author" string.',
		]);
	});

	it("drops an entry whose scope doesn't read, rather than reading it as unscoped", () => {
		const { config, problems } = read([
			{ author: "sasha", paths: "areas/platforms/their-project" },
			{ author: "jules", repos: [7] },
			{ author: "morgan", paths: [""] },
		]);

		expect(config.posting).toBeUndefined();
		expect(problems).toEqual([
			'review.posting.authors[0] has "paths" that is not a list of non-empty strings, so the entry is dropped rather than read as any path.',
			'review.posting.authors[1] has "repos" that is not a list of non-empty strings, so the entry is dropped rather than read as any repository.',
			'review.posting.authors[2] has "paths" that is not a list of non-empty strings, so the entry is dropped rather than read as any path.',
		]);
	});

	it("drops an entry that names a key it doesn't take, rather than reading it without it", () => {
		const { config, problems } = read([
			{ author: "sasha", repo: ["shop/world"] },
			{ author: "jules", Paths: ["areas/platforms/their-project"] },
			{ author: "robin" },
		]);

		expect(config.posting).toEqual([{ author: "robin" }]);
		expect(problems).toEqual([
			'review.posting.authors[0] has "repo", which is no key an entry takes (author, repos, paths), so the entry is dropped rather than read without it.',
			'review.posting.authors[1] has "Paths", which is no key an entry takes (author, repos, paths), so the entry is dropped rather than read without it.',
		]);
	});

	it("refuses a list that is no list", () => {
		expect(read({ author: "robin" }).problems).toEqual([
			"review.posting.authors should be a list of entries.",
		]);
		expect(parseReviewSection({ posting: "robin" }).problems).toEqual([
			"review.posting should be an object holding an authors list.",
		]);
	});
});
