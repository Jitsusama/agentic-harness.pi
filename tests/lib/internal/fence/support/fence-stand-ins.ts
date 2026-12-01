/**
 * What the fence's text tests stand in for: a broker and a mint that
 * give nothing, so no test reaches the real ones, and the arguments
 * bubblewrap reads from a file, read back into the text.
 */

import { readFileSync } from "node:fs";
import { FENCE } from "../../../../../lib/internal/fence/fence.ts";
import {
	type Sandbox,
	sandboxFor,
} from "../../../../../lib/internal/sandbox/sandbox.ts";
import { quoted } from "../../../../../lib/internal/sandbox/sandbox-shell.ts";

/**
 * `text` with the arguments bubblewrap reads from a file written into
 * it, as the text would carry them had there been no file.
 */
export function argsReadIn(text: string): string {
	return text.replace(/--args 3 3<'([^']+)'/, (_, file: string) =>
		readFileSync(file, "utf8").split("\0").slice(0, -1).map(quoted).join(" "),
	);
}

/** A broker that never answers, so a test never asks the real one for a token. */
export const noCloud = () => ({ reason: "no broker in this test" });

/** A mint that gives nothing, so a test never mints Delta's token. */
export const noDelta = () => undefined;

/**
 * The fence a session asking for it on Linux is given, its programs
 * found by `find`, asking no broker and minting no token.
 */
export function linuxFence(
	find: (program: string) => string | undefined,
): Sandbox {
	return sandboxFor(
		{ PI_SANDBOX: FENCE },
		"linux",
		find,
		undefined,
		noCloud,
		undefined,
		undefined,
		undefined,
		noDelta,
	);
}
