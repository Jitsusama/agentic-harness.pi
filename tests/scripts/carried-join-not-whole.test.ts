/**
 * The window a carried session left, told by the machine it went to
 * that its arrival didn't come whole: it says so at its first look
 * where it would have waited twenty minutes on a row that never comes.
 */

import { spawn } from "node:child_process";
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";

const SCRIPT = join(
	import.meta.dirname,
	"..",
	"..",
	"scripts",
	"carried-join.ts",
);
const QUEST = "QEST-20261107-CARRY4";
const SESSION = "01a19111-not-whole";

const made: string[] = [];
afterEach(() => removeAll(made));

describe("carried-join, looking for a session carried to another machine", () => {
	it("says at once what that machine said home of an arrival that didn't come whole", {
		timeout: 30_000,
	}, async () => {
		// any time: a node process starts, says one line, and ends on a key.
		const home = folder(made, "joining");
		const cache = folder(made, "cache");
		const env = {
			PATH: process.env.PATH,
			HOME: home,
			XDG_STATE_HOME: join(home, ".local", "state"),
			XDG_DATA_HOME: join(home, ".local", "share"),
			XDG_CONFIG_HOME: join(home, ".config"),
			XDG_CACHE_HOME: cache,
		};
		const scratch = join(
			cache,
			"pi",
			"agentic-harness.pi",
			"quest-workspace",
			QUEST,
		);
		const handover = join(scratch, "handover", thisMachine(env));
		mkdirSync(handover, { recursive: true });
		const done = join(handover, `${SESSION}.done.json`);
		writeFileSync(done, "{}");
		const carried = Date.now() / 1000 - 120;
		utimesSync(done, carried, carried);
		mkdirSync(join(scratch, "outbox.from-kestrel"));
		writeFileSync(
			join(scratch, "outbox.from-kestrel", `${SESSION}.arrival.json`),
			JSON.stringify({
				session: SESSION,
				at: new Date().toISOString(),
				whole: false,
				why: "No file came in 25 minutes.",
				lacking: ["2026-12-06_session.jsonl"],
			}),
		);
		const joining = spawn(
			"node",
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
		// close, not exit: its stdout may still be in flight when it exits.
		const ended = new Promise<number | null>((done) =>
			joining.once("close", (code) => done(code)),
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
				'kestrel says the session arrived there and didn\'t come whole: "No file came in 25 minutes." It said it still lacked "2026-12-06_session.jsonl".',
			);
			expect(said, "no wait was said").not.toContain("once it arrives");
			joining.stdin.write("q");

			expect(await ended, "its exit").toBe(0);
		} finally {
			joining.kill("SIGKILL");
		}
	});
});
