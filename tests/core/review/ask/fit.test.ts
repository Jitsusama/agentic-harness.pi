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
import {
	fitToSend,
	saidOfLeftOut,
	tooLargeFitted,
	unsentGiven,
} from "../../../../lib/core/review/ask/fit.ts";
import {
	MOST_PROMPT_CHARS,
	tooLargeToAsk,
} from "../../../../lib/core/review/ask/prompt.ts";
import type { Change } from "../../../../lib/core/review/index.ts";
import {
	auditPrompt,
	councilPrompt,
	critiquePrompt,
	givenBy,
	judgePrompt,
	parseUnifiedDiff,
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

/** A file the change deletes, of `lines` lines. */
function deleted(path: string, lines: number): string {
	const body = Array.from({ length: lines }, (_, at) => line("-", "old", at));
	return [
		`diff --git a/${path} b/${path}`,
		"deleted file mode 100644",
		`--- a/${path}`,
		"+++ /dev/null",
		`@@ -1,${lines} +0,0 @@`,
		...body,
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
		expect(head).toMatch(/material is past what a reviewer can be sent/);
		expect(head).toMatch(/say so in that finding/);
	});

	it("asks nobody to say what the answer has no place for", () => {
		const { prompt } = fitToSend({ proposal, diff }, council);

		expect(prompt).not.toMatch(/say which of them you did not read/);
	});

	it("fits to another bound where the round is given one", () => {
		const small = diffOf(
			added("gen/four.ts", 4_000),
			added("gen/three.ts", 3_000),
		);
		const past = (prompt: string) => prompt.length - 500_000;

		const fitted = fitToSend({ proposal, diff: small }, council, past);

		expect(fitted.unsent).toEqual(["gen/four.ts"]);
		expect(fitted.prompt.length).toBeLessThanOrEqual(500_000);
	});

	it("measures again, and leaves more out, where the first leaving wasn't enough", () => {
		const four = diffOf(
			...Array.from({ length: 4 }, (_, at) => added(`gen/f${at}.ts`, 3_500)),
		);
		let made = 0;
		// A note far larger than the fitting allows for in its sum.
		const padded = (input: Parameters<typeof councilPrompt>[0]) => {
			made += 1;
			return `${councilPrompt(input)}${"n".repeat(200_000 * (input.unsent?.size ?? 0))}`;
		};

		const fitted = fitToSend({ proposal, diff: four }, padded);

		expect(fitted.unsent).toEqual(["gen/f0.ts", "gen/f1.ts"]);
		expect(fitted.prompt.length).toBeLessThanOrEqual(MOST_PROMPT_CHARS);
		expect(made).toBe(3);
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

	it("takes a rewritten file alone where the added ones couldn't make up what is over", () => {
		// One huge rewritten file, a lockfile say, must not cost the
		// round every new file's lines as well.
		const diff = diffOf(
			rewritten("src/big.ts", 3_500),
			rewritten("src/bigger.ts", 4_000),
			added("gen/one.ts", 1_000),
		);

		const fitted = fitToSend({ proposal, diff }, council);

		expect(fitted.unsent).toEqual(["src/bigger.ts"]);
		expect(fitted.prompt.length).toBeLessThanOrEqual(MOST_PROMPT_CHARS);
		expect(fitted.prompt).toContain(line("+", "new", 999));
		const at = fitted.prompt.indexOf("### src/bigger.ts");
		expect(fitted.prompt.slice(at, at + 400)).toMatch(
			/modified, 4,000 lines in and 4,000 out/,
		);
	});

	it("takes rewritten files only as far as the added ones fall short", () => {
		const diff = diffOf(
			rewritten("src/a.ts", 2_600),
			rewritten("src/b.ts", 2_000),
			rewritten("src/c.ts", 1_500),
			added("gen/one.ts", 1_500),
		);
		const whole = councilPrompt({ proposal, diff }).length;

		const fitted = fitToSend({ proposal, diff }, council);

		// Past the bound by more than the added file's 148,500, so the
		// largest rewritten one goes, and then nothing more need.
		expect(whole).toBeGreaterThan(MOST_PROMPT_CHARS + 150_000);
		expect(fitted.unsent).toEqual(["src/a.ts"]);
	});

	it("leaves in a file lighter than the note that would stand for it", () => {
		// Leaving one out saves nothing, and counting it as a saving
		// once sent every remaining file out with it.
		const diff = diffOf(
			...Array.from({ length: 5 }, (_, at) => added(`gen/tiny-${at}.ts`, 2)),
			rewritten("src/big.ts", 7_000),
		);

		const fitted = fitToSend({ proposal, diff }, council);

		expect(fitted.unsent).toEqual(["src/big.ts"]);
		expect(fitted.prompt).toContain(line("+", "new", 1));
	});
});

describe("a round too large with every file's lines left out", () => {
	it("hands back a prompt still too large, naming no file without lines", () => {
		const bare =
			"diff --git a/img/a.png b/img/a.png\nBinary files a/img/a.png and b/img/a.png differ";
		const diff = diffOf(bare, added("gen/a.ts", 50), rewritten("src/b.ts", 50));
		const findings = "f".repeat(MOST_PROMPT_CHARS);

		const fitted = fitToSend({ proposal, diff, findings }, judgePrompt);

		// The rewritten one first, since the added one alone couldn't
		// make up what is over.
		expect(fitted.unsent).toEqual(["src/b.ts", "gen/a.ts"]);
		expect(fitted.prompt.length).toBeGreaterThan(MOST_PROMPT_CHARS);
	});

	it("is refused saying its files' lines were left out already", () => {
		const prompt = "p".repeat(MOST_PROMPT_CHARS + 1);

		const why = tooLargeFitted({ prompt, unsent: ["a", "b"] }, "Ask less.");

		expect(why).toMatch(/^This round's prompt is 1,200,001 characters/);
		expect(why).toMatch(
			/with the lines of the 2 files it could leave out already left out/,
		);
		expect(why).toMatch(/Ask less\.$/);
	});

	it("is refused in the plain words where it had no file to leave out", () => {
		const prompt = "p".repeat(MOST_PROMPT_CHARS + 1);

		expect(tooLargeFitted({ prompt, unsent: [] }, "Ask less.")).toBe(
			tooLargeToAsk(prompt, "Ask less."),
		);
	});

	it("is not refused once it fits", () => {
		expect(
			tooLargeFitted({ prompt: "p", unsent: ["a"] }, "Ask less."),
		).toBeUndefined();
	});
});

describe("a file the change deletes, left out of what is sent", () => {
	const diff = diffOf(deleted("old/gone.ts", 30), added("gen/a.ts", 30));
	const prompt = councilPrompt({
		proposal,
		diff,
		unsent: new Set(["old/gone.ts"]),
	});
	const at = prompt.indexOf("### old/gone.ts");
	const said = prompt.slice(at, prompt.indexOf("### gen/a.ts"));

	it("is said to be in no tree, with nothing asked that has no place", () => {
		expect(said).toMatch(/deleted, 30 lines/);
		expect(said).toMatch(/in no tree you were given/);
		expect(said).toMatch(/judge nothing by them/);
		expect(said).not.toMatch(/say that you did not read it/);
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

describe("what a round records of the files it left out", () => {
	const diff = diffOf(
		added("gen/a.ts", 30),
		rewritten("src/b.ts", 20),
		...Array.from({ length: 8 }, (_, at) => added(`gen/more-${at}.ts`, 3)),
	);

	it("records nothing when every file's lines were sent", () => {
		expect(unsentGiven([], diff.files)).toBeUndefined();
	});

	it("records each file left out, what the change did to it and of how many", () => {
		expect(unsentGiven(["gen/a.ts", "src/b.ts"], diff.files)).toEqual({
			files: [
				{ path: "gen/a.ts", status: "added", additions: 30, deletions: 0 },
				{ path: "src/b.ts", status: "modified", additions: 20, deletions: 20 },
			],
			of: 10,
		});
	});

	it("is kept on the run as what the round gave its reviewers", () => {
		const left = unsentGiven(["gen/a.ts"], diff.files);

		expect(givenBy(true, {}, left).given.unsent).toEqual(left);
		expect(givenBy(true, {}).given).toEqual({ isolated: true });
	});
});

describe("what a round's answer says of the files it left out", () => {
	const added30 = {
		path: "gen/a.ts",
		status: "added" as const,
		additions: 30,
		deletions: 0,
	};
	const rewritten20 = {
		path: "src/b.ts",
		status: "modified" as const,
		additions: 20,
		deletions: 20,
	};

	it("says nothing when every file's lines were sent", () => {
		expect(saidOfLeftOut(undefined)).toBeUndefined();
	});

	it("names each file with its size and says the reviewers read it in the tree", () => {
		expect(saidOfLeftOut({ files: [added30], of: 10 })).toBe(
			"What the round sent was past what a reviewer can be sent, so the lines of 1 of the change's 10 files were left out of it: gen/a.ts (added, 30 lines). The reviewers were told to read each in the tree they were given.",
		);
	});

	it("says what no tree holds where the change took lines out of one", () => {
		expect(saidOfLeftOut({ files: [added30, rewritten20], of: 10 })).toBe(
			"What the round sent was past what a reviewer can be sent, so the lines of 2 of the change's 10 files were left out of it: gen/a.ts (added, 30 lines), src/b.ts (modified, 20 in and 20 out). The reviewers were told to read each in the tree they were given, which holds what the change put in: the lines it took out of these were in front of nobody.",
		);
	});

	it("says of a deleted file that its lines were in front of nobody", () => {
		const gone = {
			path: "old/gone.ts",
			status: "deleted" as const,
			additions: 0,
			deletions: 12,
		};

		expect(saidOfLeftOut({ files: [gone], of: 3 })).toMatch(
			/old\/gone\.ts \(deleted, 12 lines\)\. .*were in front of nobody\.$/,
		);
	});

	it("names the first five and says where the rest are named", () => {
		const files = [
			added30,
			...Array.from({ length: 8 }, (_, at) => ({
				path: `gen/more-${at}.ts`,
				status: "added" as const,
				additions: 3,
				deletions: 0,
			})),
		];

		expect(saidOfLeftOut({ files, of: 10 })).toMatch(
			/of 9 of the change's 10 files .*gen\/a\.ts \(added, 30 lines\), gen\/more-0\.ts \(added, 3 lines\), .*gen\/more-3\.ts \(added, 3 lines\) and 4 more, each named in the round's record\. The reviewers/,
		);
	});
});
