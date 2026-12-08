/**
 * GitHub CLI command parsing for gh pr/issue create/edit: detection
 * and field extraction (action, title, body, entity number).
 *
 * Parsing runs on the command model (lib/command): the command is
 * tokenized, the gh pr/issue command is located in the token stream,
 * and its title and body are read through caller-supplied flag specs.
 * This scopes extraction to the gh command itself, so a flag in a
 * chained command is never mistaken for the gh command's, and it
 * reads the short forms (-t, -b) as well as the long ones. Editing a
 * body for attribution is a splice (attribution-edit), not a rebuild,
 * so this module no longer reconstructs commands.
 *
 * A body the command names by path is read where the caller says how
 * to read a file, so the content gates see it as they see a heredoc.
 */

import { type FlagSpec, findFlag } from "../../../command/flags.ts";
import { tokenize } from "../../../command/tokenize.ts";
import type { CommandLine, SimpleCommand } from "../../../command/types.ts";
import { unquote } from "../../../shell/index.ts";
import {
	type BodyFileReader,
	GH_BODY_SPEC,
	isGhCommand,
	readBodyFile,
} from "../../github-cli/index.ts";

/** The title flag of gh pr/issue, in its long and short forms. */
const GH_TITLE_SPEC: FlagSpec = {
	flags: [{ name: "title", long: "title", short: "t", takesValue: true }],
};

// ── Shared gh entity parsing ────────────────────────────────

/** The reviewable fields of a gh pr/issue create or edit command. */
interface GhEntity {
	readonly action: "create" | "edit";
	readonly title: string | null;
	readonly body: string | null;
	readonly number: string | null;
}

/** Locate a gh pr/issue create or edit command in the token stream. */
function findGhEntity(
	line: CommandLine,
	kind: "pr" | "issue",
): SimpleCommand | undefined {
	return line.commands.find(
		(c) =>
			c.argv[0]?.text === "gh" &&
			c.argv[1]?.text === kind &&
			(c.argv[2]?.text === "create" || c.argv[2]?.text === "edit"),
	);
}

/** Read a flag's value, unquoted, or null when it is absent. */
function readFlagValue(
	command: SimpleCommand,
	spec: FlagSpec,
	name: string,
): string | null {
	const match = findFlag(command, spec, name);
	if (!match || match.value === undefined) return null;
	return unquote(match.value);
}

/**
 * Read the body: the heredoc body verbatim when the command has
 * one, otherwise the inline --body (or -b) value, unquoted, and
 * failing both the file --body-file (or -F) names, its closing
 * newlines dropped. A file nothing here can read is no body.
 */
function readBody(
	command: string,
	line: CommandLine,
	gh: SimpleCommand,
	files?: BodyFileReader,
): string | null {
	// A path is read first: gh sends the file it names and never
	// reads a heredoc beside it.
	const file = files && readBodyFile(line, gh, files);
	if (file) return file.text?.replace(/\n+$/, "") ?? null;
	if (gh.heredoc)
		return command.slice(gh.heredoc.bodySpan.start, gh.heredoc.bodySpan.end);
	return readFlagValue(gh, GH_BODY_SPEC, "body");
}

/** The entity number that follows `gh <kind> edit`, when present. */
function readNumber(gh: SimpleCommand): string | null {
	const arg = gh.argv[3]?.text;
	return arg && /^\d+$/.test(arg) ? arg : null;
}

/**
 * Parse a gh pr/issue command into its reviewable fields, or null
 * when there is nothing to gate.
 *
 * A command with a body parses. A title-only edit also parses, with
 * a null body, so the title gate runs on the one path whose sole
 * purpose is changing the title. Everything else, a bodyless create
 * or a metadata-only edit, carries no reviewable content here, so
 * leave it ungated.
 */
function parseGhEntity(
	command: string,
	kind: "pr" | "issue",
	files?: BodyFileReader,
): GhEntity | null {
	const line = tokenize(command);
	const gh = findGhEntity(line, kind);
	if (!gh) return null;

	const action = gh.argv[2]?.text === "create" ? "create" : "edit";
	const title = readFlagValue(gh, GH_TITLE_SPEC, "title");
	const body = readBody(command, line, gh, files);
	const number = action === "edit" ? readNumber(gh) : null;

	if (!body && !(action === "edit" && title)) return null;

	return { action, title, body, number };
}

// ── PR command parsing ──────────────────────────────────────

/** Parsed gh pr create/edit command with extracted fields. */
export interface PrCommand {
	/** "create" or "edit" */
	readonly action: "create" | "edit";
	readonly title: string | null;
	readonly body: string | null;
	/** PR number for edit commands */
	readonly prNumber: string | null;
}

/** Detect whether a bash command contains a gh pr create or edit. */
export function isPrCommand(command: string): boolean {
	return isGhCommand(command, "pr");
}

/** Extract PR details from a bash command. Returns null if nothing to gate. */
export function parsePrCommand(
	command: string,
	files?: BodyFileReader,
): PrCommand | null {
	const entity = parseGhEntity(command, "pr", files);
	if (!entity) return null;
	return {
		action: entity.action,
		title: entity.title,
		body: entity.body,
		prNumber: entity.number,
	};
}

// ── Issue command parsing ───────────────────────────────────

/** Parsed gh issue create/edit command with extracted fields. */
export interface IssueCommand {
	/** "create" or "edit" */
	readonly action: "create" | "edit";
	readonly title: string | null;
	readonly body: string | null;
	/** Issue number for edit commands */
	readonly issueNumber: string | null;
}

/** Detect whether a bash command contains a gh issue create or edit. */
export function isIssueCommand(command: string): boolean {
	return isGhCommand(command, "issue");
}

/** Extract issue details from a bash command. Returns null if nothing to gate. */
export function parseIssueCommand(
	command: string,
	files?: BodyFileReader,
): IssueCommand | null {
	const entity = parseGhEntity(command, "issue", files);
	if (!entity) return null;
	return {
		action: entity.action,
		title: entity.title,
		body: entity.body,
		issueNumber: entity.number,
	};
}
