/**
 * What a process group has done, read from `/proc`: work that reads and
 * writes nothing still moves the figure. A real child, since the
 * figures are the kernel's and a fake would only restate the reading.
 */

import { spawn } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { groupIo } from "../../../lib/core/exec/group-io.ts";
import { until } from "../../support/until.ts";

/** How long the spinning shell gets to show its ticks moving. */
const MOVES_WITHIN_MS = 5_000;

const started: number[] = [];

afterEach(() => {
	for (const pid of started.splice(0)) {
		try {
			process.kill(-pid, "SIGKILL");
		} catch {
			// Already gone, which is what the stop is for.
		}
	}
});

describe.runIf(process.platform === "linux")("a process group's work", () => {
	it("moves while its process only computes, reading and writing nothing", async () => {
		// A loop on the shell's own builtins makes no read or write, so
		// only its processor ticks can say it works, as git compressing
		// deltas does.
		const child = spawn("sh", ["-c", "while :; do :; done"], {
			detached: true,
			stdio: "ignore",
		});
		const pid = child.pid;
		if (pid === undefined) throw new Error("the shell never started");
		started.push(pid);
		const first = groupIo(pid);

		expect(first, "the group is read").toBeDefined();
		await until(
			"the spinning shell's figure to move",
			() => groupIo(pid) !== first,
			MOVES_WITHIN_MS,
		);
	});

	it("gives nothing for a group with no process", () => {
		// No pid reaches this, which is far past any kernel's limit.
		expect(groupIo(2 ** 30)).toBeUndefined();
	});
});
