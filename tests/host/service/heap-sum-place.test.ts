import { describe, expect, it } from "vitest";
import {
	type SumSetting,
	sliceOfService,
	sumStart,
} from "../../../host/service/heap-sum-place.ts";

const CONVERSATION =
	"0::/user.slice/user-1000.slice/user@1000.service/agents.slice/pi-conversation-work-attended@slot.service\n";
const BOUNDS = { heapMib: 2048, limitMs: 360_000 };
const ARGS = ["--max-old-space-size=2048", "sum.ts", "raw", "into"];

function setting(overrides: Partial<SumSetting> = {}): SumSetting {
	return {
		platform: "linux",
		cgroup: CONVERSATION,
		env: { XDG_RUNTIME_DIR: "/run/user/1000", SECRET: "kept out" },
		exists: (path) => path === "/run/user/1000/bus",
		find: (program) =>
			program === "systemd-run"
				? "/run/current-system/sw/bin/systemd-run"
				: undefined,
		name: "42-abcdef12",
		...overrides,
	};
}

describe("where a heap snapshot's sum runs", () => {
	it("runs in a scope of its own in the conversation's slice, bounded", () => {
		const start = sumStart("/node", ARGS, BOUNDS, setting());
		expect(start.command).toBe("/run/current-system/sw/bin/systemd-run");
		expect(start.scope).toBe("pi-heap-sum-42-abcdef12.scope");
		expect(start.args).toEqual([
			"--user",
			"--scope",
			"--quiet",
			"--collect",
			"--unit=pi-heap-sum-42-abcdef12.scope",
			"--slice=agents.slice",
			"--property=MemoryMax=3072M",
			"--property=RuntimeMaxSec=420",
			"--",
			"/node",
			...ARGS,
		]);
	});

	it("is given only what reaches the user manager, nothing else", () => {
		expect(sumStart("/node", ARGS, BOUNDS, setting()).env).toEqual({
			XDG_RUNTIME_DIR: "/run/user/1000",
		});
	});

	it("starts directly, with no environment, where no scope can be made", () => {
		const direct = { command: "/node", args: ARGS, env: {} };
		const shell = "0::/user.slice/user-1000.slice/session-2.scope\n";
		for (const where of [
			setting({ platform: "darwin" }),
			setting({ cgroup: undefined }),
			setting({ cgroup: shell }),
			setting({ find: () => undefined }),
			setting({ env: {} }),
			setting({ exists: () => false }),
		])
			expect(sumStart("/node", ARGS, BOUNDS, where)).toEqual(direct);
	});

	it("reads the slice only of a service that sits in one", () => {
		expect(sliceOfService(CONVERSATION)).toBe("agents.slice");
		expect(
			sliceOfService("0::/user.slice/user-1000.slice/session-2.scope\n"),
		).toBeUndefined();
		expect(sliceOfService("0::/init.scope\n")).toBeUndefined();
		expect(sliceOfService("1:name=systemd:/x.service\n")).toBeUndefined();
	});
});
