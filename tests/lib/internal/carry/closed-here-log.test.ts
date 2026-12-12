/**
 * What a carry's records say of a session this machine heard end,
 * asked with the session's log here
 * (lib/internal/carry/closed-here.ts): a log that holds a message
 * later than the carry left says the session ran here since, whatever
 * done file still stands, and, where the log alone says it is back,
 * one later than the ending heard says that ending is of an earlier
 * stay.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { endingHere } from "../../../../lib/internal/carry/closed-here.ts";
import {
	arrived,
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

	// Where a record says it came back, an ending said after that
	// counts as it did with no log, though a message was written after
	// the session last said anything.
	it("ended, of an ending said after its arrival and before that message", () => {
		done(workspaces, LEFT);
		arrived(workspaces, LEFT + 30_000);
		const log = logged(LEFT + 90_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("ended");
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

describe("a session asked of with no log in hand", () => {
	it("has its log asked for once, where a carry from here stands", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT + 90_000);
		let times = 0;
		const found = () => {
			times += 1;
			return log;
		};

		expect(endingHere(asked(workspaces), LEFT + 60_000, found)).toBe("back");
		expect(times).toBe(1);
	});

	it("is one its carry still closes where no log of it is found", () => {
		done(workspaces, LEFT);

		expect(endingHere(asked(workspaces), LEFT + 60_000, () => undefined)).toBe(
			"carried",
		);
	});

	it("has no log asked for where it never left by a carry", () => {
		let times = 0;
		const found = () => {
			times += 1;
			return undefined;
		};

		expect(endingHere(asked(workspaces), LEFT + 60_000, found)).toBe("ended");
		expect(times).toBe(0);
	});

	it("is read with the log in hand, and no other asked for", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT - 30_000);
		let times = 0;
		const found = () => {
			times += 1;
			return undefined;
		};

		expect(endingHere(asked(workspaces, log), LEFT + 60_000, found)).toBe(
			"carried",
		);
		expect(times).toBe(0);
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
