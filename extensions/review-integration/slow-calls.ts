/**
 * A line for every review command, and every ledger read, that runs
 * past a few seconds, so a slow refusal names its own cause.
 *
 * On 2 December two World proposals were refused after 314 s and
 * 368 s, and nothing said which of the gate's twenty-odd git calls or
 * its ledger read of some 11,600 files took the time. Each slow one is
 * now appended to `slow-calls.jsonl` in the review state folder: when,
 * what ran, where, how long and how it ended. Nothing fast is written,
 * so the log stays small, and a write that fails costs the command
 * nothing.
 */

import { appendFile, mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { withoutCredentials } from "../../lib/core/remote/name.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { scrubSecrets } from "../../lib/internal/secrets/secrets.ts";

/** How long a command or read may take before its line is written. */
export const SLOW_MS = 5000;

/** How large the log may grow before lines stop being added. */
const LOG_CEILING_BYTES = 4 * 1024 * 1024;

/** How many of a command's arguments a line keeps. */
const ARGS_KEPT = 8;

/** How long one argument a line keeps may be. */
const ARG_CHARS = 200;

/** One slow command or read, as its line holds it. */
export interface SlowCall {
	readonly at: string;
	readonly what: string;
	readonly args?: readonly string[];
	readonly ms: number;
	readonly code?: number;
}

let logPath = (): string => join(stateDir("review"), "slow-calls.jsonl");

/** Write slow calls to `path` instead, for a test; nothing puts it back. */
export function logSlowCallsTo(path: string | undefined): void {
	const named = path;
	logPath =
		named === undefined
			? () => join(stateDir("review"), "slow-calls.jsonl")
			: () => named;
}

/** Append `call` to the log when it took `SLOW_MS` or longer. */
export async function noteIfSlow(call: SlowCall): Promise<void> {
	if (call.ms < SLOW_MS) return;
	const path = logPath();
	try {
		const size = await stat(path).then(
			(found) => found.size,
			() => 0,
		);
		if (size >= LOG_CEILING_BYTES) return;
		await mkdir(join(path, ".."), { recursive: true });
		await appendFile(path, `${JSON.stringify(call)}\n`);
	} catch {
		// The log only explains a slow call after the fact: a folder that
		// can't be written must not cost the command it describes.
	}
}

/** `read`'s answer, with its time written down when it ran past `SLOW_MS`. */
export async function timedRead<T>(
	what: string,
	read: () => Promise<T>,
): Promise<T> {
	const began = Date.now();
	try {
		return await read();
	} finally {
		await noteIfSlow({
			at: new Date(began).toISOString(),
			what,
			ms: Date.now() - began,
		});
	}
}

/**
 * The first arguments of a command, each cut short, with what could be
 * a credential taken out, for its line: a URL's user and password, as a
 * remote with a token in it carries, a header's value after its name,
 * as `-c http.extraHeader=Authorization: ...` carries, and anything the
 * secret scrubber knows by its shape or the environment's values. A
 * line is plain text on disk, so nothing secret reaches it.
 */
export function keptArgs(args: readonly string[]): string[] {
	return args.slice(0, ARGS_KEPT).map((arg) => {
		const header = arg.replace(HEADER_VALUE, "$1***");
		const bare = scrubSecrets(withoutCredentials(header)).text;
		return bare.length > ARG_CHARS ? `${bare.slice(0, ARG_CHARS)}...` : bare;
	});
}

/** An HTTP header set through git's config, its name kept and its value not. */
const HEADER_VALUE = /(extraheader\s*=\s*[^:]*:\s*).*/i;
