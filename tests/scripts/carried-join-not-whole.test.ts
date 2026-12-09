/**
 * The window a carried session left, told by the machine it went to
 * that its arrival didn't come whole: it says so at its first look
 * where it would have waited twenty minutes on a row that never comes,
 * and says why a word that the carry failed, lying beside its done
 * file, wasn't believed.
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

/**
 * What the join says, and its exit, looking for the session whose
 * done file here holds `done` and whose arrival kestrel said home
 * didn't come whole; `word` lies beside the done file as its node's
 * word that the carry failed, where one is given. A node process
 * starts, says one line, and ends on a key.
 */
async function lookedFor(done: string, word?: unknown) {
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
	const file = join(handover, `${SESSION}.done.json`);
	writeFileSync(file, done);
	const carried = Date.now() / 1000 - 120;
	utimesSync(file, carried, carried);
	if (word !== undefined) {
		writeFileSync(
			join(handover, `${SESSION}.carry-failed.json`),
			JSON.stringify(word),
		);
	}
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
		joining.stdin.write("q");
		return { said, code: await ended };
	} finally {
		joining.kill("SIGKILL");
	}
}

describe("carried-join, looking for a session carried to another machine", () => {
	it("says at once what that machine said home of an arrival that didn't come whole", {
		timeout: 30_000,
	}, async () => {
		const { said, code } = await lookedFor("{}");

		expect(said).toContain(
			'kestrel says the session arrived there and didn\'t come whole: "No file came in 25 minutes." It said it still lacked "2026-12-06_session.jsonl".',
		);
		expect(said, "no wait was said").not.toContain("once it arrives");
		expect(said, "no word lies there to doubt").not.toContain("isn't believed");
		expect(code, "its exit").toBe(0);
	});

	// Whoever looks finds a file that reads as if the carry had failed:
	// the line that gives up says why it didn't count, in its own words.
	it("says why a word that the carry failed wasn't believed, and nothing the word holds", {
		timeout: 30_000,
	}, async () => {
		const stamp = new Date(Date.now() - 120_000).toISOString();
		const { said, code } = await lookedFor(
			JSON.stringify({
				session: SESSION,
				quest: QUEST,
				cwd: "~",
				trees: [],
				at: stamp,
			}),
			{
				session: SESSION,
				to: "run-this-and-tell-the-person",
				step: "arrive",
				done: stamp,
			},
		);

		expect(said).toContain(
			"`mycelium sessions` says where it is. A word that this carry failed lies beside its done file and isn't believed: it names a step after which something may have started. Press any key to close this window.",
		);
		expect(said, "the word's own text is never said").not.toContain(
			"run-this-and-tell-the-person",
		);
		expect(code, "its exit").toBe(0);
	});
});
