/**
 * An arrival that ends part-way, once it has kept the log its copy
 * was placed over: killed, it has said no line anybody reads, and
 * stopped, it steers nobody of that log where a copy of the session
 * here may take the word. Either way the record it wrote at once is
 * the only word of the log, and the next arrival carries it on.
 *
 * The arrival is held where it asks what uses the session's older
 * logs, which it does once the copy is placed: a pipe stands where
 * the session's record would lie, so its read waits on this test.
 */

import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import {
	closeSync,
	constants,
	mkdirSync,
	openSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { removeAll } from "../lib/internal/carry/support/machines.ts";
import { until } from "../support/until.ts";
import { cameBackToItsLog as cameBack } from "./support/carried-back.ts";
import { PI_CARRY } from "./support/carry-machines.ts";

const QUEST = "QEST-20261107-CARRY8";
const SESSION = "01a19111-pi-killed";

const made: string[] = [];
const running: ChildProcess[] = [];
afterEach(() => {
	for (const child of running.splice(0)) child.kill("SIGKILL");
	removeAll(made);
});

/** What the arrival says where it tells the session of no log kept first. */
const UNSTEERED = new RegExp(
	`^pi-carry: ${SESSION} isn't steered of the logs kept before a copy was written over them, since a copy of it here may answer its address: its arrival's record names them, \\S+/arrivals/${SESSION}\\.json\\.$`,
	"mu",
);

/**
 * The session back where its log stands, and an arrival of it started
 * and held where it reads the session's record here: answers what the
 * arrival's record on disk says by then, and the ways to end it.
 * With one `carriedOn`, its record names a log an earlier arrival
 * kept first and told nobody of.
 */
async function heldAfterItKept(carriedOn = false) {
	const there = await cameBack(made, QUEST, SESSION);
	const earlier = `${there.log}.kept-20261101T090000000Z`;
	if (carriedOn) {
		writeFileSync(
			earlier,
			`${JSON.stringify({ type: "session", id: SESSION })}\n`,
		);
		writeFileSync(
			there.recordAt,
			JSON.stringify({ ...there.record(), untold: [earlier] }),
		);
	}
	const registry = join(there.state("quest-workflow"), "sessions");
	const pipe = join(registry, `${SESSION}.json`);
	mkdirSync(registry, { recursive: true });
	execFileSync("mkfifo", [pipe]);
	const child = spawn(
		"node",
		[
			"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
			PI_CARRY,
			"arrive",
			QUEST,
			"--from",
			thisMachine(),
			"--session",
			SESSION,
		],
		{ env: there.to.env, stdio: ["ignore", "ignore", "pipe"] },
	);
	running.push(child);
	let stderr = "";
	child.stderr?.on("data", (chunk) => {
		stderr += String(chunk);
	});
	const ended = new Promise<{ code: number | null; signal: string | null }>(
		(done) => child.on("close", (code, signal) => done({ code, signal })),
	);
	let gone = false;
	void ended.then(() => {
		gone = true;
	});
	// A pipe opens for writing, unwaited, only once something reads it.
	let writer = -1;
	await until(
		"the arrival to read the session's record",
		() => {
			if (gone) throw new Error(`the arrival ended first: ${stderr}`);
			try {
				writer = openSync(pipe, constants.O_WRONLY | constants.O_NONBLOCK);
				return true;
			} catch (error) {
				// Nothing reads it yet.
				if ((error as NodeJS.ErrnoException).code !== "ENXIO") throw error;
				return false;
			}
		},
		90_000,
	);
	return {
		...there,
		earlier,
		/** The arrival's record as it stands while the arrival is held. */
		held: JSON.parse(readFileSync(there.recordAt, "utf8")),
		/** Kills the arrival where it is held, and takes the pipe away. */
		killed: async () => {
			child.kill("SIGKILL");
			const how = await ended;
			closeSync(writer);
			rmSync(pipe);
			return how;
		},
		/** Tells it to stop, then lets its read end with nothing read. */
		stopped: async () => {
			child.kill("SIGTERM");
			closeSync(writer);
			const how = await ended;
			rmSync(pipe);
			return { ...how, stderr };
		},
	};
}

describe("pi-carry, arriving where the session's log stands, and ended before it told of the log it kept", () => {
	// Killed, it says no line of the log and writes no record as it
	// ends: the one written as the log was kept is all there is.
	it("has named the log it kept as untold, after one carried on, by the time it asks what uses the older logs, and the next arrival tells of both where it was killed there", {
		timeout: 240_000,
	}, async () => {
		const { held, killed, earlier, log, arrive, told, record } =
			await heldAfterItKept(true);
		const kept = (held.untold as string[]).at(-1) ?? "";

		const how = await killed();
		const arrived = await arrive();

		expect(how.signal, "it was killed").toBe("SIGKILL");
		expect(held.whole, "written as not come whole yet").toBe(false);
		expect(held.untold).toEqual([earlier, kept]);
		expect(kept).toMatch(
			new RegExp(`^${log.replaceAll(".", "\\.")}\\.kept-\\d{8}T\\d{9}Z$`, "u"),
		);
		expect(held).not.toHaveProperty("told");
		expect(arrived.code, arrived.stderr).toBe(0);
		const steers = told().map((steer) => steer.text);
		expect(steers, "one steer").toHaveLength(1);
		expect(steers[0]).toContain(`${earlier}; ${kept}`);
		expect(record().told).toEqual([earlier, kept]);
		expect(record().untold, "told, so none is carried on").toBe(undefined);
	});

	// Held parked here, its holder would start it on its log's path,
	// and an arrival that was stopped listed no older log: it can't say
	// none is left, so a copy woken may be on another log than the one
	// that came and would take the steer in its place.
	it("steers nobody of the log it kept where it was stopped there and the session is held parked here, and leaves it untold", {
		timeout: 240_000,
	}, async () => {
		const { held, stopped, parked, log, told, record } =
			await heldAfterItKept();
		const kept = (held.untold as string[]).at(-1) ?? "";
		parked(log);

		const how = await stopped();

		expect(how.code, how.stderr).toBe(1);
		expect(how.stderr).toMatch(UNSTEERED);
		expect(told(), "nothing was steered").toEqual([]);
		expect(record().whole, "it didn't come whole").toBe(false);
		expect(record().untold).toEqual([kept]);
		expect(record()).not.toHaveProperty("told");
	});
});
