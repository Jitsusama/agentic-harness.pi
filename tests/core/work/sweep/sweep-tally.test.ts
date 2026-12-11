/**
 * A sweep's tally of where its reads went: calls, time and megabytes
 * by step, counted from what the run's own cgroup says and changing
 * nothing the sweep does.
 */

import { expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import {
	aloneInCgroup,
	cgroupReads,
	createTally,
	stepOf,
	talliedExec,
} from "../../../../lib/core/work/sweep-tally.ts";

const MB = 1024 * 1024;

/**
 * A machine whose clock and bytes read a case moves by hand. Both
 * start past nought, as a real run's do: the kernel counts from the
 * cgroup's start, and the program read its own modules before a sweep.
 */
function machine() {
	const at = { now: 5000, read: 100 * MB };
	return {
		at,
		reads: { clock: () => at.now, readBytes: () => at.read },
	};
}

it("says each step's calls, seconds and megabytes, the heaviest reader first, and what no step read", async () => {
	const { at, reads } = machine();
	const tally = createTally(reads);

	await tally.around("git for-each-ref", async () => {
		at.now += 500;
	});
	await tally.around("git status", async () => {
		at.now += 2000;
		at.read += 5 * MB;
	});
	// Read between steps: the quests' files, say.
	at.read += 7 * MB;
	await tally.around("git status", async () => {
		at.now += 1000;
		at.read += 1 * MB;
	});

	expect(tally.said()).toBe(
		"its reads by step: git status 2 calls 3.0 s 6 MB read; git for-each-ref 1 call 0.5 s 0 MB read; everything else 7 MB read",
	);
});

it("says nothing of a run that ran no step", () => {
	expect(createTally(machine().reads).said()).toBeUndefined();
});

it("says calls and seconds, and that the reads aren't counted, where the machine won't say what was read", async () => {
	let now = 0;
	const tally = createTally({
		clock: () => now,
		readBytes: () => undefined,
	});

	await tally.around("git status", async () => {
		now += 2000;
	});

	expect(tally.said()).toBe(
		"its reads by step: git status 1 call 2.0 s; what they read isn't said, since this run's cgroup keeps no count of it",
	);
});

it("counts a step that threw, and throws what it threw", async () => {
	const { at, reads } = machine();
	const tally = createTally(reads);

	const thrown = await tally
		.around("git status", async () => {
			at.now += 1000;
			at.read += 2 * MB;
			throw new Error("git died");
		})
		.catch((error: unknown) => error);

	expect(thrown).toEqual(new Error("git died"));
	expect(tally.said()).toBe(
		"its reads by step: git status 1 call 1.0 s 2 MB read; everything else 0 MB read",
	);
});

it("says so where steps ran beside each other, since what they read can't be told apart", async () => {
	const { at, reads } = machine();
	const tally = createTally(reads);
	let first = () => {};
	const one = tally.around(
		"git status",
		() =>
			new Promise<void>((resolve) => {
				first = resolve;
			}),
	);
	await tally.around("git stash", async () => {
		at.now += 1000;
		at.read += 3 * MB;
	});
	first();
	await one;

	expect(tally.said()).toBe(
		"its reads by step: git status 1 call 1.0 s 3 MB read; git stash 1 call 1.0 s 3 MB read; everything else 0 MB read; 2 calls ran beside another, so what they read is counted in each",
	);
});

it("names the eight heaviest steps and sums the rest", async () => {
	const { at, reads } = machine();
	const tally = createTally(reads);
	for (let step = 1; step <= 10; step++) {
		await tally.around(`git step-${step}`, async () => {
			at.now += 100;
			at.read += step * MB;
		});
	}

	const said = tally.said() ?? "";

	expect(said.split("; ").slice(0, 2)).toEqual([
		"its reads by step: git step-10 1 call 0.1 s 10 MB read",
		"git step-9 1 call 0.1 s 9 MB read",
	]);
	expect(said.split("; ").slice(8)).toEqual([
		"2 more steps 2 calls 0.2 s 3 MB read",
		"everything else 0 MB read",
	]);
});

it("names a git call by its subcommand, past where it runs and what it sets", () => {
	expect(
		stepOf("git", ["-c", "core.hooksPath=/dev/null", "-C", "/t/a", "status"]),
	).toBe("git status");
	// As a sweep asks a tree's status: flags of git's own before it.
	expect(
		stepOf("git", [
			"-C",
			"/t/a",
			"-c",
			"core.fsmonitor=false",
			"--no-optional-locks",
			"status",
			"--porcelain",
		]),
	).toBe("git status");
	expect(stepOf("git", ["--version"])).toBe("git");
	expect(stepOf("git", ["-C"])).toBe("git");
	expect(stepOf("gh", ["api", "/user"])).toBe("gh");
	expect(stepOf("/tmp/a tool\n", [])).toBe("other");
	// A subcommand is a word of git's; anything else is not said back.
	expect(stepOf("git", ["-C", "/t/a", "sta\ntus; rm"])).toBe("git");
});

it("runs each command as it was asked and counts it under its step", async () => {
	const { at, reads } = machine();
	const tally = createTally(reads);
	const asked: string[][] = [];
	const exec: Exec = async (command, args) => {
		asked.push([command, ...args]);
		at.now += 300;
		at.read += 4 * MB;
		return { code: 3, stdout: "out", stderr: "err" };
	};

	const answer = await talliedExec(exec, tally)("git", ["-C", "/t", "status"]);

	expect(answer).toEqual({ code: 3, stdout: "out", stderr: "err" });
	expect(asked).toEqual([["git", "-C", "/t", "status"]]);
	expect(tally.said()).toBe(
		"its reads by step: git status 1 call 0.3 s 4 MB read; everything else 0 MB read",
	);
});

/** A cgroup's io.stat as the kernel would say it, for the sweep's unit. */
const unit = (stat: string): Record<string, string> => ({
	"/proc/self/cgroup": "0::/user.slice/sweep.service\n",
	"/sys/fs/cgroup/user.slice/sweep.service/io.stat": stat,
});

it("reads what this process's cgroup has read off every disk", () => {
	const files = unit(
		"259:0 rbytes=1048576 wbytes=9 rios=3 wios=1 dbytes=0 dios=0\n" +
			"259:3 rbytes=2097152 wbytes=0 rios=5 wios=0 dbytes=0 dios=0\n",
	);
	const reads = cgroupReads({
		text: (path) => files[path],
		stacked: () => false,
	});

	expect(reads.readBytes()).toBe(3 * MB);
});

// One machine's unit listed a read of 21.5 GB under its drive and
// again under the encrypted device on it, and a sum said 45 GB.
it("counts a read once where a device sits on the drive that is listed beside it", () => {
	const files = unit(
		"259:0 rbytes=2097152 wbytes=9 rios=3 wios=1 dbytes=0 dios=0 cost.usage=6\n" +
			"254:0 rbytes=2097152 wbytes=9 rios=3 wios=1 dbytes=0 dios=0\n",
	);
	const asked: string[] = [];
	const reads = cgroupReads({
		text: (path) => files[path],
		stacked: (device) => {
			asked.push(device);
			return device === "254:0";
		},
	});

	expect(reads.readBytes()).toBe(2 * MB);
	expect(asked).toEqual(["259:0", "254:0"]);
});

it("counts a device that sits on another where no drive under it is listed", () => {
	const files = unit("254:0 rbytes=2097152 wbytes=9 rios=3 wios=1\n");
	const reads = cgroupReads({
		text: (path) => files[path],
		stacked: () => true,
	});

	expect(reads.readBytes()).toBe(2 * MB);
});

it("asks of no device whose name isn't two numbers", () => {
	const files = unit("../../etc rbytes=1048576\n8:0 rbytes=1048576\n");
	const asked: string[] = [];
	const reads = cgroupReads({
		text: (path) => files[path],
		stacked: (device) => {
			asked.push(device);
			return false;
		},
	});

	expect(reads.readBytes()).toBe(1 * MB);
	expect(asked).toEqual(["8:0"]);
});

it("says nothing was read where the cgroup can't be found or its counts can't be read", () => {
	const stacked = () => false;
	expect(
		cgroupReads({ text: () => undefined, stacked }).readBytes(),
	).toBeUndefined();
	const named = cgroupReads({
		text: (path) => (path === "/proc/self/cgroup" ? "0::/a\n" : undefined),
		stacked,
	});
	expect(named.readBytes()).toBeUndefined();
	// The root's count is every cgroup's below it, not this run's.
	const root = cgroupReads({
		text: (path) =>
			path === "/proc/self/cgroup" ? "0::/\n" : "8:0 rbytes=1048576\n",
		stacked,
	});
	expect(root.readBytes()).toBeUndefined();
	// A cgroup the kernel names by a path that climbs is never joined.
	const climbing = cgroupReads({
		text: (path) => (path === "/proc/self/cgroup" ? "0::/../../etc\n" : "1"),
		stacked,
	});
	expect(climbing.readBytes()).toBeUndefined();
});

/** A cgroup's members and who started each, as the kernel would say. */
const members = (
	procs: string,
	starters: Record<number, string> = {},
): Record<string, string> => ({
	"/proc/self/cgroup": "0::/user.slice/sweep.service\n",
	// The runner's own line reads the same under either of its names.
	"/proc/self/stat": starters[100] ?? "100 (node) S 95 100 100 0 -1 4194304",
	"/sys/fs/cgroup/user.slice/sweep.service/cgroup.procs": procs,
	"/sys/fs/cgroup/user.slice/sweep.service/cgroup.stat":
		"nr_descendants 0\nnr_dying_descendants 0\n",
	...Object.fromEntries(
		Object.entries(starters).map(([pid, stat]) => [`/proc/${pid}/stat`, stat]),
	),
});

it("holds its cgroup alone where it is the one process in it", () => {
	const files = members("100\n");

	expect(
		aloneInCgroup({ text: (path) => files[path] }),
		"a unit that starts the runner itself",
	).toBe(true);
});

it("holds it alone beside the processes that started it", () => {
	// A unit that starts a script that starts the runner: the name a
	// process gives itself may hold spaces and brackets.
	const files = members("90\n95\n100\n", {
		100: "100 (node) S 95 100 100 0 -1 4194304",
		95: "95 (a b) c) S 90 95 95 0 -1 4194304",
		90: "90 (sh) S 1 90 90 0 -1 4194304",
	});

	expect(
		aloneInCgroup({ text: (path) => files[path] }),
		"each other member started it",
	).toBe(true);
});

it("holds it alone beside what it started itself, however far down", () => {
	// Asked again as a run ends, its own git may still be there.
	const files = members("90\n100\n200\n201\n", {
		100: "100 (node) S 90 100 100 0 -1 4194304",
		90: "90 (sh) S 1 90 90 0 -1 4194304",
		200: "200 (git) S 100 100 100 0 -1 4194304",
		201: "201 (git) R 200 100 100 0 -1 4194304",
	});

	expect(
		aloneInCgroup({ text: (path) => files[path] }),
		"a child of the run and a child of that",
	).toBe(true);
});

it("does not hold alone a cgroup with cgroups below it", () => {
	// The kernel's count of reads takes in every cgroup below, and the
	// list of members names only the cgroup's own.
	const stat = "/sys/fs/cgroup/user.slice/sweep.service/cgroup.stat";
	const below: Record<string, string> = {
		...members("100\n"),
		[stat]: "nr_descendants 1\n",
	};
	const unsaid = members("100\n");
	delete unsaid[stat];

	expect(
		aloneInCgroup({ text: (path) => below[path] }),
		"one cgroup below it",
	).toBe(false);
	expect(
		aloneInCgroup({ text: (path) => unsaid[path] }),
		"no count of the cgroups below it",
	).toBe(false);
});

it("does not hold alone a cgroup with a member it can't name", () => {
	// The kernel lists a member of another process namespace as 0, and
	// gives 0 as the starter of a namespace's first process.
	const foreign = members("0\n100\n", {
		100: "100 (node) S 0 100 100 0 -1 4194304",
	});
	const selfless: Record<string, string> = {
		...members("0\n"),
		"/proc/self/stat": "",
	};

	expect(
		aloneInCgroup({ text: (path) => foreign[path] }),
		"a member of another namespace",
	).toBe(false);
	expect(
		aloneInCgroup({ text: (path) => selfless[path] }),
		"a run that can't read its own id",
	).toBe(false);
});

it("follows starters only so far, either way", () => {
	// A chain of forty: 100 started by 99, down to 61 started by 60.
	const chain: Record<number, string> = {};
	for (let pid = 100; pid > 60; pid--) {
		chain[pid] = `${pid} (sh) S ${pid - 1} ${pid} ${pid} 0 -1 4194304`;
	}
	const above = members("60\n100\n", chain);
	// The run is 60 here, and 100 a far descendant of it.
	const beneath: Record<string, string> = {
		...members("60\n100\n", chain),
		"/proc/self/stat": "60 (node) S 1 60 60 0 -1 4194304",
	};

	expect(
		aloneInCgroup({ text: (path) => above[path] }),
		"a starter forty above the run",
	).toBe(false);
	expect(
		aloneInCgroup({ text: (path) => beneath[path] }),
		"a process forty below the run",
	).toBe(false);
});

it("does not hold alone a cgroup with a process that didn't start it", () => {
	// A shell's cgroup, or a host's: what else runs there reads too.
	const files = members("90\n100\n777\n", {
		100: "100 (node) S 90 100 100 0 -1 4194304",
		90: "90 (bash) S 1 90 90 0 -1 4194304",
		777: "777 (rg) R 90 777 90 0 -1 4194304",
	});

	expect(
		aloneInCgroup({ text: (path) => files[path] }),
		"a sibling under the same shell",
	).toBe(false);
});

it("does not hold alone a cgroup it can't tell, read or find itself in", () => {
	const none = aloneInCgroup({ text: () => undefined });
	expect(none, "no cgroup said").toBe(false);
	const root = aloneInCgroup({
		text: (path) => (path === "/proc/self/cgroup" ? "0::/\n" : "100\n"),
	});
	expect(root, "the root, which holds every process").toBe(false);
	const unread = members("100\n");
	delete unread["/sys/fs/cgroup/user.slice/sweep.service/cgroup.procs"];
	expect(
		aloneInCgroup({ text: (path) => unread[path] }),
		"members that can't be read",
	).toBe(false);
	const elsewhere = members("90\n");
	expect(
		aloneInCgroup({ text: (path) => elsewhere[path] }),
		"a list that doesn't hold this process",
	).toBe(false);
	const unknown = members("90\n100\n");
	expect(
		aloneInCgroup({ text: (path) => unknown[path] }),
		"a member whose starter can't be read",
	).toBe(false);
});
