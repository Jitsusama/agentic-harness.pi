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
	/** The file's text, a relative path read from `baseDir`; null when it cannot be read. */
	read(rawPath: string, baseDir: string): string | null;
}

/** A body file a command names. */
interface BodyFile {
	/** The path as the command wrote it, unquoted. */
	readonly path: string;
	/** Where the path sits in the command, quotes included. */
	readonly span: Span;
	/** What the file holds, or null when it cannot be read from here. */
	readonly text: string | null;
	/**
	 * Why the file was not read at all, as words that follow its name
	 * and end with what to do; absent when it was read, or tried.
	 */
	readonly unread?: string;
}

/** A path that names the same file from any folder. */
const WHOLE_PATH = /^(?:\/|~(?:\/|$))/;

/**
 * Read the file `--body-file` (or `-F`) names. Undefined when the
 * command names none, or names stdin, which a heredoc feeds.
 *
 * The file is read before the line runs, so it is read only where
 * that is the text gh will send: not when the line runs anything but
 * a `cd` ahead of the gh, which could write the file, and not from a
 * folder the line's `cd`s leave untold, which would be a guess.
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
	const named = { path, span: flag.valueSpan };
	const earlier = ranBefore(line, gh);
	if (earlier !== undefined) {
		return {
			...named,
			text: null,
			unread: `is read before the line runs, and the line runs ${earlier} before the gh, so what the file holds by then could differ from the text that was checked and footed; send the gh command in a call of its own`,
		};
	}
	const cwd = effectiveCwd(line, files.cwd, gh.span.start);
	if (!("dir" in cwd) && !WHOLE_PATH.test(path)) {
		return {
			...named,
			text: null,
			unread:
				"sits in a folder that cannot be told from here, so reading it would be a guess at which file gh sends; name it by its whole path",
		};
	}
	return {
		...named,
		text: files.read(path, "dir" in cwd ? cwd.dir : files.cwd),
	};
}

/** The first command the line runs ahead of `gh` that is not a `cd`. */
function ranBefore(line: CommandLine, gh: SimpleCommand): string | undefined {
	for (const command of line.commands) {
		if (command.span.start >= gh.span.start) return undefined;
		const name = command.argv[0]?.text;
		if (name !== "cd") return name ?? "a command";
	}
	return undefined;
}
