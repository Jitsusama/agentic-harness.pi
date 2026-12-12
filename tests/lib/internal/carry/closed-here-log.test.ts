/**
 * What a carry's records say of a session this machine heard end,
 * asked with the session's log here
 * (lib/internal/carry/closed-here.ts): a log that holds a message
 * later than the carry left says the session ran here since, whatever
 * done file still stands, and its ending counts where the log holds
 * none later than that ending; a log that says it is back any other
 * way says the ending heard is of an earlier stay.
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
	QUEST,
	SESSION,
	stampOf,
	writtenAt,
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

/** The done file a carry of the session from another machine left here at `at`. */
function cameFrom(machine: string, at: number): string {
	return writtenAt(
		join(workspaces, QUEST, "handover", machine, `${SESSION}.done.json`),
		at,
		JSON.stringify({
			session: SESSION,
			quest: QUEST,
			cwd: "~",
			trees: [],
			at: stampOf(at),
		}),
	);
}

/** When another machine's done file for the session came here. */
const CAME = LEFT + 9 * 60_000;

/** Asked with the log made at `born`, or on a machine that doesn't say. */
const placed = (log: string, born: number | undefined) => ({
	...asked(workspaces, log),
	born: () => born,
});

describe("a session whose log here holds a message later than it left", () => {
	it("ended, of an ending said after that message", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT + 30_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("ended");
	});

	// With no ending heard there is nothing to weigh the log against,
	// and a stamp alone, which another machine's clock may have
	// written, lets no look go.
	it("is one its carry still closes, where nothing was heard of its ending", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT + 30_000);

		expect(endingHere(asked(workspaces, log))).toBe("carried");
	});

	// An arrival that didn't come whole places the log all the same
	// and starts no pi: the session waits to be brought again.
	it("is one its carry still closes, where an arrival not whole placed that log and nothing was heard", () => {
		done(workspaces, LEFT);
		writtenAt(
			join(workspaces, QUEST, "arrivals", `${SESSION}.json`),
			LEFT + 120_000,
			JSON.stringify({ whole: false }),
		);
		const log = logged(LEFT + 90_000);

		expect(endingHere(asked(workspaces, log))).toBe("carried");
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

	it("is back, of an ending said before a message since a carry that failed", () => {
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		const log = logged(LEFT + 90_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("back");
	});

	it("ended, of an ending said in that message's own tick", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT + 60_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("ended");
	});
});

// An arrival places the log as a new file, since another machine's
// done file for the session came here. Its pi is starting, and all
// this machine has heard of it is its closing as it left.
describe("a session whose log an arrival placed, holding no message since it left", () => {
	it("is back, of the ending heard as it left", () => {
		done(workspaces, LEFT);
		cameFrom("kestrel", CAME);
		const log = logged(LEFT - 30_000);

		expect(endingHere(placed(log, CAME + 1000), LEFT + 60_000)).toBe("back");
	});

	it("is back on a machine that doesn't say when the log was made", () => {
		done(workspaces, LEFT);
		cameFrom("kestrel", CAME);
		const log = logged(LEFT - 30_000);

		expect(endingHere(placed(log, undefined), LEFT + 60_000)).toBe("back");
	});

	it("is one its carry still closes, where the log was made before that done file came", () => {
		done(workspaces, LEFT);
		cameFrom("kestrel", CAME);
		const log = logged(LEFT - 30_000);

		expect(endingHere(placed(log, LEFT - 60_000), LEFT + 60_000)).toBe(
			"carried",
		);
	});
});

// The log an arrival placed holds what the session took on the
// machine it came back from. A closing heard here later than that,
// as of a window it left that was closed late, ends no stay here.
describe("a session whose placed log holds messages it took where it went", () => {
	it("is back, of a closing heard later than the last of those", () => {
		done(workspaces, LEFT);
		cameFrom("kestrel", CAME);
		const log = logged(LEFT + 2 * 60_000);

		expect(endingHere(placed(log, CAME + 1000), LEFT + 6 * 60_000)).toBe(
			"back",
		);
	});

	it("is back where that arrival didn't come whole", () => {
		done(workspaces, LEFT);
		cameFrom("kestrel", CAME);
		writtenAt(
			join(workspaces, QUEST, "arrivals", `${SESSION}.json`),
			CAME + 1000,
			JSON.stringify({ whole: false }),
		);
		const log = logged(LEFT + 2 * 60_000);

		expect(endingHere(placed(log, CAME + 1000), LEFT + 6 * 60_000)).toBe(
			"back",
		);
	});

	it("is back on a machine that doesn't say when the log was made", () => {
		done(workspaces, LEFT);
		cameFrom("kestrel", CAME);
		const log = logged(LEFT + 2 * 60_000);

		expect(endingHere(placed(log, undefined), LEFT + 6 * 60_000)).toBe("back");
	});

	it("ended, of an ending said after a message it took here since it came", () => {
		done(workspaces, LEFT);
		cameFrom("kestrel", CAME);
		const log = logged(LEFT + 2 * 60_000, CAME + 20_000);

		expect(endingHere(placed(log, CAME + 1000), CAME + 40_000)).toBe("ended");
	});

	it("ended, where the done file that came is older than its carry from here", () => {
		cameFrom("kestrel", LEFT - 60_000);
		done(workspaces, LEFT);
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

	it("has no log asked for where nothing was heard of its ending", () => {
		done(workspaces, LEFT);
		let times = 0;
		const found = () => {
			times += 1;
			return undefined;
		};

		expect(endingHere(asked(workspaces), undefined, found)).toBe("carried");
		expect(times).toBe(0);
	});

	it("has no log asked for where a record says it came back", () => {
		done(workspaces, LEFT);
		arrived(workspaces, LEFT + 30_000);
		let times = 0;
		const found = () => {
			times += 1;
			return undefined;
		};

		expect(endingHere(asked(workspaces), LEFT + 60_000, found)).toBe("ended");
		expect(times).toBe(0);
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
