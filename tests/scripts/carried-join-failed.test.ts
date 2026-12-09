/**
 * The window a carried session left, where its node then said the
 * carry failed before anything started on the other machine: it stops
 * looking there, says so and ends at once, starting nothing and naming
 * nothing for its holder to start, since its node starts the session
 * here again once no hold names it. Where that start is no longer
 * coming, a window under no holder stays until a key.
 */

import { execFile, spawn } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { noteCarried } from "../../lib/internal/session/carried-note.ts";
import { PARKED_EXIT } from "../../lib/internal/session/park.ts";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";

const run = promisify(execFile);
const SCRIPT = join(
	import.meta.dirname,
	"..",
	"..",
	"scripts",
	"carried-join.ts",
);
const QUEST = "QEST-20261107-CARRY4";
const SESSION = "01a19111-failed";

const made: string[] = [];
afterEach(() => removeAll(made));

/**
 * A home whose session was carried a while ago, its node having said
 * `saidAgo` milliseconds ago that the carry failed at its push, and a
 * `pi` on its PATH that writes the words it was started with to
 * `started` and ends 7. The join has no code that runs a pi, so that
 * `pi` is a tripwire: it tells only of one that gains such code.
 */
function homeWithFailedCarry(saidAgo = 0) {
	const home = folder(made, "joining");
	const cache = folder(made, "cache");
	const bin = join(home, "bin");
	mkdirSync(bin);
	const started = join(home, "started.txt");
	writeFileSync(
		join(bin, "pi"),
		`#!/bin/sh\nprintf '%s\\n' "$@" > '${started}'\nexit 7\n`,
	);
	chmodSync(join(bin, "pi"), 0o755);
	const env = {
		PATH: `${bin}:${process.env.PATH}`,
		HOME: home,
		XDG_STATE_HOME: join(home, ".local", "state"),
		XDG_DATA_HOME: join(home, ".local", "share"),
		XDG_CONFIG_HOME: join(home, ".config"),
		XDG_CACHE_HOME: cache,
	};
	const handover = join(
		cache,
		"pi",
		"agentic-harness.pi",
		"quest-workspace",
		QUEST,
		"handover",
		thisMachine(env),
	);
	mkdirSync(handover, { recursive: true });
	const done = join(handover, `${SESSION}.done.json`);
	const carried = Date.now() - saidAgo - 120_000;
	const stamp = new Date(carried).toISOString();
	writeFileSync(
		done,
		JSON.stringify({
			session: SESSION,
			quest: QUEST,
			cwd: "~",
			trees: [],
			at: stamp,
		}),
	);
	utimesSync(done, carried / 1000, carried / 1000);
	const word = join(handover, `${SESSION}.carry-failed.json`);
	writeFileSync(
		word,
		JSON.stringify({
			session: SESSION,
			carry: `${SESSION}:then`,
			to: "kestrel",
			step: "push",
			done: stamp,
			at: new Date(Date.now() - saidAgo).toISOString(),
		}),
	);
	return { home, env, started, done, word };
}

/**
 * The join's output and exit code, run under `env`; through `sh` where
 * `record` is given, so the shell writes its own pid there as a holder's
 * record and then becomes node with it. How it ended otherwise (what it
 * wrote to standard error, a kill at the time limit) is kept as `how`,
 * for a failed check to say.
 */
async function joinRun(
	args: readonly string[],
	env: NodeJS.ProcessEnv,
	record?: string,
) {
	const names = record === undefined ? "" : `printf '{"pid":%s}' "$$" > "$0"; `;
	return run(
		"sh",
		[
			"-c",
			`${names}exec "$@"`,
			record ?? "sh",
			process.execPath,
			"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
			SCRIPT,
			"--session",
			SESSION,
			...args,
		],
		{ env, timeout: 20_000 },
	).then(
		(ended) => ({ code: 0, stdout: ended.stdout, how: ended.stderr }),
		(failed: {
			code?: number;
			stdout?: string;
			stderr?: string;
			killed?: boolean;
			signal?: string | null;
		}) => ({
			code: failed.code ?? -1,
			stdout: failed.stdout ?? "",
			how: `${failed.killed ? "killed at its time limit" : `signal ${failed.signal ?? "none"}`}; standard error: ${failed.stderr ?? ""}`,
		}),
	);
}

const FAILED =
	"Its carry to kestrel failed at the push, before anything started there, so the session is still this machine's. Its node starts it here again within 1 minute; `mycelium sessions` says where it is.";

describe("carried-join, where the session's carry failed before it left", () => {
	// any time: each case starts one node process, which ends by itself.
	// A pi the window started would run in the window's environment, or
	// its holder's, without the fence the session was started under.
	it("ends at once under no holder, saying so, and runs no pi", {
		timeout: 30_000,
	}, async () => {
		const { env, started, done } = homeWithFailedCarry();

		const joined = await joinRun(["--to", "kestrel"], env);

		expect(joined.stdout, joined.how).toContain(FAILED);
		expect(joined.stdout, "no wait was said").not.toContain("once it arrives");
		expect(joined.code, joined.how).toBe(0);
		expect(existsSync(started), "it ran a pi").toBe(false);
		expect(existsSync(done), "the done file is the start's to take").toBe(true);
	});

	// With no next start named its holder ends, so no hold names the
	// session and its node starts it.
	it("ends at once under its own holder, naming it no next start and writing it no wake", {
		timeout: 30_000,
	}, async () => {
		const { home, env, started } = homeWithFailedCarry();
		const held = join(home, "held");
		mkdirSync(held);
		const wake = join(held, "7df34a34.wake");
		const again = join(held, "7df34a34.again");

		const joined = await joinRun(
			["--to", "kestrel"],
			{ ...env, MYCELIUM_WAKE: wake, MYCELIUM_AGAIN: again },
			join(held, "7df34a34.json"),
		);

		expect(joined.stdout, joined.how).toContain(FAILED);
		expect(joined.code, joined.how).toBe(0);
		expect(existsSync(again), "it named a next start").toBe(false);
		expect(existsSync(wake), "it wrote a wake").toBe(false);
		expect(existsSync(started), "it ran a pi").toBe(false);
	});

	// The case above shows nothing unless that join knew it was held:
	// the same holder's record, with no word and an arrival that didn't
	// come whole, is named the join to start again and parks.
	it("parks under that same holder, naming it the join again, where no word is there", {
		timeout: 30_000,
	}, async () => {
		const { home, env, started, done, word } = homeWithFailedCarry();
		rmSync(word);
		const said = join(
			dirname(dirname(dirname(done))),
			"outbox.from-kestrel",
			`${SESSION}.arrival.json`,
		);
		mkdirSync(dirname(said));
		writeFileSync(
			said,
			JSON.stringify({
				session: SESSION,
				at: new Date().toISOString(),
				whole: false,
				why: "No file came.",
				lacking: [],
			}),
		);
		const held = join(home, "held");
		mkdirSync(held);
		const wake = join(held, "7df34a34.wake");
		const again = join(held, "7df34a34.again");

		const joined = await joinRun(
			["--to", "kestrel"],
			{ ...env, MYCELIUM_WAKE: wake, MYCELIUM_AGAIN: again },
			join(held, "7df34a34.json"),
		);

		expect(joined.stdout, joined.how).toContain("didn't come whole");
		expect(joined.code, joined.how).toBe(PARKED_EXIT);
		expect(existsSync(again), "it named a next start").toBe(true);
		expect(existsSync(started), "it ran a pi").toBe(false);
	});

	// Its node waited a minute for no hold to name the session and then
	// started nothing: a window that finds the word later, as a join
	// typed by hand does, says what opens it rather than a start to come.
	// No start is kept back by its staying, and the line goes with a
	// window that closes, so under no holder it stays until a key.
	it("promises no start where its node said so long ago, says what opens the session here, and stays for a key", {
		timeout: 30_000,
	}, async () => {
		const { env, started } = homeWithFailedCarry(12 * 60_000);
		const joining = spawn(
			process.execPath,
			[
				"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
				SCRIPT,
				"--session",
				SESSION,
				"--to",
				"kestrel",
			],
			{ env, stdio: ["pipe", "pipe", "pipe"] },
		);
		let said = "";
		joining.stdout.on("data", (chunk) => {
			said += String(chunk);
		});
		let ended: number | null | undefined;
		// close, not exit: its stdout may still be in flight when it exits.
		const closed = new Promise<number | null>((done) =>
			joining.once("close", (code) => {
				ended = code;
				done(code);
			}),
		);

		try {
			await vi.waitFor(
				() =>
					expect(said, "it says the window stays for a key").toContain(
						"Press any key to close this window.",
					),
				{ timeout: 20_000, interval: 50 },
			);
			expect(said).toContain(
				`Its node starts it here again only within 1 minute of saying so, and it said so 12 minutes ago: \`mycelium sessions\` says whether it runs, and where it runs nowhere, \`pi --session ${SESSION}\` opens it here, under the fence of the shell it is typed in and not the one its node kept for it. Press any key to close this window.`,
			);
			expect(said).not.toContain("again within 1 minute;");
			// A window that ends by itself does so as it says its line, so
			// half a second with no exit is the stay; the wait is real time,
			// since the window is another process.
			await new Promise((done) => setTimeout(done, 500));
			expect(ended, "it ended before a key was typed").toBeUndefined();
			joining.stdin.write("q");

			expect(await closed, "its exit").toBe(0);
		} finally {
			joining.kill("SIGKILL");
		}
		expect(existsSync(started), "it ran a pi").toBe(false);
	});

	// Under a holder the window ends all the same: its holder ends with
	// it, and a hold nobody watches gets no key.
	it("ends at once under its own holder though its node said so long ago", {
		timeout: 30_000,
	}, async () => {
		const { home, env } = homeWithFailedCarry(12 * 60_000);
		const held = join(home, "held");
		mkdirSync(held);

		const joined = await joinRun(
			["--to", "kestrel"],
			{
				...env,
				MYCELIUM_WAKE: join(held, "7df34a34.wake"),
				MYCELIUM_AGAIN: join(held, "7df34a34.again"),
			},
			join(held, "7df34a34.json"),
		);

		expect(joined.stdout, joined.how).toContain("it said so 12 minutes ago");
		expect(joined.stdout, joined.how).not.toContain("Press any key");
		expect(joined.code, joined.how).toBe(0);
	});

	it("ends at once, saying so and starting nothing, in a window that viewed a hosted conversation", {
		timeout: 30_000,
	}, async () => {
		const { home, env, started } = homeWithFailedCarry();
		const note = join(home, "notes", `${SESSION}.json`);
		noteCarried(note, "kestrel");

		const joined = await joinRun(["--noted", note], env);

		expect(joined.stdout, joined.how).toContain(FAILED);
		expect(joined.code, joined.how).toBe(0);
		expect(existsSync(started), "it ran a pi").toBe(false);
	});
});
