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
import { parseReviewSection } from "../../../../lib/core/review/config.ts";
import {
	actingOn,
	asksToPost,
	changeKey,
	isNamed,
	type PostingFacts,
	postingOn,
	reviewsAskedFor,
	reviewsTakenBack,
	takesEveryReviewBack,
} from "../../../../lib/core/review/posting.ts";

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

describe("whether what the person typed says to post", () => {
	it.each([
		"post them",
		"yes post it",
		"send those",
		"go ahead and post",
		"Go ahead.",
		"PUBLISH them",
		"ok, submit",
		"ship it",
		"thanks for both.\nplease post them now",
	])("hears %j as saying to", (typed) => {
		expect(asksToPost(typed), typed).toBe(true);
	});

	it.each([
		"",
		"looks good to me",
		"what would you say on the first one?",
		"I posted the letter, and the postman is sending more",
		"the shipment is ahead of the going rate",
		"> post them",
		"they wrote:\n> go ahead and send it\nthoughts?",
	])("hears no word to post in %j", (typed) => {
		expect(asksToPost(typed), typed).toBe(false);
	});

	it.each([
		"don't post them yet",
		"Do not send those",
		"please don\u2019t post it",
		"never publish that one",
		"don't go ahead",
		"do not just submit it",
		"post the first.\ndon't post the second",
		"I don't want you to post them yet",
		"I don't think you should send that",
		"do not under any circumstances whatsoever post them",
		"do not, under any circumstances, post it",
		"post them. Actually don't.",
		"please don't\npost them yet",
		"let's not post them yet",
		"not ready to send those",
		"you shouldn't post that",
		"I didn't say to post",
		"can't ship this yet",
		"we cannot publish that",
		"don`t post them",
		"don;t post them",
		"do *not* post them",
		"do not re-send it",
		"don't auto-publish",
	])("hears %j as saying not to", (typed) => {
		expect(asksToPost(typed), typed).toBe(false);
	});

	it.each([
		"don't wait, post them",
		"post them, and don't worry about the nits",
		"don't forget to post them",
		"don't hesitate to send those",
		"don't wait to post them",
		"why don't you just post it",
		"why not post them now",
		"never mind, just send it",
		"never mind go ahead",
		"I don't care, just post them",
		"don't be shy, post them",
		"don't be shy just post them",
		"not what I would have said but post them",
		"I wasn't going to say much: post them",
		"do not ask me again and again and again, just go ahead and post",
	])(
		"hears %j as saying to, the turning down being of something else",
		(typed) => {
			expect(asksToPost(typed), typed).toBe(true);
		},
	);
});

describe("a change one of the person's own accounts wrote", () => {
	const OWN = ["River-Bot", "runtime@agents.example"];

	it("is posted on as their own, in any case, with no list kept", async () => {
		expect(
			await postingOn(change("river-bot", undefined, { own: OWN }), []),
		).toEqual({ may: true });
	});

	it("is acted on as their own, whoever is signed in", () => {
		expect(
			actingOn({
				author: "runtime@agents.example",
				signedIn: "joel",
				own: OWN,
			}),
		).toEqual({ may: true });
		expect(
			actingOn({ author: "river-bot", signedIn: undefined, own: OWN }),
			"where the host didn't say who is signed in",
		).toEqual({ may: true });
	});

	it("makes nobody else's change their own, nor one with no author named", async () => {
		expect(
			(await postingOn(change("morgan", undefined, { own: OWN }), [])).may,
			"a post on another's",
		).toBe(false);
		expect(
			actingOn({ author: " ", signedIn: "joel", own: [" "] }).may,
			"an act on a change with no author",
		).toBe(false);
	});
});

describe("whether a change may be acted on in the person's name, beyond its conversation", () => {
	const UNASKED =
		"no line the person typed in this session's window asks for this of it";
	const ELSEWHERE =
		"Where they asked for it somewhere this session can't see, say so to them, or put it to their steward as a question (mesh_send to: person), naming the change and the act.";

	it("may on their own change, the host naming them in another case", () => {
		expect(actingOn({ author: "Joel ", signedIn: "joel" })).toEqual({
			may: true,
		});
	});

	it("may not on another's no line of the person's asks for, and says where to take it", () => {
		expect(actingOn({ author: "morgan", signedIn: "joel" })).toEqual({
			may: false,
			why: `morgan wrote this change, and ${UNASKED}, so it isn't done in their name. ${ELSEWHERE}`,
		});
	});

	it("may not where the person's newest line on it says not to, and says which line", () => {
		expect(
			actingOn(
				{ author: "morgan", signedIn: "joel" },
				{ not: "don't merge it yet" },
			),
		).toEqual({
			may: false,
			why: "morgan wrote this change, and the person's newest line on this says not to (\"don't merge it yet\"), so it isn't done in their name. It goes once a line they type in this session's window says to.",
		});
	});

	it("never leaves an act to the person's hands", () => {
		for (const facts of [
			{ author: "morgan", signedIn: "joel" },
			{ author: " ", signedIn: "joel" },
			{ author: "morgan", signedIn: undefined },
		]) {
			const refused = actingOn(facts);
			expect(refused.may ? "" : refused.why).not.toContain("by hand");
		}
	});

	it("may not where its host didn't say who wrote it", () => {
		expect(actingOn({ author: " ", signedIn: "joel" })).toEqual({
			may: false,
			why: `This change's host didn't say who wrote it, so it can't be told from the person's own, and ${UNASKED}, so nothing is done to it here. ${ELSEWHERE}`,
		});
	});

	it("may not where its host failed to say who is signed in, and leaves it to be asked again", () => {
		expect(
			actingOn({ author: "joel", signedIn: undefined, unsaid: "HTTP 401" }),
		).toEqual({
			may: false,
			why: "This change's host didn't say who is signed in (HTTP 401), so it can't be told from the person's own, and nothing is done to it here until it does, or a line the person types in this session's window asks for it.",
		});
	});
});

/** Parse a `review` section holding just this list. */
const read = (authors: unknown) => parseReviewSection({ posting: { authors } });

describe("reading which changes a typed line asks a review of", () => {
	const world = (number: string, host = "github.com") => ({
		host,
		repo: "shopify/world",
		number,
	});

	it("takes a change by its link, whatever follows the number", () => {
		expect(
			reviewsAskedFor(
				"leave a quality review on https://github.com/Shopify/world/pull/12/files#diff-1",
			),
		).toEqual([world("12")]);
	});

	it("takes a change as its host labels it, with no host to hold it to", () => {
		expect(reviewsAskedFor("Review Shopify/world#12, please.")).toEqual([
			{ repo: "shopify/world", number: "12" },
		]);
	});

	it("takes each change the lines name, once, where any line asks for a review", () => {
		expect(
			reviewsAskedFor(
				[
					"give me feedback on each:",
					"https://github.com/Shopify/world/pull/12",
					"https://delta.example/shop/world/pull/2634735",
					"https://github.com/Shopify/world/pull/12",
				].join("\n"),
			),
		).toEqual([
			world("12"),
			{ host: "delta.example", repo: "shop/world", number: "2634735" },
		]);
	});

	it.each([
		["names a change and asks for no review", "see Shopify/world#12"],
		["asks for a review and names no change", "review it"],
		["asks and names only in a quoted line", "> review Shopify/world#12"],
		["holds review only inside another word", "preview Shopify/world#12"],
		[
			"names an issue, which is no change",
			"review https://github.com/Shopify/world/issues/12",
		],
		[
			"holds the word only in a link's own letters",
			"see https://github.com/Shopify/review/pull/12",
		],
		["holds the word only in a label's own letters", "see Shopify/review#12"],
		["says a review is done", "I reviewed Shopify/world#12 yesterday"],
		["says not to review it", "don't review Shopify/world#12 after all"],
		["says to stop", "stop reviewing Shopify/world#12"],
		[
			"says not to post the review",
			"Do not post a review on Shopify/world#12 yet",
		],
	])("takes none from a line that %s", (_what, line) => {
		expect(reviewsAskedFor(line)).toEqual([]);
	});

	it("leaves a quoted line's change out of an ask made outside it", () => {
		expect(
			reviewsAskedFor("> Shopify/world#12\nreview Shopify/world#13"),
		).toEqual([{ repo: "shopify/world", number: "13" }]);
	});
});

describe("reading which changes a typed line takes a review back from", () => {
	const twelve = [{ repo: "shopify/world", number: "12" }];

	it.each([
		"don't review Shopify/world#12 after all",
		"Stop the review of Shopify/world#12",
		"cancel that review: Shopify/world#12",
		"never mind the review of Shopify/world#12",
		"no need for a review of Shopify/world#12",
		"do not post a review on Shopify/world#12",
		"hold off on that review of Shopify/world#12",
		"Don't leave feedback on Shopify/world#12",
		"no need to give feedback on Shopify/world#12",
		"don\u2019t review Shopify/world#12",
	])("takes back each change named in: %s", (line) => {
		expect(reviewsTakenBack(line)).toEqual(twelve);
	});

	it.each([
		"review Shopify/world#12, and don't be lazy about it",
		"review Shopify/world#12. Don't hold back",
		"don't forget to review Shopify/world#12",
		"don't forget to leave a quality review on Shopify/world#12",
		"stop what you are doing and review Shopify/world#12",
		"review Shopify/world#12\ndon't post a review of the vendored half",
		"see Shopify/world#12",
		"> don't review Shopify/world#12",
	])("takes none back in: %s", (line) => {
		expect(reviewsTakenBack(line)).toEqual([]);
	});

	it.each([
		"review Shopify/world#12, and don't be lazy about it",
		"don't forget to review Shopify/world#12",
	])(
		"leaves an ask standing where the words turn no review down: %s",
		(line) => {
			expect(reviewsAskedFor(line)).toEqual(twelve);
		},
	);
});

describe("reading a line that says not to review and holds a word that asks beside it", () => {
	const one = { repo: "shopify/world", number: "1" };
	const two = { repo: "shopify/world", number: "2" };

	it.each([
		["don't review Shopify/world#1 yet, I want feedback from Sam first", [one]],
		["stop the review of Shopify/world#1, the feedback is in", [one]],
		[
			"don't review Shopify/world#1, review Shopify/world#2 instead",
			[one, two],
		],
		["review Shopify/world#1 but don't review Shopify/world#2", [one, two]],
		[
			"review Shopify/world#1, on second thought don't review the changes",
			[one],
		],
		[
			"review Shopify/world#1 - actually don't review the diff yet, wait for my push",
			[one],
		],
		["review Shopify/world#1, sorry, do not review the patch", [one]],
		["review Shopify/world#1, stop the review of the work for now", [one]],
		["review Shopify/world#1, cancel the review for the time being", [one]],
		["review Shopify/world#1, never mind the review for the moment", [one]],
		["review Shopify/world#1, but don't review the generated files", [one]],
		["review Shopify/world#1, but don't post it yet", [one]],
		[
			"review Shopify/world#1 but do not post the review until I have read it",
			[one],
		],
		["feedback on Shopify/world#1 please, I don't want you to post it", [one]],
	])("asks for nothing it names and takes each back: %s", (line, back) => {
		expect(reviewsAskedFor(line)).toEqual([]);
		expect(reviewsTakenBack(line)).toEqual(back);
	});

	it("still asks where it says not to wait or forget to post it", () => {
		const line = "review Shopify/world#1, and don't forget to post it";

		expect(reviewsAskedFor(line)).toEqual([one]);
	});
});

describe("reading words of several lines where one turns a review down", () => {
	it.each([
		"review Shopify/world#1\ndon't post it yet",
		"review Shopify/world#1\nbut do not post anything until I say",
		"review Shopify/world#1\nactually, don't review it after all",
		"please review Shopify/world#1.\nOn reflection, stop the review.",
		"review Shopify/world#1\ndon't review the generated files",
		"see Shopify/world#1\nreview it, but don't post it yet",
		"stop the review\nreview Shopify/world#1",
	])(
		"asks for nothing where a line turns down and names no change: %j",
		(words) => {
			expect(takesEveryReviewBack(words), words).toBe(true);
			expect(reviewsAskedFor(words)).toEqual([]);
		},
	);

	it.each([
		"review Shopify/world#1\ndon't review Shopify/world#1",
		"don't review Shopify/world#1\nok, review https://github.com/Shopify/world/pull/1",
	])("asks for no change a line of them turns down by name: %j", (words) => {
		expect(reviewsAskedFor(words)).toEqual([]);
		expect(reviewsTakenBack(words)).toHaveLength(1);
	});
});

describe("reading words where the only word of a review turns one down", () => {
	it("asks for no change another line only names", () => {
		const words = "see Shopify/world#1\ndon't review Shopify/world#2";

		expect(reviewsAskedFor(words)).toEqual([]);
	});
});

describe("reading words that ask a review of one change and turn one down of another", () => {
	it("asks of the one and takes back the other", () => {
		const words = "review Shopify/world#13\ndon't review Shopify/world#12";

		expect(reviewsAskedFor(words)).toEqual([
			{ repo: "shopify/world", number: "13" },
		]);
		expect(reviewsTakenBack(words)).toEqual([
			{ repo: "shopify/world", number: "12" },
		]);
	});
});

describe("telling whether a typed line takes back every review asked for", () => {
	it.each([
		"stop the review",
		"don't review it after all",
		"never mind the review, I will do it myself",
		"hold off on that feedback",
		"don't post them yet",
		"do not send it until I say",
		"don't review the generated files",
		"review it, but don't review the lock file",
		"don't review Shopify/world#12\nstop the review",
	])("does where it turns a review down and names no change: %s", (line) => {
		expect(takesEveryReviewBack(line), line).toBe(true);
	});

	it.each([
		"don't review Shopify/world#12 after all",
		"review it, and don't be lazy",
		"review Shopify/world#12, but don't review the generated files",
		"> stop the review",
		"looks good",
	])("does not in: %s", (line) => {
		expect(takesEveryReviewBack(line), line).toBe(false);
	});
});

describe("saying which change a label and a page are, however spelled", () => {
	it("is one key for a link, a label and another case of either", () => {
		const page = "https://github.com/Shopify/world/pull/12";
		const keys = [
			changeKey({ label: "Shopify/world#12", url: page }),
			changeKey({ label: "shopify/WORLD#12" }),
			changeKey({ label: "change 12", url: page }),
		];

		expect(new Set(keys)).toEqual(new Set(["shopify/world#12"]));
	});

	it("is none where neither the label nor a page says which", () => {
		expect(changeKey({ label: "change 12" })).toBeUndefined();
	});
});

describe("telling whether a change is the one a line named", () => {
	const named = { host: "github.com", repo: "shopify/world", number: "12" };
	const change = {
		label: "Shopify/world#12",
		url: "https://github.com/Shopify/world/pull/12",
	};

	it("is, by its label in any case and its host", () => {
		expect(isNamed(named, change), "the same change").toBe(true);
	});

	it.each([
		["another number", { ...change, label: "Shopify/world#13" }],
		["another repository", { ...change, label: "Shopify/else#12" }],
		[
			"another host",
			{ ...change, url: "https://example.test/Shopify/world/pull/12" },
		],
	])("is not, with %s", (_what, other) => {
		expect(isNamed(named, other), "another change").toBe(false);
	});

	it("is, with no host on either side to compare", () => {
		const { host: _host, ...bare } = named;

		expect(isNamed(bare, change), "named by label").toBe(true);
		expect(isNamed(named, { label: change.label }), "no page").toBe(true);
	});

	it("is, by its page where its label is in no such form", () => {
		expect(
			isNamed(named, { label: "change 12", url: change.url }),
			"read from the page",
		).toBe(true);
		expect(isNamed(named, { label: "change 12" }), "nothing to go on").toBe(
			false,
		);
	});
});

const OWN_UNREAD =
	'review.own should be a list of repositories, each a name or { "repo", "paths" } with paths to keep it to.';

describe("reading the repositories the person lists as their own", () => {
	it("keeps each name, and none where the section names none", () => {
		expect(
			parseReviewSection({ own: ["Jitsusama/widgets", "github:shop/world"] }),
		).toEqual({
			config: {
				own: [{ repo: "Jitsusama/widgets" }, { repo: "github:shop/world" }],
			},
			problems: [],
		});
		expect(parseReviewSection({})).toEqual({ config: {}, problems: [] });
	});

	it("keeps one narrowed to paths, beside one listed whole", () => {
		expect(
			parseReviewSection({
				own: [{ repo: "shop/world", paths: ["home/corner/"] }, "me/mine"],
			}),
		).toEqual({
			config: {
				own: [
					{ repo: "shop/world", paths: ["home/corner/"] },
					{ repo: "me/mine" },
				],
			},
			problems: [],
		});
	});

	it.each([
		["no repository", { paths: ["home/corner"] }],
		["no paths, which would be the whole of it unsaid", { repo: "shop/world" }],
		["an empty list of paths", { repo: "shop/world", paths: [] }],
		["a path that is no name", { repo: "shop/world", paths: ["home", ""] }],
		["a key it doesn't take", { repo: "shop/world", path: ["home/corner"] }],
		[
			"a key it doesn't take beside its paths",
			{ repo: "shop/world", paths: ["home/corner"], branches: ["main"] },
		],
	])("reads no list at all where an entry has %s", (_what, entry) => {
		expect(parseReviewSection({ own: ["me/mine", entry] })).toEqual({
			config: {},
			problems: [OWN_UNREAD],
		});
	});

	it("refuses a list that is none, or holds what is no name, rather than reading part of it", () => {
		expect(parseReviewSection({ own: "shop/world" })).toEqual({
			config: {},
			problems: [OWN_UNREAD],
		});
		expect(parseReviewSection({ own: ["shop/world", ""] })).toEqual({
			config: {},
			problems: [OWN_UNREAD],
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
