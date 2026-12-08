/**
 * The window a carried session left, where its node then said the
 * carry failed before anything started on the other machine: it stops
 * looking there and the session is taken up here again, by the window
 * itself where plain pi ran in it, and by the node for any other.
 */

import { execFile } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { noteCarried } from "../../lib/internal/session/carried-note.ts";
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
 * A home whose session was carried two minutes ago, its node having
 * said since that the carry failed at its push, and a `pi` on its PATH
 * that writes the words it was started with to `started` and ends 7.
 */
function homeWithFailedCarry() {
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
	writeFileSync(
		done,
		JSON.stringify({ session: SESSION, quest: QUEST, cwd: "~", trees: [] }),
	);
	const carried = Date.now() / 1000 - 120;
	utimesSync(done, carried, carried);
	writeFileSync(
		join(handover, `${SESSION}.carry-failed.json`),
		JSON.stringify({
			session: SESSION,
			carry: `${SESSION}:then`,
			to: "kestrel",
			step: "push",
			at: new Date().toISOString(),
		}),
	);
	return { home, env, started };
}

/**
 * The join's output and exit code, run under `env`; through `sh` where
 * `record` is given, so the shell writes its own pid there as a holder's
 * record and then becomes node with it.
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
		(ended) => ({ code: 0, stdout: ended.stdout }),
		(failed: { code?: number; stdout?: string }) => ({
			code: failed.code ?? -1,
			stdout: failed.stdout ?? "",
		}),
	);
}

const FAILED =
	"Its carry to kestrel failed at the push, before anything started there, so the session is still this machine's.";

describe("carried-join, where the session's carry failed before it left", () => {
	// any time: each case starts one node process, which ends by itself.
	it("runs plain pi on the session itself, under no holder, and ends as it ends", {
		timeout: 30_000,
	}, async () => {
		const { env, started } = homeWithFailedCarry();

		const joined = await joinRun(["--to", "kestrel"], env);

		expect(joined.stdout).toContain(
			`${FAILED} This window opens it here again.`,
		);
		expect(joined.stdout, "no wait was said").not.toContain("once it arrives");
		expect(readFileSync(started, "utf8"), "what pi was started with").toBe(
			`--session\n${SESSION}\n`,
		);
		expect(joined.code, "pi's own exit").toBe(7);
	});

	it("names plain pi on the session as its own holder's next start, woken at once, and ends as a park", {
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

		expect(joined.stdout).toContain(
			`${FAILED} This window opens it here again.`,
		);
		expect(joined.code, "a park's exit").toBe(75);
		expect(JSON.parse(readFileSync(again, "utf8")), "its next start").toEqual([
			"pi",
			"--session",
			SESSION,
		]);
		expect(JSON.parse(readFileSync(wake, "utf8")), "its wake").toMatchObject({
			session: SESSION,
			carryFailed: "push",
		});
		expect(existsSync(started), "it ran no pi itself").toBe(false);
	});

	// A hosted conversation's window can't open it: its node starts it
	// here once no hold names it, so the window ends without a key.
	it("ends at once, saying so and starting nothing, in a window that viewed a hosted conversation", {
		timeout: 30_000,
	}, async () => {
		const { home, env, started } = homeWithFailedCarry();
		const note = join(home, "notes", `${SESSION}.json`);
		noteCarried(note, "kestrel");

		const joined = await joinRun(["--noted", note], env);

		expect(joined.stdout).toContain(
			`${FAILED} Its node starts it here again; \`mycelium sessions\` says where it is.`,
		);
		expect(joined.code).toBe(0);
		expect(existsSync(started), "it ran no pi").toBe(false);
	});
});
