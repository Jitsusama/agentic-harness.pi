/**
 * What pi-carry's arrival leaves in the handover folder when it doesn't
 * come whole: one file the machine it left can read, since the hold the
 * arrival ran in ends with it and takes its output along. On a worker
 * it puts the same in the quest's outbox, which its node takes home.
 */

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";

const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "pi-carry.ts");
const QUEST = "QEST-20261107-CARRY4";
const SESSION = "01a19111-gave-up";

const made: string[] = [];
afterEach(() => removeAll(made));

/**
 * Starts an arrival with no done file to find, stops it once it says
 * it waits, and answers the quest's scratch it ran in. `more` is added
 * to its environment, and `waiting` is run on that scratch while it waits.
 */
async function stoppedWaiting(
	more: Record<string, string>,
	waiting?: (scratch: string) => void,
): Promise<string> {
	const home = folder(made, "arriving");
	const cache = folder(made, "cache");
	const scratch = join(
		cache,
		"pi",
		"agentic-harness.pi",
		"quest-workspace",
		QUEST,
	);
	const arriving = spawn(
		"node",
		[
			"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
			SCRIPT,
			"arrive",
			QUEST,
			"--from",
			"elsewhere-machine",
			"--session",
			SESSION,
		],
		{
			env: {
				PATH: process.env.PATH,
				HOME: home,
				XDG_STATE_HOME: join(home, ".local", "state"),
				XDG_DATA_HOME: join(home, ".local", "share"),
				XDG_CONFIG_HOME: join(home, ".config"),
				XDG_CACHE_HOME: cache,
				...more,
			},
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
	let said = "";
	arriving.stdout.on("data", (chunk) => {
		said += String(chunk);
	});
	// close, not exit: its stdout may still be in flight when it exits.
	const ended = new Promise<void>((done) =>
		arriving.once("close", () => done()),
	);
	try {
		await vi.waitFor(
			() => expect(said, "it waits for the done file").toContain('"waiting"'),
			{ timeout: 20_000, interval: 50 },
		);
		waiting?.(scratch);
		arriving.kill("SIGTERM");
		await ended;
	} finally {
		arriving.kill("SIGKILL");
	}
	return scratch;
}

const LEFT = {
	session: SESSION,
	at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
	whole: false,
	why: expect.stringContaining("Stopped while waiting for"),
	lacking: [`${SESSION}.done.json`],
	again: expect.stringContaining(
		`type: pi-carry arrive ${QUEST} --from elsewhere-machine --session ${SESSION}. `,
	),
};

describe("pi-carry, arriving", () => {
	it("leaves why it gave up, and what it lacked, beside where its done file goes, and puts nothing in an outbox off a worker", {
		timeout: 30_000,
	}, async () => {
		// any time: a node process starts, says it waits, and is stopped.
		const scratch = await stoppedWaiting({});

		const left = join(
			scratch,
			"handover",
			"elsewhere-machine",
			`${SESSION}.arrival.json`,
		);
		expect(JSON.parse(readFileSync(left, "utf8"))).toEqual(LEFT);
		expect(
			JSON.parse(
				readFileSync(join(scratch, "arrivals", `${SESSION}.json`), "utf8"),
			),
			"its own record says the same words to try it again",
		).toMatchObject({ whole: false, again: LEFT.again });
		expect(
			existsSync(join(scratch, "handover", "outbox")),
			"no outbox made where no node takes one home",
		).toBe(false);
	});

	it("puts the same in the quest's outbox on a worker, for its node to take home", {
		timeout: 30_000,
	}, async () => {
		// any time: a node process starts, says it waits, and is stopped.
		let underWay: unknown;
		const scratch = await stoppedWaiting(
			{ MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock" },
			(at) => {
				underWay = JSON.parse(
					readFileSync(
						join(at, "handover", "outbox", `${SESSION}.arrival.json`),
						"utf8",
					),
				);
			},
		);

		expect(underWay, "while it waited, home read no word of it").toEqual({
			session: SESSION,
			at: LEFT.at,
			arriving: true,
		});

		const home = readFileSync(
			join(scratch, "handover", "outbox", `${SESSION}.arrival.json`),
			"utf8",
		);
		expect(JSON.parse(home)).toEqual(LEFT);
		expect(home, "the very words left in the handover").toBe(
			readFileSync(
				join(
					scratch,
					"handover",
					"elsewhere-machine",
					`${SESSION}.arrival.json`,
				),
				"utf8",
			),
		);
	});
});
