/**
 * A review with nowhere to post, written down.
 *
 * Reviewing a stack of branches nobody has proposed is a real
 * activity, and the fact that no server will accept the result
 * does not make the result worthless. So a draft can always
 * become a document: the summary, the remarks grouped by the
 * file they are about, and the verdict recorded the way git
 * records a verdict, as a trailer.
 *
 * The trailer vocabulary is borrowed rather than invented.
 * `Reviewed-by` is what a reviewer stamps on work they accept
 * and `Nacked-by` is the long-standing way to record an
 * objection; a review that takes no position gets no trailer,
 * because that is what taking no position means.
 */

import { count } from "../../../ui/count.ts";
import { type Anchor, anchorPath } from "../anchor.ts";
import type { Actor, ReviewTarget } from "../change.ts";
import type { Thread } from "../conversation.ts";
import { bullet } from "./continuation.ts";
import type { DraftState, FindingItem } from "./state.ts";

/** Who is reviewing, and anything else the document needs. */
export interface RenderOptions {
	/** The reviewer, for the verdict trailer. */
	author?: Actor;
}

/** A review, written out. */
export interface ReviewDocument {
	title: string;
	markdown: string;
	/** Trailers recording the verdict, ready to append. */
	trailers: string[];
}

/** How to name what was reviewed. */
function describeTarget(target: ReviewTarget): string {
	if (target.kind === "change") {
		return `${target.change.repo.key} ${target.change.id}`;
	}
	if (target.kind === "range") {
		return `${target.base}..${target.head}`;
	}
	return target.refs.join(", ");
}

/** Where in a file a remark points. */
function describeLocation(anchor: Anchor): string {
	if (anchor.subject === "change") return "the change as a whole";
	if (anchor.subject === "file") return "the file as a whole";
	const lines =
		anchor.startLine && anchor.startLine !== anchor.line
			? `${anchor.startLine}-${anchor.line}`
			: `${anchor.line}`;
	return `line ${lines} (${anchor.blob})`;
}

/** Findings in file order, each file keeping its own order. */
function groupByFile(findings: FindingItem[]): Map<string, FindingItem[]> {
	const grouped = new Map<string, FindingItem[]>();
	for (const finding of findings) {
		// A remark about the change names no file, so it groups
		// under a heading of its own rather than under one.
		const path = anchorPath(finding.anchor) ?? "the change as a whole";
		const existing = grouped.get(path);
		if (existing) existing.push(finding);
		else grouped.set(path, [finding]);
	}
	return grouped;
}

/** How the reviewer is named in a trailer. */
function nameFor(author: Actor): string {
	return author.name ? `${author.name} <${author.id}>` : author.id;
}

/**
 * The trailers recording a verdict. Approval and objection
 * both have long-standing spellings; taking no position has
 * no trailer, which is the point of taking no position.
 */
function verdictTrailers(
	state: DraftState,
	author: Actor | undefined,
): string[] {
	if (!author || !state.verdict) return [];
	if (state.verdict === "approve") return [`Reviewed-by: ${nameFor(author)}`];
	if (state.verdict === "request-changes") {
		return [`Nacked-by: ${nameFor(author)}`];
	}
	return [];
}

/** What a review of this verdict is, said to a person. */
function verdictSent(state: DraftState): string {
	if (state.verdict === "approve") return "An approval.";
	if (state.verdict === "request-changes") return "A request for changes.";
	if (state.verdict === "comment") return "A review that takes no side.";
	return "No verdict.";
}

/**
 * Text a host or a stranger wrote, on one line: each run of blanks and
 * line ends as one space. What it is quoted into is a list the person
 * reads line by line, and no quoted text may write a line of its own.
 */
function oneLine(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

/** A thread as a person can find it: its id, and the file it hangs on. */
function threadSent(thread: Thread): string {
	const named = thread.anchor ? anchorPath(thread.anchor) : undefined;
	const path = named === undefined ? undefined : oneLine(named);
	return path
		? `the thread ${oneLine(thread.id)} on ${path}`
		: `the thread ${oneLine(thread.id)}`;
}

/** The most of a comment quoted to say which one a reaction is to. */
const QUOTED_MOST = 80;

/**
 * What publishing a draft sends, as a list a person reads above the
 * document: the verdict, how much of the document goes, and each
 * thread resolved or reopened and each reaction, which the document
 * leaves out since it is the review as prose. A person asked whether
 * to post it is shown this, so nothing goes that they never saw.
 */
export function renderSends(state: DraftState): string {
	const of = (kind: DraftState["items"][number]["kind"]) =>
		state.items.filter((item) => item.kind === kind).length;
	const lines: string[] = [];
	if (state.verdict !== undefined || state.items.length > 0) {
		lines.push(verdictSent(state));
	}
	if (of("finding") > 0) {
		lines.push(`${count(of("finding"), "remark")}, as written below.`);
	}
	if (of("reply") > 0) {
		lines.push(`${count(of("reply"), "reply", "replies")}, as written below.`);
	}
	for (const item of state.items) {
		if (item.kind === "resolution") {
			lines.push(`Resolves ${threadSent(item.thread)}.`);
		} else if (item.kind === "unresolution") {
			lines.push(`Reopens ${threadSent(item.thread)}.`);
		} else if (item.kind === "reaction") {
			const quoted = oneLine(item.subject.body).slice(0, QUOTED_MOST);
			lines.push(
				`Reacts ${item.reaction} to what ${oneLine(item.subject.author.id)} wrote: "${quoted}"`,
			);
		}
	}
	if (lines.length === 0) lines.push("Nothing: the draft is empty.");
	return [
		"## What Posting This Sends",
		lines.map((line) => `- ${line}`).join("\n"),
	].join("\n\n");
}

/** Render a draft as a document. */
export function renderDraft(
	state: DraftState,
	options?: RenderOptions,
): ReviewDocument {
	const subject = describeTarget(state.target);
	const title = `Review of ${subject}`;
	const trailers = verdictTrailers(state, options?.author);
	const sections: string[] = [`# ${title}`];

	if (state.summary) sections.push(state.summary);

	const findings = state.items.filter(
		(item): item is FindingItem => item.kind === "finding",
	);
	for (const [path, forFile] of groupByFile(findings)) {
		const remarks = forFile.map((finding) =>
			bullet(describeLocation(finding.anchor), finding.body),
		);
		sections.push(`## ${path}`, remarks.join("\n"));
	}

	const replies = state.items.filter((item) => item.kind === "reply");
	if (replies.length > 0) {
		const lines = replies.map((item) =>
			item.kind === "reply"
				? bullet(`in reply to ${item.thread.id}`, item.body)
				: "",
		);
		sections.push("## Replies", lines.join("\n"));
	}

	if (findings.length === 0 && replies.length === 0 && !state.summary) {
		sections.push("No remarks.");
	}

	if (trailers.length > 0) sections.push(trailers.join("\n"));

	return { title, markdown: `${sections.join("\n\n")}\n`, trailers };
}
