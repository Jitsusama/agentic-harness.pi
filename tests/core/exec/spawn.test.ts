/**
 * A command run with nobody at the keyboard.
 *
 * What matters is what the child cannot do: read a terminal it was never
 * given, wait on an input nobody will write, or outlive the request that
 * started it. Each case runs a real child, since the property is the
 * operating system's and a fake would only restate the implementation.
 */

import { execFileSync } from "node:child_process";
import {
	closeSync,
	existsSync,
	mkdtempSync,
	openSync,
	readFileSync,
	realpathSync,
	writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	EXIT_ABORTED,
	EXIT_SAID_TOO_MUCH,
	EXIT_TIMED_OUT,
	NONINTERACTIVE_ENV,
	type SpawnExecOptions,
	spawnExec,
} from "../../../lib/core/exec/index.ts";
import { until } from "../../support/until.ts";

/** Whether a pid still names a running process. */
function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		// ESRCH: nothing by that pid, which is the answer.
		return false;
	}
}

/**
 * How long a stopped process gets to be gone. Short of the test's own
 * timeout, so a process that outlives its stop fails naming it rather
 * than as a test that ran too long.
 */
const GONE_WITHIN_MS = 3_000;

/**
 * A gate's words for a wait, made up for these cases; World's own are
 * pinned beside the queue (`queued-exec.test.ts`).
 */
const TURN = {
	waits: "gate: this one waits its turn",
	goes: ["its turn came after", "this one goes on"],
	longestMs: 10_000,
} as const;

/** What the clock says as a wait starts, in any command's words. */
const STANDS_STILL = /its clock standing still/;

/** What the clock says as a wait ends. */
const CAME = /came after/;

/**
 * The real timer, kept before a case fakes the clocks, so a case can look
 * again for what a child did without moving the clocks it reads.
 */
const realSetTimeout = globalThis.setTimeout;

/** How often a case looks again for what a stepped shell did. */
const LOOK_AGAIN_MS = 5;

/**
 * How long a stepped shell stands at a step before it gives up with 99,
 * and a case looks for it, so a case that never lets it on fails saying
 * so rather than leaving a shell behind.
 */
const STANDS_AT_MOST_S = 20;

/**
 * How long a stepped case may take: past the one deadline all its looks
 * share, so a case stuck at a step fails saying what it never saw, and
 * its body has ended before the next case's clock and steps exist for it
 * to drive.
 */
const STEPPED_CASE_MS = (STANDS_AT_MOST_S + 10) * 1000;

/** The exit of a stepped shell nobody let on. */
const NEVER_LET_ON = 99;

/**
 * A bash that goes on past each `step` in its script only when the case
 * says, and the words its clock tells, so every span the clock counts is
 * one the case sets with fake timers, however loaded the machine.
 */
interface Stepped {
	/** The arguments that run `script` with `step` defined. */
	args(script: string): string[];
	/**
	 * Waits until the shell stands at its `n`th step, counting from 1, and
	 * what it wrote before that step has been read.
	 */
	reached(n: number): Promise<void>;
	/** Lets the shell past the step it stands at. */
	goOn(): void;
	/** Hears the clock's words. */
	tell(words: string): void;
	/** Waits until the clock has said words matching `pattern` `times` times. */
	said(pattern: RegExp, times?: number): Promise<void>;
	/** What the clock has said, in order. */
	told: string[];
	/** Closes the case's end of the steps. */
	close(): void;
}

/**
 * Looks again until `done` holds, on the real clock, or throws naming
 * `what` once `deadline` passes.
 */
async function looked(
	what: string,
	done: () => boolean,
	deadline: number,
): Promise<void> {
	while (!done()) {
		if (Date.now() >= deadline) throw new Error(`never saw ${what}`);
		await new Promise((go) => realSetTimeout(go, LOOK_AGAIN_MS));
	}
}

/** A turn of the event loop, whose poll reads what a child has written. */
function aTurn(): Promise<void> {
	return new Promise((go) => setImmediate(go));
}

/**
 * A shell to step: `step` leaves a mark that it stands there, then reads
 * a line the case writes to a pipe both hold open, so neither end ever
 * waits on the other to open it.
 */
function stepped(): Stepped {
	const dir = mkdtempSync(join(tmpdir(), "spawn-steps-"));
	const pipe = join(dir, "go");
	execFileSync("mkfifo", [pipe]);
	const end = openSync(pipe, "r+");
	const told: string[] = [];
	// One deadline for every look the case makes, however many it chains.
	const deadline = Date.now() + STANDS_AT_MOST_S * 1000;
	const prelude = `exec 3<>"$1"; marks=$2; n=0; step() { n=$((n+1)); : > "$marks/at$n"; read -t ${STANDS_AT_MOST_S} -u 3 _ || exit ${NEVER_LET_ON}; }; `;
	return {
		args: (script) => ["-c", `${prelude}${script}`, "bash", pipe, dir],
		reached: async (n) => {
			await looked(
				`step ${n}`,
				() => existsSync(join(dir, `at${n}`)),
				deadline,
			);
			// What the shell wrote before the mark was in its pipe first, so
			// the loop's next poll reads it; the second turn runs its handler.
			await aTurn();
			await aTurn();
		},
		goOn: () => {
			writeSync(end, "go\n");
		},
		tell: (words) => {
			told.push(words);
		},
		said: (pattern, times = 1) =>
			looked(
				`${pattern} said ${times} times`,
				() => told.filter((words) => pattern.test(words)).length >= times,
				deadline,
			),
		told,
		close: () => {
			closeSync(end);
		},
	};
}

describe("a command run unattended", () => {
	it("returns what it said and how it exited", async () => {
		const result = await spawnExec()("sh", [
			"-c",
			"echo out; echo err >&2; exit 3",
		]);
		expect(result).toEqual({ code: 3, stdout: "out\n", stderr: "err\n" });
	});

	it("reports a missing binary as a failure rather than throwing", async () => {
		const result = await spawnExec()("no-such-binary-anywhere", []);
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain("no-such-binary-anywhere");
	});

	it("reports a command killed from outside by its signal, never as a plain no", async () => {
		const killed = await spawnExec()("sh", ["-c", "kill -KILL $$"]);
		expect(killed.code).toBe(137);
		expect(killed.stderr).toContain("sh was killed by SIGKILL");
		const no = await spawnExec()("sh", ["-c", "exit 1"]);
		expect(no).toMatchObject({ code: 1, stderr: "" });
	});

	it("runs where it is told to", async () => {
		const dir = realpathSync(mkdtempSync(join(tmpdir(), "spawn-")));
		const result = await spawnExec({ cwd: dir })("pwd", []);
		expect(result.stdout.trim()).toBe(dir);
	});

	it("leads its own session, so it has no terminal to prompt on", async () => {
		// A session leader is its own process group. A child in ours shares
		// our group, and with it the terminal git and ssh open for a prompt.
		const result = await spawnExec()("sh", [
			"-c",
			'echo "$$ $(ps -o pgid= -p $$)"',
		]);
		const [pid, group] = result.stdout.trim().split(/\s+/);
		expect(group).toBe(pid);
	});

	it("reads end of input at once instead of waiting on a keyboard", async () => {
		const started = Date.now();
		const result = await spawnExec({ timeoutMs: 5000 })("cat", []);
		expect(result).toEqual({ code: 0, stdout: "", stderr: "" });
		expect(Date.now() - started).toBeLessThan(2000);
	});

	it("tells git and gh not to ask, and keeps the rest of the environment", async () => {
		const result = await spawnExec()("sh", [
			"-c",
			'echo "$GIT_TERMINAL_PROMPT $GH_PROMPT_DISABLED $HOME"',
		]);
		expect(result.stdout.trim()).toBe(`0 1 ${process.env.HOME}`);
		expect(NONINTERACTIVE_ENV.GIT_TERMINAL_PROMPT).toBe("0");
	});

	it("lets a caller's environment override the defaults", async () => {
		const result = await spawnExec({ env: { GIT_TERMINAL_PROMPT: "1" } })(
			"sh",
			["-c", 'echo "$GIT_TERMINAL_PROMPT"'],
		);
		expect(result.stdout.trim()).toBe("1");
	});
});

describe("a command that will not finish", () => {
	it("is stopped with everything it started when the signal fires", async () => {
		const stop = new AbortController();
		// The shell names its child in a file it moves into place whole, so
		// the stop lands once there is a child to stop, however slow the
		// machine.
		const started = join(mkdtempSync(join(tmpdir(), "spawn-")), "child");
		const running = spawnExec({ signal: stop.signal })("sh", [
			"-c",
			'sleep 30 & echo $! > "$1.part"; mv "$1.part" "$1"; wait',
			"sh",
			started,
		]);
		// Stopped even when the wait fails, so no child sleeps on after it.
		try {
			await until("the shell's child starting", () => existsSync(started));
		} finally {
			stop.abort();
		}
		const result = await running;
		const grandchild = Number(readFileSync(started, "utf8").trim());

		expect(result.code).toBe(EXIT_ABORTED);
		expect(result.stderr).toContain("aborted");
		expect(grandchild).toBeGreaterThan(0);
		await until(
			"the aborted command's child to be gone",
			() => !alive(grandchild),
			GONE_WITHIN_MS,
		);
	});

	it("is stopped with everything it started when its clock runs out", async () => {
		const started = Date.now();
		const result = await spawnExec({ timeoutMs: 300 })("sh", [
			"-c",
			"sleep 30 & echo $!; wait",
		]);
		const grandchild = Number(result.stdout.trim());

		expect(result.code).toBe(EXIT_TIMED_OUT);
		expect(result.stderr).toContain("timed out after 300 ms");
		expect(Date.now() - started).toBeLessThan(3000);
		await until(
			"the timed-out command's child to be gone",
			() => !alive(grandchild),
			GONE_WITHIN_MS,
		);
	});

	it("is killed outright when it ignores the polite stop", async () => {
		const started = Date.now();
		const result = await spawnExec({ timeoutMs: 200, killGraceMs: 300 })("sh", [
			"-c",
			"trap '' TERM; echo $$; while :; do sleep 0.1; done",
		]);
		const shell = Number(result.stdout.trim());

		expect(result.code).toBe(EXIT_TIMED_OUT);
		expect(Date.now() - started).toBeLessThan(3000);
		await until(
			"the shell that ignored the polite stop to be killed",
			() => !alive(shell),
			GONE_WITHIN_MS,
		);
	});

	it("is stopped at its clock though it still writes, unless told otherwise", async () => {
		const result = await spawnExec({ timeoutMs: 300 })("sh", [
			"-c",
			// A line every tenth of a second, for far longer than the clock.
			"while :; do echo x; sleep 0.1; done",
		]);

		expect(result.code).toBe(EXIT_TIMED_OUT);
		expect(result.stderr).toContain("timed out after 300 ms");
	});

	it("is stopped with everything it started once its output passes the ceiling", async () => {
		// The clock is only a backstop: without the ceiling this child never
		// ends, and the case should fail on how it ended, not on its own timeout.
		const result = await spawnExec({ timeoutMs: 5_000, maxOutputChars: 1_000 })(
			"sh",
			["-c", "echo $$ >&2; yes"],
		);
		const shell = Number(result.stderr.split("\n")[0]);

		expect(
			result.code,
			"a child that floods its stdout is stopped for it",
		).toBe(EXIT_SAID_TOO_MUCH);
		expect(
			result.stdout.length,
			"no more than the ceiling is held",
		).toBeLessThanOrEqual(1_000);
		expect(result.stderr, "the stop says why").toContain(
			"its stdout passed 1000 characters",
		);
		await until(
			"the shell that flooded its stdout to be gone",
			() => !alive(shell),
			GONE_WITHIN_MS,
		);
	});

	it("is stopped once its stderr passes the ceiling too", async () => {
		const result = await spawnExec({ timeoutMs: 5_000, maxOutputChars: 1_000 })(
			"sh",
			["-c", "yes >&2"],
		);

		expect(
			result.code,
			"a child that floods its stderr is stopped for it",
		).toBe(EXIT_SAID_TOO_MUCH);
		expect(result.stderr, "the stop says why").toContain(
			"its stderr passed 1000 characters",
		);
	});

	it("hears a wait only at a line's start", async () => {
		const result = await spawnExec({ timeoutMs: 800, turn: TURN })("sh", [
			"-c",
			"echo 'remote: gate: this one waits its turn' >&2; sleep 1.6; echo 'its turn came after 1 s' >&2; echo sent",
		]);

		expect(result.code, "a line passed on holds nothing").toBe(EXIT_TIMED_OUT);
		expect(result.stdout).not.toContain("sent");
	});

	it("reads a turn with an empty mark as no turn", async () => {
		const result = await spawnExec({
			timeoutMs: 300,
			signal: AbortSignal.timeout(3_000), // any time: a backstop past the 300 ms clock, which fires only if that clock fails
			// An empty wait's mark would hold at the first line, and nothing
			// would end it but the signal.
			turn: { waits: "", goes: ["its turn came after"], longestMs: 10_000 },
		})("sh", ["-c", "echo said >&2; sleep 30"]);

		expect(result.code, "an empty mark holds nothing").toBe(EXIT_TIMED_OUT);
		expect(result.stderr).toContain("timed out after 300 ms");
	});

	it("never starts when its signal has already fired", async () => {
		const stop = new AbortController();
		stop.abort();
		const dir = mkdtempSync(join(tmpdir(), "spawn-"));
		const result = await spawnExec({ signal: stop.signal, cwd: dir })("sh", [
			"-c",
			"touch ran",
		]);
		expect(result.code).toBe(EXIT_ABORTED);
		expect((await spawnExec({ cwd: dir })("ls", [])).stdout).not.toContain(
			"ran",
		);
	});
});

describe("a command whose clock the case moves", {
	timeout: STEPPED_CASE_MS,
}, () => {
	// The child is real, so what the clock hears is what a pipe carries;
	// its timers and its reading of the time are fake, so each span it
	// counts is the one the case sets, and a loaded machine only slows it.
	let steps: Stepped;
	beforeEach(() => {
		steps = stepped();
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
	});
	afterEach(() => {
		vi.useRealTimers();
		steps.close();
	});

	/** Runs `script`, stepped, on a clock of `timeoutMs` and `turn`. */
	const run = (
		script: string,
		timeoutMs: number,
		extra: Pick<SpawnExecOptions, "turn" | "whileWorking"> = {},
	) =>
		spawnExec({ timeoutMs, told: steps.tell, ...extra })(
			"bash",
			steps.args(script),
		);

	it("holds its clock while it says it waits its turn", async () => {
		// The wait is said on a line after another, and outlasts the clock
		// twice over.
		const result = run(
			"printf 'gate: another push is running\\ngate: this one waits its turn.\\n' >&2; step; echo 'gate: its turn came after 1 s' >&2; step; echo sent",
			800,
			{ turn: TURN },
		);
		await steps.said(STANDS_STILL);
		vi.advanceTimersByTime(1_600);
		steps.goOn();
		// Past the wait, it runs on for nearly all its clock: none of the
		// wait was taken from it.
		await steps.said(CAME);
		await steps.reached(2);
		vi.advanceTimersByTime(700);
		steps.goOn();

		expect((await result).code, "a wait for its turn is not run time").toBe(0);
		expect((await result).stdout).toBe("sent\n");
	});

	it("hears a wait said across two pieces of its output", async () => {
		const result = run(
			"printf 'gate: this one wai' >&2; step; printf 'ts its turn.\\n' >&2; step; echo 'gate: its turn came after 1 s' >&2; echo sent",
			800,
			{ turn: TURN },
		);
		await steps.reached(1);
		steps.goOn();
		await steps.said(STANDS_STILL);
		vi.advanceTimersByTime(1_600);
		steps.goOn();

		expect(
			(await result).code,
			"a mark split between pieces is still a wait",
		).toBe(0);
	});

	it("hears a wait and its end in one piece", async () => {
		const result = run(
			"printf 'gate: this one waits its turn\\nits turn came after 0 s\\n' >&2; step; echo sent",
			800,
			{ turn: TURN },
		);
		await steps.said(CAME);
		vi.advanceTimersByTime(800);
		steps.goOn();

		expect((await result).code, "the wait ended in the piece it began").toBe(
			EXIT_TIMED_OUT,
		);
		expect((await result).stderr).toContain("timed out after running 800 ms");
	});

	it("hears a second wait said in the piece the first ends in", async () => {
		const result = run(
			"printf 'gate: this one waits its turn\\nits turn came after 0 s\\ngate: this one waits its turn\\n' >&2; step; echo 'its turn came after 1 s' >&2; echo sent",
			800,
			{ turn: TURN },
		);
		await steps.said(STANDS_STILL, 2);
		vi.advanceTimersByTime(1_600);
		steps.goOn();

		expect((await result).code, "the second wait holds the clock too").toBe(0);
		expect((await result).stdout).toBe("sent\n");
	});

	it("carries only the time left before a wait across it", async () => {
		// 1.2 s before the wait and 0.8 s after it spend the clock of 2 s
		// between them; the wait of 1 s between counts for nothing.
		const result = run(
			"step; echo 'gate: this one waits its turn' >&2; step; echo 'its turn came after 1 s' >&2; echo back; step; echo sent",
			2_000,
			{ turn: TURN },
		);
		await steps.reached(1);
		vi.advanceTimersByTime(1_200);
		steps.goOn();
		await steps.said(STANDS_STILL);
		vi.advanceTimersByTime(1_000);
		steps.goOn();
		await steps.said(CAME);
		await steps.reached(3);
		vi.advanceTimersByTime(800);
		steps.goOn();

		expect((await result).stdout, "it ran on past the wait").toBe("back\n");
		expect(
			(await result).code,
			"the time after the wait is what was left",
		).toBe(EXIT_TIMED_OUT);
		expect((await result).stderr).toContain(
			"timed out after running 2 s, besides waiting its turn for 1 s",
		);
	});

	it("runs its clock again once its turn comes", async () => {
		const result = run(
			"echo 'gate: this one waits its turn.' >&2; step; echo 'gate: its turn came after 0 s' >&2; echo back; step; echo sent",
			400,
			{ turn: TURN },
		);
		await steps.said(STANDS_STILL);
		vi.advanceTimersByTime(800);
		steps.goOn();
		await steps.said(CAME);
		// Its `back` is written before the next step, so it is read by now.
		await steps.reached(2);
		vi.advanceTimersByTime(400);
		steps.goOn();

		expect((await result).stdout, "the wait outlasting the clock held it").toBe(
			"back\n",
		);
		expect(
			(await result).code,
			"what runs after the wait is on the clock",
		).toBe(EXIT_TIMED_OUT);
		expect(
			(await result).stderr,
			"the run and the wait are said apart",
		).toContain(
			"timed out after running 400 ms, besides waiting its turn for 800 ms",
		);
	});

	it("is stopped when one wait for its turn runs past the longest", async () => {
		const result = run(
			"echo 'gate: this one waits its turn.' >&2; step; echo sent",
			2_000,
			{
				turn: { ...TURN, longestMs: 300 },
			},
		);
		await steps.said(STANDS_STILL);
		vi.advanceTimersByTime(300);
		steps.goOn();

		expect((await result).code, "a wait has a clock of its own").toBe(
			EXIT_TIMED_OUT,
		);
		expect((await result).stderr).toContain(
			"waited its turn for 300 ms in all, the longest its waits may take",
		);
	});

	it("counts its waits together against the longest", async () => {
		// Waits of 400 ms each fit the longest alone, but not three together.
		const result = run(
			"for i in 1 2 3; do echo 'gate: this one waits its turn' >&2; step; echo 'its turn came after 0 s' >&2; done; echo sent",
			2_000,
			{ turn: { ...TURN, longestMs: 1_000 } },
		);
		for (const wait of [1, 2]) {
			await steps.said(STANDS_STILL, wait);
			vi.advanceTimersByTime(400);
			steps.goOn();
			await steps.said(CAME, wait);
		}
		await steps.said(STANDS_STILL, 3);
		vi.advanceTimersByTime(400);
		steps.goOn();

		expect((await result).code, "saying it waits again earns no more").toBe(
			EXIT_TIMED_OUT,
		);
		expect((await result).stderr).toContain(
			"waited its turn for 1 s in all over 3 waits, the longest",
		);
	});

	it.skipIf(process.platform !== "linux")(
		"runs past its clock while it still works, told to",
		async () => {
			// Each clock runs out while the shell stands at a step, having
			// written a line since the last; the first is renewed whatever it
			// did, since its work is measured from nothing.
			const result = run("for i in 1 2 3; do echo $i; step; done", 400, {
				whileWorking: true,
			});
			for (const at of [1, 2, 3]) {
				await steps.reached(at);
				vi.advanceTimersByTime(400);
				steps.goOn();
			}

			expect((await result).stderr).toBe("");
			expect((await result).code).toBe(0);
			expect((await result).stdout).toBe("1\n2\n3\n");
		},
	);

	it("is still stopped once a whole clock passes with nothing done, told to run while working", async () => {
		const result = run("step; echo sent", 400, { whileWorking: true });
		await steps.reached(1);
		// The first clock may count the shell's own start as work; the
		// second finds nothing done since.
		vi.advanceTimersByTime(800);
		steps.goOn();

		expect((await result).code).toBe(EXIT_TIMED_OUT);
		// Off Linux no process's work can be read, so the clock ends it at
		// its first run out, as it would any command.
		expect((await result).stderr).toContain(
			process.platform === "linux"
				? "timed out after 400 ms doing nothing, 800 ms in"
				: "timed out after 400 ms",
		);
		if (process.platform !== "linux") {
			expect((await result).stderr, "never read as working").not.toContain(
				"doing nothing",
			);
		}
		expect((await result).stdout, "stopped before it went on").toBe("");
	});
});
