/**
 * How a moved command's job and a span of time are named: a label is
 * said in the session's presence and on every peer's lease board, so
 * it holds no credential and never reads plainer than its command.
 */

import { describe, expect, it } from "vitest";
import { labelOf } from "../../../extensions/shell-workflow/hand-off.ts";
import { wholeWait } from "../../../lib/internal/priority/only-waits.ts";
import { spoken } from "../../../lib/jobs/hand-off.ts";

describe("how a command and a span are named", () => {
	it("names a command by its first line", () => {
		expect(labelOf("cd x &&\n  make all")).toBe("cd x && ...");
		expect(labelOf("a".repeat(80))).toBe(`${"a".repeat(57)}...`);
	});

	// 3 December: a label is said in the session's presence, which every
	// peer reads, and a token cut at the label's end is no longer one a
	// scrub knows.
	it("puts a credential out of sight before it cuts the line", () => {
		const token = `ghp_${"a1B2".repeat(9)}`;
		// Bare, with no word before it to say so, and starting at the 49th
		// character: cut first, "ghp_a1B2a" is left, which no scrub knows.
		const label = labelOf(
			`./scripts/upload-artifacts.sh --region us-east1 ${token} --verbose`,
		);
		expect(label).toMatch(
			/^\.\/scripts\/upload-artifacts\.sh --region us-east1 /,
		);
		expect(label).not.toContain("ghp_");
		expect(label.length).toBeLessThanOrEqual(60);
	});

	// A scrub's mark is no wait, so a label it took steps from reads as work.
	it("never reads as only a wait once a credential is put out of sight", () => {
		const token = `ghp_${"a1B2".repeat(9)}`;
		expect(
			wholeWait(labelOf(`sleep 5; TOKEN=${token}; make all`)),
			"a wait followed by work is not only a wait",
		).toBe(false);
		expect(
			wholeWait(labelOf(`sleep 5 ${token}`)),
			"a wait with a scrubbed credential is not only a wait",
		).toBe(false);
		expect(wholeWait(labelOf("sleep 5")), "a plain wait still is one").toBe(
			true,
		);
	});

	// A job taken up after a move is judged a wait by its label alone, so a
	// label must never read plainer than its command: bash splits words on
	// spaces and tabs only, and runs `x=1\u00a0sleep` as one word.
	it("folds only spaces and tabs, keeping any other space as typed", () => {
		expect(labelOf("sleep \t  5")).toBe("sleep 5");
		for (const odd of ["\u00a0", "\v", "\f", "\r", "\u2003"]) {
			expect(labelOf(`x=1${odd}sleep touch y`), JSON.stringify(odd)).toBe(
				`x=1${odd}sleep touch y`,
			);
			expect(labelOf(`${odd}sleep 5;${odd}`), JSON.stringify(odd)).toBe(
				`${odd}sleep 5;${odd}`,
			);
		}
		expect(labelOf(" \t\nsleep 5 \n"), "spaces, tabs and lines trim").toBe(
			"sleep 5",
		);
	});

	it("says a span the way a person would", () => {
		expect(spoken(1000)).toBe("1 second");
		expect(spoken(5 * 60 * 1000)).toBe("5 minutes");
		expect(spoken(125_000)).toBe("2 minutes 5s");
	});
});
