import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import {
	guardsCompletions,
	parseGuardsCommand,
} from "../../../extensions/guard-policy-workflow/command.ts";
import {
	GUARD_MODES_ENTRY,
	savedModesOf,
} from "../../../extensions/guard-policy-workflow/lifecycle.ts";
import {
	COLLAPSED_BODY_LINES,
	drawnReport,
	guardReportLines,
	guardTableLines,
} from "../../../extensions/guard-policy-workflow/render.ts";
import type { ResolvedGuard } from "../../../lib/guardian/index.ts";
import { plainTheme } from "../../lib/ui/fake-theme.ts";

const KEYS = ["all", "approval", "commit", "git", "history"];

describe("/guards arguments", () => {
	it("lists with no arguments and resets on reset", () => {
		expect(parseGuardsCommand("  ", KEYS)).toEqual({ kind: "list" });
		expect(parseGuardsCommand("reset", KEYS)).toEqual({ kind: "reset" });
	});

	it("sets a known key to a mode", () => {
		expect(parseGuardsCommand("git block", KEYS)).toEqual({
			kind: "set",
			key: "git",
			mode: "block",
		});
	});

	it("refuses a key nothing reads, naming the ones that exist", () => {
		const parsed = parseGuardsCommand("gti block", KEYS);
		expect(parsed.kind).toBe("error");
		expect(parsed.kind === "error" && parsed.message).toContain("commit");
	});

	it("refuses a mode that is not one", () => {
		const parsed = parseGuardsCommand("git loud", KEYS);
		expect(parsed.kind === "error" && parsed.message).toContain(
			"off, redirect, block",
		);
	});

	it("completes whole argument strings, since a completion replaces them", () => {
		expect(guardsCompletions("", KEYS)).toContain("reset");
		expect(guardsCompletions("gi", KEYS)).toEqual(["git"]);
		expect(guardsCompletions("git r", KEYS)).toEqual(["git redirect"]);
		expect(guardsCompletions("git ", KEYS)).toEqual([
			"git off",
			"git redirect",
			"git block",
		]);
	});

	it("reads the old report mode as off", () => {
		expect(parseGuardsCommand("git report", KEYS)).toEqual({
			kind: "set",
			key: "git",
			mode: "off",
		});
	});
});

describe("saved session overrides", () => {
	const entry = (data: unknown) => ({
		type: "custom",
		customType: GUARD_MODES_ENTRY,
		data,
	});

	it("reads the newest saved entry on the branch", () => {
		const modes = savedModesOf([
			entry({ modes: { git: "block" } }),
			{ type: "message" },
			entry({ modes: { commit: "off" } }),
		]);
		expect(modes).toEqual({ commit: "off" });
	});

	it("drops a mode it does not know and a malformed entry", () => {
		expect(
			savedModesOf([entry({ modes: { git: "loud", pr: "off" } })]),
		).toEqual({ pr: "off" });
		expect(savedModesOf([entry("nonsense")])).toEqual({});
		expect(savedModesOf([])).toEqual({});
	});
});

describe("a guard report in the transcript", () => {
	const theme = plainTheme();
	const long = Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n\n");

	it("draws nothing for a refusal, which the tool's result already shows", () => {
		const report = (kind: string) => ({
			guard: "test",
			kind,
			title: "Test",
			body: "Not right",
		});
		expect(drawnReport(report("refused"))).toBeUndefined();
		expect(drawnReport(report("waved"))).toMatchObject({ kind: "waved" });
		expect(drawnReport("nonsense")).toBeUndefined();
	});

	it("names the guard and what it did", () => {
		const [header] = guardReportLines(
			{ guard: "commit", kind: "shown", title: "Commit" },
			theme,
			80,
			false,
		);
		expect(header).toContain("commit guard");
		expect(header).toContain("reported: Commit");
	});

	it("says an approval nobody answered was refused, and promises no hold", () => {
		const [header] = guardReportLines(
			{ guard: "commit", kind: "unanswered", title: "Commit" },
			theme,
			80,
			false,
		);
		expect(header).toContain("refused, nobody answering: Commit");
		expect(header).not.toContain("held");
	});

	it("collapses a long body and says how much is left", () => {
		const lines = guardReportLines(
			{ guard: "pr", kind: "shown", title: "PR", body: long },
			theme,
			80,
			false,
		);
		expect(lines.length).toBe(COLLAPSED_BODY_LINES + 2);
		expect(lines.at(-1)).toMatch(/\d+ more lines/);
	});

	it("shows all of it expanded, and the notes after", () => {
		const lines = guardReportLines(
			{
				guard: "commit",
				kind: "shown",
				title: "Commit",
				body: long,
				notes: ["✓ wrap", "✓ conventional"],
			},
			theme,
			80,
			true,
		);
		expect(lines.join("\n")).toContain("line 29");
		expect(lines.at(-1)).toContain("✓ wrap");
		expect(lines.join("\n")).not.toMatch(/more lines/);
	});

	it("never draws past the width", () => {
		const lines = guardReportLines(
			{
				guard: "history-destructive",
				kind: "waved",
				title: "x".repeat(200),
				body: "y ".repeat(200),
				notes: ["z".repeat(200)],
			},
			theme,
			40,
			true,
		);
		for (const line of lines)
			expect(visibleWidth(line)).toBeLessThanOrEqual(40);
	});
});

describe("the guard table", () => {
	const theme = plainTheme();
	const guard = (name: string, mode: ResolvedGuard["mode"]): ResolvedGuard => ({
		declaration: {
			name,
			class: "approval",
			description: `What ${name} asks about.`,
			defaultMode: "redirect",
		},
		mode,
		source: "default",
	});

	it("draws a row per guard with its mode, source and last outcome", () => {
		const lines = guardTableLines(
			[guard("commit", "redirect"), guard("slack", "block")],
			new Map([["commit", { kind: "allowed" as const }]]),
			theme,
			100,
		);
		const commit = lines.find((l) => l.trimStart().startsWith("commit"));
		expect(commit).toMatch(/approval\s+redirect\s+default\s+last: allowed/);
		expect(lines.join("\n")).toContain("What slack asks about.");
		expect(lines.join("\n")).toContain("/guards reset");
	});

	it("says under a guard what it did in the last day and week", () => {
		const lines = guardTableLines(
			[guard("commit", "redirect"), guard("slack", "block")],
			new Map(),
			theme,
			200,
			new Map([
				[
					"commit",
					{
						day: { refused: 1 },
						week: { refused: 12, fixed: 2, overridden: 1, waved: 3 },
					},
				],
				["gone", { day: {}, week: { held: 1, unanswered: 2, shown: 4 } }],
				["slack", { day: {}, week: { unanswered: 1 } }],
			]),
		).map((line) => line.trim());

		const at = lines.findIndex((line) => line.startsWith("commit"));
		expect(lines.slice(at, at + 5)).toEqual([
			expect.stringMatching(/^commit\s+approval\s+redirect/),
			"What commit asks about.",
			"24 h: 1 refused",
			"7 d: 12 refused, 2 fixed, 1 overridden, 3 let through",
			expect.stringMatching(/^slack\s+approval\s+block/),
		]);
		const slack = lines.findIndex((line) => line.startsWith("slack"));
		expect(lines.slice(slack + 2, slack + 4), "a day with nothing").toEqual([
			"24 h: nothing",
			"7 d: 1 unanswered",
		]);
		const sum = lines.indexOf("Every guard, in every session on this machine");
		expect(lines.slice(sum + 1, sum + 3)).toEqual([
			"24 h: 1 refused",
			"7 d: 12 refused, 2 fixed, 1 overridden, 3 let through, 4 shown, 1 held, 3 unanswered",
		]);
	});

	it("draws a week of every kind whole at a terminal's width", () => {
		// The longest name the catalogue holds, at a hundred columns.
		const lines = guardTableLines(
			[guard("no-session-ending-ask-while-live", "block")],
			new Map(),
			theme,
			100,
			new Map([
				[
					"no-session-ending-ask-while-live",
					{
						day: { refused: 1 },
						week: {
							refused: 12,
							fixed: 11,
							overridden: 10,
							waved: 13,
							shown: 14,
							held: 15,
							unanswered: 16,
						},
					},
				],
			]),
		).map((line) => line.trim());

		const week =
			"7 d: 12 refused, 11 fixed, 10 overridden, 13 let through, 14 shown, 15 held, 16 unanswered";
		expect(lines.filter((line) => line === week)).toHaveLength(2);
	});

	it("says since when it counted, where that is less than the week", () => {
		const counts = new Map([["commit", { day: {}, week: { refused: 1 } }]]);
		const table = (state: { since?: string }) =>
			guardTableLines(
				[guard("commit", "redirect")],
				new Map(),
				theme,
				100,
				counts,
				state,
			).join("\n");

		expect(table({ since: "2026-12-05" })).toContain(
			"Counted since 2026-12-05 (UTC).",
		);
		expect(table({})).not.toContain("Counted since");
	});

	it("says so where this session's reports can't be counted", () => {
		const lines = guardTableLines(
			[guard("commit", "redirect")],
			new Map(),
			theme,
			100,
			new Map(),
			{ unwritable: "EROFS" },
		).map((line) => line.trim());

		expect(lines).toContain(
			"The tally can't be written here (EROFS), so what this session's guards do is not counted.",
		);
	});

	it("opens on every guard's sum and the guards that did most", () => {
		const lines = guardTableLines(
			[guard("commit", "redirect"), guard("slack", "block")],
			new Map(),
			theme,
			100,
			new Map([
				["slack", { day: {}, week: { unanswered: 1 } }],
				["commit", { day: { refused: 1 }, week: { refused: 12, fixed: 2 } }],
				["gone", { day: {}, week: { held: 3, shown: 4 } }],
				["sections", { day: {}, week: { refused: 40 } }],
				["titles", { day: {}, week: { refused: 7 } }],
				["prose", { day: {}, week: { refused: 7 } }],
			]),
			{ since: "2026-12-05", unwritable: "EROFS" },
		).map((line) => line.trim());

		const first = lines.findIndex((line) => line.startsWith("commit"));
		expect(lines.slice(0, first)).toEqual([
			"",
			"Every guard, in every session on this machine",
			"24 h: 1 refused",
			"7 d: 66 refused, 2 fixed, 4 shown, 3 held, 1 unanswered",
			"Counted since 2026-12-05 (UTC).",
			"Most reports in 7 d: sections 40, commit 14, gone 7, prose 7, titles 7, and 1 more",
			"",
			"The tally can't be written here (EROFS), so what this session's guards do is not counted.",
			"",
		]);
	});

	it("draws the whole opening at eighty columns, on more lines", () => {
		const week = {
			refused: 12,
			fixed: 11,
			overridden: 10,
			waved: 13,
			shown: 14,
			held: 15,
			unanswered: 16,
		};
		const names = [
			"no-session-ending-ask-while-live",
			"quest-untracked-tree",
			"commit-verification",
			"production-cloud",
			"quest-document-read",
		];
		const lines = guardTableLines(
			[guard("commit", "redirect")],
			new Map(),
			theme,
			80,
			new Map(names.map((name) => [name, { day: {}, week }])),
			{ unwritable: "EROFS" },
		);

		const first = lines.findIndex((line) => line.trim().startsWith("commit"));
		const opening = lines
			.slice(0, first)
			.map((line) => line.trim())
			.join(" ");
		expect(opening).toContain(
			"7 d: 60 refused, 55 fixed, 50 overridden, 65 let through, 70 shown, 75 held, 80 unanswered",
		);
		expect(opening).toContain(
			"Most reports in 7 d: commit-verification 91, no-session-ending-ask-while-live 91, production-cloud 91, quest-document-read 91, quest-untracked-tree 91",
		);
		expect(opening).toContain(
			"The tally can't be written here (EROFS), so what this session's guards do is not counted.",
		);
		expect(opening).not.toContain("more");
		for (const line of lines)
			expect(visibleWidth(line)).toBeLessThanOrEqual(80);
	});

	it("opens on the table itself where nothing was counted", () => {
		const lines = guardTableLines(
			[guard("commit", "redirect")],
			new Map(),
			theme,
			100,
		).map((line) => line.trim());

		expect(lines[0]).toBe("");
		expect(lines[1]).toMatch(/^commit\s/);
	});

	it("says nothing of counts where no guard reported", () => {
		const lines = guardTableLines(
			[guard("commit", "redirect")],
			new Map(),
			theme,
			100,
			new Map(),
		);

		expect(lines.join("\n")).not.toMatch(/24 h|Every guard/);
	});

	it("never draws a count past the width", () => {
		const lines = guardTableLines(
			[guard("commit", "redirect")],
			new Map(),
			theme,
			16,
			new Map([["commit", { day: { refused: 1 }, week: { refused: 9 } }]]),
		);

		expect(lines.join("\n")).toContain("24 h");
		expect(lines.join("\n")).toContain("7 d");
		for (const line of lines)
			expect(visibleWidth(line)).toBeLessThanOrEqual(16);
	});

	it("says so when nothing is declared", () => {
		expect(guardTableLines([], new Map(), theme, 80).join("")).toContain(
			"No guards declared",
		);
	});

	it("never draws past the width", () => {
		const lines = guardTableLines(
			[guard("quest-untracked-tree", "redirect")],
			new Map(),
			theme,
			30,
		);
		for (const line of lines)
			expect(visibleWidth(line)).toBeLessThanOrEqual(30);
	});
});
