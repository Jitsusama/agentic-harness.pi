/**
 * How long each act of a carry took, as the line pi-carry appends to the
 * day's timings log: its fields and their order, the day it goes under,
 * one write a line, a line too long cut to fit, and a write that fails
 * never failing the carry.
 */

import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
	writeSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import {
	type Act,
	appendTiming,
	keepTiming,
	type Reading,
	stopwatch,
	timedAct,
} from "../../../../lib/internal/carry/timings.ts";
import { folder, removeAll } from "./support/machines.ts";

vi.mock("node:fs", async (original) => {
	const fs = await original<typeof import("node:fs")>();
	return { ...fs, writeSync: vi.fn(fs.writeSync) };
});

const made: string[] = [];
afterEach(() => {
	removeAll(made);
	vi.mocked(writeSync).mockClear();
	vi.unstubAllEnvs();
});

/** When the timed act starts: 15:00 UTC on 27 November 2026. */
const START = Date.UTC(2026, 10, 27, 15, 0, 0);

/** An arrival of one session, from the machine it ran on here. */
const ARRIVAL: Act = {
	act: "arrive",
	subject: "01a19111-timed",
	from: "arriving-box",
	to: "leaving-box",
};

/** A clock that reads `START` until moved on by `by` milliseconds. */
function fakeReading(): Reading & { by(ms: number): void } {
	let now = START;
	return {
		now: () => now,
		by: (ms) => {
			now += ms;
		},
	};
}

/** A state folder of its own, as `XDG_STATE_HOME` names it. */
function stateEnv(): { env: NodeJS.ProcessEnv; logs: string } {
	const state = folder(made, "state");
	return {
		env: { XDG_STATE_HOME: state },
		logs: join(state, "mycelium", "timings"),
	};
}

/** Every line of the one log in `logs`. */
function linesIn(logs: string): string[] {
	const [only, ...others] = readdirSync(logs);
	expect(others, "one day's log").toEqual([]);
	return readFileSync(join(logs, only ?? ""), "utf8").split("\n");
}

describe("timing an act of a carry", () => {
	it("appends one line, its fields in order, each step's time as it finished", async () => {
		const clock = fakeReading();
		const watch = stopwatch(clock);
		await watch.step("wait", () => clock.by(1500));
		await watch.step("clone", async () => clock.by(42_000));
		await watch.step("place", () => clock.by(25));
		const { env, logs } = stateEnv();

		appendTiming(ARRIVAL, watch.stop(), env);

		expect(linesIn(logs)).toEqual([
			'{"at":"2026-11-27T15:00:43.525Z","act":"arrive","subject":"01a19111-timed","from":"arriving-box","to":"leaving-box","ms":43525,"steps":[{"step":"wait","ms":1500},{"step":"clone","ms":42000},{"step":"place","ms":25}]}',
			"",
		]);
	});

	it("leaves out the other machine when it isn't known", async () => {
		const clock = fakeReading();
		const watch = stopwatch(clock);
		await watch.step("notes", () => clock.by(7));
		const { env, logs } = stateEnv();

		appendTiming(
			{ act: "handover", subject: "s1", from: "here" },
			watch.stop(),
			env,
		);

		expect(JSON.parse(linesIn(logs)[0] ?? "")).toEqual({
			at: "2026-11-27T15:00:00.007Z",
			act: "handover",
			subject: "s1",
			from: "here",
			ms: 7,
			steps: [{ step: "notes", ms: 7 }],
		});
	});

	it("names the step a throw stopped it at, and lets the throw go on", async () => {
		const clock = fakeReading();
		const watch = stopwatch(clock);
		await watch.step("wait", () => clock.by(10));

		const thrown = watch.step("clone", () => {
			clock.by(20);
			throw new Error("no origin");
		});

		await expect(thrown).rejects.toThrow("no origin");
		expect(watch.stop()).toEqual({
			at: START + 30,
			ms: 30,
			failed: "clone",
			steps: [
				{ step: "wait", ms: 10 },
				{ step: "clone", ms: 20 },
			],
		});
	});

	it("names the first step said to have failed, since the act stopped going well there", async () => {
		const clock = fakeReading();
		const watch = stopwatch(clock);
		await watch.step("tree", () => clock.by(5));
		watch.fail("tree");
		await watch.step("place", () => clock.by(5));
		watch.fail("place");
		const { env, logs } = stateEnv();

		appendTiming(ARRIVAL, watch.stop(), env);

		const line = JSON.parse(linesIn(logs)[0] ?? "");
		expect(line.failed).toBe("tree");
		expect(Object.keys(line), "failed comes after to, before ms").toEqual([
			"at",
			"act",
			"subject",
			"from",
			"to",
			"failed",
			"ms",
			"steps",
		]);
	});

	it("goes under the local date it finished on, not the UTC one", () => {
		vi.stubEnv("TZ", "Etc/GMT+5");
		const { env, logs } = stateEnv();

		appendTiming(
			ARRIVAL,
			{ at: Date.UTC(2026, 10, 28, 3, 0, 0), ms: 1, steps: [] },
			env,
		);

		expect(readdirSync(logs)).toEqual(["2026-11-27.jsonl"]);
	});

	it("goes under ~/.local/state where XDG_STATE_HOME is empty", () => {
		const home = folder(made, "home");

		appendTiming(
			ARRIVAL,
			{ at: START, ms: 1, steps: [] },
			{ XDG_STATE_HOME: "" },
			home,
		);

		expect(
			readdirSync(join(home, ".local", "state", "mycelium", "timings")),
		).toHaveLength(1);
	});

	it("writes each line whole in one write, after the lines already there", () => {
		const { env, logs } = stateEnv();
		const timed = { at: START, ms: 3, steps: [{ step: "unpack", ms: 3 }] };

		appendTiming({ ...ARRIVAL, subject: "first" }, timed, env);
		appendTiming({ ...ARRIVAL, subject: "second" }, timed, env);

		const lines = linesIn(logs);
		expect(lines.map((line) => line && JSON.parse(line).subject)).toEqual([
			"first",
			"second",
			"",
		]);
		expect(
			vi.mocked(writeSync).mock.calls.map(([, data]) => data),
			"one write call a line, holding all of it",
		).toEqual(lines.slice(0, 2).map((line) => `${line}\n`));
	});

	it("cuts a line too long for one append, dropping steps from the end and saying so", () => {
		const steps = Array.from({ length: 400 }, (_, at) => ({
			step: `step${at}`,
			ms: 2,
		}));
		const { env, logs } = stateEnv();

		appendTiming(ARRIVAL, { at: START, ms: 800, steps }, env);

		const [line = ""] = linesIn(logs);
		expect(Buffer.byteLength(`${line}\n`)).toBeLessThan(4096);
		const kept = JSON.parse(line).steps;
		const cut = kept.at(-1);
		expect(cut.step).toBe("cut");
		expect(kept.slice(0, -1), "the steps kept are the first").toEqual(
			steps.slice(0, kept.length - 1),
		);
		expect(cut.ms, "cut stands for the time of the steps dropped").toBe(
			2 * (steps.length - (kept.length - 1)),
		);
		expect(JSON.parse(line).ms, "the act's own time stays whole").toBe(800);
	});

	it("never throws when the line can't be written", () => {
		vi.mocked(writeSync).mockImplementationOnce(() => {
			throw new Error("no space left on device");
		});
		const { env } = stateEnv();

		expect(() =>
			appendTiming(ARRIVAL, { at: START, ms: 1, steps: [] }, env),
		).not.toThrow();
	});

	it("answers whether it wrote the line", () => {
		const { env } = stateEnv();

		const wrote = appendTiming(ARRIVAL, { at: START, ms: 1, steps: [] }, env);

		expect(wrote, "a whole line is said written").toBe(true);
	});

	it("ends a line written short with a newline of its own, so the next starts clean", () => {
		vi.mocked(writeSync).mockImplementationOnce((log: number, data: unknown) =>
			writeSync(log, String(data).slice(0, 10)),
		);
		const { env, logs } = stateEnv();
		const timed = { at: START, ms: 1, steps: [] };

		const short = appendTiming({ ...ARRIVAL, subject: "short" }, timed, env);
		const next = appendTiming({ ...ARRIVAL, subject: "next" }, timed, env);

		expect([short, next], "only the short line is said unwritten").toEqual([
			false,
			true,
		]);
		const [cut, whole, end] = linesIn(logs);
		expect(cut, "what went of the short line").toHaveLength(10);
		expect(JSON.parse(whole ?? "").subject).toBe("next");
		expect(end).toBe("");
	});

	it("starts a line on a line of its own where the log's last line never ended", () => {
		vi.mocked(writeSync).mockImplementationOnce(
			(log: number, data: unknown) => {
				const went = writeSync(log, String(data).slice(0, 10));
				// Only once the short write lands, so the newline mending it fails.
				vi.mocked(writeSync).mockImplementationOnce(() => 0);
				return went;
			},
		);
		const { env, logs } = stateEnv();
		const timed = { at: START, ms: 1, steps: [] };

		appendTiming({ ...ARRIVAL, subject: "short" }, timed, env);
		const next = appendTiming({ ...ARRIVAL, subject: "next" }, timed, env);

		expect(next, "the next line is said written").toBe(true);
		const [cut, whole, end] = linesIn(logs);
		expect(cut, "what went of the short line, alone").toHaveLength(10);
		expect(JSON.parse(whole ?? "").subject).toBe("next");
		expect(end).toBe("");
	});

	it("refuses a pipe where the day's log goes, never waiting on it", () => {
		const { env, logs } = stateEnv();
		mkdirSync(logs, { recursive: true });
		execFileSync("mkfifo", [join(logs, "2026-11-27.jsonl")]);
		vi.stubEnv("TZ", "UTC");

		const wrote = appendTiming(ARRIVAL, { at: START, ms: 1, steps: [] }, env);

		expect(wrote, "a pipe for a day's log is said unwritten").toBe(false);
		expect(
			vi.mocked(writeSync).mock.calls,
			"nothing is written into the pipe",
		).toEqual([]);
	});

	it("refuses a link where its folder goes, writing nothing through it", () => {
		const { env } = stateEnv();
		const state = env.XDG_STATE_HOME ?? "";
		const elsewhere = folder(made, "elsewhere");
		mkdirSync(join(state, "mycelium"), { recursive: true });
		symlinkSync(elsewhere, join(state, "mycelium", "timings"));

		const wrote = appendTiming(ARRIVAL, { at: START, ms: 1, steps: [] }, env);

		expect(wrote, "a linked timings folder is said unwritten").toBe(false);
		expect(readdirSync(elsewhere)).toEqual([]);
	});

	it("refuses a link where the day's log goes, writing nothing through it", () => {
		const { env, logs } = stateEnv();
		const elsewhere = join(folder(made, "elsewhere"), "log.jsonl");
		mkdirSync(logs, { recursive: true });
		symlinkSync(elsewhere, join(logs, "2026-11-27.jsonl"));
		vi.stubEnv("TZ", "UTC");

		const wrote = appendTiming(ARRIVAL, { at: START, ms: 1, steps: [] }, env);

		expect(wrote, "a linked day's log is said unwritten").toBe(false);
		expect(existsSync(elsewhere), "nothing lands where the link points").toBe(
			false,
		);
	});

	it("says on stderr, as who keeps it, where a line it keeps can't be written", () => {
		const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		const { env } = stateEnv();
		const state = env.XDG_STATE_HOME ?? "";
		mkdirSync(state, { recursive: true });
		writeFileSync(join(state, "mycelium"), "a file where a folder goes\n");

		try {
			keepTiming("carry", ARRIVAL, { at: START, ms: 1, steps: [] }, env);

			expect(said.mock.calls).toEqual([
				[
					"carry: couldn't write how long the arrive of 01a19111-timed took to the timings log.\n",
				],
			]);
		} finally {
			said.mockRestore();
		}
	});

	it("never throws where saying a line was lost fails too", () => {
		const said = vi.spyOn(process.stderr, "write").mockImplementation(() => {
			throw new Error("EPIPE");
		});
		const { env } = stateEnv();
		const state = env.XDG_STATE_HOME ?? "";
		mkdirSync(state, { recursive: true });
		writeFileSync(join(state, "mycelium"), "a file where a folder goes\n");

		try {
			expect(() =>
				keepTiming("carry", ARRIVAL, { at: START, ms: 1, steps: [] }, env),
			).not.toThrow();
		} finally {
			said.mockRestore();
		}
	});

	it("says nothing on stderr where the line it keeps is written", () => {
		const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		const { env } = stateEnv();

		try {
			keepTiming("carry", ARRIVAL, { at: START, ms: 1, steps: [] }, env);

			expect(said.mock.calls).toEqual([]);
		} finally {
			said.mockRestore();
		}
	});

	it("never throws when its folder can't be made", () => {
		const { env } = stateEnv();
		const state = env.XDG_STATE_HOME ?? "";
		mkdirSync(state, { recursive: true });
		writeFileSync(join(state, "mycelium"), "a file where a folder goes\n");

		expect(() =>
			appendTiming(ARRIVAL, { at: START, ms: 1, steps: [] }, env),
		).not.toThrow();
	});
});

describe("timing an act", () => {
	it("answers the act's answer when what says to time it throws", async () => {
		const timings: unknown[] = [];

		const answer = await timedAct(
			fakeReading(),
			(timed) => {
				timings.push(timed);
			},
			async () => "carried",
			() => {
				throw new Error("can't tell");
			},
		);

		expect(answer).toBe("carried");
		expect(timings, "an act no one could judge goes untimed").toEqual([]);
	});

	it("refuses a hook that answers a promise, which no one would wait on", () => {
		type Hook = Parameters<typeof timedAct>[1];

		expectTypeOf<ReturnType<Hook>>().toEqualTypeOf<undefined>();
		expectTypeOf<() => Promise<void>>().not.toExtend<Hook>();
	});
});
