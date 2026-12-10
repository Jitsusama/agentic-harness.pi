/**
 * This machine's own word on whether a session has ended, as the
 * sweep's sign reads it: from the folders pi keeps its logs in, the
 * park markers and the sessions the sweep holds live.
 */

import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	endedHereSign,
	logFolders,
} from "../../../extensions/work-integration/ended-here.ts";

const WEEK = 7 * 24 * 60 * 60 * 1000;

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "ended-here-sign-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A log of `session` in the folder `sessions`, last written `agoMs` ago. */
function log(sessions: string, session: string, agoMs: number): void {
	const within = join(sessions, "--a-folder--");
	mkdirSync(within, { recursive: true });
	const path = join(within, `2026-01-01T00-00-00-000Z_${session}.jsonl`);
	writeFileSync(path, "{}\n");
	const at = new Date(Date.now() - agoMs);
	utimesSync(path, at, at);
}

describe("the folders a session's log may lie under", () => {
	it("names the folder pi is told to keep them in and the account's own", () => {
		expect(
			logFolders({
				PI_CODING_AGENT_SESSION_DIR: "/told/sessions",
				HOME: "/home/someone",
			}),
		).toEqual(["/told/sessions", "/home/someone/.pi/agent/sessions"]);
	});

	it("names the account's own once where pi is told no other", () => {
		expect(logFolders({ HOME: "/home/someone" })).toEqual([
			"/home/someone/.pi/agent/sessions",
		]);
	});

	it("names the folder under the one pi keeps its own files in", () => {
		expect(
			logFolders({ PI_CODING_AGENT_DIR: "/told/agent", HOME: "/home/someone" }),
		).toEqual(["/told/agent/sessions", "/home/someone/.pi/agent/sessions"]);
	});
});

describe("the sweep's sign of a session ended here", () => {
	it("says each sign's reason of the sessions asked of", async () => {
		const sessions = join(root, "sessions");
		const parks = join(root, "parks");
		log(sessions, "old", 2 * WEEK);
		log(sessions, "young", WEEK / 7);
		log(sessions, "live", 2 * WEEK);
		log(sessions, "parked", 2 * WEEK);
		mkdirSync(join(parks, "parked"), { recursive: true });
		writeFileSync(join(parks, "parked", "parked.json"), "{}");
		const sign = endedHereSign(async () => new Set(["live"]), {
			folders: [sessions],
			parks,
		});

		const said = await sign.notEndedHere([
			"old",
			"young",
			"live",
			"parked",
			"nowhere",
		]);

		expect([...said]).toEqual([
			["young", "a session of it wrote its log within seven days"],
			["live", "a session of it is on the mesh, or nobody closed it"],
			["parked", "a session of it is parked"],
			["nowhere", "a session of it has no log on this machine"],
		]);
	});

	it("takes no folder of park markers for nothing parked", async () => {
		const sessions = join(root, "sessions");
		log(sessions, "old", 2 * WEEK);
		const sign = endedHereSign(async () => new Set<string>(), {
			folders: [sessions],
			parks: join(root, "no-parks"),
		});

		expect([...(await sign.notEndedHere(["old"]))]).toEqual([]);
	});

	// Whoever may read every folder lists this one all the same.
	it.skipIf(process.getuid?.() === 0)(
		"keeps every session where the park markers stand and can't be listed",
		async () => {
			const sessions = join(root, "sessions");
			const parks = join(root, "parks");
			log(sessions, "old", 2 * WEEK);
			mkdirSync(join(parks, "parked"), { recursive: true });
			writeFileSync(join(parks, "parked", "old.json"), "{}");
			chmodSync(join(parks, "parked"), 0o000);
			const sign = endedHereSign(async () => new Set<string>(), {
				folders: [sessions],
				parks,
			});

			try {
				expect([...(await sign.notEndedHere(["old"]))]).toEqual([
					[
						"old",
						"the park markers couldn't be listed, so a session of it may be parked",
					],
				]);
			} finally {
				chmodSync(join(parks, "parked"), 0o700);
			}
		},
	);

	it("reads the time it is when asked, not when made", async () => {
		const sessions = join(root, "sessions");
		log(sessions, "old", 2 * WEEK);
		let now = Date.now() - 2 * WEEK;
		const sign = endedHereSign(async () => new Set<string>(), {
			folders: [sessions],
			parks: join(root, "parks"),
			now: () => now,
		});

		const early = await sign.notEndedHere(["old"]);
		now = Date.now();
		const late = await sign.notEndedHere(["old"]);

		expect(early.size, "young while the clock stood then").toBe(1);
		expect(late.size, "ended by the clock as it is").toBe(0);
	});
});
