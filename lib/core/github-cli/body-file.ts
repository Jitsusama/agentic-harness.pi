/**
 * The file a gh pr/issue command names as its body, read the way the
 * shell would find it. Attribution and the content gates both need
 * its text, so the reading lives once, beside the flag's spec.
 */

import { effectiveCwd } from "../../command/cwd.ts";
import { findFlag } from "../../command/flags.ts";
import type { CommandLine, SimpleCommand, Span } from "../../command/types.ts";
import { unquote } from "../../shell/index.ts";
import { GH_BODY_SPEC } from "./command-spec.ts";

/** How a caller reads files: its folder, and a read that is null when it fails. */
export interface BodyFileReader {
	/** The folder the command line starts in, before any `cd` of its own. */
	readonly cwd: string;
	/** The file's text; `baseDir` is null when the line's `cd`s cannot be followed. */
	read(rawPath: string, baseDir: string | null): string | null;
}

/** A body file a command names. */
interface BodyFile {
	/** The path as the command wrote it, unquoted. */
	readonly path: string;
	/** Where the path sits in the command, quotes included. */
	readonly span: Span;
	/** What the file holds, or null when it cannot be read from here. */
	readonly text: string | null;
}

/**
 * Read the file `--body-file` (or `-F`) names. Undefined when the
 * command names none, or names stdin, which a heredoc feeds.
 */
export function readBodyFile(
	line: CommandLine,
	gh: SimpleCommand,
	files: BodyFileReader,
): BodyFile | undefined {
	const flag = findFlag(gh, GH_BODY_SPEC, "body-file");
	if (!flag?.valueSpan || flag.value === undefined) return undefined;
	const path = unquote(flag.value);
	if (path === "-") return undefined;
	const cwd = effectiveCwd(line, files.cwd, gh.span.start);
	return {
		path,
		span: flag.valueSpan,
		text: files.read(path, "dir" in cwd ? cwd.dir : null),
	};
}
