/**
 * How a session reads a body a gh command names by path, and keeps
 * the copy that carries the attribution footer in its place.
 */

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BodyFiles } from "../../core/attribution/index.ts";
import type { BodyFileReader } from "../../core/github-cli/index.ts";
import { readCommitFile } from "../../core/internal/guardian/commit-file.ts";
import { sessionCwd } from "../../core/session/index.ts";

/** Owner alone may read a kept body: a draft may not be public yet. */
const OWNER_FILE = 0o600;

/** Read body files from a session's folder, as a commit's `-F` file is read. */
export function bodyReader(ctx: { readonly cwd: string }): BodyFileReader {
	return { cwd: sessionCwd(ctx), read: readCommitFile };
}

/**
 * Read body files and keep footed copies of them. A copy goes in a
 * folder of its own under the temporary folder, which the machine
 * clears, so the file the person named is never written to and no
 * stray file lands in their tree.
 */
export function bodyFiles(ctx: { readonly cwd: string }): BodyFiles {
	return {
		...bodyReader(ctx),
		keep(text) {
			const path = join(mkdtempSync(join(tmpdir(), "pi-gh-body-")), "body.md");
			writeFileSync(path, text, { mode: OWNER_FILE });
			return path;
		},
	};
}
