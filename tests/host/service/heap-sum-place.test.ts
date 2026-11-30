import { describe, expect, it } from "vitest";
import {
	type SumSetting,
	scopeRefusal,
	serviceOf,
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
			"--expand-environment=no",
			"--unit=pi-heap-sum-42-abcdef12.scope",
			"--slice=agents.slice",
			"--property=BindsTo=pi-conversation-work-attended@slot.service",
			"--property=MemoryMax=3072M",
			"--property=MemorySwapMax=0",
			"--property=RuntimeMaxSec=420",
			"--",
			"/node",
			...ARGS,
		]);
	});

	it("keeps the direct start, for when systemd-run can't make the scope", () => {
		expect(sumStart("/node", ARGS, BOUNDS, setting()).direct).toEqual({
			command: "/node",
			args: ARGS,
			env: {},
		});
	});

	it("reads systemd-run's own refusals as a scope it couldn't make", () => {
		for (const said of [
			"Failed to start transient scope unit: Unit pi-heap-sum-x.scope already exists.\n",
			"Failed to connect to user scope bus via local transport: No such file or directory\n",
			"Failed to create bus connection: Connection refused\n",
			// systemd before 254 knows no --expand-environment (F2 on #2527).
			"systemd-run: unrecognized option '--expand-environment=no'\n",
			// Named by the path it was run by, as getopt may (F1 on #2533).
			"/nix/store/x-systemd/bin/systemd-run: unrecognized option '--expand-environment=no'\n",
		])
			expect(scopeRefusal(said), said).toBe(said.trim());
		for (const said of [
			"",
			"the snapshot ended before its strings\n",
			"Error: Failed to start transient scope unit, said the sum\n",
			// A line like a refusal after the sum's own is the sum's (F9 on #2527).
			"the sum began\nFailed to connect to the snapshot's host\n",
		])
			expect(scopeRefusal(said), said).toBeUndefined();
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

	it("reads the service and its slice only of a service that sits in one", () => {
		expect(serviceOf(CONVERSATION)).toEqual({
			slice: "agents.slice",
			service: "pi-conversation-work-attended@slot.service",
		});
		expect(
			serviceOf("0::/user.slice/user-1000.slice/session-2.scope\n"),
		).toBeUndefined();
		expect(serviceOf("0::/init.scope\n")).toBeUndefined();
		expect(serviceOf("1:name=systemd:/x.service\n")).toBeUndefined();
	});
});
