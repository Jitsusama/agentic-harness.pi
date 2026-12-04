/**
 * Every approval panel is shown through its approval's asker.
 *
 * An approval that has to ask hands its caller an asker, which shows
 * the panel with a closer and takes it back when nobody answers
 * (lib/guardian/unanswered.ts). Nothing in the types stops a caller
 * opening its panel without one, and a panel opened that way waits for
 * good: on 3 December one held a session on a room for 90 minutes. The
 * behaviour is tested where it lives and at one site of each family;
 * this keeps the sites nobody wrote a case for, and the next one added.
 *
 * The scan is narrow on purpose: in a file that makes an approval,
 * shows a panel through an asker or asks a guard's mode by hand, each
 * prompt is opened inside an asker's callback and given that callback's
 * closer. A file that names none of those and opens a prompt for an
 * approval is beyond it.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Where the approval itself is made, which opens no panel. */
const APPROVAL_HOME = "lib/guardian/apply.ts";

/**
 * What marks a file as asking for an approval: making one, showing a
 * panel through an asker, or asking a guard's mode by hand, which
 * gives no asker and so leaves its panel to wait for good.
 */
const ASKS =
	/\b(?:approval(?:Under|Of)|unasked|askedUnguarded|asksUnder)\(|\.asked\(/;

/** Every tracked source that asks for an approval. */
function approvalSites(): { file: string; text: string }[] {
	const listing = execFileSync(
		"git",
		["-C", process.cwd(), "ls-files", "-z", "extensions/*.ts", "lib/*.ts"],
		{ encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
	);
	return listing
		.split("\0")
		.filter((file) => file !== "" && file !== APPROVAL_HOME)
		.map((file) => ({
			file,
			text: readFileSync(join(process.cwd(), file), "utf8"),
		}))
		.filter(({ text }) => ASKS.test(text));
}

/** How many times `pattern` is found in `text`. */
function count(text: string, pattern: RegExp): number {
	return [...text.matchAll(pattern)].length;
}

describe("a panel that asks for an approval", () => {
	it("finds the files that ask, so a passing scan means something", () => {
		expect(approvalSites().length).toBeGreaterThan(10);
	});

	it("is opened through the approval's asker and given its closer", () => {
		const opened = approvalSites().map(({ file, text }) => ({
			file,
			prompts: count(text, /\bprompt(?:Single|Tabbed)\(/g),
			askers: count(text, /\(\(closer\) =>/g),
			closers: count(text, /^\s*closer,$/gm),
		}));
		expect(
			opened.filter(
				(one) => one.prompts !== one.askers || one.prompts !== one.closers,
			),
			"open the panel inside `approval.asked((closer) => ...)` and pass it `closer`",
		).toEqual([]);
	});
});
