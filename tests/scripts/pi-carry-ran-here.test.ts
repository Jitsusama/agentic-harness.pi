/**
 * pi-carry arriving with a session that comes back to a machine it once
 * ran on, through real git and two machines that go by different names.
 * Whether a log it left here took a message since it left is counted
 * from this machine's own carry of it, never from the carry that brings
 * it back; and where nothing says when it left, the log is held against
 * the one that came all the same.
 */

import {
	appendFileSync,
	existsSync,
	mkdirSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { doneFileOf, handoverOf } from "../../lib/internal/carry/handover.ts";
import { RAN_SINCE } from "../../lib/internal/carry/older-logs.ts";
import {
	machineRecordOf,
	thisMachine,
} from "../../lib/internal/machine/machine.ts";
import { sessionFolderOf } from "../../lib/internal/quest/reopening/carried.ts";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";
import {
	leavingWith,
	linesOf,
	machineIn,
	piCarry,
	piCarrySaid,
} from "./support/carry-machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const QUEST = "QEST-20261107-CARRY7";
const SESSION = "01a19111-ran-here";
/** What the machine the session comes back from goes by. */
const AWAY = "penelope";
const HOUR = 60 * 60_000;

/**
 * The session carried back from {@link AWAY} to this machine, where it
 * once ran in `~/before` and left a log; `leftHere` is how long ago
 * this machine carried it away, or nothing where no carry from here
 * stands.
 */
async function comingBack(leftHere: number | undefined) {
	const cache = folder(made, "cache");
	const from = await leavingWith(made, cache, QUEST, SESSION);
	mkdirSync(dirname(machineRecordOf(from.env)), { recursive: true });
	writeFileSync(machineRecordOf(from.env), `${AWAY}\n`);
	const to = machineIn(made, "arriving", cache);
	const before = join(to.home, "before");
	const store = sessionFolderOf(
		join(to.home, ".pi", "agent", "sessions"),
		before,
	);
	mkdirSync(before);
	mkdirSync(store, { recursive: true });
	const older = join(store, `2026-11-01T10-00-00-000Z_${SESSION}.jsonl`);
	writeFileSync(
		older,
		`${JSON.stringify({ type: "session", id: SESSION, cwd: before })}\n`,
	);
	const workspaces = join(cache, "pi", "agentic-harness.pi", "quest-workspace");
	if (leftHere !== undefined) {
		// The carry that took it from here, as its done file stands.
		const done = doneFileOf(
			handoverOf(workspaces, QUEST, thisMachine()),
			SESSION,
		);
		mkdirSync(dirname(done), { recursive: true });
		writeFileSync(
			done,
			JSON.stringify({ session: SESSION, quest: QUEST, cwd: "~", trees: [] }),
		);
		const at = (Date.now() - leftHere) / 1000;
		utimesSync(done, at, at);
	}
	const carried = await piCarry(from.env, QUEST, "--to", "elsewhere-machine");
	expect(carried.code, "it left whole").toBe(0);
	return {
		older,
		tree: join(to.home, "src", "app"),
		/** Adds a message to the log left here, stamped `ago` before now. */
		said: (ago: number) =>
			appendFileSync(
				older,
				`${JSON.stringify({
					type: "message",
					id: "a1b2c3d4",
					timestamp: new Date(Date.now() - ago).toISOString(),
					message: { role: "user", content: "one more thing" },
				})}\n`,
			),
		arrive: async () => {
			const arrived = await piCarrySaid(
				to.env,
				"arrive",
				QUEST,
				"--from",
				AWAY,
				"--session",
				SESSION,
			);
			return { code: arrived.code, last: linesOf(arrived.stdout).at(-1) };
		},
	};
}

describe("pi-carry, arriving where the session left a log before it went away", () => {
	// The carry that brings it back was written after every message the
	// person typed here meanwhile: counted from that, none would be since.
	it("leaves a log that took a message between this machine's carry of it and the one that brings it back, and again at the next arrival", {
		timeout: 90_000,
	}, async () => {
		const { older, tree, said, arrive } = await comingBack(2 * HOUR);
		said(HOUR);

		const first = await arrive();
		// Its arrival is recorded by now, so no carry from here stands.
		const again = await arrive();

		const left = {
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			notAside: [`${older}: ${RAN_SINCE}`],
		};
		expect(first, "the first arrival").toEqual({ code: 0, last: left });
		expect(again, "the one after").toEqual({ code: 0, last: left });
		expect(existsSync(older), "it stands where it was").toBe(true);
	});

	it("puts aside a log whose last message is older than this machine's carry of it", {
		timeout: 60_000,
	}, async () => {
		const { older, tree, said, arrive } = await comingBack(HOUR);
		said(2 * HOUR);

		const arrived = await arrive();

		expect(arrived).toEqual({
			code: 0,
			last: {
				kind: "sessions",
				sessions: [{ id: SESSION, cwd: tree }],
				aside: [expect.stringContaining(`${older}.aside-`)],
			},
		});
	});

	// Nothing says when it left, so only what the log holds can say that
	// renaming it hides nothing.
	it("leaves a log that holds what the one that came lacks where no carry from this machine stands", {
		timeout: 60_000,
	}, async () => {
		const { older, tree, said, arrive } = await comingBack(undefined);
		said(2 * HOUR);

		const arrived = await arrive();

		expect(arrived).toEqual({
			code: 0,
			last: {
				kind: "sessions",
				sessions: [{ id: SESSION, cwd: tree }],
				notAside: [`${older}: ${RAN_SINCE}`],
			},
		});
	});
});
