/**
 * Every panel that asks is shown through an approval's asker.
 *
 * An approval that has to ask hands its caller an asker, which shows
 * the panel with a closer and takes it back when nobody answers
 * (lib/guardian/unanswered.ts). Nothing in the types stops a caller
 * opening its panel without one, and a panel opened that way waits for
 * good: on 3 December one held a session on a room for 90 minutes. The
 * behaviour is tested where it lives and at one site of each family;
 * this keeps the sites nobody wrote a case for, and the next one added.
 *
 * The scan starts from the panel, not from the approval: every file
 * under extensions/ and lib/ that opens a prompt opens each one inside
 * an asker's callback and gives it that callback's closer, unless it
 * is listed below with why it waits for the person. A new file that
 * opens a prompt some other way fails here until it does one or the
 * other.
 *
 * What it can't see: a panel opened by anything but `promptSingle` or
 * `promptTabbed`, beyond the `ui.confirm` and `ui.select` it looks for
 * beside an approval; an asker's callback written in another shape
 * than `((closer) =>`; and what a site does with the answer, which
 * tests/extensions/unanswered-sends-nothing.test.ts holds.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** The files that open a prompt outside an asker, and why each may. */
const WAITS_FOR_THE_PERSON: Readonly<Record<string, string>> = {
	"lib/ui/panel.ts": "defines the prompts, and opens none",
	"extensions/ask-workflow/index.ts":
		"a question the agent put to the person, which parks itself (its README)",
	"lib/google/auth/ensure-auth.ts":
		"a sign-in the person started, which nothing else waits behind",
	"lib/google/auth/setup-wizard.ts":
		"a sign-in the person started, which nothing else waits behind",
	"lib/slack/auth/setup-wizard.ts":
		"a sign-in the person started, which nothing else waits behind",
};

/** What marks a file as asking for an approval. */
const ASKS =
	/\b(?:approval(?:Under|Of)|unasked|askedUnguarded|asksUnder)\(|\.asked\(/;

/** How many times `pattern` is found in `text`. */
function count(text: string, pattern: RegExp): number {
	return [...text.matchAll(pattern)].length;
}

/** Every tracked source under extensions/ and lib/, with what it opens. */
function sources() {
	const listing = execFileSync(
		"git",
		["-C", process.cwd(), "ls-files", "-z", "extensions/*.ts", "lib/*.ts"],
		{ encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
	);
	return listing
		.split("\0")
		.filter((file) => file !== "")
		.map((file) => {
			const text = readFileSync(join(process.cwd(), file), "utf8");
			return {
				file,
				prompts: count(text, /\bprompt(?:Single|Tabbed)\(/g),
				askers: count(text, /\(\(closer\) =>/g),
				closers: count(text, /^\s*closer,$/gm),
				bare: count(text, /\bui\.(?:confirm|select)\(/g),
				asks: ASKS.test(text),
			};
		});
}

describe("a panel that asks the person something", () => {
	const opening = sources().filter((one) => one.prompts > 0);
	const asked = opening.filter((one) => !(one.file in WAITS_FOR_THE_PERSON));

	it("finds the panels there are, so a passing scan means something", () => {
		const through = asked.reduce((sum, one) => sum + one.askers, 0);

		expect(through, "panels opened through an asker").toBeGreaterThanOrEqual(
			20,
		);
	});

	it("is opened through an approval's asker and given its closer", () => {
		expect(
			asked.filter(
				(one) => one.prompts !== one.askers || one.prompts !== one.closers,
			),
			"open the panel inside `approval.asked((closer) => ...)` and pass it `closer`, or list the file with why it waits for the person",
		).toEqual([]);
	});

	it("is on the list of those that wait only while it still opens one", () => {
		const opens = new Set(opening.map((one) => one.file));

		expect(
			Object.keys(WAITS_FOR_THE_PERSON).filter((file) => !opens.has(file)),
			"listed, and opens no prompt",
		).toEqual([]);
	});

	it("isn't a bare confirm or select in a file that asks for an approval", () => {
		expect(
			sources()
				.filter((one) => one.asks && one.bare > 0)
				.map((one) => one.file),
			"a bare confirm or select has no closer to take it back by",
		).toEqual([]);
	});
});
