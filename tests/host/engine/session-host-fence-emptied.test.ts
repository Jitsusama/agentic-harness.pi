/**
 * A host that can neither write a new record nor rewrite the one that
 * lies there empties it, and an emptied record names no session's
 * fence, so a tool's tell answers yes and its command runs.
 *
 * In a file of its own because the rewrite has to fail on a file
 * already open, as on a full disk, which only a stand-in for Node's
 * write can do here.
 */

import {
	chmodSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { SessionHost } from "../../../host/engine/index.ts";

/** Whether a write to an open file fails, as on a full disk. */
const disk = vi.hoisted(() => ({ full: false }));

vi.mock("node:fs", async (original) => {
	const real = await original<typeof import("node:fs")>();
	const writeSync = ((...args: Parameters<typeof real.writeSync>) => {
		if (disk.full) throw new Error("ENOSPC: no space left on device");
		return real.writeSync(...args);
	}) as typeof real.writeSync;
	return { ...real, writeSync };
});

const owner = { pid: 123, startedAt: 1000, bootId: "boot", startTicks: 20 };
const hosts: SessionHost[] = [];
const directories: string[] = [];

afterEach(async () => {
	disk.full = false;
	for (const host of hosts.splice(0)) {
		for (const { id } of host.list()) await host.close(id);
		host.dispose();
	}
	for (const dir of directories.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

// Root writes a folder whatever its mode, so no write fails there.
const asRoot = process.getuid?.() === 0;

it.skipIf(asRoot)(
	"runs what a tool asks while its record, which it couldn't rewrite, lies emptied",
	() => {
		const state = realpathSync(
			mkdtempSync(join(tmpdir(), "session-host-emptied-")),
		);
		directories.push(state);
		const folder = join(state, "agentic-harness.pi/hosts");
		const host = new SessionHost({
			key: "test-host",
			owner,
			registryDir: folder,
			closedState: state,
		});
		hosts.push(host);
		host.register({
			id: "a",
			file: "/sessions/a.jsonl",
			cwd: "/repo/a",
			env: {},
			hints: {},
			close: () => {},
		});
		host.fenced("a", "strict", "files");
		host.fenced("a", "strict", "shell");
		expect(readFileSync(host.registryPath, "utf8")).toContain("strict");

		chmodSync(folder, 0o555);
		disk.full = true;
		try {
			expect(
				host.fenced("a", "none", "files"),
				"a tool was refused though the record names no fence",
			).toBe(true);
			expect(
				readFileSync(host.registryPath, "utf8"),
				"the record kept what it named",
			).toBe("");
		} finally {
			disk.full = false;
			chmodSync(folder, 0o755);
		}

		expect(host.fenced("a", "none", "shell"), "the write failed again").toBe(
			true,
		);
		expect(readFileSync(host.registryPath, "utf8")).toContain('"none"');
	},
);
