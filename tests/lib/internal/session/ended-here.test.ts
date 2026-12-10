/**
 * Whether a session has ended by what this machine itself holds of it:
 * its log's age, the mesh and the sessions nobody closed, and the park
 * markers, against real folders of logs.
 */

import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type EndedHereBy,
	NOT_ENDED_LIVE,
	NOT_ENDED_NO_LOG,
	NOT_ENDED_PARKED,
	NOT_ENDED_UNREAD,
	NOT_ENDED_YOUNG,
	notEndedHere,
	QUIET_FOR_MS,
} from "../../../../lib/internal/session/ended-here.ts";

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let sessions: string;
let now: number;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "ended-here-"));
	sessions = join(root, "sessions");
	mkdirSync(join(sessions, "--a-folder--"), { recursive: true });
	now = Date.now();
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A log of `session` last written `agoMs` before now, in `within`. */
function log(
	session: string,
	agoMs: number,
	within = join(sessions, "--a-folder--"),
	started = "2026-01-01T00-00-00-000Z",
): string {
	mkdirSync(within, { recursive: true });
	const path = join(within, `${started}_${session}.jsonl`);
	writeFileSync(path, "{}\n");
	const at = new Date(now - agoMs);
	utimesSync(path, at, at);
	return path;
}

/** What is read, with nothing live and nothing parked unless said. */
function by(more: Partial<EndedHereBy> = {}): EndedHereBy {
	return {
		folders: [sessions],
		now,
		live: new Set(),
		parked: new Set(),
		...more,
	};
}

describe("whether a session ended, by what this machine holds of it", () => {
	it("counts one ended whose log was last written over seven days ago", async () => {
		log("old", QUIET_FOR_MS + DAY);

		expect([...(await notEndedHere(["old"], by()))]).toEqual([]);
	});

	it("keeps one whose log was written within seven days", async () => {
		log("young", QUIET_FOR_MS - DAY);

		expect([...(await notEndedHere(["young"], by()))]).toEqual([
			["young", NOT_ENDED_YOUNG],
		]);
	});

	it("keeps one written exactly seven days ago", async () => {
		log("edge", QUIET_FOR_MS);

		expect((await notEndedHere(["edge"], by())).get("edge")).toBe(
			NOT_ENDED_YOUNG,
		);
	});

	it("keeps one no log here is named for", async () => {
		log("another", QUIET_FOR_MS + DAY);

		expect([...(await notEndedHere(["nowhere"], by()))]).toEqual([
			["nowhere", NOT_ENDED_NO_LOG],
		]);
	});

	it("goes by the youngest of two logs named for one session", async () => {
		log("twice", QUIET_FOR_MS + 30 * DAY);
		log(
			"twice",
			DAY,
			join(sessions, "--another--"),
			"2026-02-01T00-00-00-000Z",
		);

		expect((await notEndedHere(["twice"], by())).get("twice")).toBe(
			NOT_ENDED_YOUNG,
		);
	});

	it("finds a log lying in the sessions folder itself", async () => {
		log("flat", QUIET_FOR_MS + DAY, sessions);

		expect([...(await notEndedHere(["flat"], by()))]).toEqual([]);
	});

	it("reads every folder it is given", async () => {
		const other = join(root, "other-sessions");
		log("elsewhere", QUIET_FOR_MS + DAY, join(other, "--a-folder--"));

		expect([
			...(await notEndedHere(
				["elsewhere"],
				by({ folders: [sessions, other] }),
			)),
		]).toEqual([]);
	});

	it("takes a folder that isn't there as holding no log", async () => {
		expect([
			...(await notEndedHere(
				["nowhere"],
				by({ folders: [join(root, "none")] }),
			)),
		]).toEqual([["nowhere", NOT_ENDED_NO_LOG]]);
	});

	it("takes a link named as a log for no log", async () => {
		const real = log("real", QUIET_FOR_MS + DAY, join(root, "outside"));
		symlinkSync(
			real,
			join(sessions, "--a-folder--", "2026-01-01T00-00-00-000Z_linked.jsonl"),
		);

		expect((await notEndedHere(["linked"], by())).get("linked")).toBe(
			NOT_ENDED_NO_LOG,
		);
	});

	it("looks in no folder reached through a link", async () => {
		log("behind", QUIET_FOR_MS + DAY, join(root, "outside"));
		symlinkSync(join(root, "outside"), join(sessions, "--linked--"));

		expect((await notEndedHere(["behind"], by())).get("behind")).toBe(
			NOT_ENDED_NO_LOG,
		);
	});

	it("takes a name with no session in it for no log", async () => {
		writeFileSync(join(sessions, "--a-folder--", "notes.jsonl"), "{}\n");

		expect((await notEndedHere(["notes"], by())).get("notes")).toBe(
			NOT_ENDED_NO_LOG,
		);
	});

	it("keeps one on the mesh or closed by nobody, however old its log", async () => {
		log("live", QUIET_FOR_MS + 30 * DAY);

		expect([
			...(await notEndedHere(["live"], by({ live: new Set(["live"]) }))),
		]).toEqual([["live", NOT_ENDED_LIVE]]);
	});

	it("keeps one a park marker names, however old its log", async () => {
		log("parked", QUIET_FOR_MS + 30 * DAY);

		expect([
			...(await notEndedHere(["parked"], by({ parked: new Set(["parked"]) }))),
		]).toEqual([["parked", NOT_ENDED_PARKED]]);
	});

	it("says of each session asked of, and of no other", async () => {
		log("old", QUIET_FOR_MS + DAY);
		log("young", DAY);
		log("unasked", DAY);

		expect([...(await notEndedHere(["old", "young", "gone"], by()))]).toEqual([
			["young", NOT_ENDED_YOUNG],
			["gone", NOT_ENDED_NO_LOG],
		]);
	});

	// Whoever may read every folder lists this one all the same, so the
	// case is skipped for them rather than passed unasked.
	it.skipIf(process.getuid?.() === 0)(
		"keeps every one where a folder of logs that stands can't be listed",
		async () => {
			log("old", QUIET_FOR_MS + DAY);
			const shut = join(sessions, "--shut--");
			log("old", DAY, shut, "2026-02-01T00-00-00-000Z");
			chmodSync(shut, 0o000);

			const said = await notEndedHere(
				["old", "live"],
				by({ live: new Set(["live"]) }),
			);
			chmodSync(shut, 0o700);

			expect([...said]).toEqual([
				["old", NOT_ENDED_UNREAD],
				["live", NOT_ENDED_LIVE],
			]);
		},
	);

	it("reads no folder where no session is asked of", async () => {
		expect([
			...(await notEndedHere([], by({ folders: [join(root, "none")] }))),
		]).toEqual([]);
	});
});
