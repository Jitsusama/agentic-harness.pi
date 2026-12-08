/**
 * Splice-based attribution for gh pr/issue commands. Locates the
 * body of a gh create/edit command and inserts a footer in place,
 * editing only the body span so the working directory, environment
 * assignments and every other flag survive byte-identically.
 *
 * A parse-and-rebuild path was tried before this and dropped the
 * leading cd, GH_HOST and -R when it reconstructed the command;
 * this module never reconstructs one.
 *
 * A body the command names by path has no span to splice, so the
 * footer goes on a copy of the file and the path alone is edited to
 * name the copy. The file the person named is never written to.
 */

import { applyEdits, type Edit } from "../../command/edit.ts";
import { findFlag } from "../../command/flags.ts";
import { tokenize } from "../../command/tokenize.ts";
import type { SimpleCommand } from "../../command/types.ts";
import { stripHeredocBodies, stripShellData } from "../../shell/index.ts";
import {
	type BodyFileReader,
	GH_BODY_SPEC,
	isGhCommand,
	readBodyFile,
} from "../github-cli/index.ts";

/** A reader of body files that can keep a copy to send in a file's place. */
export interface BodyFiles extends BodyFileReader {
	/** Keep the text in a new file and say its path. */
	keep(text: string): string;
}

/** The outcome of attempting to attribute a gh command. */
export type GhFooterInsertion =
	| { kind: "rewritten"; command: string }
	| { kind: "blocked"; reason: string; unfooted?: Unfooted }
	| { kind: "skip" };

/**
 * Why a command the footer can't join may still run, its result
 * saying so. Left out where it may not: a body file that can't be
 * read, which no content gate read either.
 */
export interface Unfooted {
	/** Why the footer can't join, with no word of what to do instead. */
	readonly cause: string;
	/** Whether the line's shape kept every content gate from reading it. */
	readonly unread: boolean;
}

/**
 * A body flag on a line whose commands can't be told apart. A short
 * one counts whatever follows it, since gh takes its value joined on,
 * as in `-bwords` or `-F-`. A flag held in a variable is not seen.
 */
const SENDS_A_BODY = /(?:^|\s)(?:--body(?:-file)?(?:[=\s]|$)|-[A-Za-z]*[bF])/;

/** Where a footer should be inserted, with the body it joins. */
interface BodyInsertion {
	readonly at: number;
	readonly bodyText: string;
}

/**
 * Insert a footer into the body of a gh pr or gh issue create/edit
 * command. Skips when the command is not a gh entity command, has
 * no body, or is already attributed; blocks when the command is a
 * gh entity command in a shape outside the supported grammar that
 * may send a body, or its body can't be joined. A body in a file is
 * footed only where `files` says how to read one.
 */
export function insertGhBodyFooter(
	command: string,
	entity: "pr" | "issue",
	footer: string,
	alreadyAttributed: (bodyText: string) => boolean,
	files?: BodyFiles,
): GhFooterInsertion {
	const stripped = stripShellData(stripHeredocBodies(command));
	if (!isGhCommand(stripped, entity)) return { kind: "skip" };

	const line = tokenize(command);
	if (!line.supported) {
		// Labels on each of several issues send no body to foot.
		if (!SENDS_A_BODY.test(stripped)) return { kind: "skip" };
		const reason = line.unsupportedReason ?? "unsupported command shape";
		return {
			kind: "blocked",
			reason,
			unfooted: { cause: reason, unread: true },
		};
	}

	const ghCommand = findGhCommand(line.commands, entity);
	if (!ghCommand) return { kind: "skip" };

	// A path wins over a heredoc beside it: gh sends the file and
	// never reads the heredoc, so the footer goes where the body is.
	const file = files && readBodyFile(line, ghCommand, files);
	if (file) return footedCopy(command, file, footer, alreadyAttributed, files);

	const insertion = locateBodyInsertion(command, ghCommand);
	if (insertion === "unsafe") {
		const cause =
			"inline --body is unquoted, so a multi-line footer cannot be spliced safely";
		return {
			kind: "blocked",
			reason: `${cause}; use --body-file - with a quoted heredoc`,
			unfooted: { cause, unread: false },
		};
	}
	if (!insertion) return { kind: "skip" };
	if (alreadyAttributed(insertion.bodyText)) return { kind: "skip" };

	const edit: Edit = {
		span: { start: insertion.at, end: insertion.at },
		text: footer,
	};
	return { kind: "rewritten", command: applyEdits(command, [edit]) };
}

/**
 * Send a body file's text from a copy that ends with the footer.
 *
 * A file that cannot be read from here is turned down rather than
 * sent unfooted: it is a path the shell would expand, a file not yet
 * written, one the fence hides or no regular file at all, and the
 * session can name a file that exists. So is one that was not read
 * because the text gh sends could differ from it, and one whose copy
 * could not be kept.
 */
function footedCopy(
	source: string,
	file: NonNullable<ReturnType<typeof readBodyFile>>,
	footer: string,
	alreadyAttributed: (bodyText: string) => boolean,
	files: BodyFiles,
): GhFooterInsertion {
	if (file.unread !== undefined) {
		return {
			kind: "blocked",
			reason: `the body file ${file.path} ${file.unread}`,
		};
	}
	if (file.text === null) {
		return {
			kind: "blocked",
			reason: `the body file ${file.path} cannot be read from here, and the footer is how every pull request and issue an agent wrote says so; name a file that exists by its plain path, or use --body-file - with a quoted heredoc`,
		};
	}
	if (alreadyAttributed(file.text)) return { kind: "skip" };

	let kept: string;
	try {
		kept = files.keep(`${file.text.replace(/\n+$/, "")}${footer}\n`);
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		return {
			kind: "blocked",
			reason: `a copy of the body file ${file.path} that ends with the footer could not be kept (${why}); use --body-file - with a quoted heredoc`,
		};
	}
	const edit: Edit = { span: file.span, text: singleQuoted(kept) };
	return { kind: "rewritten", command: applyEdits(source, [edit]) };
}

/** A path as one shell word, whatever it holds. */
function singleQuoted(path: string): string {
	return `'${path.replaceAll("'", "'\\''")}'`;
}

/** Find a gh create/edit command for the entity among the commands. */
function findGhCommand(
	commands: SimpleCommand[],
	entity: "pr" | "issue",
): SimpleCommand | undefined {
	return commands.find(
		(command) =>
			command.argv[0]?.text === "gh" &&
			command.argv[1]?.text === entity &&
			(command.argv[2]?.text === "create" || command.argv[2]?.text === "edit"),
	);
}

/**
 * Locate where a footer joins the body: the end of a heredoc body,
 * or just inside the closing quote of an inline --body value.
 */
function locateBodyInsertion(
	source: string,
	command: SimpleCommand,
): BodyInsertion | "unsafe" | undefined {
	if (command.heredoc) {
		const { bodySpan } = command.heredoc;
		return {
			at: bodySpan.end,
			bodyText: source.slice(bodySpan.start, bodySpan.end),
		};
	}

	const body = findFlag(command, GH_BODY_SPEC, "body");
	if (!body?.valueSpan) return undefined;

	const { start, end } = body.valueSpan;
	const quoted = source[end - 1] === '"' || source[end - 1] === "'";
	// An unquoted inline body cannot hold the footer's newlines
	// without breaking the command into separate statements, so it
	// is unsafe to splice; the caller says so on the result.
	if (!quoted) return "unsafe";
	return { at: end - 1, bodyText: source.slice(start + 1, end - 1) };
}
