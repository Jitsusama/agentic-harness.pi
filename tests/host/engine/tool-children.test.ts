/**
 * Reaping a conversation's tool children: only processes carrying its marker
 * die, each by its whole group, never the host or a process in the host's
 * own group beyond the marked one; what a dead host under the key left dies
 * at the next start, and a live host's never does; reading the table leaves
 * the host's loop free for its other conversations; and on Linux, a real
 * detached shell and its descendant are gone after one reap.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	CONVERSATION_MARKER,
	callsLeftRunning,
	conversationMarker,
	linuxProcessTable,
	markAsOwner,
	marked,
	markedByConversation,
	NO_PROC_NOTICE,
	ownerMark,
	type ProcessTable,
	parseEnviron,
	parseGroup,
	parseStarted,
	readsProcesses,
	reapLeftBehind,
	reapToolChildren,
} from "../../../host/engine/tool-children.ts";
import { CALL_VARIABLE } from "../../../lib/internal/shell/reap.ts";

/** Calls handed on: none by mark, and the groups named. */
function groupsCarried(...groups: number[]) {
	return { marks: new Set<string>(), groups: new Set(groups) };
}

interface FakeProcess {
	group: number;
	env: Record<string, string>;
	/** When it started, in ticks; 0 unless a case says. */
	started?: number;
	/** Its cgroup, or unreadable unless a case says. */
	cgroup?: string;
}

/** A cgroup under the account's user manager. */
const USER = "/user.slice/user-1000.slice/user@1000.service";

/** The host's own cgroup, the work slice's and one moved out on purpose. */
const IN_HOST = `${USER}/background.slice/pi-host.service`;
const IN_WORK = `${USER}/jobs.slice/jobs.service`;
const MOVED_OUT = `${USER}/background.slice/demo-tunnels-8.scope`;

/** The host the fake table's processes ran under: pid 1, started at tick 0. */
const HOST = { key: "test-host", mark: "1:0" };

function fakeTable(
	processes: Record<number, FakeProcess>,
	self = 1,
): ProcessTable & {
	killed: string[];
	read: number[];
	start(pid: number, p: FakeProcess): void;
} {
	const live = new Map(
		Object.entries(processes).map(([pid, p]) => [Number(pid), p]),
	);
	const killed: string[] = [];
	const read: number[] = [];
	return {
		self,
		killed,
		read,
		start: (pid, p) => {
			live.set(pid, p);
		},
		pids: () => [...live.keys()],
		environ: async (pid) => {
			read.push(pid);
			return live.get(pid)?.env;
		},
		group: (pid) => live.get(pid)?.group,
		cgroup: (pid) => live.get(pid)?.cgroup,
		started: (pid) => {
			const found = live.get(pid);
			return found === undefined ? undefined : (found.started ?? 0);
		},
		kill: (target) => {
			if ("group" in target) {
				killed.push(`group ${target.group}`);
				for (const [pid, p] of live)
					if (p.group === target.group) live.delete(pid);
			} else {
				killed.push(`pid ${target.pid}`);
				live.delete(target.pid);
			}
		},
	};
}

describe("reaping a conversation's tool children", () => {
	it("kills the group of each process carrying its marker, once a group", async () => {
		const table = fakeTable({
			1: { group: 1, env: conversationMarker("a", HOST) },
			10: { group: 10, env: conversationMarker("a", HOST) },
			11: { group: 10, env: conversationMarker("a", HOST) },
			20: { group: 20, env: conversationMarker("b", HOST) },
			30: { group: 30, env: {} },
		});
		expect(await reapToolChildren("a", table)).toEqual({
			groups: [10],
			pids: [],
		});
		expect(table.killed, "one kill for the one group").toEqual(["group 10"]);
		expect(
			[...(await table.pids())].sort(),
			"the host, b's child and a stranger live on",
		).toEqual([1, 20, 30]);
	});

	it("kills a marked process in the host's own group alone", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			2: { group: 1, env: {} },
			5: { group: 1, env: conversationMarker("a", HOST) },
		});
		expect(await reapToolChildren("a", table)).toEqual({
			groups: [],
			pids: [5],
		});
		expect(
			[...(await table.pids())].sort(),
			"the host's group otherwise untouched",
		).toEqual([1, 2]);
	});

	it("kills nothing while the host's own group can't be read, as a Mac's ps can fail", async () => {
		const table = fakeTable({
			2: { group: 1, env: {} },
			5: { group: 1, env: conversationMarker("a", HOST) },
			10: { group: 10, env: conversationMarker("a", HOST) },
		});
		expect(await reapToolChildren("a", table)).toEqual({
			groups: [],
			pids: [],
			waited: true,
		});
		expect(table.killed, "nothing, least of all the host's group").toEqual([]);
	});

	it("spares a group handed on to another process, which says its end", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			10: { group: 10, env: conversationMarker("a", HOST) },
			20: { group: 20, env: conversationMarker("a", HOST) },
		});
		expect(await reapToolChildren("a", table, groupsCarried(10))).toEqual({
			groups: [20],
			pids: [],
		});
		expect(
			[...(await table.pids())].sort(),
			"the carried call runs on",
		).toEqual([1, 10]);
	});

	// A record that won't read, for EIO or too many open files, may be a
	// running call's: with no saying whom to spare, the reap waits for the
	// next, rather than end a call that still runs.
	it("kills nothing while some carried call's record won't read", async () => {
		// Pid 7 started at tick 100 no longer runs, so 20 is a dead host's.
		const earlier = { key: "test-host", mark: "7:100" };
		const table = fakeTable({
			1: { group: 1, env: {} },
			10: { group: 10, env: conversationMarker("a", HOST) },
			20: { group: 20, env: conversationMarker("b", earlier) },
		});
		const unread = { ...groupsCarried(), unread: true as const };
		const waited = { groups: [], pids: [], waited: true };
		expect(await reapToolChildren("a", table, unread)).toEqual(waited);
		expect(
			await reapLeftBehind("test-host", table, unread),
			"nor what an earlier host left",
		).toEqual(waited);
		expect(table.killed, "the calls that may run live on").toEqual([]);
		expect(
			(await reapLeftBehind("test-host", table, groupsCarried())).groups,
			"which a whole reading ends",
		).toEqual([20]);
	});

	it("spares what a handed-on call started in a group of its own, as timeout does, by the call's mark", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			10: {
				group: 10,
				env: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
			},
			11: {
				group: 11,
				env: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
			},
			20: {
				group: 20,
				env: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-2" },
			},
		});
		const carried = { marks: new Set(["call-1"]), groups: new Set([10]) };
		expect((await reapToolChildren("a", table, carried)).groups).toEqual([20]);
		expect(
			[...(await table.pids())].sort(),
			"the carried call and what it started run on",
		).toEqual([1, 10, 11]);
	});

	describe("with a process moved out of the host's cgroup and the work slice", () => {
		afterEach(() => {
			vi.unstubAllEnvs();
		});

		it("spares it, kills its group's others one by one, and kills the work slice's group whole", async () => {
			vi.stubEnv("JOBS_CGROUP", "jobs.slice/jobs.service");
			const a = conversationMarker("a", HOST);
			const table = fakeTable({
				1: { group: 1, env: {}, cgroup: IN_HOST },
				10: { group: 10, env: a, cgroup: IN_WORK },
				20: { group: 20, env: a, cgroup: MOVED_OUT },
				30: { group: 30, env: a, cgroup: IN_WORK },
				31: { group: 30, env: a, cgroup: MOVED_OUT },
				40: { group: 40, env: a, cgroup: `${IN_HOST}/child` },
			});
			expect(await reapToolChildren("a", table)).toEqual({
				groups: [10, 40],
				pids: [30],
			});
			expect(
				[...(await table.pids())].sort(),
				"the host and the two moved out live on",
			).toEqual([1, 20, 31]);
		});

		it("kills it where the host's own cgroup can't be read", async () => {
			vi.stubEnv("JOBS_CGROUP", "jobs.slice/jobs.service");
			const table = fakeTable({
				1: { group: 1, env: {} },
				20: {
					group: 20,
					env: conversationMarker("a", HOST),
					cgroup: MOVED_OUT,
				},
			});
			expect((await reapToolChildren("a", table)).groups).toEqual([20]);
		});
	});

	it("names the calls whose processes carry its marker, leaving out what no call started", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			10: {
				group: 10,
				env: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
			},
			11: {
				group: 10,
				env: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
			},
			12: { group: 12, env: conversationMarker("a", HOST) },
			20: {
				group: 20,
				env: { ...conversationMarker("b", HOST), [CALL_VARIABLE]: "call-2" },
			},
		});
		expect([...(await callsLeftRunning("a", table))]).toEqual(["call-1"]);
		expect(table.killed, "naming them kills nothing").toEqual([]);
	});

	it("leaves out a call still carried to the next host, and the call the host itself runs in", async () => {
		vi.stubEnv(CALL_VARIABLE, "host-call");
		try {
			const table = fakeTable({
				1: { group: 1, env: {} },
				10: {
					group: 10,
					env: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "ended" },
				},
				11: {
					group: 11,
					env: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "carried" },
				},
				12: {
					group: 12,
					env: {
						...conversationMarker("a", HOST),
						[CALL_VARIABLE]: "host-call",
					},
				},
			});
			const carried = {
				marks: new Set(["carried"]),
				groups: new Set<number>(),
			};
			expect([...(await callsLeftRunning("a", table, carried))]).toEqual([
				"ended",
			]);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("spares by its call's mark what a park kept, killing the rest of the conversation's", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			10: {
				group: 10,
				env: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
			},
			12: { group: 12, env: conversationMarker("a", HOST) },
		});
		const spared = { marks: new Set(["call-1"]), groups: new Set<number>() };
		expect(await reapToolChildren("a", table, spared)).toEqual({
			groups: [12],
			pids: [],
		});
	});

	it("ends a kept process's unmarked sibling alone, never their shared group", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			10: {
				group: 10,
				env: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
			},
			11: { group: 10, env: conversationMarker("a", HOST) },
		});
		const spared = { marks: new Set(["call-1"]), groups: new Set<number>() };
		expect(await reapToolChildren("a", table, spared)).toEqual({
			groups: [],
			pids: [11],
		});
		expect([...(await table.pids())].sort(), "the kept one lives on").toEqual([
			1, 10,
		]);
	});

	it("answers nothing when no process carries the marker", async () => {
		const table = fakeTable({ 1: { group: 1, env: {} } });
		expect(await reapToolChildren("a", table)).toEqual({
			groups: [],
			pids: [],
		});
		expect(table.killed).toEqual([]);
	});

	describe("at a start, from one reading of the table", () => {
		it("names each conversation's marked processes, reading each environment once", async () => {
			const table = fakeTable({
				1: { group: 1, env: conversationMarker("a", HOST) },
				10: { group: 10, env: conversationMarker("a", HOST) },
				11: { group: 10, env: conversationMarker("a", HOST) },
				20: { group: 20, env: conversationMarker("b", HOST) },
				30: { group: 30, env: {} },
			});
			const scan = await markedByConversation(table);
			expect(scan.get("a"), "never the host itself").toEqual([10, 11]);
			expect(scan.get("b")).toEqual([20]);
			expect(scan.size, "a stranger names none").toBe(2);
			expect(
				[...table.read].sort((a, b) => a - b),
				"every process read once",
			).toEqual([10, 11, 20, 30]);
		});

		it("reads only the processes the scan named for it, and kills them", async () => {
			const table = fakeTable({
				1: { group: 1, env: {} },
				10: { group: 10, env: conversationMarker("a", HOST) },
				20: { group: 20, env: conversationMarker("b", HOST) },
				30: { group: 30, env: {} },
			});
			expect(await reapToolChildren("b", table, undefined, [20])).toEqual({
				groups: [20],
				pids: [],
			});
			expect(table.killed).toEqual(["group 20"]);
			expect(
				table.read[0],
				"its first look reads only what the scan named",
			).toBe(20);
		});

		it("reads nothing more when the scan named nothing for it", async () => {
			const table = fakeTable({
				1: { group: 1, env: {} },
				20: { group: 20, env: conversationMarker("b", HOST) },
				30: { group: 30, env: {} },
			});
			expect(await reapToolChildren("a", table, undefined, [])).toEqual({
				groups: [],
				pids: [],
			});
			expect(table.read, "no environment read").toEqual([]);
		});

		it("looks over the whole table again once it killed, for a child forked meanwhile", async () => {
			const table = fakeTable({
				1: { group: 1, env: {} },
				10: { group: 10, env: conversationMarker("a", HOST) },
			});
			const kill = table.kill;
			let forked = false;
			table.kill = (target) => {
				kill(target);
				// A child it forked into a group of its own as the kill went out.
				if (!forked)
					table.start(40, { group: 40, env: conversationMarker("a", HOST) });
				forked = true;
			};
			expect(await reapToolChildren("a", table, undefined, [10])).toEqual({
				groups: [10, 40],
				pids: [],
			});
		});
	});

	it("reads /proc's environ and stat lines, a command with spaces and parentheses included", () => {
		expect(parseEnviron(`A=1\0${CONVERSATION_MARKER}=x=y\0\0`)).toEqual({
			A: "1",
			[CONVERSATION_MARKER]: "x=y",
		});
		expect(parseGroup("4242 (a (weird) cmd) S 1 4240 4240 0 -1")).toBe(4240);
		expect(parseGroup("garbage")).toBeUndefined();
		expect(
			parseStarted(
				"4242 (a (weird) cmd) S 1 4240 4240 0 -1 4194560 1 0 0 0 5 2 0 0 20 0 1 0 987654 1000",
			),
		).toBe(987654);
		expect(parseStarted("4242 (cmd) S 1")).toBeUndefined();
	});
});

describe("reaping what a dead host left behind", () => {
	/** An earlier host's mark: pid 7, started at tick 100. */
	const EARLIER = { key: "test-host", mark: "7:100" };

	it("kills what a host under the key that no longer runs left, whichever conversation it was for", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			10: { group: 10, env: conversationMarker("held", EARLIER) },
			20: { group: 20, env: conversationMarker("closing", EARLIER) },
		});
		expect(await reapLeftBehind("test-host", table)).toEqual({
			groups: [10, 20],
			pids: [],
		});
	});

	it("spares what it left that was released to plain pi with its commands", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			10: { group: 10, env: conversationMarker("released", EARLIER) },
			20: { group: 20, env: conversationMarker("held", EARLIER) },
		});
		expect(
			(await reapLeftBehind("test-host", table, groupsCarried(10))).groups,
		).toEqual([20]);
	});

	it("spares what it left of a conversation a child host is starting for", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			10: { group: 10, env: conversationMarker("starting", EARLIER) },
			20: { group: 20, env: conversationMarker("unheld", EARLIER) },
		});
		const reaped = await reapLeftBehind(
			"test-host",
			table,
			groupsCarried(),
			(sessionId) => sessionId === "starting",
		);
		expect(reaped.groups).toEqual([20]);
	});

	it("takes a reused pid for a host that no longer runs", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			7: { group: 7, env: {}, started: 555 },
			10: { group: 10, env: conversationMarker("a", EARLIER) },
		});
		expect((await reapLeftBehind("test-host", table)).groups).toEqual([10]);
	});

	it("leaves what a live host started, and what another key's host started", async () => {
		const table = fakeTable({
			1: { group: 1, env: {} },
			7: { group: 7, env: {}, started: 100 },
			10: { group: 10, env: conversationMarker("a", EARLIER) },
			20: {
				group: 20,
				env: conversationMarker("b", { key: "other", mark: "9:1" }),
			},
			30: { group: 30, env: { PI_HOST_CONVERSATION: "before owners" } },
		});
		expect(await reapLeftBehind("test-host", table)).toEqual({
			groups: [],
			pids: [],
		});
		expect(table.killed).toEqual([]);
	});

	it("spares what it moved out of its cgroup and the work slice, at the next host's start", async () => {
		vi.stubEnv("JOBS_CGROUP", "jobs.slice/jobs.service");
		try {
			const table = fakeTable({
				1: { group: 1, env: {}, cgroup: IN_HOST },
				10: {
					group: 10,
					env: conversationMarker("a", EARLIER),
					cgroup: IN_WORK,
				},
				20: {
					group: 20,
					env: conversationMarker("a", EARLIER),
					cgroup: MOVED_OUT,
				},
			});
			expect((await reapLeftBehind("test-host", table)).groups).toEqual([10]);
			expect([...(await table.pids())].sort(), "the tunnel lives on").toEqual([
				1, 20,
			]);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("marks this process as an owner by its pid and start", () => {
		const table = fakeTable({ 1: { group: 1, env: {}, started: 42 } });
		expect(ownerMark(table)).toBe("1:42");
	});
});

describe("reading the process table", () => {
	/** How many processes the made-up table holds: a busy machine has thousands. */
	const PROCESSES = 300;
	let root: string | undefined;
	afterEach(() => {
		if (root) rmSync(root, { recursive: true, force: true });
	});

	/** A /proc-shaped folder of processes, none carrying a marker. */
	function madeUpProc(): string {
		const made = mkdtempSync(join(tmpdir(), "tool-children-proc-"));
		for (let pid = 100; pid < 100 + PROCESSES; pid += 1) {
			const folder = join(made, String(pid));
			mkdirSync(folder);
			writeFileSync(join(folder, "environ"), "HOME=/home/x\0PATH=/bin\0");
			writeFileSync(
				join(folder, "stat"),
				`${pid} (sh) S 1 ${pid} ${pid} 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 5 1000`,
			);
		}
		return made;
	}

	/** A /proc that is not there: a fresh folder's child that is never made. */
	function noProc(): string {
		root = mkdtempSync(join(tmpdir(), "tool-children-no-proc-"));
		return join(root, "proc");
	}

	it("lists no process and reaps nothing where there is no /proc, as on a Mac", async () => {
		const table = linuxProcessTable(noProc());
		expect(table.pids()).toEqual([]);
		expect(await reapToolChildren("a", table)).toEqual({
			groups: [],
			pids: [],
		});
		expect(readsProcesses(table), "it reads no process there").toBe(false);
	});

	it("marks the host as an owner where there is no /proc, the same mark each time, led by its pid", () => {
		const table = linuxProcessTable(noProc());
		const mark = ownerMark(table);
		expect(mark, "the pid a reap keys on, then a number").toMatch(
			new RegExp(`^${process.pid}:\\d+$`),
		);
		expect(ownerMark(table), "every conversation carries one owner").toBe(mark);
	});

	it("says once as the host starts where there is no /proc that nothing is ever ended", () => {
		const report = vi.fn();
		markAsOwner(report, linuxProcessTable(noProc()));
		expect(report).toHaveBeenCalledExactlyOnceWith(NO_PROC_NOTICE);
		expect(NO_PROC_NOTICE, "the notice says what it costs").toMatch(
			/^This machine has no \/proc, and no ps that reads this process, so no conversation's tool processes are ever ended/,
		);
	});

	it("says nothing as the host starts where /proc lists it", () => {
		const report = vi.fn();
		const table = fakeTable({ 7: { group: 7, env: {}, started: 42 } }, 7);
		expect(markAsOwner(report, table)).toBe("7:42");
		expect(report).not.toHaveBeenCalled();
	});

	it("refuses an owner mark where /proc is there but empty, as an unmounted one on Linux", () => {
		root = mkdtempSync(join(tmpdir(), "tool-children-empty-proc-"));
		const table = linuxProcessTable(root);
		expect(readsProcesses(table), "an empty /proc is still one").toBe(true);
		expect(() => ownerMark(table)).toThrow(
			"The host cannot read when its own process started",
		);
	});

	it("refuses an owner mark where the table lists processes but not this one", () => {
		root = madeUpProc();
		expect(() => ownerMark(linuxProcessTable(root))).toThrow(
			"The host cannot read when its own process started",
		);
	});

	it("fails to list where /proc is something other than a folder", () => {
		root = mkdtempSync(join(tmpdir(), "tool-children-proc-file-"));
		const file = join(root, "proc");
		writeFileSync(file, "");
		expect(() => linuxProcessTable(file).pids()).toThrow(/ENOTDIR/);
	});

	// Only a /proc that is not there at all is a machine without one.
	it("refuses to call a /proc it can't reach for any other reason absent", () => {
		root = mkdtempSync(join(tmpdir(), "tool-children-proc-under-file-"));
		const file = join(root, "file");
		writeFileSync(file, "");
		const table = linuxProcessTable(join(file, "proc"));
		expect(() => readsProcesses(table)).toThrow(/ENOTDIR/);
		expect(() => markAsOwner(vi.fn(), table)).toThrow(/ENOTDIR/);
	});

	it("reads processes where /proc lists them", () => {
		root = madeUpProc();
		expect(
			readsProcesses(linuxProcessTable(root)),
			"it reads the processes listed",
		).toBe(true);
	});

	it("leaves the host's loop free to serve its other conversations while it reads", async () => {
		root = madeUpProc();
		let servedMeanwhile = false;
		setImmediate(() => {
			servedMeanwhile = true;
		});
		const reaped = await reapToolChildren("a", linuxProcessTable(root));
		expect(reaped).toEqual({ groups: [], pids: [] });
		expect(
			servedMeanwhile,
			"the loop ran something else before the reading ended",
		).toBe(true);
	});

	it("answers an environment only where it mentions what is sought, and reaping checks it exactly", async () => {
		root = madeUpProc();
		const table = linuxProcessTable(root);
		expect(await table.environ(100, "HOME=/home")).toEqual({
			HOME: "/home/x",
			PATH: "/bin",
		});
		expect(await table.environ(100, `${CONVERSATION_MARKER}=a`)).toBe(
			undefined,
		);
		expect(await table.environ(100)).toEqual({
			HOME: "/home/x",
			PATH: "/bin",
		});
		expect(await table.environ(99_999), "no such process").toBe(undefined);
		// "a" is how "ab" begins, so the text matches and the parse must not.
		writeFileSync(join(root, "101", "environ"), `${CONVERSATION_MARKER}=ab\0`);
		expect(await marked("a", table)).toEqual([]);
		expect(await marked("ab", table)).toEqual([101]);
	});
});

describe.runIf(process.platform === "linux")("reaping real processes", () => {
	let child: ChildProcess | undefined;
	afterEach(() => {
		if (child?.pid) {
			try {
				process.kill(-child.pid, "SIGKILL");
			} catch {
				// Already reaped, as the test expects.
			}
		}
		child?.stdio[3]?.destroy();
	});

	it("ends a detached shell and the subshell it started", async () => {
		const id = `reap-${process.pid}-${Date.now()}`;
		const shell = spawnPair({
			PATH: process.env.PATH,
			...conversationMarker(id, { key: id, mark: ownerMark() }),
		});
		child = shell.child;
		await shell.started;
		expect(await markedCount(id), "the shell and its subshell").toBe(PAIR);
		const reaped = await reapToolChildren(id);
		expect(reaped.groups, "the shell's own group").toEqual([child.pid]);
		await shell.gone;
		expect(await markedCount(id), "none left").toBe(0);
	});

	it("ends what a host under the key that no longer runs left, by its group", async () => {
		const id = `left-${process.pid}-${Date.now()}`;
		// This pid, but a start no running process has: a host gone, its pid since reused.
		const gone = { key: id, mark: `${process.pid}:0` };
		const shell = spawnPair({
			PATH: process.env.PATH,
			...conversationMarker(id, gone),
		});
		child = shell.child;
		await shell.started;
		expect(await markedCount(id), "the shell and its subshell").toBe(PAIR);
		expect(
			(await reapLeftBehind(`${id}-other`)).groups,
			"another key's start leaves it",
		).toEqual([]);
		expect((await reapLeftBehind(id)).groups).toEqual([child.pid]);
		await shell.gone;
		expect(await markedCount(id), "none left").toBe(0);
	});
});

/**
 * The pair a detached shell is: it and a subshell it forks, neither ever
 * exec'ing, so each carries the marker it was forked with until it dies.
 * Each says a line once it runs, then blocks on a builtin read of a pipe
 * this test holds and never writes. `started` is both lines; `gone` is
 * their output's end, once both have exited, which a process does after
 * letting go of its memory and so of the environment its marker is read
 * from. A reap that leaves either alive never ends the output, and the
 * test fails at its timeout.
 */
function spawnPair(env: NodeJS.ProcessEnv): {
	child: ChildProcess;
	started: Promise<void>;
	gone: Promise<void>;
} {
	const child = spawn("sh", ["-c", "(echo; read x <&3) & echo; read x <&3"], {
		detached: true,
		stdio: ["ignore", "pipe", "ignore", "pipe"],
		env,
	});
	const output = child.stdout;
	if (output === null) throw new Error("the shell has no output");
	let said = "";
	const started = new Promise<void>((resolve) => {
		const hear = (chunk: Buffer) => {
			said += chunk.toString();
			if (said.split("\n").length > PAIR) {
				output.off("data", hear);
				output.resume();
				resolve();
			}
		};
		output.on("data", hear);
	});
	const gone = new Promise<void>((resolve) => output.once("end", resolve));
	return { child, started, gone };
}

/** The shell and its subshell. */
const PAIR = 2;

/** How many processes carry the marker now. */
async function markedCount(id: string): Promise<number> {
	return (await marked(id, linuxProcessTable())).length;
}
