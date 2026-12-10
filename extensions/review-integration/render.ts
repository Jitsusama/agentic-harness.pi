/**
 * How the substrate talks to a person.
 *
 * Three rules hold this together. The first is that a glyph is a
 * noun: one per concept, always the same one, never two in a
 * row, so the eye learns the vocabulary instead of decoding a
 * new rebus each time. The second is that degradation is
 * narrated as a sentence rather than tabulated as a diagnostic,
 * because "three remarks will land on lines, one becomes prose
 * because its anchor moved" is something a person can act on.
 *
 * The third is that the interface is drawn in geometry, not
 * emoji. That is the house style, and it is a legibility
 * argument rather than a taste one: a geometric glyph is one
 * column wide in every terminal, renders the same on every
 * machine, and stays distinguishable in monochrome, none of
 * which is true of emoji. Shape carries the meaning, so the
 * vocabulary works without colour at all.
 *
 * Shapes are grouped by what kind of thing they name. Diamonds
 * are the review and its parts, circles are what will happen to
 * them, and the rest are containers and marks.
 *
 * Artifacts are a different surface and play by different
 * rules: a pull request body, an issue body and a quest README
 * all carry emoji section markers by convention, and none of
 * this applies to them. Nor does any of it reach a forge. What
 * gets posted is someone else's surface, and decorating it
 * would be rude.
 */

import type { Theme } from "@earendil-works/pi-coding-agent";
import type {
	Anchor,
	Change,
	ChecksRollup,
	DiffModel,
	PublishOutcome,
	PublishPlan,
	Stack,
	Thread,
} from "../../lib/core/review/index.ts";
import {
	anchorable,
	describeAnchor,
	standsAt,
} from "../../lib/core/review/index.ts";
import { detectProseViolations } from "../../lib/prose/index.ts";
import {
	languageFromPath,
	renderCode,
	renderMarkdown,
} from "../../lib/ui/content-renderer.ts";
import { count } from "../../lib/ui/count.ts";
import { wordWrap } from "../../lib/ui/text-layout.ts";

/** Below this a gate is not wrapping text, it is shredding it. */
const MIN_GATE_WIDTH = 24;

/** The vocabulary. One glyph per concept, used everywhere. */
/**
 * The review surface's glyphs.
 *
 * Triangles, because the other families are taken and a glyph that means two
 * things means neither. The harness runs these tools in one session, so the
 * allocation is package-wide rather than per-extension:
 *
 * - diamonds belong to quests, which are the spine everything else hangs off,
 *   and so do the circles a quest's status is drawn in
 * - squares belong to work, where a tree is a place
 * - triangles are review's, and they point, which is what a remark does
 *
 * `tests/package/ui/glyphs-are-owned.test.ts` holds the line. Before this, a
 * filled diamond was a quest and a finding, a hollow one a sidequest and a
 * verdict, and a filled circle was a review that landed and a tree with
 * uncommitted work in it: the same mark for the best and worst news on screen.
 */
export const GLYPH = {
	// Triangles: the review and its parts. Size reads as scope, so the
	// change is the largest and a remark inside it the smallest, and
	// hollow is a stance rather than a thing.
	target: "\u25b6",
	finding: "\u25b8",
	verdict: "\u25bd",

	// What becomes of a remark. Not a fill progression: that made landing
	// and degrading look like two steps of one process rather than two
	// different outcomes.
	lands: "\u2714",
	// Accepted but not landed, and review's own, which it was not always: this
	// used to be justified by the round panel drawing the same triangle for a
	// participant not finished. The panel now draws from the shared set for
	// anything spawned, so a queued change and a pending reviewer are no longer
	// the same mark, and should not be. One is a change waiting on a queue, the
	// other a model that has not been sent away yet.
	queued: "\u25b7",
	degrades: "\u2193",
	refused: "\u2298",
	// An ask of the person's that may reach a change, on a read of it:
	// hollow, since nothing is granted yet, and small, since it heads a
	// line that says what the session does next. Not `queued`, which
	// says to wait for what was accepted.
	reaches: "\u25b9",
	checks: "\u25ce",

	// A run that broke, as against one that said no. The round progress panel
	// draws this against a participant that failed, and the recorded answer used
	// to draw the identical line with `refused`, so watching a reviewer fail and
	// then reading about it suggested two different things had happened to it.
	// One definition, so the two cannot drift apart again.
	failed: "\u2715",

	// Containers and marks. A stack is layers rather than a square,
	// which is work's family and would read as a tree.
	stack: "\u2261",
	document: "\u00b6",
	thread: "\u276f",
	reaction: "\u2726",
	resolved: "\u2611",
	unresolved: "\u2610",

	// What is about to be said, as against what was already said. Only a
	// write gate draws it, to hold the outgoing text apart from the exchange
	// quoted above it, which is the one distinction those panels must not
	// blur: approving a reply against the wrong remark is invisible.
	reply: "\u21b3",
} as const;

/**
 * A read's line on posting, under its mark: a refusal's, or that of
 * an ask that may reach the change, where the line opens with how a
 * review of it posts.
 */
export function readSaysLine(says: {
	readonly line: string;
	readonly refused: boolean;
}): string {
	return `${says.refused ? GLYPH.refused : GLYPH.reaches} ${says.line}`;
}

/** One remark quoted into a gate, so a person sees what is being answered. */
export interface GateQuote {
	/** Who said it, with their address where it has one: "C4 binks". */
	who: string;
	/** What they said. Clipped: the outgoing text matters more than this. */
	body: string;
}

/** The text a gate is about to send. */
export interface GatePayload {
	/** "replying as joel.gerber". Absent for a remark answering nobody. */
	as?: string;
	body: string;
}

/**
 * What a write gate is about, in the order a person needs it.
 *
 * Four parts, always the same four, so the shape is learned once and every
 * gate in the surface reads the same way.
 */
export interface GatePanel {
	/** The change and its provider: "shop/world#2000980 · meteorite". */
	destination: string;
	/** Where it hangs: "policy.go:166 · open · 3 replies". */
	where?: string;
	/** The exchange being answered or reacted to. */
	context?: GateQuote[];
	/** What is being sent. Never clipped. */
	payload?: GatePayload;
	/** What follows: settling, a verdict, a degradation. */
	consequence?: string[];
}

/**
 * How many lines of any one quoted remark a gate shows.
 *
 * Per remark rather than across the exchange, so an opening wall of text
 * cannot push the reply that prompted all this off the bottom.
 */
const QUOTE_LINES = 6;

/** Indent for quoted context, holding somebody else's words off the margin. */
const INSET = "   ";

/**
 * Draw one write gate.
 *
 * Pure: data in, lines out, no terminal and no context. That is what makes
 * the panels above testable, and it is the reason nothing here reaches for
 * `ctx`. Everything untestable stays in the thin call to the prompt.
 */
export function gateLines(
	panel: GatePanel,
	theme: Theme,
	width: number,
	renderBody?: BodyRenderer,
): string[] {
	// Markdown by default, because that is what a review body is written
	// as and what every neighbouring gate shows. Injectable because
	// rendering it reaches for pi's global theme, and a renderer that
	// cannot be tested without booting a terminal stops being tested.
	//
	// Every row stands one column in, on the margin the panel's title and
	// footer keep, so the glyphs line up with the words around them. pi's
	// markdown keeps that margin itself, so its own is taken off here
	// rather than doubled.
	const body =
		renderBody ??
		((text: string, room: number) =>
			renderMarkdown(text, theme, room + 1).map((line) =>
				line.startsWith(" ") ? line.slice(1) : line,
			));
	return laid(panel, width, body).map((row) => {
		if (!row.muted || !row.text) return `${MARGIN}${row.text}`;
		// Who said a remark in the text's colour, what they said muted, so
		// each voice in a thread is found by its name.
		const said = row.speaker ?? 0;
		const lead = row.text.slice(0, said);
		return `${MARGIN}${lead && theme.fg("text", lead)}${theme.fg("muted", row.text.slice(said))}`;
	});
}

/**
 * The same panel as plain text, for the redirect to quote back.
 *
 * One layout, two outputs. A second rendering would let what the redirect
 * says was on screen drift from what was on screen.
 */
export function gateText(panel: GatePanel, width: number): string {
	return laid(panel, width)
		.map((row) => row.text)
		.join("\n");
}

/**
 * The panel's one-column margin, which its title and footer keep. On
 * screen only: the quote is read by a model, to whom it is noise.
 */
const MARGIN = " ";

/**
 * The rows, laid out inside the margin. Both outputs lay out at this
 * width, so the quote wraps exactly where the screen did.
 */
function laid(
	panel: GatePanel,
	width: number,
	renderBody?: BodyRenderer,
): GateRow[] {
	return rowsOf(
		panel,
		Math.max(MIN_GATE_WIDTH, width - MARGIN.length),
		renderBody,
	);
}

/**
 * How the body about to be sent is turned into lines.
 *
 * There are two, and the difference is the point. On screen the body is
 * markdown, because a review body is written as markdown and every
 * neighbouring gate renders it that way. Quoted into a redirect it is raw,
 * because that text is read by a model and escape codes there are noise.
 */
export type BodyRenderer = (body: string, width: number) => string[];

/**
 * One line of a gate, whether it is chrome or the thing itself, and on a
 * remark's first line, how far its speaker's name runs.
 */
interface GateRow {
	text: string;
	muted?: boolean;
	speaker?: number;
}

/** The layout, once, before anything decides how to colour it. */
function rowsOf(
	panel: GatePanel,
	width: number,
	renderBody: BodyRenderer = wordWrap,
): GateRow[] {
	const room = Math.max(MIN_GATE_WIDTH, width - INSET.length);
	// Wrapped like every other row. These two were the exception, and a propose
	// gate names a branch, a base and a repo key on one line, which reaches 99
	// columns for an ordinary branch. The panel truncates what it is handed, so
	// the repo key, the one thing the checkout cannot tell you, fell off the end.
	const header = (glyph: string, text: string): GateRow[] =>
		wordWrap(`${glyph} ${text}`, width).map((line) => ({
			text: line,
			muted: true,
		}));
	const rows: GateRow[] = [...header(GLYPH.target, panel.destination)];
	if (panel.where) {
		rows.push(...header(GLYPH.thread, panel.where));
	}

	for (const quote of panel.context ?? []) {
		rows.push({ text: "" }, ...quoted(quote, room));
	}

	if (panel.payload) {
		rows.push({ text: "" });
		if (panel.payload.as) {
			rows.push({
				text: `${GLYPH.reply} ${panel.payload.as}`,
				muted: true,
			});
		}
		// Whole, however long. This is the one thing the gate exists to show,
		// and a gate that elides it is the gate this surface used to have.
		// Flush at the margin and at full width, the way the guardian gates
		// draw the same body: the inset was tried here and read as a
		// difference where none was meant.
		rows.push(
			...renderBody(panel.payload.body, Math.max(MIN_GATE_WIDTH, width)).map(
				(text) => ({ text }),
			),
		);
	}

	if (panel.consequence?.length) {
		rows.push({ text: "" });
		for (const one of panel.consequence) {
			rows.push(...wordWrap(one, width).map((text) => ({ text })));
		}
	}
	return rows;
}

/**
 * The code a remark points at, drawn from the diff already in hand.
 *
 * `renderCode` does the drawing, so this looks like the content viewer
 * and the history guardian, because it is the same function. It never
 * fetches: the publish flows hold a diff to judge degradation with, and
 * a flow that does not hold one shows the path and no hunk rather than
 * buying one to fill a panel.
 *
 * When the anchor cannot be placed, that is said out loud. An empty
 * panel reads as "no code here", which is a different claim from "this
 * anchor has come loose".
 */
export function anchorView(
	anchor: Anchor,
	diff: DiffModel | undefined,
	theme: Theme,
	width: number,
): string[] {
	if (anchor.subject === "change") {
		return [theme.fg("muted", "   about the whole change, not a line in it")];
	}
	if (!diff) {
		return [theme.fg("muted", `   ${describeAnchor(anchor)}`)];
	}

	const check = anchorable(diff, anchor);
	if (!check.anchored || !check.hunk) {
		return [
			theme.fg("muted", `   ${describeAnchor(anchor)}`),
			theme.fg(
				"muted",
				`   not in this diff (${check.anchored ? "whole file" : check.reason})`,
			),
		];
	}

	// A file anchor has no line to point at, so the hunk is shown whole.
	const side = anchor.blob ?? "new";
	const lines = check.hunk.lines.filter(
		(one) => numberOn(one, side) !== undefined,
	);
	const first = numberOn(lines[0], side) ?? 1;
	return renderCode(lines.map((one) => one.text).join("\n"), theme, width, {
		startLine: first,
		...(anchor.subject === "line"
			? { highlightLines: new Set([anchor.line]) }
			: {}),
		language: languageFromPath(anchor.path),
	});
}

/** A line's number on one side, when it exists there. */
function numberOn(
	line: { oldLine?: number; newLine?: number } | undefined,
	side: "old" | "new",
): number | undefined {
	return side === "old" ? line?.oldLine : line?.newLine;
}

/** One remark, attributed and clipped, with the clip owned up to. */
function quoted(quote: GateQuote, room: number): GateRow[] {
	const wrapped = wordWrap(`${quote.who}: ${quote.body}`, room);
	const kept = wrapped.slice(0, QUOTE_LINES);
	if (wrapped.length > QUOTE_LINES) kept.push("\u2026");
	return inset(kept).map((text, at) => ({
		text,
		muted: true,
		...(at === 0 ? { speaker: INSET.length + quote.who.length + 1 } : {}),
	}));
}

/** Hold lines off the margin, leaving blank ones blank. */
function inset(lines: string[]): string[] {
	return lines.map((line) => (line ? `${INSET}${line}` : line));
}

/** Where a remark points, in a form a person can scan. */
export function anchorLabel(anchor: Anchor): string {
	return describeAnchor(anchor);
}

// The pluralizer this file used to define privately now lives in lib/ui/count.ts,
// so quest and work share it rather than spelling `(s)` inline.
export { count };

/**
 * Where a change stands with a merge queue, when that is worth saying.
 *
 * Unqueued is the normal case and goes unsaid, since a line that reports
 * the absence of everything reports nothing. Queued is worth interrupting
 * for: it is the state in which touching the change is expensive, and a
 * reader who cannot see it will find out by causing it.
 */
function queueNote(proposal: Change): string {
	const queue = proposal.queue;
	if (!queue || queue.posture === "unqueued") return "";
	if (queue.posture === "waiting") return " · waiting to merge";
	const place = queue.position === undefined ? "" : ` #${queue.position}`;
	const batched = queue.solo === false ? ", batched" : "";
	return ` · in the merge queue${place}${batched}`;
}

/**
 * How big the change is, when the provider said.
 *
 * Absent means unreported, which is not the same as zero, so nothing is
 * printed rather than a confident `0 files`. Reported piecemeal for the same
 * reason: a backend that gives a file count and no line counts should say the
 * part it knows.
 *
 * Worth printing at all because it is the first thing anybody wants to know
 * about a change they have not read, and because the contract carried these
 * three for a while without a single reader. Meteorite reads the API rather
 * than the CLI largely to get them, so they were fetched on every change and
 * dropped on the floor.
 */
function sizeNote(proposal: Change): string {
	const files =
		proposal.changedFiles === undefined
			? undefined
			: `${proposal.changedFiles} ${proposal.changedFiles === 1 ? "file" : "files"}`;
	const lines =
		proposal.additions === undefined && proposal.deletions === undefined
			? undefined
			: `+${proposal.additions ?? 0} -${proposal.deletions ?? 0}`;
	const said = [files, lines].filter((part) => part !== undefined);
	return said.length === 0 ? "" : ` · ${said.join(", ")}`;
}

/** A change, in one line. */
export function proposalLine(proposal: Change): string {
	const draft = proposal.draft ? " (draft)" : "";
	// Landing on its own line rather than appended to the first. It is the
	// question somebody asks before merging, it can name two blockers at once,
	// and burying that at the end of a line about size and authorship is how a
	// failing check goes unread.
	const standing = standsAt(proposal.landing);
	const landing = standing === "" ? "" : `\n   ${standing}`;
	// Labels and assignees were parsed on every read by both providers and
	// drawn by nothing, so editing a label reported that a field had changed
	// and then showed a change with no labels on it. An empty array is a
	// different fact from an absent one and neither is worth a line, so both
	// go unsaid; only actually having some does.
	const tagged = proposal.labels?.length
		? `\n   ${proposal.labels.join(", ")}`
		: "";
	const owned = proposal.assignees?.length
		? `\n   assigned to ${proposal.assignees.map((who) => who.name ?? who.id).join(", ")}`
		: "";
	// Last, and alone on its line so it survives being copied. The label
	// identifies a change to this surface and not to a browser, and on a
	// backend whose addresses nobody can guess from one, a change that was
	// just created had to be gone and looked for. Absent means the backend
	// publishes no address, which is not an empty link worth printing.
	const where = proposal.url ? `\n   ${proposal.url}` : "";
	return `${GLYPH.target} ${proposal.ref.label} ${proposal.title}${draft}\n   ${proposal.state} · ${proposal.author.id} · ${proposal.head} → ${proposal.base}${sizeNote(proposal)}${queueNote(proposal)}${landing}${tagged}${owned}${where}`;
}

/** CI, with unreported kept apart from failed. */
export function checksLines(rollup: ChecksRollup): string {
	if (rollup.checks.length === 0) {
		return `${GLYPH.checks} nothing has reported yet`;
	}
	const byState = new Map<string, number>();
	for (const check of rollup.checks) {
		byState.set(check.state, (byState.get(check.state) ?? 0) + 1);
	}
	const parts = [...byState].map(([state, n]) => `${n} ${state}`);
	const notable = rollup.checks
		.filter((check) => check.state === "failing")
		.map((check) => `   ${check.name}`)
		.join("\n");
	const head = `${GLYPH.checks} ${rollup.state}: ${parts.join(", ")}`;
	return notable ? `${head}\n${notable}` : head;
}

/**
 * A stack as a lane graph. The cursor is marked because the
 * question people actually have is "where am I in this".
 */
export function stackLines(stack: Stack): string {
	const provenance =
		stack.provenance === "authoritative"
			? "recorded by the backend"
			: "derived from branch names, so it may be wrong at the edges";
	const header = `${GLYPH.stack} ${count(stack.nodes.length, "branch", "branches")}, ${provenance}`;
	const trunk = stack.trunk ? `\n   ╿ ${stack.trunk} (trunk)` : "";

	// Top of the stack first: that is how people draw them.
	const rows = [...stack.nodes.entries()].reverse().map(([index, node]) => {
		const here = index === stack.cursor ? "▶" : " ";
		const proposal = node.change;
		const label = proposal
			? `${node.ref} · ${proposal.title}`
			: `${node.ref} · not proposed anywhere`;
		const behind = node.behindParent ? "  (behind its parent)" : "";
		return `  ${here} ${index === 0 ? "╽" : "┃"} ${label}${behind}`;
	});
	return `${header}\n${rows.join("\n")}${trunk}`;
}

/** One thread, with its anchor and its state. */
export function threadLines(
	thread: Thread,
	index: number,
	/**
	 * What each comment in the thread is addressed as, by comment id.
	 *
	 * Passed in rather than computed, because the numbering spans the whole
	 * conversation and a single thread cannot see the rest of it. Absent where
	 * a caller is rendering threads for something other than acting on them.
	 */
	addresses?: Map<string, string>,
): string {
	const mark = thread.resolved ? GLYPH.resolved : GLYPH.unresolved;
	const where = thread.anchor ? anchorLabel(thread.anchor) : "on the change";
	const stale = thread.stale ? " · stale" : "";
	const first = thread.comments[0];
	const at = first ? addresses?.get(first.id) : undefined;
	// The opener carries its own address, since reacting to the remark that
	// started an exchange is the common case and having to read further to
	// find its number would defeat printing numbers at all.
	const opener = first
		? `${at ? `${at} ` : ""}${first.author.id}: ${first.body}`
		: "(empty)";
	const rest = thread.comments.slice(1);
	const more =
		rest.length > 0
			? addresses
				? // With addresses to hand, each reply is listed rather than
					// counted: a reply nobody can name cannot be reacted to, and
					// a count is exactly as much use as no listing at all.
					`\n${rest
						.map((one) => {
							const label = addresses.get(one.id);
							return `     ${label ? `${label} ` : ""}${one.author.id}: ${one.body}`;
						})
						.join("\n")}`
				: `\n     …${count(rest.length, "more reply", "more replies")}`
			: "";
	return `${mark} [T${index + 1}] ${GLYPH.thread} ${where}${stale}\n     ${opener}${more}`;
}

/**
 * Every piece of prose a plan is about to send.
 *
 * Not every op carries text: resolving a thread and adding a
 * reaction do not, and a review carries a body plus one per
 * anchored comment.
 */
export function bodiesIn(plan: PublishPlan): string[] {
	const bodies: string[] = [];
	for (const op of plan.ops) {
		if (op.kind === "review") {
			bodies.push(op.body, ...op.comments.map((one) => one.body));
		} else if (op.kind === "comment" || op.kind === "reply") {
			bodies.push(op.body);
		} else if (op.kind === "commentOn") {
			// A remark that travels on its own is still prose somebody else
			// reads. Leaving it out would have made the gate's coverage depend
			// on which request happened to carry the text, and the same remark
			// would pass or fail by where the provider makes it go.
			bodies.push(op.comment.body);
		}
	}
	return bodies.filter((body) => body.trim() !== "");
}

/**
 * A refusal naming the prose that must be fixed, or nothing.
 *
 * This existed in the extension the review tools replaced, and
 * came back because it is the one gate whose absence is
 * invisible until somebody else reads the comment. Most of the
 * text here was written by a model, and models emit emdashes,
 * curly quotes and Unicode ellipses by default, so without this
 * the standard holds everywhere in the repo except the one
 * place the writing leaves it.
 */
export function proseComplaint(plan: PublishPlan): string | undefined {
	const found = bodiesIn(plan).flatMap((body) => detectProseViolations(body));
	if (found.length === 0) return undefined;

	// Deduplicated, because one habit repeated forty times is one
	// thing to fix and forty lines of noise.
	const seen = new Map<string, number>();
	for (const violation of found) {
		seen.set(violation.rule, (seen.get(violation.rule) ?? 0) + 1);
	}

	return [
		"This review is not ready to send: the prose standard applies to what goes on somebody else's change.",
		...[...seen].map(
			([rule, count]) => `   ${rule}${count > 1 ? ` (${count} times)` : ""}`,
		),
		"Rewrite the bodies with review_draft finding or reply, then publish.",
	].join("\n");
}

/**
 * What publishing will do, narrated.
 *
 * The order is deliberate: what will happen, then what will
 * happen differently, then what will not happen. Someone who
 * reads only the first line still learns the important part.
 */
export function planNarration(plan: PublishPlan): string {
	const lines: string[] = [];

	if (plan.ops.length === 0 && plan.refused.length === 0) {
		return "Nothing to publish yet. Add a finding, a reply or a verdict.";
	}

	for (const op of plan.ops) {
		if (op.kind === "review") {
			const anchored = count(op.comments.length, "anchored remark");
			lines.push(
				`${GLYPH.lands} one review, ${op.verdict}, carrying ${anchored}`,
			);
		} else if (op.kind === "comment") {
			lines.push(`${GLYPH.lands} one top-level message`);
		} else if (op.kind === "reply") {
			lines.push(`${GLYPH.lands} a reply into ${GLYPH.thread} ${op.thread.id}`);
		} else if (op.kind === "resolve") {
			lines.push(`${GLYPH.lands} resolving ${GLYPH.thread} ${op.thread.id}`);
		} else if (op.kind === "unresolve") {
			lines.push(`${GLYPH.lands} reopening ${GLYPH.thread} ${op.thread.id}`);
		} else if (op.kind === "commentOn") {
			// Said as its own line, and said to be separate, because that is
			// what a person is approving: two posts rather than one, so a
			// backend refusing this remark cannot take the review with it.
			const anchor = op.comment.anchor;
			const at = anchor.subject === "change" ? "the change" : anchor.path;
			lines.push(
				`${GLYPH.lands} a remark on ${at}, posted on its own, since a review cannot carry one`,
			);
		} else {
			lines.push(`${GLYPH.reaction} ${op.reaction} on ${op.subject.id}`);
		}
	}

	for (const degraded of plan.degraded) {
		lines.push(
			`${GLYPH.degrades} #${degraded.itemId} was ${degraded.from}; it becomes ${degraded.to}, because ${degraded.reason}`,
		);
	}

	for (const refusal of plan.refused) {
		const which = refusal.itemId ? `#${refusal.itemId} ` : "";
		lines.push(
			`${GLYPH.refused} ${which}${refusal.subject} will not be sent: ${refusal.reason}`,
		);
	}

	return lines.join("\n");
}

/** What publishing actually did. */
export function outcomeNarration(outcome: PublishOutcome): string {
	if (outcome.outcomes.length === 0) return "Nothing was sent.";
	const landed = outcome.outcomes.filter((entry) => entry.ok);
	const failed = outcome.outcomes.filter((entry) => !entry.ok);
	const lines: string[] = [];

	if (landed.length > 0) {
		lines.push(`${GLYPH.lands} ${count(landed.length, "operation")} landed`);
		for (const entry of landed) {
			if (entry.posted?.url) lines.push(`   ${entry.posted.url}`);
		}
	}
	for (const entry of failed) {
		lines.push(
			`${GLYPH.refused} ${entry.op.kind} did not land: ${entry.error}`,
		);
	}
	if (failed.length > 0) {
		lines.push(
			"What failed is still in the draft, so publishing again sends only that.",
		);
	}
	return lines.join("\n");
}
