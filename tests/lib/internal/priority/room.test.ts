import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	floorsIn,
	memoryPeakOf,
	offloadIn,
	ownedMemoryPeakOf,
	readRoom,
} from "../../../../lib/internal/priority/room.ts";

const GIB = 1024 ** 3;

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "room-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function cgroup(path: string, min: number, anon = 0, file = 0) {
	const dir = join(root, "cgroups", path);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, "memory.min"), `${min}\n`);
	writeFileSync(join(dir, "memory.current"), `${anon + file}\n`);
	writeFileSync(
		join(dir, "memory.stat"),
		`anon ${anon}\nfile ${file}\nkernel 0\n`,
	);
	return dir;
}

function proc(
	availableGib: number,
	swap?: { readonly totalGib: number; readonly freeGib: number },
	memoryStalled = "4.00",
) {
	const dir = join(root, "proc");
	mkdirSync(join(dir, "pressure"), { recursive: true });
	const kib = (gib: number) => gib * 1024 * 1024;
	writeFileSync(
		join(dir, "meminfo"),
		`MemTotal: 1 kB\nMemAvailable: ${kib(availableGib)} kB\n` +
			(swap
				? `SwapTotal: ${kib(swap.totalGib)} kB\nSwapFree: ${kib(swap.freeGib)} kB\n`
				: ""),
	);
	const pressures: [kind: string, avg: string][] = [
		["cpu", "1.50"],
		["memory", memoryStalled],
		["io", "0.25"],
	];
	for (const [kind, avg] of pressures) {
		writeFileSync(
			join(dir, "pressure", kind),
			`some avg10=${avg} avg60=0.00 avg300=0.00 total=1\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=0\n`,
		);
	}
	writeFileSync(join(dir, "cpuinfo"), "processor\t: 0\n\nprocessor\t: 1\n");
	return dir;
}

describe("the machine's room", () => {
	it("counts only the innermost memory floors", async () => {
		cgroup("user.slice", 15);
		const app = cgroup(
			"user.slice/user-1000.slice/user@1000.service/app.slice",
			13,
		);
		const session = cgroup(
			"user.slice/user-1000.slice/user@1000.service/session.slice",
			1,
		);
		cgroup("user.slice/user-1000.slice/user@1000.service/jobs.slice", 0);
		expect(await floorsIn(join(root, "cgroups"))).toEqual(
			[app, session].sort(),
		);
	});

	it("leaves out what a floor keeps past its programs' own memory", async () => {
		// A floor full of cache keeps it, though MemAvailable calls it free.
		const app = cgroup("app.slice", 8 * GIB, 6 * GIB, 10 * GIB);
		const session = cgroup("session.slice", 1 * GIB, 3 * GIB);
		const reading = await readRoom([app, session], {
			proc: proc(40),
			cgroups: join(root, "cgroups"),
		});
		expect(reading.availableGib).toBe(38);
		expect(reading.memoryPressure).toBe(4);
		expect(reading.pressure).toEqual({ cpu: 1.5, memory: 4, io: 0.25 });
		expect(reading.cores).toBe(2);
		expect(reading.cpuPressure).toBe(1.5);
	});

	it("reads the minute every task stalled on memory, which walks are held to", async () => {
		const dir = proc(40);
		writeFileSync(
			join(dir, "pressure", "memory"),
			"some avg10=19.66 avg60=14.15 avg300=11.66 total=3\nfull avg10=14.19 avg60=11.04 avg300=8.77 total=2\n",
		);
		const reading = await readRoom([], {
			proc: dir,
			cgroups: join(root, "cgroups"),
		});
		expect(reading.memoryFullMinute).toBe(11.04);
	});

	it("reads the minute as calm when memory's file has no full line, so walks fail open", async () => {
		const dir = proc(40);
		writeFileSync(
			join(dir, "pressure", "memory"),
			"some avg10=19.66 avg60=14.15 avg300=11.66 total=3\n",
		);
		const reading = await readRoom([], {
			proc: dir,
			cgroups: join(root, "cgroups"),
		});
		expect(reading.memoryFullMinute).toBe(0);
	});

	it("reads the CPU pressure the person's own programs feel, apart from the machine's", async () => {
		// 21:27 on 7 November: the machine read 63% and app.slice 0.3%.
		const app = cgroup("app.slice", 8 * GIB);
		const session = cgroup("session.slice", 1 * GIB);
		const said = (dir: string, avg: string) =>
			writeFileSync(
				join(dir, "cpu.pressure"),
				`some avg10=${avg} avg60=0.00 avg300=0.00 total=1\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=0\n`,
			);
		said(app, "0.30");
		said(session, "6.20");
		const reading = await readRoom([app, session], {
			proc: proc(40),
			cgroups: join(root, "cgroups"),
		});
		expect(reading.floorsCpuPressure).toBe(6.2);
		expect(reading.cpuPressure).toBe(1.5);
	});

	describe("memory pressure", () => {
		/** A cgroup stalled this much, holding this much against its high. */
		function stalls(path: string, avg: number, high = "max", current = 0) {
			const dir = join(root, "cgroups", path);
			mkdirSync(dir, { recursive: true });
			writeFileSync(
				join(dir, "memory.pressure"),
				`some avg10=${avg.toFixed(2)} avg60=0.00 avg300=0.00 total=1\n`,
			);
			writeFileSync(join(dir, "memory.high"), `${high}\n`);
			writeFileSync(join(dir, "memory.current"), `${current}\n`);
		}
		const user = "user.slice/user-1000.slice/user@1000.service";
		const read = () =>
			readRoom([], {
				proc: proc(40, undefined, "82.00"),
				cgroups: join(root, "cgroups"),
			});

		it("leaves out a cgroup stalled at its own limit", async () => {
			// A walk over background.slice's 4 GiB, and nobody else stalled.
			stalls(`${user}/background.slice`, 86, `${4 * GIB}`, 4.4 * GIB);
			stalls(`${user}/app.slice`, 0);
			stalls("system.slice", 0);

			const reading = await read();

			expect(reading.memoryPressure).toBe(0);
			expect(reading.pressure.memory).toBe(82);
		});

		// 16:50 on 2 December: agents.slice 10 MB under its 31.3 GB high,
		// which is how the kernel holds a group there (WCJQSG).
		it("leaves out a cgroup held just under its own high", async () => {
			const high = 31_301_578_752;
			stalls(`${user}/agents.slice`, 45, `${high}`, high - 9_891_840);
			stalls(`${user}/app.slice`, 0);

			expect((await read()).memoryPressure, "the felt pressure").toBe(0);
		});

		it("never sets aside a memory floor near its own high", async () => {
			stalls(`${user}/agents.slice`, 45, `${8 * GIB}`, 8 * GIB);
			stalls(`${user}/app.slice`, 30, `${8 * GIB}`, 8 * GIB);
			writeFileSync(
				join(root, "cgroups", user, "app.slice", "memory.min"),
				`${GIB}\n`,
			);

			expect(
				(await read()).memoryPressure,
				"the person's own stall still counts",
			).toBe(30);
		});

		it("still holds the queue when others stall as well", async () => {
			stalls(`${user}/background.slice`, 86, `${4 * GIB}`, 4.4 * GIB);
			stalls(`${user}/app.slice`, 30);

			expect((await read()).memoryPressure).toBe(30);
		});

		it("is the machine's figure when no cgroup is at its limit", async () => {
			stalls(`${user}/background.slice`, 86, `${4 * GIB}`, 1 * GIB);
			stalls(`${user}/app.slice`, 0);

			expect((await read()).memoryPressure).toBe(82);
		});
	});

	it("reads MemAvailable whole and the person's programs' full stall, which walks are held to", async () => {
		const app = cgroup("app.slice", 8 * GIB, 3 * GIB);
		const session = cgroup("session.slice", 4 * GIB, 1 * GIB);
		writeFileSync(
			join(app, "memory.pressure"),
			"some avg10=2.00 avg60=0.00 avg300=0.00 total=1\nfull avg10=1.25 avg60=0.00 avg300=0.00 total=1\n",
		);
		writeFileSync(
			join(session, "memory.pressure"),
			"some avg10=0.00 avg60=0.00 avg300=0.00 total=1\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=1\n",
		);
		const reading = await readRoom([app, session], {
			proc: proc(17, { totalGib: 96, freeGib: 13 }),
			cgroups: join(root, "cgroups"),
		});

		expect(reading.memAvailableGib, "MemAvailable, swap aside").toBe(17);
		expect(reading.floorsMemoryFull, "the most a floor all stalls").toBe(1.25);
		expect(reading.availableGib, "the floors' keep off").toBeLessThan(17);
	});

	it("counts no more memory than the swap left", async () => {
		const cgroups = join(root, "cgroups");
		mkdirSync(cgroups, { recursive: true });
		const at = async (swap: { totalGib: number; freeGib: number }) =>
			(await readRoom([], { proc: proc(40, swap), cgroups })).availableGib;
		// Cold heaps sit in swap while MemAvailable reads free.
		expect(await at({ totalGib: 96, freeGib: 13 })).toBe(13);
		expect(await at({ totalGib: 96, freeGib: 90 })).toBe(40);
		// A machine with no swap is read by MemAvailable alone.
		expect(await at({ totalGib: 0, freeGib: 0 })).toBe(40);
	});

	it("counts the VMs running, by their processes' names", async () => {
		const dir = proc(40);
		const processes: [pid: string, name: string][] = [
			["845775", "qemu-system-x86"],
			["848288", "qemu-kvm"],
			["845929", "kvm-pit/45"],
			["12", "nix-daemon"],
		];
		for (const [pid, name] of processes) {
			mkdirSync(join(dir, pid));
			writeFileSync(join(dir, pid, "comm"), `${name}\n`);
		}
		mkdirSync(join(dir, "qemu-system-x86"));
		expect((await readRoom([], { proc: dir, cgroups: root })).vms).toBe(2);
	});

	it("counts a check with deadlines in a Nix build as a VM, though no qemu runs in it", async () => {
		const dir = proc(40);
		const daemon = join(root, "cgroups", "build.slice/nix-daemon.service");
		const running = (build: string, pids: Record<string, string>) => {
			mkdirSync(join(daemon, build), { recursive: true });
			writeFileSync(
				join(daemon, build, "cgroup.procs"),
				`${Object.keys(pids).join("\n")}\n`,
			);
			for (const [pid, name] of Object.entries(pids)) {
				mkdirSync(join(dir, pid));
				writeFileSync(join(dir, pid, "comm"), `${name}\n`);
			}
		};
		// A VM test: its qemu counts it, and its driver doesn't count it again.
		running("nix-build-uid-1", {
			"101": ".nixos-test-dri",
			"102": "qemu-system-x86",
		});
		// A container's test, and a nested compositor's, in its container's cgroup.
		running("nix-build-uid-2", {
			"201": ".nixos-test-dri",
			"202": "systemd-nspawn",
		});
		running("nix-build-uid-3", { "301": "bash" });
		running("nix-build-uid-3/payload", { "302": ".niri-wrapped" });
		// A compiler's build, a niri build running its own tests, which cargo
		// names after the crate and a hash, and Joel's niri outside the daemon.
		running("nix-build-uid-4", { "401": "cc1" });
		running("nix-build-uid-5", {
			"601": "niri-3f2a1b9c0d",
			"602": "niri_config-ab1",
			"603": "swaybg",
		});
		mkdirSync(join(dir, "501"));
		writeFileSync(join(dir, "501", "comm"), "niri\n");

		expect(
			(await readRoom([], { proc: dir, cgroups: join(root, "cgroups") })).vms,
		).toBe(3);
	});

	it("counts no VM for a compositor only asked something, as a system build asks niri to validate", async () => {
		const dir = proc(40);
		const daemon = join(root, "cgroups", "build.slice/nix-daemon.service");
		const running = (build: string, pid: string, argv: string[]) => {
			mkdirSync(join(daemon, build), { recursive: true });
			writeFileSync(join(daemon, build, "cgroup.procs"), `${pid}\n`);
			mkdirSync(join(dir, pid));
			writeFileSync(join(dir, pid, "comm"), `${argv[0]}\n`);
			writeFileSync(join(dir, pid, "cmdline"), `${argv.join("\0")}\0`);
		};
		running("nix-build-uid-1", "101", ["niri", "validate", "-c", "config.kdl"]);
		running("nix-build-uid-2", "201", [".niri-wrapped", "msg", "outputs"]);
		running("nix-build-uid-3", "301", ["sway", "-C", "-c", "config"]);
		// A nested niri running a session still has deadlines.
		running("nix-build-uid-4", "401", [".niri-wrapped", "-c", "config.kdl"]);

		expect(
			(await readRoom([], { proc: dir, cgroups: join(root, "cgroups") })).vms,
		).toBe(1);
	});

	it("says who asked for each Nix build, whether it has deadlines, and the most memory it held", async () => {
		const dir = proc(40);
		const daemon = join(root, "cgroups", "build.slice/nix-daemon.service");
		const running = (
			pid: string,
			comm: string,
			parent: string,
			at: { cmdline?: string; cgroup?: string } = {},
		) => {
			mkdirSync(join(dir, pid));
			writeFileSync(join(dir, pid, "comm"), `${comm}\n`);
			writeFileSync(
				join(dir, pid, "status"),
				`Name:\t${comm}\nPPid:\t${parent}\n`,
			);
			writeFileSync(join(dir, pid, "cmdline"), at.cmdline ?? `${comm}\0`);
			if (at.cgroup)
				writeFileSync(join(dir, pid, "cgroup"), `0::${at.cgroup}\n`);
		};
		const build = (name: string, pids: string[], peak?: number) => {
			mkdirSync(join(daemon, name), { recursive: true });
			writeFileSync(join(daemon, name, "cgroup.procs"), `${pids.join("\n")}\n`);
			if (peak !== undefined)
				writeFileSync(join(daemon, name, "memory.peak"), `${peak}\n`);
		};
		// The daemon forks a worker for each client, naming the client's pid.
		running("971", "nix-daemon", "1", { cmdline: "nix-daemon\0--daemon\0" });
		running("80", "nix", "70", { cgroup: "/jobs.slice/work-70.scope" });
		running("81", "nix", "71", { cgroup: "/jobs.slice/work-71.scope" });
		running("90", "nix-daemon", "971", { cmdline: "nix-daemon\x0080\0\0\0" });
		running("91", "nix-daemon", "971", { cmdline: "nix-daemon\x0081\0\0\0" });
		// A VM test, whose qemu is the builder's child.
		running("101", "bash", "90");
		running("102", "qemu-system-x86", "101");
		build("nix-build-uid-1", ["101", "102"], 3 * GIB);
		// A compiler's build for the other client.
		running("201", "cc1", "91");
		build("nix-build-uid-2", ["201"], GIB);
		// A container's test whose worker has gone, so nobody is known to ask.
		running("301", "systemd-nspawn", "999");
		build("nix-build-uid-3", ["301"]);

		expect(
			(await readRoom([], { proc: dir, cgroups: join(root, "cgroups") }))
				.builds,
		).toEqual([
			{ asker: "/jobs.slice/work-70.scope", timed: true, memoryPeak: 3 * GIB },
			{ asker: "/jobs.slice/work-71.scope", timed: false, memoryPeak: GIB },
			{ timed: true, memoryPeak: 0 },
		]);
	});
});

describe("a builder elsewhere, from Nix's machines file", () => {
	const aquifer =
		"ssh-ng://nix@builder.example x86_64-linux /run/keys/builder 32 2 kvm,nixos-test,big-parallel benchmark c3NoLWVkMjU1MTkgQUFBQQ==";

	it("counts a builder's slots for builds, and for VMs where it runs them", () => {
		expect(offloadIn(`${aquifer}\n`)).toEqual({ builds: 32, vms: 32 });
	});

	it("counts no VMs for a builder without kvm, and one slot where none is said", () => {
		expect(offloadIn("ssh://b x86_64-linux - - 1 big-parallel")).toEqual({
			builds: 1,
			vms: 0,
		});
		expect(offloadIn("ssh://b x86_64-linux")).toEqual({ builds: 1, vms: 0 });
	});

	it("adds up builders whether on lines or between semicolons, skipping comments", () => {
		const file = `# the offload daemon's\n${aquifer};ssh://two x86_64-linux - 4 1 kvm\n`;
		expect(offloadIn(file)).toEqual({ builds: 36, vms: 36 });
	});

	it("counts a builder named on several lines once, by its largest maxJobs", () => {
		// The lent builder, once for VM tests and once for big builds only:
		// Nix locks its slots by URI, so both lines share its eight.
		const lent = [
			"ssh-ng://nix-offload x86_64-linux /etc/nix/offload_ed25519 8 1 kvm,nixos-test,benchmark - AAAA",
			"ssh-ng://nix-offload x86_64-linux /etc/nix/offload_ed25519 8 1 big-parallel big-parallel AAAA",
		].join("\n");
		expect(offloadIn(lent)).toEqual({ builds: 8, vms: 8 });
		expect(offloadIn(`${lent}\n${aquifer}`)).toEqual({ builds: 40, vms: 40 });
	});

	it("counts none for another system, or an empty file", () => {
		expect(offloadIn("ssh://mac aarch64-darwin - 8 1 -")).toBeUndefined();
		expect(offloadIn("")).toBeUndefined();
		expect(offloadIn("\n   \n")).toBeUndefined();
	});

	it("says a builder is being lent while the lending file names one and none stands", async () => {
		const kernel = { proc: proc(8), cgroups: join(root, "cgroups") };
		mkdirSync(kernel.cgroups, { recursive: true });
		const machines = join(root, "machines");
		const lending = join(root, "lending");
		const read = () => readRoom([], { ...kernel, machines, lending });
		expect((await read()).lendingSince).toBeUndefined();

		writeFileSync(lending, "optimus-offload-lend-1793297142\n");
		expect((await read()).lendingSince).toBeGreaterThan(0);

		writeFileSync(machines, `${aquifer}\n`);
		expect((await read()).lendingSince).toBeUndefined();

		writeFileSync(machines, "");
		writeFileSync(lending, "");
		expect((await read()).lendingSince).toBeUndefined();
	});

	it("is read with the room, and absent while no file stands", async () => {
		const kernel = { proc: proc(8), cgroups: join(root, "cgroups") };
		mkdirSync(kernel.cgroups, { recursive: true });
		const machines = join(root, "machines");
		expect(
			(await readRoom([], { ...kernel, machines })).offload,
		).toBeUndefined();

		writeFileSync(machines, `${aquifer}\n`);
		expect((await readRoom([], { ...kernel, machines })).offload).toEqual({
			builds: 32,
			vms: 32,
		});
	});
});

describe("memoryPeakOf", () => {
	it("reads the most a cgroup has held, and nothing for one gone or keeping none", () => {
		const cgroups = join(root, "cgroups");
		const scope = join(cgroups, "jobs.slice", "work-71.scope");
		mkdirSync(scope, { recursive: true });
		writeFileSync(join(scope, "memory.peak"), `${3 * GIB}\n`);
		mkdirSync(join(cgroups, "no-peak.scope"));
		expect(memoryPeakOf("/jobs.slice/work-71.scope", cgroups)).toBe(3 * GIB);
		expect(memoryPeakOf("/no-peak.scope", cgroups)).toBeUndefined();
		expect(memoryPeakOf("/gone.scope", cgroups)).toBeUndefined();
	});
});

describe("ownedMemoryPeakOf", () => {
	/** A cgroup holding `pids`, with a peak, under a fake /proc of parents. */
	function holding(path: string, pids: readonly number[]) {
		const dir = join(root, "cgroups", path);
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, "cgroup.procs"),
			pids.map((pid) => `${pid}\n`).join(""),
		);
		writeFileSync(join(dir, "memory.peak"), `${10 * GIB}\n`);
	}
	function parents(of: Readonly<Record<number, number>>) {
		for (const [pid, parent] of Object.entries(of)) {
			const dir = join(root, "procs", pid);
			mkdirSync(dir, { recursive: true });
			writeFileSync(
				join(dir, "status"),
				`Name:\tsh\nPid:\t${pid}\nPPid:\t${parent}\n`,
			);
		}
	}
	const kernel = () => ({
		proc: join(root, "procs"),
		cgroups: join(root, "cgroups"),
	});

	it("reads a cgroup holding only the shell and what it started", () => {
		parents({ 100: 50, 101: 100, 102: 101 });
		holding("jobs.slice/work-100.scope", [100, 102]);

		expect(ownedMemoryPeakOf("/jobs.slice/work-100.scope", 100, kernel())).toBe(
			10 * GIB,
		);
	});

	it("reads nothing from a cgroup the shell shares with other work", () => {
		// 10 November: 397 outcomes held exactly the work service's peak.
		parents({ 100: 50, 200: 1 });
		holding("jobs.slice/jobs.service", [100, 200]);

		expect(
			ownedMemoryPeakOf("/jobs.slice/jobs.service", 100, kernel()),
		).toBeUndefined();
	});

	it("reads nothing from a cgroup the shell has left, or one gone", () => {
		holding("jobs.slice/work-left.scope", []);

		expect(
			ownedMemoryPeakOf("/jobs.slice/work-left.scope", 100, kernel()),
		).toBeUndefined();
		expect(ownedMemoryPeakOf("/gone.scope", 100, kernel())).toBeUndefined();
	});
});
