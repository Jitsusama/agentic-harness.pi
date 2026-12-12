/**
 * What a process group has done, read from `/proc`: work that reads and
 * writes nothing still moves the figure. Each term is pinned on a folder
 * laid out as `/proc` is, since a mapped read can't be made to miss the
 * page cache on demand, and once on a real child, since the figures are
 * the kernel's.
 */

import { spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { groupIo } from "../../../lib/core/exec/group-io.ts";
import { quietFor, until } from "../../support/until.ts";

/** How long the spinning shell gets to show its ticks moving. */
const MOVES_WITHIN_MS = 5_000;

/**
 * How long a sleeping process is watched doing nothing: a tick of the
 * processor's clock, at 100 a second, five times over.
 */
const STILL_FOR_MS = 10;

/**
 * How many turns the spinning shell's loop counts, on its builtins alone:
 * about 14 s on one desktop's bash, and a few seconds where `sh` is a faster
 * dash, so the case has its readings long before the shell ends, while a
 * run interrupted before its `afterEach` leaves a shell that ends by
 * itself. A passing case kills it at once, so the count costs it nothing.
 */
const SPIN_TURNS = 1_000_000;

const started: number[] = [];
const folders: string[] = [];

/** What one made-up process has done, each term as `/proc` names it. */
interface Done {
	rchar: number;
	wchar: number;
	read_bytes: number;
	write_bytes: number;
	majflt: number;
	utime: number;
	stime: number;
}

/** Every term the figure takes. */
const TERMS: readonly (keyof Done)[] = [
	"rchar",
	"wchar",
	"read_bytes",
	"write_bytes",
	"majflt",
	"utime",
	"stime",
];

const NOTHING: Done = {
	rchar: 10,
	wchar: 20,
	read_bytes: 30,
	write_bytes: 40,
	majflt: 50,
	utime: 60,
	stime: 70,
};

/**
 * A folder laid out as `/proc`, holding process 7 of group 7 with `done`,
 * named with a space and a bracket as a command may be, and process 8
 * of another group, whose work never counts.
 */
function procWith(done: Done): string {
	const proc = mkdtempSync(join(tmpdir(), "proc-"));
	folders.push(proc);
	const lay = (pid: number, group: number, of: Done) => {
		const at = join(proc, String(pid));
		mkdirSync(at);
		// proc(5): state, parent, group, session, tty, its group, flags,
		// minflt, cminflt, majflt, cmajflt, utime, stime, and on.
		const after = ["S", 1, group, 1, 0, -1, 0, 5, 0, of.majflt, 0];
		writeFileSync(
			join(at, "stat"),
			`${pid} (git (a) b) ${[...after, of.utime, of.stime, 0, 0].join(" ")}\n`,
		);
		writeFileSync(
			join(at, "io"),
			[
				`rchar: ${of.rchar}`,
				`wchar: ${of.wchar}`,
				"syscr: 1",
				"syscw: 1",
				`read_bytes: ${of.read_bytes}`,
				`write_bytes: ${of.write_bytes}`,
				"cancelled_write_bytes: 0",
				"",
			].join("\n"),
		);
	};
	lay(7, 7, done);
	lay(8, 9, { ...done, rchar: done.rchar + 1_000 });
	return proc;
}

/**
 * The state `/proc` gives process `pid`, as `S` for asleep in a wait, or
 * undefined once it has gone.
 */
function stateOf(pid: number): string | undefined {
	try {
		const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
		return stat.slice(stat.lastIndexOf(")") + 2).split(" ")[0];
	} catch {
		// Gone, or never there: it has no state.
		return undefined;
	}
}

/**
 * What process `pid` has done but for its processor ticks: its io file
 * whole and its major faults, or undefined once it has gone.
 */
function untickedOf(pid: number): string | undefined {
	try {
		const io = readFileSync(`/proc/${pid}/io`, "utf8");
		const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
		// proc(5): majflt is the tenth field after the state's.
		const majflt = stat.slice(stat.lastIndexOf(")") + 2).split(" ")[9];
		return `${io}${majflt}`;
	} catch {
		// Gone, or never there: nothing to read.
		return undefined;
	}
}

afterEach(() => {
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
	for (const pid of started.splice(0)) {
		try {
			process.kill(-pid, "SIGKILL");
		} catch {
			// Already gone, which is what the stop is for.
		}
	}
});

describe("a process group's work, read from a folder laid out as /proc", () => {
	it.each(TERMS)("moves when only %s moves", (term) => {
		const before = groupIo(7, procWith(NOTHING));
		const after = groupIo(
			7,
			procWith({ ...NOTHING, [term]: NOTHING[term] + 1 }),
		);

		expect(before, "the group is read").toBeDefined();
		expect(after, `${term} counts as work`).not.toBe(before);
	});

	it("counts only its own group's processes", () => {
		const proc = procWith(NOTHING);

		expect(groupIo(9, proc), "the other group is read").toBeDefined();
		expect(groupIo(7, proc)).not.toBe(groupIo(9, proc));
		expect(groupIo(11, proc), "a group with no process").toBeUndefined();
	});
});

describe.runIf(process.platform === "linux")("a process group's work", () => {
	it("moves while its process only computes, reading and writing nothing", async () => {
		// A loop on the shell's own builtins makes no read or write, so
		// only its processor ticks can say it works, as git compressing
		// deltas does. It makes its marker once, just before the loop, and
		// counts to a bound so that an orphan of it ends by itself.
		const folder = mkdtempSync(join(tmpdir(), "group-io-"));
		folders.push(folder);
		const looping = join(folder, "looping");
		const child = spawn(
			"sh",
			[
				"-c",
				`: > "$1"; i=0; while [ $i -lt ${SPIN_TURNS} ]; do i=$((i+1)); done`,
				"sh",
				looping,
			],
			{ detached: true, stdio: "ignore" },
		);
		const pid = child.pid;
		if (pid === undefined) throw new Error("the shell never started");
		started.push(pid);
		// Starting reads its libraries and faults in pages, which would move
		// the figure without a tick, so it is first read only once its
		// marker says it has reached its loop, and everything but its ticks
		// has then held still between two looks.
		let before: string | undefined;
		await until("the spinning shell to reach its loop and settle", () => {
			const now = existsSync(looping) ? untickedOf(pid) : undefined;
			const same = now !== undefined && now === before;
			before = now;
			return same;
		});
		const first = groupIo(pid);

		expect(first, "the group is read").toBeDefined();
		// A shell that has ended reads as no figure at all, which is not a
		// move: only a live group's figure moving passes.
		await until(
			"the spinning shell's figure to move",
			() => {
				const now = groupIo(pid);
				return now !== undefined && now !== first;
			},
			MOVES_WITHIN_MS,
		);
	});

	it("stays still while its process only sleeps, as a git waiting on a dead network does", async () => {
		const child = spawn("sleep", ["30"], { detached: true, stdio: "ignore" });
		const pid = child.pid;
		if (pid === undefined) throw new Error("sleep never started");
		started.push(pid);
		// Starting moves it, loading its libraries and faulting in pages,
		// so it is read once the kernel says it sleeps, which it does only
		// in its wait, and once two readings then agree.
		let last: number | undefined;
		await until("the sleeping process's figure to settle", () => {
			const now = stateOf(pid) === "S" ? groupIo(pid) : undefined;
			const same = now !== undefined && now === last;
			last = now;
			return same;
		});
		await quietFor(STILL_FOR_MS);

		expect(groupIo(pid), "a sleep does nothing").toBe(last);
	});

	it("gives nothing for a group with no process", () => {
		// No pid reaches this, which is far past any kernel's limit.
		expect(groupIo(2 ** 30)).toBeUndefined();
	});
});
