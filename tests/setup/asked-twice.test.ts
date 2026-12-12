// What asking a failed host case twice rests on, end to end: vitest
// itself, on this repo's own config and with the host suite's reporter,
// runs a case that fails its first asking. Where a room's gate asked
// for a second asking the run passes and the reporter names the case
// and how it first failed; where nothing asked, the run fails. The
// reporter reads one flag of vitest's, and its own tests hand it that
// flag from a fake, so a vitest that renamed the flag, or a lane that
// lost its `retry`, would otherwise pass a case asked twice with no
// line said anywhere. It runs vitest itself, so it sits in the process
// lane.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { isRecord } from "../../lib/internal/record.ts";
import { saidTwice } from "../host/end-to-end/support/every-case-ran.mjs";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const VITEST = join(ROOT, "node_modules", ".bin", "vitest");
/** The case that fails its first asking, and its name. */
const CASE = "tests/setup/fails-its-first-asking.test.ts";
const NAME = "passes once its mark is made";
/** The reporter `pnpm test:host` names, which says what was asked twice. */
const REPORTER = "./tests/host/end-to-end/support/every-case-ran.mts";
/**
 * How long one vitest run of one quick file may take, a few seconds
 * alone, before it is killed, so a starved run says so.
 */
const RUN_MS = 60_000;

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

/**
 * How one run of the case under vitest ended and what it printed, with
 * the gate's word for a second asking set or not.
 */
async function ran(
	asksTwice: boolean,
): Promise<{ code: number; said: string }> {
	// The vitest running this test says so in its environment; the one
	// it starts reads the config afresh, with only the word named here.
	const env = Object.fromEntries(
		Object.entries(process.env).filter(
			([name]) =>
				!(
					name.startsWith("VITEST") ||
					name.startsWith("VITE_") ||
					name === "PI_HOST_ASKS_TWICE"
				),
		),
	);
	const folder = mkdtempSync(join(tmpdir(), "asked-twice-"));
	folders.push(folder);
	const words = [
		"run",
		"--project",
		"process",
		"--reporter=default",
		`--reporter=${REPORTER}`,
		CASE,
	];
	return await new Promise((done) => {
		execFile(
			VITEST,
			words,
			{
				cwd: ROOT,
				env: {
					...env,
					FAILS_FIRST_MARK: join(folder, "mark"),
					...(asksTwice ? { PI_HOST_ASKS_TWICE: "1" } : {}),
				},
				timeout: RUN_MS,
				killSignal: "SIGKILL",
			},
			(error, stdout, stderr) => {
				const code = isRecord(error) ? error.code : 0;
				done({
					code: typeof code === "number" ? code : -1,
					said: `${stdout}${stderr}`,
				});
			},
		);
	});
}

describe("a case that fails its first asking, run by vitest with the host suite's reporter", () => {
	it(
		"passes where a room's gate asked for a second asking, named with how it first failed",
		async () => {
			const { code, said } = await ran(true);

			expect(code, said).toBe(0);
			expect(said).toContain(
				saidTwice([
					`${CASE}: ${NAME} (first: the first asking fails: expected true to be false)`,
				]),
			);
		},
		RUN_MS + 10_000,
	);

	it(
		"fails where nothing asked, with nothing said of asking twice",
		async () => {
			const { code, said } = await ran(false);

			expect(code, said).toBe(1);
			expect(said).not.toContain("twice");
		},
		RUN_MS + 10_000,
	);
});
