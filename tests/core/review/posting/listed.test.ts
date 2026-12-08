/**
 * The lists the `review` section keeps for the guard on posting, as
 * they are read: the repositories the person calls their own, and the
 * authors whose changes are posted on. An entry that doesn't read is
 * said, and the list it sits in is read whole or not at all.
 */

import { describe, expect, it } from "vitest";
import { parseReviewSection } from "../../../../lib/core/review/config.ts";

const read = (authors: unknown) => parseReviewSection({ posting: { authors } });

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
