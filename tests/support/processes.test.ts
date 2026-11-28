import { spawn, spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
	alive,
	atMost,
	childOf,
	commandOf,
	noSuchProcess,
	residentMb,
	runningIn,
	runningWith,
} from "./processes.ts";
import { until } from "./until.ts";

/** A BSD ps -wwE -A -o pid=,command= listing, as a Mac prints one. */
const LISTING = [
	"    1 /sbin/launchd",
	"  412 /usr/bin/node /x/host.js HOME=/Users/joel PATH=/usr/bin",
	"  413 /usr/bin/node /x/other.js HOME=/tmp/case-7 PATH=/usr/bin",
	"  414 /usr/bin/node /x/host.js HOME=/tmp/case-7 PATH=/usr/bin",
	"",
].join("\n");

/** How a bash line ends, and what it printed. */
function ran(line: string): { status: number | null; said: string } {
	const run = spawnSync("bash", ["-c", line], { encoding: "utf8" });
	return { status: run.status, said: run.stdout + run.stderr };
}

describe("atMost", () => {
	it("is timeout itself on Linux", () => {
		expect(atMost(20, "linux"), "the cases' words, unchanged").toBe(
			"timeout 20",
		);
	});

	it("ends a command past its seconds and exits 124 on a Mac, saying nothing", () => {
		expect(
			ran(`${atMost(1, "darwin")} tail -f /dev/null; echo "ended $?"`),
			"as GNU timeout ends it, with no signal word from bash",
		).toEqual({ status: 0, said: "ended 124\n" });
	});

	it("passes a command's own status through on a Mac", () => {
		expect(
			ran(`${atMost(5, "darwin")} bash -c 'exit 3'; echo "ended $?"`).said,
			"a command that ends in time keeps its status",
		).toBe("ended 3\n");
	});

	it("holds no double quote or backslash a session file would escape", () => {
		expect(atMost(600, "darwin"), "the Mac's words").not.toMatch(/["\\]/);
	});
});

describe("runningIn", () => {
	it("finds the process whose words and environment both match", () => {
		expect(
			runningIn(LISTING, ["/usr/bin/node", "/x/host.js"], "HOME=/tmp/case-7"),
			"the case's own host is 414, not 412 (another HOME) or 413 (another program)",
		).toBe(414);
	});

	it("finds a command carrying more words than asked, by its entry", () => {
		expect(
			runningIn(
				"  30 /usr/bin/node /x/host.js --flag HOME=/tmp/case-9\n",
				["/usr/bin/node", "/x/host.js"],
				"HOME=/tmp/case-9",
			),
			"the listing can't tell --flag from an environment entry",
		).toBe(30);
	});

	it("finds nothing when no environment holds the entry", () => {
		expect(
			runningIn(LISTING, ["/usr/bin/node", "/x/host.js"], "HOME=/tmp/case-8"),
			"no process runs with HOME=/tmp/case-8",
		).toBeUndefined();
	});

	it("finds a command whose argument holds spaces, as the listing splits it", () => {
		expect(
			runningIn(
				"  31 bash -c until [ -e ~/go ]; do sleep 0.2; done HOME=/tmp/case-9\n",
				["bash", "-c", "until [ -e ~/go ]; do sleep 0.2; done"],
				"HOME=/tmp/case-9",
			),
			"bash -c's script reads as several words in ps's listing",
		).toBe(31);
	});

	it("skips lines that start with no pid", () => {
		expect(
			runningIn("PID COMMAND\n  9 /bin/sh HOME=/h\n", ["/bin/sh"], "HOME=/h"),
			"the header is passed over and 9 found",
		).toBe(9);
	});
});

describe("this machine's processes", () => {
	it("reads this process as alive and a probed free pid as not", () => {
		expect(alive(process.pid), "this test's own pid").toBe(true);
		expect(alive(noSuchProcess()), "a pid nothing wears").toBe(false);
	});

	it("reads this process's memory as some MB", () => {
		const mb = residentMb(process.pid);
		expect(
			mb,
			`a node process holds more than 1 MB, read ${mb}`,
		).toBeGreaterThan(1);
	});

	it("refuses to read the memory of a process that never started", () => {
		expect(() => residentMb(undefined)).toThrow("no pid to read memory of");
	});

	it("finds no child of a process that started none", () => {
		expect(
			childOf(noSuchProcess()),
			"a free pid has no children",
		).toBeUndefined();
	});

	it("finds no child of no pid, where a Mac's pgrep -P 0 answers launchd", () => {
		expect(childOf(0), "pid 0 names no parent").toBeUndefined();
	});

	it("finds a shell's child and names what each runs", async () => {
		// The `; :` keeps sh from exec'ing sleep in its own place, so sleep
		// is the shell's child rather than the shell itself.
		const shell = spawn("/bin/sh", ["-c", "sleep 30; :"], { stdio: "ignore" });
		try {
			const parent = shell.pid ?? 0;
			await until("the shell starts sleep", () => {
				const child = childOf(parent);
				return child !== undefined && commandOf(child) === "sleep";
			});
			expect(commandOf(parent), "the shell runs sh").toMatch(/sh$/);
			expect(commandOf(noSuchProcess()), "a free pid runs nothing").toBe(
				undefined,
			);
		} finally {
			shell.kill("SIGKILL");
		}
	});

	it("finds no process running a command nobody runs", () => {
		expect(
			runningWith(["/no/such/program"], `HOME=/nowhere/${process.pid}`),
			"nothing runs /no/such/program",
		).toBeUndefined();
	});
});
