/**
 * Every round that reads one change's diff fits its prompt before it
 * refuses one too large, and says what it left out.
 *
 * A change of 884 files could be put to no round at all: each made its
 * prompt whole and refused it as past what a reviewer can be sent. The
 * fitting is tested where it is made (`tests/core/review/ask/fit.test.ts`);
 * what can't be driven is whether each round asks for it before it
 * refuses, and whether its answer carries what was left out, so this
 * sweeps the rounds' source. A stack's round is left out on purpose:
 * it reads several changes and says to ask about fewer of them.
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

/** Where each round's answer is said. */
const ANSWERERS = [
	"askCouncil",
	"startRound",
	"retryOne",
	"askJudge",
	"askCritique",
	"askAudit",
];

const functions = askFunctions();

describe("a round whose whole diff is past what a reviewer can be sent", () => {
	for (const name of MAKERS) {
		it(`is fitted in ${name} before it is refused as too large`, () => {
			const body = functions.get(name) ?? "";
			const fitted = body.indexOf("fitToSend(");
			const refused = body.indexOf("tooLargeToAsk(");

			expect(fitted, `${name} doesn't fit its prompt`).toBeGreaterThan(-1);
			expect(refused, `${name} refuses no prompt`).toBeGreaterThan(fitted);
		});
	}

	for (const name of ANSWERERS) {
		it(`says in ${name}'s answer which files' lines it left out`, () => {
			const body = functions.get(name) ?? "";
			const answered = body.lastIndexOf("answerFor(");
			const said = body.search(/saidOfUnsent\(|\bleftOut\b/);

			expect(answered, `${name} answers nothing`).toBeGreaterThan(-1);
			expect(said, `${name} doesn't say what it left out`).toBeGreaterThan(-1);
			expect(
				body.slice(answered, answered + 400),
				`${name}'s answer doesn't carry what it left out`,
			).toMatch(/leftOut/);
		});
	}
});
