import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalBashOperations } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpawnerOperations } from "../../../lib/internal/shell/spawner.ts";
import { commandTray } from "../../../lib/mesh/sensed.ts";
import { runThrough, sensedRuns } from "../../../lib/mesh/sensed-below.ts";
import { runProgram } from "../../../lib/mesh/sprout.ts";

let bin: string;

beforeEach(async () => {
	bin = await mkdtemp(join(tmpdir(), "sensed-below-"));
});

afterEach(async () => {
	await rm(bin, { recursive: true, force: true });
});

/** A program named `name` in the test's own folder, running `body`. */
async function program(name: string, body: string): Promise<string> {
	const path = join(bin, name);
	await writeFile(path, `#!/bin/sh\n${body}\n`);
	await chmod(path, 0o755);
	return path;
}

/** An environment that finds the test's programs first. */
function env(): NodeJS.ProcessEnv {
	return { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` };
}

/** Spawner operations that run each command through pi's own shell. */
function spawner(commands: string[] = []): SpawnerOperations & {
	retired: number;
} {
	const local = createLocalBashOperations();
	const ops = {
		retired: 0,
		exec: (
			command: string,
			cwd: string,
			settings: Parameters<SpawnerOperations["exec"]>[2],
		) => {
			commands.push(command);
			return local.exec(command, cwd, settings);
		},
		retire: () => {
			ops.retired += 1;
		},
		spares: async () => true,
	};
	return ops;
}

describe("a program run through a shell's operations", () => {
	it("keeps its output and its error output apart", async () => {
		await program("talker", `echo "out $1"; echo "err $2" >&2; exit 3`);
		const ran = await runThrough(spawner())("talker", ["a b", "it's"], {
			cwd: "/",
			timeoutMs: 10_000,
			env: env(),
		});
		expect(ran).toEqual({ code: 3, stdout: "out a b\n", stderr: "err it's\n" });
	});

	it("says a program that isn't there is missing", async () => {
		const ran = await runThrough(spawner())("no-such-program-here", [], {
			cwd: "/",
			timeoutMs: 10_000,
			env: env(),
		});
		expect(ran.missing).toBe(true);
	});

	it("says a folder that's gone, without running anything", async () => {
		await program("talker", "echo ran");
		const ran = await runThrough(spawner())("talker", [], {
			cwd: join(bin, "gone"),
			timeoutMs: 10_000,
			env: env(),
		});
		expect(ran).toMatchObject({ code: null, noFolder: true, stdout: "" });
	});

	it("is stopped once its time passes", async () => {
		await program("sleeper", "exec sleep 30");
		const ran = await runThrough(spawner())("sleeper", [], {
			cwd: "/",
			timeoutMs: 200,
			env: env(),
		});
		expect(ran.timedOut).toBe(true);
	});

	it("is stopped when whoever asked stops it", async () => {
		await program("sleeper", "exec sleep 30");
		const asked = new AbortController();
		const running = runThrough(spawner())("sleeper", [], {
			cwd: "/",
			timeoutMs: 10_000,
			env: env(),
			signal: asked.signal,
		});
		setTimeout(() => asked.abort(), 100);
		expect((await running).stopped).toBe(true);
	});
});

describe("each session's reads", () => {
	it("run as pi's own child where the process hosts no sessions", () => {
		const runs = sensedRuns({
			sharing: () => false,
			spawnerFor: () => spawner(),
		});
		expect(runs.runFor("session-a")).toBe(runProgram);
	});

	it("keep one spawner for a session however often it reads", () => {
		const made: string[] = [];
		const runs = sensedRuns({
			sharing: () => true,
			spawnerFor: (session) => {
				made.push(session);
				return spawner();
			},
		});
		runs.runFor("session-a");
		runs.runFor("session-a");
		runs.runFor("session-b");
		expect(made).toEqual(["session-a", "session-b"]);
	});

	it("retire the session's spawner as it ends, and only its own", () => {
		const made = new Map<string, ReturnType<typeof spawner>>();
		const runs = sensedRuns({
			sharing: () => true,
			spawnerFor: (session) => {
				const one = spawner();
				made.set(session, one);
				return one;
			},
		});
		runs.runFor("session-a");
		runs.runFor("session-b");
		runs.retire("session-a");
		expect(made.get("session-a")?.retired).toBe(1);
		expect(made.get("session-b")?.retired).toBe(0);
	});
});

describe("the tray of a session on a host", () => {
	it("is read below the asking session's spawner", async () => {
		await program(
			"mycelium",
			`[ "$PI_SESSION_ID" = session-a ] || exit 77; echo '{"seq":1}'`,
		);
		vi.stubEnv("PATH", env().PATH);
		const commands: string[] = [];
		const asked: string[] = [];
		const runs = sensedRuns({
			sharing: () => true,
			spawnerFor: (session) => {
				asked.push(session);
				return spawner(commands);
			},
		});
		const tray = commandTray(
			() => "7M6JKG",
			() => "session-a",
			runs,
		);
		await tray.read();
		expect(asked).toEqual(["session-a"]);
		expect(commands).toHaveLength(1);
		expect(commands[0]).toContain("exec 'mycelium' 'sensed' '--cell' '7M6JKG'");
		vi.unstubAllEnvs();
	});
});
