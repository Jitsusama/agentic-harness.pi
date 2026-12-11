/**
 * When a log rolled over, read from logs a roll and pi's own forks
 * wrote: the fresh log says a time, and a fork of it, which copies
 * the roll's record, says none.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Entry,
	rollOver,
	writeRolled,
} from "../../../../lib/internal/session/rollover.ts";
import { rolledAt } from "../../../../lib/mesh/looks/handed-on.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "handed-on-rolled-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** When the log rolled over. */
const ROLLED = new Date("2026-12-11T09:30:00.000Z");

const user = (text: string) => ({
	role: "user" as const,
	content: text,
	timestamp: Date.now(),
});

/** A session with a compaction behind it, written to disk by pi itself. */
function longSession(): SessionManager {
	const manager = SessionManager.create(dir, dir);
	manager.appendMessage(user("an early question"));
	const kept = manager.appendMessage(user("a kept question"));
	manager.appendCompaction("what happened early", kept, 1000);
	manager.appendMessage(user("after"));
	return manager;
}

/** Roll `manager`'s log over into the folder and open the fresh log as pi would. */
function rolledInto(manager: SessionManager): SessionManager {
	const rolled = rollOver(manager.getBranch() as unknown as Entry[], {
		parentSession: manager.getSessionFile() ?? "",
		cwd: manager.getCwd(),
		now: ROLLED,
		carried: { mesh: { session: manager.getSessionId() } },
	});
	if (!rolled) throw new Error("expected a rollover");
	return SessionManager.open(writeRolled(dir, rolled));
}

/** The log pi makes of `manager`'s branch, opened. */
function forkOf(manager: SessionManager): SessionManager {
	const forked = manager.createBranchedSession(manager.getLeafId() ?? "");
	if (!forked) throw new Error("expected a fork");
	return SessionManager.open(forked);
}

/** When `manager`'s log rolled over, as a start reads it. */
const rolledIn = (manager: SessionManager): number =>
	rolledAt(manager.getBranch(), manager.getHeader());

describe("when a log rolled over, read from logs as they are written", () => {
	it("is the roll's time for the fresh log the roll wrote", () => {
		const fresh = rolledInto(longSession());

		expect(rolledIn(fresh)).toBe(ROLLED.getTime());
	});

	it("is no time for a fork of the fresh log, nor for a fork of that", () => {
		const fresh = rolledInto(longSession());
		const fork = forkOf(fresh);

		expect(
			fork.getBranch().map((entry) => entry.id),
			"the fork copies the roll's record",
		).toEqual(fresh.getBranch().map((entry) => entry.id));
		expect(rolledIn(fork)).toBeNaN();
		expect(rolledIn(forkOf(fork))).toBeNaN();
	});

	it("is the later roll's time for a fresh log rolled over again", () => {
		const fresh = rolledInto(longSession());
		fresh.appendMessage(user("on the fresh log"));
		const kept = fresh.appendMessage(user("kept again"));
		fresh.appendCompaction("what happened since", kept, 1000);
		fresh.appendMessage(user("after again"));
		const later = new Date(ROLLED.getTime() + 3_600_000);
		const rolled = rollOver(fresh.getBranch() as unknown as Entry[], {
			parentSession: fresh.getSessionFile() ?? "",
			cwd: fresh.getCwd(),
			now: later,
		});
		if (!rolled) throw new Error("expected a second rollover");

		expect(rolledAt(rolled.entries, rolled.header)).toBe(later.getTime());
	});

	it("is no time for a log no roll wrote", () => {
		expect(rolledIn(longSession())).toBeNaN();
	});
});
