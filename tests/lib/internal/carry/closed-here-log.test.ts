/**
 * What a carry's records say of a session this machine heard end,
 * asked with the session's log here
 * (lib/internal/carry/closed-here.ts): a log that holds a message
 * later than the carry left says the session ran here since, whatever
 * done file still stands, and one later than the ending heard says
 * that ending is of an earlier stay.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { endingHere } from "../../../../lib/internal/carry/closed-here.ts";
import {
	asked,
	done,
	failed,
	LEFT,
	SESSION,
	stampOf,
} from "./support/failed-carry.ts";

let workspaces: string;
let logs: string;
beforeEach(() => {
	workspaces = mkdtempSync(join(tmpdir(), "closed-here-log-"));
	logs = mkdtempSync(join(tmpdir(), "closed-here-logs-"));
});
afterEach(() => {
	rmSync(workspaces, { recursive: true, force: true });
	rmSync(logs, { recursive: true, force: true });
});

/** The session's log here, holding a message stamped at each of `at`. */
function logged(...at: number[]): string {
	const log = join(logs, `${SESSION}.jsonl`);
	const lines = at.map((one) =>
		JSON.stringify({
			type: "message",
			timestamp: stampOf(one),
			message: { role: "user" },
		}),
	);
	writeFileSync(log, lines.map((line) => `${line}\n`).join(""));
	return log;
}

describe("a session whose log here holds a message later than it left", () => {
	it("ended, of an ending said after that message", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT + 30_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("ended");
	});

	it("ended, where nothing was heard of its ending", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT + 30_000);

		expect(endingHere(asked(workspaces, log))).toBe("ended");
	});

	// An arrival whose record couldn't be written starts pi all the
	// same: what this machine heard last is its closing as it left.
	it("is back, of an ending said before that message", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT + 90_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("back");
	});

	// A start let in on the word that its carry failed sets the done
	// file aside; where it couldn't, the file stands and the session
	// ran here all the same.
	it("ended, though the done file of a carry that failed still stands", () => {
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		const log = logged(LEFT + 30_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("ended");
	});
});

describe("a session whose log here holds no message since it left", () => {
	it("is one its carry still closes", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT - 30_000, LEFT);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("carried");
	});

	it("is one its carry that failed still closes", () => {
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		const log = logged(LEFT - 30_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("carried");
	});

	it("is one its carry still closes where the log is gone", () => {
		done(workspaces, LEFT);
		const log = join(logs, "gone.jsonl");

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("carried");
	});
});
