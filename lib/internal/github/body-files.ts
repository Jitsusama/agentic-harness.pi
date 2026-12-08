/**
 * How a session reads a body a gh command names by path, and keeps
 * the copy that carries the attribution footer in its place.
 */

import { mkdtempSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { BodyFiles } from "../../core/attribution/index.ts";
import type { BodyFileReader } from "../../core/github-cli/index.ts";
import { readCommitFile } from "../../core/internal/guardian/commit-file.ts";
import { sessionCwd } from "../../core/session/index.ts";
import {
	fenceReadRefusal,
	sessionFileRefusal,
} from "../sandbox/session-file-fence.ts";

/** Owner alone may read a kept body: a draft may not be public yet. */
const OWNER_FILE = 0o600;

/**
 * Read body files from a session's folder, as a commit's `-F` file is
 * read, and only what the session's own file tools could: pi reads in
 * its own process, outside any fence, and the text goes on to a gate's
 * refusal and to a copy a fenced command can read.
 */
export function bodyReader(ctx: ExtensionContext): BodyFileReader {
	return {
		cwd: sessionCwd(ctx),
		read(rawPath, baseDir) {
			const path = located(rawPath, baseDir);
			return readable(path, ctx) ? readCommitFile(path, baseDir) : null;
		},
	};
}

/** Where the shell would find `rawPath` from `baseDir`. */
function located(rawPath: string, baseDir: string): string {
	if (rawPath === "~") return homedir();
	if (rawPath.startsWith("~/")) return join(homedir(), rawPath.slice(2));
	return resolve(baseDir, rawPath);
}

/**
 * Whether `path` is a regular file neither the conversation's sandbox
 * nor the agent fence hides. A device or a pipe is no body: stdin read
 * here is pi's own, and some never end.
 */
function readable(path: string, ctx: ExtensionContext): boolean {
	try {
		return (
			statSync(path).isFile() &&
			sessionFileRefusal("read", path, ctx) === undefined &&
			fenceReadRefusal(path, ctx) === undefined
		);
	} catch {
		// A file that isn't there, or a context naming no session to
		// judge the fence by: nothing is read.
		return false;
	}
}

/**
 * Read body files and keep footed copies of them. A copy goes in a
 * folder of its own under the temporary folder, which the machine
 * clears, so the file the person named is never written to and no
 * stray file lands in their tree.
 */
export function bodyFiles(ctx: ExtensionContext): BodyFiles {
	return {
		...bodyReader(ctx),
		keep(text) {
			const path = join(mkdtempSync(join(tmpdir(), "pi-gh-body-")), "body.md");
			writeFileSync(path, text, { mode: OWNER_FILE });
			return path;
		},
	};
}
