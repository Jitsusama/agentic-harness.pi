/**
 * How guard reports and the guard table are drawn.
 *
 * Pure functions from data and a theme to lines, so the transcript
 * entry and the `/guards` panel can be measured in tests.
 */

import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import type { ResolvedGuard } from "../../lib/guardian/policy.ts";
import {
	type GuardReport,
	type GuardReportKind,
	isGuardReport,
	isGuardReportKind,
} from "../../lib/guardian/report.ts";
import type {
	Counted,
	GuardCounts,
	TallyState,
} from "../../lib/guardian/tally.ts";
import type { GuardianOutcome } from "../../lib/internal/guardian/registry.ts";
import { renderMarkdown } from "../../lib/ui/content-renderer.ts";
import { footerMark, type MarkTheme } from "../../lib/ui/footer-mark.ts";
import { renderNarrationLine } from "../../lib/ui/narration.ts";

/** Body lines a collapsed report shows before it says how many are left. */
export const COLLAPSED_BODY_LINES = 12;

const INDENT = "  ";

const KIND_VERB: Record<GuardReport["kind"], string> = {
	shown: "reported",
	waved: "let through",
	overridden: "overridden by the agent",
	fixed: "fixed",
	said: "let run, and said",
	held: "held for your return",
	unanswered: "refused, nobody answering",
	refused: "refused",
};

/**
 * The report an entry's data holds, when the transcript draws it. A
 * refusal is already in the tool's result the person sees, so its
 * report is kept only to count what each guard stopped.
 */
export function drawnReport(data: unknown): GuardReport | undefined {
	return isGuardReport(data) && data.kind !== "refused" ? data : undefined;
}

/**
 * A report as transcript lines: a header naming the guard and what it
 * did, the body as markdown, then the notes. Collapsed, a long body
 * stops after {@link COLLAPSED_BODY_LINES} and says how much is left.
 */
export function guardReportLines(
	report: GuardReport,
	theme: Theme,
	width: number,
	expanded: boolean,
): string[] {
	const header = renderNarrationLine(
		`${report.guard} guard`,
		`${KIND_VERB[report.kind]}: ${report.title}`,
		theme,
		{
			level:
				report.kind === "waved" || report.kind === "overridden"
					? "warn"
					: "info",
		},
	);
	const lines = [truncateToWidth(header, width)];
	const inner = Math.max(1, width - INDENT.length);

	if (report.body) {
		const body = renderMarkdown(report.body, theme, inner);
		const shown =
			expanded || body.length <= COLLAPSED_BODY_LINES
				? body
				: body.slice(0, COLLAPSED_BODY_LINES);
		for (const line of shown) lines.push(`${INDENT}${line}`);
		const hidden = body.length - shown.length;
		if (hidden > 0) {
			lines.push(
				truncateToWidth(
					`${INDENT}${theme.fg("dim", `${hidden} more lines; expand tool output to read them`)}`,
					width,
				),
			);
		}
	}

	if (report.notes && report.notes.length > 0) {
		lines.push(
			truncateToWidth(
				`${INDENT}${theme.fg("dim", report.notes.join(" · "))}`,
				width,
			),
		);
	}
	return lines;
}

/** The last outcome a guard's registry entry recorded, as a short word. */
function outcomeWord(outcome: GuardianOutcome | undefined): string {
	if (!outcome) return "";
	switch (outcome.kind) {
		case "allowed":
			return "last: allowed";
		case "blocked":
			return "last: blocked";
		case "rewritten":
			return "last: rewritten";
		case "skipped":
			return `last: skipped (${outcome.why})`;
	}
}

/**
 * The footer's mark for this session's overrides, or undefined when
 * there are none.
 *
 * It says only that overrides are in force: a flag, and a count once
 * there is more than one. Which guards, and in what mode, is one step
 * away in `/guards`, where every row already says it came from the
 * session. The flag stays muted, since the person set these themselves
 * and nothing here wants their attention.
 */
export function overridesMark(
	modes: Readonly<Record<string, unknown>>,
	theme: MarkTheme,
): string | undefined {
	const count = Object.keys(modes).length;
	if (count === 0) return undefined;
	return footerMark("overridden", "muted", theme, count);
}

const MODE_COLOUR = {
	off: "muted",
	redirect: "success",
	block: "warning",
} as const;

/**
 * Each kind as a count names it, in the order a count says them. A
 * kind added to the reports doesn't compile until it has a word here.
 */
const COUNT_WORD = {
	refused: "refused",
	fixed: "fixed",
	said: "said",
	overridden: "overridden",
	waved: "let through",
	shown: "shown",
	held: "held",
	unanswered: "unanswered",
} as const satisfies Record<GuardReportKind, string>;

const COUNT_KINDS = Object.keys(COUNT_WORD).filter(isGuardReportKind);

/** What was counted, as words: "3 refused, 1 fixed", or "nothing". */
function countedWords(counted: Counted): string {
	const said = COUNT_KINDS.flatMap((kind) => {
		const many = counted[kind] ?? 0;
		return many > 0 ? [`${many} ${COUNT_WORD[kind]}`] : [];
	});
	return said.length > 0 ? said.join(", ") : "nothing";
}

/**
 * Counts as two lines, the last day and then the last week, each
 * under the row it belongs to and not past the name column: a week of
 * several kinds under the longest guard name ran off a terminal a
 * hundred columns wide while both shared a line there.
 */
function countLines(counts: GuardCounts, theme: Theme, width: number) {
	return [
		`24 h: ${countedWords(counts.day)}`,
		`7 d: ${countedWords(counts.week)}`,
	].flatMap((line) => wrapped("    ", theme.fg("muted", line), width));
}

/**
 * `text` after `indent`, on as many lines as `width` needs. What the
 * counts say is wrapped, never cut: a count that ends in an ellipsis
 * reads as a smaller one.
 */
function wrapped(indent: string, text: string, width: number): string[] {
	return wrapTextWithAnsi(text, Math.max(1, width - indent.length)).map(
		(line) => `${indent}${line}`,
	);
}

/** The kinds of `more` added onto `sum`. */
function added(sum: Counted, more: Counted): Counted {
	const total: Counted = { ...sum };
	for (const kind of COUNT_KINDS) {
		const many = (sum[kind] ?? 0) + (more[kind] ?? 0);
		if (many > 0) total[kind] = many;
	}
	return total;
}

/** How many guards the opening names as having reported most. */
const MOST_NAMED = 5;

/** How many reports of any kind were counted. */
const reportsIn = (counted: Counted) =>
	COUNT_KINDS.reduce((sum, kind) => sum + (counted[kind] ?? 0), 0);

/**
 * What the panel opens on: every guard's counts together, those this
 * session declares none of among them, the first day counted where
 * `state` says the week isn't whole, the guards that made most reports
 * in the week, of any kind, with how many more guards it leaves out,
 * and a tally this session can't write. It comes before the
 * table because the table runs past a hundred lines, and a sum drawn
 * after it was never on the screen the panel opens with.
 */
function openingLines(
	counts: ReadonlyMap<string, GuardCounts>,
	state: TallyState,
	theme: Theme,
	width: number,
): string[] {
	const lines: string[] = [];
	if (counts.size > 0) {
		let all: GuardCounts = { day: {}, week: {} };
		for (const one of counts.values()) {
			all = { day: added(all.day, one.day), week: added(all.week, one.week) };
		}
		lines.push(
			truncateToWidth(
				`  ${theme.fg("text", "Every guard, in every session on this machine")}`,
				width,
			),
			...countLines(all, theme, width),
		);
		if (state.since !== undefined) {
			lines.push(
				truncateToWidth(
					`    ${theme.fg("dim", `Counted since ${state.since} (UTC).`)}`,
					width,
				),
			);
		}
		const most = [...counts]
			.map(([name, one]) => ({ name, many: reportsIn(one.week) }))
			.sort((a, b) => b.many - a.many || a.name.localeCompare(b.name))
			.slice(0, MOST_NAMED)
			.map(({ name, many }) => `${name} ${many}`);
		if (counts.size > MOST_NAMED) {
			most.push(`and ${counts.size - MOST_NAMED} more`);
		}
		lines.push(
			...wrapped(
				"    ",
				theme.fg("muted", `Most reports in 7 d: ${most.join(", ")}`),
				width,
			),
			"",
		);
	}
	if (state.unwritable !== undefined) {
		lines.push(
			...wrapped(
				"  ",
				theme.fg(
					"warning",
					`The tally can't be written here (${state.unwritable}), so what this session's guards do is not counted.`,
				),
				width,
			),
			"",
		);
	}
	return lines;
}

/**
 * What the counts open on, then every guard as one row: name, class,
 * mode and where the mode came from, then what it last did when the
 * pipeline records that. Under a guard that reported in the last week,
 * how often it did what, in every session on this machine.
 */
export function guardTableLines(
	guards: readonly ResolvedGuard[],
	outcomes: ReadonlyMap<string, GuardianOutcome | undefined>,
	theme: Theme,
	width: number,
	counts: ReadonlyMap<string, GuardCounts> = new Map(),
	state: TallyState = {},
): string[] {
	if (guards.length === 0) {
		return ["", theme.fg("muted", "  No guards declared."), ""];
	}
	const nameWidth = Math.max(...guards.map((g) => g.declaration.name.length));
	const classWidth = Math.max(...guards.map((g) => g.declaration.class.length));
	const lines = ["", ...openingLines(counts, state, theme, width)];
	for (const guard of guards) {
		const { name, description } = guard.declaration;
		const mode = theme.fg(MODE_COLOUR[guard.mode], guard.mode.padEnd(8));
		const source = theme.fg("dim", guard.source.padEnd(7));
		const outcome = outcomeWord(outcomes.get(name));
		lines.push(
			truncateToWidth(
				`  ${theme.fg("text", name.padEnd(nameWidth))}  ${theme.fg("muted", guard.declaration.class.padEnd(classWidth))}  ${mode} ${source}${outcome ? `  ${theme.fg("dim", outcome)}` : ""}`,
				width,
			),
		);
		if (description) {
			lines.push(
				truncateToWidth(
					`  ${" ".repeat(nameWidth)}  ${theme.fg("dim", description)}`,
					width,
				),
			);
		}
		const counted = counts.get(name);
		if (counted) lines.push(...countLines(counted, theme, width));
	}
	lines.push(
		"",
		truncateToWidth(
			theme.fg(
				"dim",
				"  /guards <name|group|class|all> <off|redirect|block> sets this session; /guards reset clears it.",
			),
			width,
		),
		"",
	);
	return lines;
}
