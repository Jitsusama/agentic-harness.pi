/**
 * The processes a reader sees counted in a pid namespace below its own:
 * what one status says, and what one reading of /proc lists.
 */
import { describe, expect, it } from "vitest";
import {
	innermostPid,
	type NestedReads,
	nestedFromProc,
} from "../../../../lib/internal/process/nested.ts";

const HERE = "pid:[4026531836]";
const SEAT = "pid:[4026533008]";
const BOOT_SECONDS = 1_700_000_000;

/** A status as a reader above sees it, the process counting itself as each of `pids`. */
function status(...pids: number[]): string {
	const counted = pids.join("\t");
	return `Name:\tnode\nPid:\t${pids[0]}\nNStgid:\t${counted}\nNSpid:\t${counted}\nNSpgid:\t${counted}\n`;
}

/** An error as the kernel gives it for a file that won't read. */
function refused(code: string): Error {
	return Object.assign(new Error(code), { code });
}

interface Listed {
	/** Its status, or the code its read fails with. */
	readonly status: string | Error;
	/** Its start in ticks. */
	readonly ticks: number;
	/** Its namespace, or the code its link fails with. */
	readonly space: string | Error;
}

/** A /proc holding `processes` by pid, and every path read from it. */
function proc(processes: Record<number, Listed>): {
	reads: NestedReads;
	read: string[];
} {
	const read: string[] = [];
	const of = (path: string): Listed => {
		const one = processes[Number(path.split("/")[2])];
		if (one === undefined) throw refused("ENOENT");
		return one;
	};
	const said = <T>(what: T | Error): T => {
		if (what instanceof Error) throw what;
		return what;
	};
	return {
		read,
		reads: {
			list: () => [...Object.keys(processes), "self", "stat", "uptime"],
			text: (path) => {
				read.push(path);
				if (path === "/proc/stat") return `cpu 1 2 3\nbtime ${BOOT_SECONDS}\n`;
				const one = of(path);
				return path.endsWith("/status") ? said(one.status) : String(one.ticks);
			},
			link: (path) => said(of(path).space),
			ticksOf: (stat) => Number(stat),
			ticksPerSecond: 100,
			now: () => 42,
		},
	};
}

describe("the pid a process counts itself as", () => {
	it("is the last one its status names, to a reader above it", () => {
		expect(innermostPid(status(464_374, 2))).toBe(2);
		expect(innermostPid(status(464_374, 31, 2))).toBe(2);
	});

	it("is nothing for a process counted where the reader is", () => {
		expect(innermostPid(status(464_374))).toBeUndefined();
	});

	it("is nothing where the kernel doesn't say", () => {
		expect(innermostPid("Name:\tnode\nPid:\t12\n")).toBeUndefined();
		expect(innermostPid("NSpid:\t12\tx\n")).toBeUndefined();
	});
});

describe("one reading of the processes counted below a reader", () => {
	it("names each by the pid it counts itself as, its start and its namespace", () => {
		const { reads } = proc({
			464374: { status: status(464_374, 2), ticks: 500, space: SEAT },
		});

		expect(nestedFromProc(HERE, reads)).toEqual({
			began: 42,
			whole: false,
			processes: [
				{
					pid: 2,
					startTicks: 500,
					startedAt: BOOT_SECONDS * 1000 + 5000,
					pidSpace: SEAT,
				},
			],
		});
	});

	it("passes over a process counted where the reader is, its status unread", () => {
		const { reads, read } = proc({
			1: { status: status(1), ticks: 1, space: HERE },
			464374: { status: status(464_374, 2), ticks: 500, space: SEAT },
		});

		const listing = nestedFromProc(HERE, reads);

		expect(listing?.processes.map((one) => one.pid)).toEqual([2]);
		expect(
			read.includes("/proc/1/status"),
			`a process in the reader's own namespace is known by its link alone, and these were read: ${read.join(", ")}`,
		).toBe(false);
	});

	it("lists another user's process by its status, naming no namespace", () => {
		const { reads } = proc({
			7: { status: status(7), ticks: 3, space: refused("EACCES") },
			900: { status: status(900, 2), ticks: 640, space: refused("EACCES") },
		});

		expect(nestedFromProc(HERE, reads)?.processes).toEqual([
			{ pid: 2, startTicks: 640, startedAt: BOOT_SECONDS * 1000 + 6400 },
		]);
	});

	it("passes over a process that ended since it was listed", () => {
		const { reads } = proc({
			900: { status: refused("ENOENT"), ticks: 640, space: SEAT },
			901: { status: refused("ESRCH"), ticks: 641, space: SEAT },
			902: { status: status(902, 5), ticks: 642, space: SEAT },
		});

		expect(
			nestedFromProc(HERE, reads)?.processes.map((one) => one.pid),
		).toEqual([5]);
	});

	it("saw every process where /proc lists the machine's first and none refused", () => {
		const { reads } = proc({
			1: { status: status(1), ticks: 1, space: refused("EACCES") },
			900: { status: status(900, 2), ticks: 640, space: refused("EACCES") },
		});

		expect(
			nestedFromProc(HERE, reads)?.whole,
			"a namespace link that refuses hides nobody, as the status still reads",
		).toBe(true);
	});

	it("didn't see every process where /proc lists no first process", () => {
		// Mounted to hide other accounts' processes, the first among them.
		const { reads } = proc({
			900: { status: status(900, 2), ticks: 640, space: SEAT },
		});

		expect(
			nestedFromProc(HERE, reads)?.whole,
			"a /proc without the machine's first process shows one account's alone",
		).toBe(false);
	});

	it("didn't see every process where one refused its status", () => {
		const { reads } = proc({
			1: { status: status(1), ticks: 1, space: HERE },
			900: { status: refused("EACCES"), ticks: 640, space: refused("EACCES") },
			902: { status: status(902, 5), ticks: 642, space: SEAT },
		});

		const listing = nestedFromProc(HERE, reads);

		expect(listing?.processes.map((one) => one.pid)).toEqual([5]);
		expect(
			listing?.whole,
			"a process whose status won't read may be the one asked after",
		).toBe(false);
	});

	it("is no reading at all where a read failed for want of files", () => {
		const { reads } = proc({
			900: { status: refused("EMFILE"), ticks: 640, space: SEAT },
			902: { status: status(902, 5), ticks: 642, space: SEAT },
		});

		expect(
			nestedFromProc(HERE, reads),
			"a reading that missed a process says nothing of who is absent",
		).toBeUndefined();
	});

	it("is no reading at all where /proc can't be listed", () => {
		const { reads } = proc({});

		expect(
			nestedFromProc(HERE, {
				...reads,
				list: () => {
					throw refused("ENOENT");
				},
			}),
		).toBeUndefined();
	});
});
