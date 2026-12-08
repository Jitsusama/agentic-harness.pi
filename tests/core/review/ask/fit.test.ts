/**
 * A round's diff fitted to what a reviewer can be sent.
 *
 * A change of 884 files made a prompt of 1,203,171 characters against
 * the 1,200,000 a reviewer can be sent, and every round on it was
 * refused, so it could be put to no council at all. A prompt past the
 * bound now leaves the lines of whole files out until it fits, the
 * files the change adds first, and says which to the reviewer and to
 * whoever asked.
 */

import { describe, expect, it } from "vitest";
import { MOST_PROMPT_CHARS } from "../../../../lib/core/review/ask/prompt.ts";
import type { Change } from "../../../../lib/core/review/index.ts";
import {
	auditPrompt,
	councilPrompt,
	critiquePrompt,
	fitToSend,
	judgePrompt,
	parseUnifiedDiff,
	saidOfUnsent,
} from "../../../../lib/core/review/index.ts";

/** A line of a hundred characters with its marker and its newline. */
function line(marker: string, mark: string, at: number): string {
	return `${marker}${mark} ${String(at).padStart(7, "0")} ${"x".repeat(88 - mark.length)}`;
}

/** A file the change adds whole, of `lines` lines. */
function added(path: string, lines: number): string {
	const body = Array.from({ length: lines }, (_, at) => line("+", "new", at));
	return [
		`diff --git a/${path} b/${path}`,
		"new file mode 100644",
		"--- /dev/null",
		`+++ b/${path}`,
		`@@ -0,0 +1,${lines} @@`,
		...body,
	].join("\n");
}

/** A file the change rewrites, `lines` lines out and as many in. */
function rewritten(path: string, lines: number): string {
	const out = Array.from({ length: lines }, (_, at) => line("-", "old", at));
	const into = Array.from({ length: lines }, (_, at) => line("+", "now", at));
	return [
		`diff --git a/${path} b/${path}`,
		`--- a/${path}`,
		`+++ b/${path}`,
		`@@ -1,${lines} +1,${lines} @@`,
		...out,
		...into,
	].join("\n");
}

/** The diff of `files`, each a file's text, parsed. */
function diffOf(...files: string[]) {
	return parseUnifiedDiff(`${files.join("\n")}\n`);
}

const proposal: Change = {
	ref: {
		provider: "github",
		repo: { key: "github:someone/somewhere" },
		id: "42",
		label: "someone/somewhere#42",
	},
	title: "Lay the unit sets",
	body: "Eight hundred of them.",
	state: "open",
	draft: false,
	author: { id: "evan", name: "evan" },
	base: "main",
	head: "topic",
};

/** A council's prompt for what a fitting hands it. */
const council = (input: Parameters<typeof councilPrompt>[0]) =>
	councilPrompt(input);

describe("a round's diff within what a reviewer can be sent", () => {
	it("is sent whole, leaving nothing out", () => {
		const diff = diffOf(added("gen/a.ts", 20), rewritten("src/b.ts", 10));

		const fitted = fitToSend({ proposal, diff }, council);

		expect(fitted.unsent).toEqual([]);
		expect(fitted.prompt).toBe(councilPrompt({ proposal, diff }));
	});
});

describe("a round's diff past what a reviewer can be sent", () => {
	const diff = diffOf(
		added("gen/four.ts", 4_000),
		added("gen/six.ts", 6_000),
		added("gen/five.ts", 5_000),
	);

	it("reads its fixture as files the change adds", () => {
		expect(diff.files.map((file) => file.status)).toEqual([
			"added",
			"added",
			"added",
		]);
		expect(councilPrompt({ proposal, diff }).length).toBeGreaterThan(
			MOST_PROMPT_CHARS,
		);
	});

	it("fits by leaving the largest file's lines out, the fewest files it can", () => {
		const fitted = fitToSend({ proposal, diff }, council);

		expect(fitted.unsent).toEqual(["gen/six.ts"]);
		expect(fitted.prompt.length).toBeLessThanOrEqual(MOST_PROMPT_CHARS);
	});

	it("sends the other files' lines as they were, in their order", () => {
		const { prompt } = fitToSend({ proposal, diff }, council);

		const four = prompt.indexOf("### gen/four.ts");
		const six = prompt.indexOf("### gen/six.ts");
		const five = prompt.indexOf("### gen/five.ts");
		expect(four).toBeGreaterThan(0);
		expect(six).toBeGreaterThan(four);
		expect(five).toBeGreaterThan(six);
		expect(prompt).toContain(line("+", "new", 3_999));
		expect(prompt).toContain(line("+", "new", 4_999));
		expect(prompt).not.toContain(line("+", "new", 5_000));
	});

	it("tells the reviewer, where the file would stand, to read it in the tree", () => {
		const { prompt } = fitToSend({ proposal, diff }, council);

		const at = prompt.indexOf("### gen/six.ts");
		const said = prompt.slice(at, prompt.indexOf("### gen/five.ts"));
		expect(said).toMatch(/added whole, 6,000 lines/);
		expect(said).toMatch(/not sent/);
		expect(said).toMatch(/Read it in the tree/);
	});

	it("says ahead of the diff how many files' lines it left out", () => {
		const { prompt } = fitToSend({ proposal, diff }, council);

		const head = prompt.slice(
			prompt.indexOf("## The diff"),
			prompt.indexOf("### gen/four.ts"),
		);
		expect(head).toMatch(/1 of its 3 files/);
		expect(head).toMatch(/say which of them you did not read/);
	});

	it("still names the lines a finding may anchor to in a file left out", () => {
		const { prompt } = fitToSend({ proposal, diff }, council);

		expect(prompt).toContain("gen/six.ts: new 1-6000");
	});
});

describe("which files' lines a fitting leaves out first", () => {
	it("takes a file the change adds before a larger one it rewrites", () => {
		const diff = diffOf(
			rewritten("src/big.ts", 3_500),
			added("gen/four.ts", 4_000),
			added("gen/three.ts", 3_000),
		);

		const fitted = fitToSend({ proposal, diff }, council);

		expect(fitted.unsent).toEqual(["gen/four.ts"]);
		expect(fitted.prompt).toContain(line("-", "old", 3_499));
	});

	it("takes a rewritten file once the added ones weren't enough", () => {
		const diff = diffOf(
			rewritten("src/big.ts", 3_500),
			rewritten("src/bigger.ts", 4_000),
			added("gen/one.ts", 1_000),
		);

		const fitted = fitToSend({ proposal, diff }, council);

		expect(fitted.unsent).toEqual(["gen/one.ts", "src/bigger.ts"]);
		expect(fitted.prompt.length).toBeLessThanOrEqual(MOST_PROMPT_CHARS);
		const at = fitted.prompt.indexOf("### src/bigger.ts");
		expect(fitted.prompt.slice(at, at + 400)).toMatch(
			/modified, 4,000 lines in and 4,000 out/,
		);
	});
});

describe("a round too large with every file's lines left out", () => {
	it("hands back a prompt still too large, naming no file without lines", () => {
		const bare =
			"diff --git a/img/a.png b/img/a.png\nBinary files a/img/a.png and b/img/a.png differ";
		const diff = diffOf(bare, added("gen/a.ts", 50), rewritten("src/b.ts", 50));
		const findings = "f".repeat(MOST_PROMPT_CHARS);

		const fitted = fitToSend({ proposal, diff, findings }, judgePrompt);

		expect(fitted.unsent).toEqual(["gen/a.ts", "src/b.ts"]);
		expect(fitted.prompt.length).toBeGreaterThan(MOST_PROMPT_CHARS);
	});
});

describe("every round that reads a diff", () => {
	const diff = diffOf(added("gen/a.ts", 30), rewritten("src/b.ts", 30));
	const unsent = new Set(["gen/a.ts"]);
	const prompts = {
		council: councilPrompt({ proposal, diff, unsent }),
		judge: judgePrompt({ proposal, diff, unsent, findings: "x" }),
		critique: critiquePrompt({ proposal, diff, unsent, findings: "x" }),
		audit: auditPrompt({ proposal, diff, unsent, threads: "x" }),
	};

	for (const [round, prompt] of Object.entries(prompts)) {
		it(`leaves a file's lines out of a ${round} round when told to`, () => {
			expect(prompt).not.toContain(line("+", "new", 29));
			expect(prompt).toContain(line("+", "now", 29));
			expect(prompt).toMatch(/added whole, 30 lines/);
		});
	}
});

describe("what a round's answer says of the files it left out", () => {
	const diff = diffOf(
		added("gen/a.ts", 30),
		rewritten("src/b.ts", 20),
		...Array.from({ length: 8 }, (_, at) => added(`gen/more-${at}.ts`, 3)),
	);

	it("says nothing when every file's lines were sent", () => {
		expect(saidOfUnsent([], diff.files)).toBeUndefined();
	});

	it("names each file with its size and says the reviewers read it in the tree", () => {
		expect(saidOfUnsent(["gen/a.ts", "src/b.ts"], diff.files)).toBe(
			"The diff was past what a reviewer can be sent, so the lines of 2 of its 10 files were left out of it and the reviewers were told to read those in the tree: gen/a.ts (added, 30 lines), src/b.ts (modified, 20 in and 20 out).",
		);
	});

	it("names the first five and counts the rest", () => {
		const unsent = [
			"gen/a.ts",
			...Array.from({ length: 8 }, (_, at) => `gen/more-${at}.ts`),
		];

		expect(saidOfUnsent(unsent, diff.files)).toMatch(
			/of 9 of its 10 files .*gen\/a\.ts \(added, 30 lines\), gen\/more-0\.ts \(added, 3 lines\), .*gen\/more-3\.ts \(added, 3 lines\) and 4 more\.$/,
		);
	});
});
