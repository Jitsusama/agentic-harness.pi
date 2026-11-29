/** Where each child's files are, named so no slot can reach outside its folder. */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Said,
	slotFolder,
	slotOf,
	slotsIn,
	systemdUnits,
	unitsOver,
} from "../../../host/service/child-units.ts";

const key = "work-background";
const a = "a0000000-0000-4000-8000-000000000001";
const b = "b0000000-0000-4000-8000-000000000002";
let folder: string;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "cu-"));
});

afterEach(async () => {
	await rm(folder, { recursive: true, force: true });
});

describe("a child's slot", () => {
	it("keeps its files in the host key's own folder, under its unit's instance", () => {
		expect(slotFolder("/run/user/1000", key)).toBe(
			"/run/user/1000/pi-host/work-background.d",
		);
		expect(slotOf(folder, key, a)).toEqual({
			name: a,
			socket: join(folder, `${a}.sock`),
			file: join(folder, `${a}.json`),
			folder: join(folder, `${a}.d`),
			unit: `pi-conversation-work-background@${a}.service`,
		});
	});

	it("refuses a name that could reach another path or unit", () => {
		expect(() => slotOf(folder, key, "../x")).toThrow("Not a slot's name");
		expect(() => slotOf(folder, key, `${a}.service x`)).toThrow(
			"Not a slot's name",
		);
		expect(() => slotFolder("run", key)).toThrow("absolute");
		expect(() => slotOf(folder, "../work", a)).toThrow("Not a host's key");
	});

	it("takes any id a roster holds, in either case", () => {
		const upper = a.toUpperCase();

		expect(slotOf(folder, key, upper).name).toBe(upper);
	});

	it("refuses a folder whose sockets no Unix could bind whole", () => {
		expect(() => slotOf(`/${"x".repeat(80)}`, key, a)).toThrow("too long");
	});

	it("is found by any of its files, passing over what isn't a slot", async () => {
		await writeFile(join(folder, `${a}.json`), "{}\n");
		await writeFile(join(folder, `${a}.sock`), "");
		await mkdir(join(folder, `${b}.d`));
		await writeFile(join(folder, "notes.json"), "{}\n");

		const found = (await slotsIn(folder, key)).map(({ name }) => name);
		expect(found.sort()).toEqual([a, b]);
		expect(await slotsIn(join(folder, "none"), key)).toEqual([]);
	});
});

describe("a child's unit, as systemd says", () => {
	const unit = `pi-conversation-${key}@${a}.service`;

	/** Units over a systemctl that says `out` to every ask. */
	function saying(out: string, code = 0, err = "") {
		const asked: (readonly string[])[] = [];
		const units = unitsOver(async (args): Promise<Said> => {
			asked.push(args);
			return { code, out, err };
		});
		return { asked, units };
	}

	it("says why systemd refused, as it said it", async () => {
		const { units } = saying("", 1, "Unit not found.\n");

		await expect(units.stop(unit)).rejects.toThrow(
			`systemd would not stop ${unit}: Unit not found.`,
		);
	});

	it("forgets a unit that went, whatever systemd says of it", async () => {
		const { asked, units } = saying("", 1, "Unit not failed.\n");

		await units.forget(unit);

		expect(asked).toEqual([["reset-failed", unit]]);
	});

	it("has gone once stopped or failed with nothing queued", async () => {
		for (const state of ["inactive", "failed"]) {
			const { units } = saying(`ActiveState=${state}\nJob=\n`);
			expect(await units.gone(unit), state).toBe(true);
		}
	});

	it("hasn't gone while starting, running, stopping or with a start queued", async () => {
		for (const said of [
			"ActiveState=activating\nJob=41\n",
			"ActiveState=active\nJob=\n",
			"ActiveState=deactivating\nJob=\n",
			"ActiveState=inactive\nJob=42\n",
		]) {
			const { units } = saying(said);
			expect(await units.gone(unit), said).toBe(false);
		}
	});

	it("says the CPU a unit spent, in whole ms, as systemd accounts it", async () => {
		const { asked, units } = saying("CPUUsageNSec=1234567890\n");

		expect(await units.cpuSpentMs(unit)).toBe(1_234);
		expect(asked).toEqual([["show", "--property=CPUUsageNSec", unit]]);
	});

	it("says no CPU when systemd keeps no account of it, or won't say", async () => {
		for (const said of [
			"CPUUsageNSec=[not set]\n",
			"CPUUsageNSec=18446744073709551615\n",
			"CPUUsageNSec=\n",
			"",
		]) {
			const { units } = saying(said);
			expect(await units.cpuSpentMs(unit), said).toBeUndefined();
		}
		expect(await saying("", 5).units.cpuSpentMs(unit)).toBeUndefined();
	});

	// F136 on #2330: how a unit ended tells a crash from a person's kill.
	it("says how a unit ended, naming the signal that ended it", async () => {
		const { asked, units } = saying(
			"Result=signal\nExecMainCode=2\nExecMainStatus=9\n",
		);

		expect(await units.ending(unit)).toEqual({
			result: "signal",
			signal: "SIGKILL",
		});
		expect(asked).toEqual([
			[
				"show",
				"--property=Result,ExecMainCode,ExecMainStatus,OOMKills,ManagedOOMKills",
				unit,
			],
		]);
		expect(
			await saying(
				"Result=core-dump\nExecMainCode=3\nExecMainStatus=11\n",
			).units.ending(unit),
			"dumped",
		).toEqual({ result: "core-dump", signal: "SIGSEGV" });
		expect(
			await saying(
				"Result=oom-kill\nExecMainCode=2\nExecMainStatus=9\n",
			).units.ending(unit),
			"killed for memory",
		).toEqual({ result: "oom-kill", signal: "SIGKILL" });
	});

	// F18 on #2423: under OOMPolicy=continue the OOM killer's kill reads
	// Result=signal by SIGKILL, told apart by the kills systemd counts.
	it("says the OOM kills systemd counts in a unit, the kernel's and systemd-oomd's", async () => {
		const killed = "Result=signal\nExecMainCode=2\nExecMainStatus=9\n";
		expect(
			await saying(`${killed}OOMKills=1\nManagedOOMKills=0\n`).units.ending(
				unit,
			),
		).toEqual({ result: "signal", signal: "SIGKILL", oomKills: 1 });
		expect(
			await saying(`${killed}OOMKills=1\nManagedOOMKills=2\n`).units.ending(
				unit,
			),
			"summed",
		).toEqual({ result: "signal", signal: "SIGKILL", oomKills: 3 });
		for (const counts of [
			"OOMKills=0\nManagedOOMKills=0\n",
			"OOMKills=18446744073709551615\nManagedOOMKills=18446744073709551615\n",
			"OOMKills=[not set]\n",
			"",
		])
			expect(
				await saying(`${killed}${counts}`).units.ending(unit),
				`none counted: ${counts}`,
			).toEqual({ result: "signal", signal: "SIGKILL" });
	});

	// F8 on #2423: SIGABRT and SIGIOT share 6, and SIGIO and SIGPOLL 29;
	// each crash signal reads by the name the crash table knows.
	it.each([
		["4", "SIGILL"],
		["5", "SIGTRAP"],
		["6", "SIGABRT"],
		["7", "SIGBUS"],
		["8", "SIGFPE"],
		["11", "SIGSEGV"],
		["31", "SIGSYS"],
		["9", "SIGKILL"],
		["15", "SIGTERM"],
	])("names signal %s %s", async (status, signal) => {
		const { units } = saying(
			`Result=signal\nExecMainCode=2\nExecMainStatus=${status}\n`,
		);
		expect(await units.ending(unit)).toEqual({ result: "signal", signal });
	});

	it("names no signal for a unit whose process exited", async () => {
		const { units } = saying(
			"Result=exit-code\nExecMainCode=1\nExecMainStatus=9\n",
		);

		expect(await units.ending(unit), "status 9 is no signal").toEqual({
			result: "exit-code",
		});
	});

	it("says no ending when systemd won't say one", async () => {
		expect(await saying("Result=\n").units.ending(unit)).toBeUndefined();
		expect(await saying("", 5).units.ending(unit)).toBeUndefined();
		const throwing = unitsOver(() => Promise.reject(new Error("gone")));
		expect(await throwing.ending(unit), "never throws").toBeUndefined();
	});

	it("starts and stops without waiting on the job, and says when systemd won't", async () => {
		const { asked, units } = saying("");
		await units.start(unit);
		await units.stop(unit);
		expect(asked).toEqual([
			["start", "--no-block", unit],
			["stop", "--no-block", unit],
		]);

		const refusing = saying("", 5).units;
		await expect(refusing.start(unit)).rejects.toThrow("would not start");
		await expect(refusing.gone(unit)).rejects.toThrow("would not say");
	});

	it("asks the user's systemd, which says a unit that never ran has gone", async (context) => {
		// Only where a user's systemd answers, as it doesn't in a container.
		if (!(await userSystemdAnswers())) context.skip();
		const never = "pi-conversation-never-ran@0.service";
		expect(await systemdUnits.gone(never), `${never} has gone`).toBe(true);
	});
});

/** Whether `systemctl --user` reaches a running user manager. */
function userSystemdAnswers(): Promise<boolean> {
	return new Promise((resolve) => {
		execFile("systemctl", ["--user", "show-environment"], (error) =>
			resolve(error === null),
		);
	});
}
