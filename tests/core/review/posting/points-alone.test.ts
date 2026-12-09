/**
 * Typed words that do nothing but point at a change or a link ask for
 * a review of it, as "look at" does, and only where pointing is all
 * they do: a pointing verb beside any other words names a reference,
 * and a review posted on that would be in the person's name unasked.
 */

import { describe, expect, it } from "vitest";
import {
	asksOfALink,
	reviewsAskedFor,
	reviewsTakenBack,
	takesEveryReviewBack,
} from "../../../../lib/core/review/posting/posting.ts";

const pull = (number: string) =>
	`https://github.com/Shopify/world/pull/${number}`;
const world = (number: string, host?: string) => ({
	...(host === undefined ? {} : { host }),
	repo: "shopify/world",
	number,
});
const message = "https://chat.example/archives/C1/p1796742949475689";

describe("typed words that do nothing but point", () => {
	it.each([
		`see this: ${pull("12")}`,
		`check this out: ${pull("12")}`,
		`check out this ${pull("12")}`,
		`pls see ${pull("12")}`,
		`see ${pull("12")} thanks`,
		`\n\nsee ${pull("12")}\n`,
	])("ask a review of the change they point at: %j", (typed) => {
		expect(reviewsAskedFor(typed)).toEqual([world("12", "github.com")]);
	});

	it.each([
		"see Shopify/world#12.",
		"see Shopify/world#12!",
		"see Shopify/world#12, please",
		"See: Shopify/world#12",
	])("ask a review of a change they point at by its label: %j", (typed) => {
		expect(reviewsAskedFor(typed)).toEqual([world("12")]);
	});

	it("ask a review of each change they point at", () => {
		expect(
			reviewsAskedFor(
				"see Shopify/world#12, Shopify/world#13 and Shopify/world#14",
			),
		).toEqual([world("12"), world("13"), world("14")]);
		expect(reviewsAskedFor(`see ${pull("12")}\ncheck ${pull("13")}`)).toEqual([
			world("12", "github.com"),
			world("13", "github.com"),
		]);
	});

	it.each([
		`see this: ${message}`,
		`check this out ${message}`,
		`see ${message}\n`,
	])("ask a review of what a link leads to: %j", (typed) => {
		expect(asksOfALink(typed), "asks of what the link leads to").toBe(true);
	});
});

describe("typed words that point and say more", () => {
	// The pointing must be all there is: a reference whose sentence
	// stands on the line before is still a reference.
	it.each([
		`fix the build the way the other one did\nsee ${pull("12")}`,
		`thanks for that\nsee ${pull("12")}`,
		`see ${pull("12")}\nand tell me whether it broke the build`,
		`> the build is red\nsee ${pull("12")}`,
		`Shopify/world#5 broke the build\nsee ${message}`,
	])(
		"ask a review of nothing, on whichever line the rest stands: %j",
		(typed) => {
			expect(reviewsAskedFor(typed)).toEqual([]);
			expect(asksOfALink(typed), "asks of what a link leads to").toBe(false);
		},
	);

	it("ask a review of nothing where another line points at a link and they name a change among other words", () => {
		expect(
			reviewsAskedFor(`Shopify/world#5 is the one to copy\nsee ${message}`),
		).toEqual([]);
	});

	// A question is no pointer, though a link takes the mark as its own.
	it.each([`see ${pull("12")}?`, "see Shopify/world#12?", `check ${message}?`])(
		"ask nothing as a question: %j",
		(typed) => {
			expect(reviewsAskedFor(typed)).toEqual([]);
			expect(asksOfALink(typed), "asks of what a link leads to").toBe(false);
		},
	);

	// Near a bare pointer and not one: each stays something to read, so
	// the next line held is told from these.
	it.each([
		`see also ${pull("12")}`,
		`see ${pull("12")} first`,
		`see the thread ${pull("12")}`,
		`see you at ${pull("12")}`,
		`check with ${pull("12")}`,
		`check in ${pull("12")}`,
		`double check ${pull("12")}`,
		`cf. ${pull("12")}`,
		`re: ${pull("12")}`,
		`sees ${pull("12")}`,
		`checked ${pull("12")}`,
		`see \u0000 ${pull("12")}`,
	])(
		"ask nothing where the words are near a pointer and not one: %j",
		(typed) => {
			expect(reviewsAskedFor(typed)).toEqual([]);
		},
	);

	it("are read in time however many spaces follow the link", () => {
		const typed = `see ${pull("12")}${" ".repeat(60_000)}x`;
		const began = performance.now();

		expect(reviewsAskedFor(typed)).toEqual([]);
		expect(performance.now() - began).toBeLessThan(2_000);
	});
});

describe("typed words that say not to check a change", () => {
	it.each([
		"don't check Shopify/world#12 after all",
		"no need to check Shopify/world#12",
		"stop checking Shopify/world#12",
		"don't check out Shopify/world#12 yet",
		"no need to see Shopify/world#12",
	])("take back a review of it: %j", (typed) => {
		expect(reviewsTakenBack(typed)).toEqual([world("12")]);
		expect(reviewsAskedFor(typed)).toEqual([]);
	});

	it("take a review back from the change they name, against a pointer before", () => {
		const typed = "see Shopify/world#12\ndon't check Shopify/world#12";

		expect(reviewsAskedFor(typed)).toEqual([]);
	});

	// "Check" is said of far more than changes, and a line read as
	// taking every review back costs the person one more for each.
	it.each([
		"don't check it yet",
		"don't check the logs",
		"no need to check",
		"I don't see it",
	])("take back nothing where they name no change: %j", (typed) => {
		expect(takesEveryReviewBack(typed), "takes every review back").toBe(false);
		expect(reviewsTakenBack(typed)).toEqual([]);
	});
});
