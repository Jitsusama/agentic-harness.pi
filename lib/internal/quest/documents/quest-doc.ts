/**
 * Quest document model: parse a quest README into its
 * structured projections.
 *
 * What we extract:
 *
 * - Front-matter (delegated to frontmatter.ts).
 * - Title: first H1 of the body.
 * - Section snippets: first paragraph of Summary and
 *   Purpose, recent Journey entries, Cast bullets.
 * - Milestone checkboxes: total and done count.
 * - Inline references: bare quest/document IDs and any
 *   text the registered ref types match.
 *
 * We do not try to make the parser idempotent over the
 * body. Writers regenerate the structured sections; free
 * prose is preserved by mutating the doc's `body` string
 * directly.
 */

import type {
	CastEntry,
	JourneyEntry,
	QuestDoc,
	QuestFrontMatter,
} from "../../../quest/types.ts";
import { parseAllRefs } from "../../../refs/index.ts";
import {
	findIds,
	findIdsWithRelation,
	type IdMention,
} from "../creation/id.ts";
import { parseQuestFrontMatter, splitFrontMatter } from "./frontmatter.ts";
import { journeyEntriesFrom } from "./journey.ts";
import { keepsDocumentsHome } from "./kept-home.ts";

const SECTION_HEADERS = {
	summary: /^##\s+(?:[\u{1F300}-\u{1FFFF}]\s+)?Summary\s*$/u,
	purpose: /^##\s+(?:[\u{1F300}-\u{1FFFF}]\s+)?Purpose\s*$/u,
	cast: /^##\s+(?:[\u{1F300}-\u{1FFFF}]\s+)?Cast\s*$/u,
	journey: /^##\s+(?:[\u{1F300}-\u{1FFFF}]\s+)?Journey\s*$/u,
	milestones: /^##\s+(?:[\u{1F300}-\u{1FFFF}]\s+)?Milestones\s*$/u,
	spirit: /^##\s+(?:[\u{1F300}-\u{1FFFF}]\s+)?Spirit\s*$/u,
	outcomes: /^##\s+(?:[\u{1F300}-\u{1FFFF}]\s+)?Outcomes\s*$/u,
	context: /^##\s+(?:[\u{1F300}-\u{1FFFF}]\s+)?Context\s*$/u,
} as const;

const ANY_H2 = /^##\s+/;

/** Parse a quest README and return the structured doc. */
export function parseQuestDoc(text: string): QuestDoc | undefined {
	const parsed = parseQuestFrontMatter(text);
	if (!parsed) return undefined;
	return {
		frontMatter: parsed.frontMatter,
		body: parsed.body,
		title: extractTitle(parsed.body),
	};
}

/** Extract the first H1 from a body. */
export function extractTitle(body: string): string | undefined {
	const match = /^#\s+(.+)$/m.exec(body);
	return match?.[1]?.trim();
}

/** How much of the summary a peer says, which is enough to name the work. */
const SUMMARY_CHARS = 240;

/** What a peer shows of its quest's README. */
export interface ShownReadme {
	readonly frontMatter: QuestFrontMatter;
	/** The README's heading. */
	readonly title: string;
	/** The quest's title and the start of its summary. */
	readonly worksOn: string;
	/**
	 * Its README keeps its documents home (kept-home.ts), so the title
	 * and what it works on are its id alone.
	 */
	readonly home: boolean;
}

/**
 * What a peer shows of a quest README, copied out of its text. A
 * substring can be a slice holding the whole text it came from, so
 * keeping even a title kept the README: on 16 November READMEs read for
 * their status alone held 10.2 MB of a pi host's heap.
 */
export function shownReadme(text: string): ShownReadme | undefined {
	const parsed = parseQuestFrontMatter(text);
	if (!parsed) return undefined;
	const { frontMatter, body } = parsed;
	// Said where every machine reads, so a quest kept home says its id.
	const home = keepsDocumentsHome(splitFrontMatter(text)?.fmText ?? "");
	const title = home ? frontMatter.id : headingOf(body);
	const worksOn = home ? frontMatter.id : worksOnOf(title, body);
	return structuredClone({ frontMatter, title, worksOn, home });
}

/**
 * A README's heading, or nothing: the text after `# ` on its line, as a
 * peer has always shown it, where `extractTitle` lets any space follow.
 */
function headingOf(body: string): string {
	return body.match(/^# (.+)$/m)?.[1]?.trim() ?? "";
}

/** The quest's title and the start of its summary. */
function worksOnOf(title: string, body: string): string {
	const summary =
		body
			.split(/^## .*Summary.*$/m)[1]
			?.split(/^## /m)[0]
			?.replace(/\s+/g, " ")
			.trim() ?? "";
	const opening =
		summary.length > SUMMARY_CHARS
			? `${summary.slice(0, SUMMARY_CHARS)}...`
			: summary;
	return [title, opening].filter(Boolean).join(": ");
}

/**
 * Extract the lines of a named section from a body. Returns
 * the lines between the matching `## Section` header and
 * the next `## ` header (or end of body). The header line
 * itself is excluded.
 */
export function extractSection(
	body: string,
	header: keyof typeof SECTION_HEADERS,
): string[] {
	const headerRegex = SECTION_HEADERS[header];
	const lines = body.split("\n");
	let start = -1;
	for (let i = 0; i < lines.length; i++) {
		if (headerRegex.test(lines[i] ?? "")) {
			start = i + 1;
			break;
		}
	}
	if (start === -1) return [];
	let end = lines.length;
	for (let i = start; i < lines.length; i++) {
		if (ANY_H2.test(lines[i] ?? "")) {
			end = i;
			break;
		}
	}
	return lines.slice(start, end);
}

/** First paragraph (until blank line) of a section. */
export function extractSectionParagraph(
	body: string,
	header: keyof typeof SECTION_HEADERS,
): string | undefined {
	const sectionLines = extractSection(body, header);
	const paragraph: string[] = [];
	for (const line of sectionLines) {
		if (line.trim() === "") {
			if (paragraph.length > 0) break;
			continue;
		}
		paragraph.push(line);
	}
	return paragraph.length > 0 ? paragraph.join("\n").trim() : undefined;
}

/**
 * A cast subject that's purely a scaffold placeholder, not
 * a real person. The scaffold writes
 * `- **owner**: _name or @handle_` into every fresh quest
 * README; reading that bullet as a real cast entry made
 * `who` and `show` echo the placeholder back to the user.
 * We strip italic and bold delimiters then match the
 * stripped form against a small set of known sentinels.
 */
function isCastPlaceholder(subject: string): boolean {
	const stripped = subject
		.trim()
		.replace(/^[*_]+/, "")
		.replace(/[*_]+$/, "")
		.trim()
		.toLowerCase();
	if (stripped.length === 0) return true;
	return (
		stripped === "name or @handle" ||
		stripped === "name" ||
		stripped === "@handle"
	);
}

/**
 * Parse the Cast section's role-prefix bullets. Skips
 * scaffold placeholder subjects so an unedited template
 * doesn't surface as a real cast entry.
 */
export function extractCast(body: string): CastEntry[] {
	const lines = extractSection(body, "cast");
	const bullets: CastEntry[] = [];
	const bulletRegex = /^-\s+\*\*([\w-]+)\*\*:\s*(.+)$/;
	for (const line of lines) {
		const m = bulletRegex.exec(line.trim());
		const [, name, said] = m ?? [];
		if (name === undefined || said === undefined) continue;
		const role = name.toLowerCase();
		const rest = said.trim();
		// The subject is the leading person token (a handle
		// like @joel.gerber or a name like Joel Gerber).
		// Names can be multi-word; we stop at the first
		// sentence break (period followed by a space or
		// end-of-string) or a comma.
		let subjectEnd = rest.length;
		const sentenceBreak = /\.(?:\s|$)/.exec(rest);
		if (sentenceBreak) subjectEnd = sentenceBreak.index;
		const commaBreak = rest.indexOf(",");
		if (commaBreak >= 0 && commaBreak < subjectEnd) subjectEnd = commaBreak;
		const subject = rest.slice(0, subjectEnd).trim();
		if (isCastPlaceholder(subject)) continue;
		const prose = rest
			.slice(subjectEnd)
			.replace(/^[.\s,]+/, "")
			.trim();
		bullets.push({ role, subject, prose });
	}
	return bullets;
}

/**
 * Parse the dated entries in a body's Journey section. A quest's
 * Journey lives in its own file now (`journey.ts`), so a README's
 * section holds only entries not yet swept there; read a quest's
 * whole Journey with `recentJourney`.
 */
export function extractJourney(body: string): JourneyEntry[] {
	return journeyEntriesFrom(extractSection(body, "journey"));
}

/** Count Milestones section checkboxes. */
export function milestoneProgress(body: string): {
	total: number;
	done: number;
} {
	const section = extractSection(body, "milestones").join("\n");
	const rx = /^\s*-\s+\[([ xX])\]/gm;
	let total = 0;
	let done = 0;
	for (let m = rx.exec(section); m !== null; m = rx.exec(section)) {
		total++;
		if (m[1]?.toLowerCase() === "x") done++;
	}
	return { total, done };
}

/**
 * Count every `- [ ]` / `- [x]` checkbox in the body,
 * regardless of which section holds it. Returns a count
 * pair plus the prose of the first unchecked entry so the
 * widget can render "5/33 → do the next thing" without
 * re-parsing the body on every paint.
 *
 * The plan, research, brief and report templates all use
 * different section names for their work list. Walking
 * the whole body makes one counter serve all four kinds
 * without coupling to a template detail.
 */
export function checkboxProgress(body: string): {
	total: number;
	done: number;
	currentItem?: string;
} {
	const rx = /^\s*-\s+\[([ xX])\]\s*(.*?)\s*$/gm;
	let total = 0;
	let done = 0;
	let currentItem: string | undefined;
	for (let m = rx.exec(body); m !== null; m = rx.exec(body)) {
		total++;
		const isDone = m[1]?.toLowerCase() === "x";
		if (isDone) {
			done++;
			continue;
		}
		if (currentItem === undefined) {
			currentItem = m[2] ?? "";
		}
	}
	return currentItem === undefined
		? { total, done }
		: { total, done, currentItem };
}

/**
 * Pull every inline reference out of the body: bare quest
 * IDs and any pattern recognised by a registered ref type.
 *
 * `ids` lists every ID found, in order of first appearance.
 * `idMentions` adds the `→` sigil relation: an id
 * preceded by `→` is marked `produced`; bare ids are
 * marked `reference`. Consumers that don't care about the
 * relation can keep using `ids`.
 */
export interface ExtractedMentions {
	/** Quest, plan, research, brief or report IDs. */
	ids: string[];
	/** Same IDs, classified as produced-by or bare reference. */
	idMentions: IdMention[];
	/** Refs through the registered ref types. */
	refs: Array<{ type: string; value: string }>;
}

export function extractMentions(body: string): ExtractedMentions {
	const idMentions = findIdsWithRelation(body);
	return {
		ids: findIds(body),
		idMentions,
		refs: parseAllRefs(body),
	};
}

/**
 * Quick projection used by the `quest show` action. Combines
 * the snippets the agent needs to synthesise a paragraph
 * about a quest.
 */
export interface QuestShowProjection {
	frontMatter: QuestFrontMatter;
	title?: string;
	summary?: string;
	purpose?: string;
	cast: CastEntry[];
	journey: JourneyEntry[];
	milestones: { total: number; done: number };
	mentions: ExtractedMentions;
}

export function projectQuestForShow(doc: QuestDoc): QuestShowProjection {
	return {
		frontMatter: doc.frontMatter,
		title: doc.title,
		summary: extractSectionParagraph(doc.body, "summary"),
		purpose: extractSectionParagraph(doc.body, "purpose"),
		cast: extractCast(doc.body),
		journey: extractJourney(doc.body),
		milestones: milestoneProgress(doc.body),
		mentions: extractMentions(doc.body),
	};
}
