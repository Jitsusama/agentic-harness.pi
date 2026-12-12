/**
 * A pi nothing would wake is never left stopped: it hears the terminal
 * stop signal, so it keeps running, and continues its group.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
	keepsRunning,
	type Stoppable,
	SUSPEND_SAID,
	staysRunning,
} from "../../../../lib/internal/session/stays-running.ts";
import { until } from "../../../support/until.ts";

/** A process that records what is asked of it. */
function recorded() {
	const heard: (() => void)[] = [];
	const sent: [number, string][] = [];
	const proc: Stoppable = {
		on: (_signal, listener) => heard.push(listener),
		off: (_signal, listener) => heard.splice(heard.indexOf(listener), 1),
		kill: (pid, signal) => sent.push([pid, signal]),
	};
	return { proc, heard, sent };
}

describe("a process that stays running", () => {
	it("hears the stop signal, which is what keeps it from stopping", () => {
		const { proc, heard } = recorded();

		staysRunning(proc);

		expect(heard).toHaveLength(1);
	});

	it("continues its whole group when the signal comes", () => {
		const { proc, heard, sent } = recorded();
		staysRunning(proc);

		heard[0]?.();

		expect(sent).toEqual([[0, "SIGCONT"]]);
	});

	it("continues at each signal, not the first alone", () => {
		const { proc, heard, sent } = recorded();
		staysRunning(proc);

		heard[0]?.();
		heard[0]?.();

		expect(sent).toHaveLength(2);
	});

	it("stops hearing once ended, and ends twice without harm", () => {
		const { proc, heard } = recorded();
		const end = staysRunning(proc);

		end();
		end();

		expect(heard).toHaveLength(0);
	});

	it("keeps hearing when the group can't be continued", () => {
		const { proc, heard } = recorded();
		proc.kill = () => {
			throw new Error("EPERM");
		};
		staysRunning(proc);

		expect(() => heard[0]?.()).not.toThrow();
		expect(heard).toHaveLength(1);
	});

	it("says in plain words why the key did nothing", () => {
		expect(SUSPEND_SAID).toBe(
			"Suspend is off in a held session: nothing above it would wake it once stopped, so it keeps running.",
		);
	});
});

// A reload evaluates the module afresh, and a session's end is not its
// process's: a guard that came off at one and went back on at the next
// start left a held pi stoppable in between.
describe("a process guarded for as long as it lives", () => {
	it("hears once however many loads guard it", () => {
		const { proc, heard } = recorded();

		keepsRunning(proc);
		keepsRunning(proc);
		keepsRunning(proc);

		expect(heard).toHaveLength(1);
	});

	it("is never unheard between two loads: the later guard goes on first", () => {
		const { proc, heard } = recorded();
		const hearingAtEachOff: number[] = [];
		const off = proc.off;
		proc.off = (signal, listener) => {
			hearingAtEachOff.push(heard.length);
			return off(signal, listener);
		};

		keepsRunning(proc);
		keepsRunning(proc);

		expect(hearingAtEachOff).toEqual([2]);
	});

	it("is guarded by the later load's own listener, the earlier one gone", () => {
		const { proc, heard } = recorded();
		keepsRunning(proc);
		const earlier = heard[0];

		keepsRunning(proc);

		expect(heard).toHaveLength(1);
		expect(heard[0]).not.toBe(earlier);
	});

	it("still continues its group after a later load", () => {
		const { proc, heard, sent } = recorded();
		keepsRunning(proc);
		keepsRunning(proc);

		heard[0]?.();

		expect(sent).toEqual([[0, "SIGCONT"]]);
	});

	it("guards each process by itself", () => {
		const one = recorded();
		const other = recorded();

		keepsRunning(one.proc);
		keepsRunning(other.proc);
		keepsRunning(other.proc);

		expect(one.heard).toHaveLength(1);
		expect(other.heard).toHaveLength(1);
	});
});

const LIB = new URL(
	"../../../../lib/internal/session/stays-running.ts",
	import.meta.url,
).href;

/**
 * A child that does what pi's suspend does: on a line from its
 * parent it sends its own group the stop signal, and says when it is
 * continued. With `guarded` it stays running first.
 */
const CHILD = (guarded: boolean) => `
import { staysRunning } from ${JSON.stringify(LIB)};
${guarded ? "staysRunning(process);" : ""}
process.on("SIGCONT", () => process.stdout.write("continued\\n"));
process.stdin.on("data", () => process.kill(0, "SIGTSTP"));
process.stdin.on("end", () => process.exit(0));
process.stdout.write("ready " + process.pid + "\\n");
`;

/**
 * A shell with job control, which runs the child in a group of its
 * own with the shell above it in the same terminal session: the one
 * arrangement in which the stop signal stops. A group with no such
 * parent is never stopped by it, so a child spawned bare proves
 * nothing. The shell then stays, reading a pipe nothing writes to,
 * and never continues the child: a shell that ended would have the
 * kernel hang up a stopped group it left behind.
 */
const SHELL = 'set -m; "$0" "$@" 3<&- & read -r _ <&3';

/** The kernel's state letter for `pid`: T is stopped. */
function stateOf(pid: number): string {
	const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
	const after = stat.lastIndexOf(")");
	return stat.slice(after + 2, after + 3);
}

describe.skipIf(process.platform !== "linux")("a real process", () => {
	let shell: ChildProcess | undefined;
	let pid = 0;

	afterEach(() => {
		// A child whose start timed out is known by no pid: it ends at
		// the end of this pipe.
		shell?.stdin?.destroy();
		for (const group of [pid, shell?.pid ?? 0]) {
			if (!group) continue;
			try {
				process.kill(-group, "SIGKILL");
			} catch {
				// Already gone.
			}
		}
		shell = undefined;
		pid = 0;
	});

	/** Start the child under its shell, and wait until it is up. */
	async function started(guarded: boolean) {
		const out: string[] = [];
		const made = spawn(
			"bash",
			[
				"-c",
				SHELL,
				process.execPath,
				"--experimental-strip-types",
				"--no-warnings",
				"--input-type=module",
				"-e",
				CHILD(guarded),
			],
			{ detached: true, stdio: ["pipe", "pipe", "inherit", "pipe"] },
		);
		shell = made;
		made.stdout?.on("data", (chunk: Buffer) => out.push(chunk.toString()));
		const said = () => out.join("");
		await until("the child to be up", () => /ready \d+\n/.test(said()), 20_000);
		pid = Number(/ready (\d+)\n/.exec(said())?.[1]);
		return { made, said };
	}

	it("stands stopped after its own suspend where nothing guards it", async () => {
		const { made } = await started(false);

		made.stdin?.write("suspend\n");

		await until("the child to stop", () => stateOf(pid) === "T", 10_000);
	}, 60_000);

	it("is running, and continued, after its own suspend where guarded", async () => {
		const { made, said } = await started(true);

		made.stdin?.write("suspend\n");

		await until(
			"the guarded child to be continued",
			() => said().includes("continued"),
			10_000,
		);
		expect(stateOf(pid)).not.toBe("T");
	}, 60_000);
});
