/**
 * Every round that reads one change's diff fits its prompt before it
 * refuses one too large, and records what it left out.
 *
 * A change of 884 files could be put to no round at all: each made its
 * prompt whole and refused it as past what a reviewer can be sent. The
 * fitting is tested where it is made (`tests/core/review/ask/fit.test.ts`),
 * and what an answer says of it where a run is read
 * (`tests/core/review/ask/round-answer.test.ts`). What neither reaches
 * is whether each round asks for the fitting before it refuses, hands
 * its prompt the files to leave out, and records them on its run,
 * where a collect and a later session read them; driving six rounds
 * with a diff of over a million characters each would cost the suite
 * more than the six lines are worth, so this sweeps their source. A
 * stack's round is left out on purpose: it reads several changes and
 * says to ask about fewer of them.
 */

import { describe, expect, it } from "vitest";
import { askFunctions } from "./ask-source.ts";

/** Where each round's prompt is made and refused when too large. */
const MAKERS = [
	"councilRound",
	"retryOne",
	"askJudge",
	"askCritique",
	"askAudit",
];

/** Where each round's run is made, with what its reviewers were given. */
const RECORDERS = [
	"askCouncil",
	"startRound",
	"retryOne",
	"askJudge",
	"askCritique",
	"askAudit",
];

/** The rounds whose reviewers a room may take. */
const ROOMED = ["councilRound", "retryOne"];

const functions = askFunctions();

/** How many times `needle` stands in `text`. */
const times = (text: string, needle: string) => text.split(needle).length - 1;

describe("a round whose material is past what a reviewer can be sent", () => {
	for (const name of MAKERS) {
		it(`is fitted in ${name} before it is refused as too large`, () => {
			const body = functions.get(name) ?? "";
			const fitted = body.indexOf("fitToSend(");
			const refused = body.indexOf("tooLargeFitted(");

			expect(fitted, `${name} doesn't fit its prompt`).toBeGreaterThan(-1);
			expect(refused, `${name} refuses no prompt`).toBeGreaterThan(fitted);
			expect(body, `${name} refuses without what it left out`).not.toMatch(
				/tooLargeToAsk\(/,
			);
		});

		it(`hands each prompt ${name} makes the files to leave out`, () => {
			const body = functions.get(name) ?? "";
			const from = body.indexOf("fitToSend(");
			const making = body.slice(from, body.indexOf("tooLargeFitted("));

			expect(times(making, "Prompt({")).toBeGreaterThan(0);
			expect(times(making, ": { unsent }")).toBe(times(making, "Prompt({"));
		});
	}

	for (const name of RECORDERS) {
		it(`records on ${name}'s run which files' lines it left out`, () => {
			const body = functions.get(name) ?? "";

			expect(body).toMatch(/givenBy\(ISOLATED, conventions, left\)/);
			expect(body).not.toMatch(/givenBy\(ISOLATED, conventions\)/);
		});
	}

	for (const name of ROOMED) {
		it(`is fitted in ${name} to what a room's start carries, where a room would take it`, () => {
			const body = functions.get(name) ?? "";

			expect(body).toMatch(/pastARoom/);
		});
	}
});
