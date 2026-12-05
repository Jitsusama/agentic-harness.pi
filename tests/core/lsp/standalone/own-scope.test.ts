/**
 * Where a language server runs: in a scope of its own in the slice of
 * the pi that starts it, where systemd can make one, and otherwise
 * directly, as before.
 */

import { ChildProcess, spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { ServerConfig } from "../../../../lib/core/lsp/config.ts";
import {
	SCOPE_DESCRIPTION,
	type ScopeSetting,
	scopeSettingHere,
	serverStart,
	sliceOf,
} from "../../../../lib/core/lsp/standalone/own-scope.ts";
import { StandaloneServer } from "../../../../lib/core/lsp/standalone/server.ts";
import { stayingWithPi } from "../../../../lib/internal/process/stays-with-pi.ts";
import { systemProgram } from "../../../../lib/internal/sandbox/system-program.ts";
import { until } from "../../../support/until.ts";

const fixture = fileURLToPath(
	new URL("./fixtures/dying-server.mjs", import.meta.url),
);

const MANAGER = "0::/user.slice/user-1000.slice/user@1000.service";

/** A Linux setting where systemd can make a scope, with `over` laid on. */
const linux = (over: Partial<ScopeSetting> = {}): ScopeSetting => ({
	platform: "linux",
	cgroup: `${MANAGER}/agents.slice/pi-host-work-background.service\n`,
	env: { XDG_RUNTIME_DIR: "/run/user/1000" },
	exists: (path) => path === "/run/user/1000/bus",
	find: (program) => `/run/current-system/sw/bin/${program}`,
	name: "42-abcdef01",
	...over,
});

describe("the slice a pi sits in", () => {
	it.each([
		[
			"a pi host's unit",
			"agents.slice/pi-host-work-background.service",
			"agents.slice",
		],
		["a terminal's scope", "app.slice/kitty-123-0.scope", "app.slice"],
		[
			"a scope in a slice within a slice",
			"jobs.slice/jobs-work-unranked.slice/run-u8.scope",
			"jobs-work-unranked.slice",
		],
	])("is the nearest above it, for %s", (_, below, slice) => {
		expect(sliceOf(`${MANAGER}/${below}\n`)).toBe(slice);
	});

	it("is none for a pi in the user manager's own cgroup", () => {
		expect(sliceOf(`${MANAGER}/init.scope\n`)).toBeUndefined();
	});

	it("is none outside a user manager", () => {
		expect(sliceOf("0::/system.slice/sshd.service\n")).toBeUndefined();
	});

	// A cloud room's pi: started by another account's manager.
	it("is none below another account's manager, which this one can't ask", () => {
		const lane = `${MANAGER}/agents.slice/mycelium-pi-a12c6bf8.scope\n`;

		expect(sliceOf(lane, 1001), "the worker, under 1000's").toBeUndefined();
		expect(sliceOf(lane, 1000), "the account it serves").toBe("agents.slice");
		expect(sliceOf(lane), "an account nobody said").toBe("agents.slice");
	});
});

describe("how a language server starts", () => {
	const words: [string, ...string[]] = ["tsc", "--lsp", "--stdio"];

	it("starts in a scope of its own in pi's slice where systemd can make one, expanding nothing", () => {
		expect(serverStart(words, linux())).toEqual({
			command: "/run/current-system/sw/bin/systemd-run",
			args: [
				"--user",
				"--scope",
				"--quiet",
				"--collect",
				"--expand-environment=no",
				`--description=${SCOPE_DESCRIPTION}`,
				"--unit=pi-lsp-42-abcdef01.scope",
				"--slice=agents.slice",
				"--",
				"tsc",
				"--lsp",
				"--stdio",
			],
			scope: "pi-lsp-42-abcdef01.scope",
		});
	});

	it("starts in a scope where only the user manager's private socket answers", () => {
		expect(
			serverStart(
				words,
				linux({ exists: (path) => path === "/run/user/1000/systemd/private" }),
			).scope,
		).toBe("pi-lsp-42-abcdef01.scope");
	});

	it.each<[string, Partial<ScopeSetting>]>([
		["off Linux", { platform: "darwin" }],
		["without a cgroup to read", { cgroup: undefined }],
		["in no slice", { cgroup: `${MANAGER}/init.scope\n` }],
		["below another account's user manager, as on a cloud room", { uid: 1001 }],
		["without systemd-run in the system's profile", { find: () => undefined }],
		["without a runtime folder", { env: {} }],
		["where no user manager answers", { exists: () => false }],
		[
			"where the first scope tried failed to start",
			{ unmade: "Failed to start transient scope unit" },
		],
	])("starts directly %s", (_, over) => {
		expect(serverStart(words, linux(over))).toEqual({
			command: "tsc",
			args: ["--lsp", "--stdio"],
		});
	});
});

// The tests' runtime folder is a sandbox, where no user manager
// answers, so these start with the user's own, as a pi would.
const runtime =
	process.getuid === undefined ? undefined : `/run/user/${process.getuid()}`;
const here = await scopeSettingHere({
	...process.env,
	XDG_RUNTIME_DIR: runtime,
});
/**
 * Whether systemd should make this machine's scopes: Linux, the user's
 * bus, systemd-run in the system's profile and a slice above this
 * process under this account's own manager. Read apart from the probe
 * under test, so a broken probe fails these cases rather than skipping
 * them.
 */
const scoped =
	process.platform === "linux" &&
	runtime !== undefined &&
	existsSync(join(runtime, "bus")) &&
	systemdRunKnowsExpansion() &&
	sliceOf(readFileSync("/proc/self/cgroup", "utf8"), process.getuid?.()) !==
		undefined;

/**
 * Whether the system's systemd-run takes --expand-environment, which
 * systemd 254 brought; an older one refuses every scope, so these
 * cases have nothing to run on.
 */
function systemdRunKnowsExpansion(): boolean {
	const run = systemProgram("systemd-run");
	if (run === undefined) return false;
	const version = spawnSync(run, ["--version"], { encoding: "utf8" });
	const release = Number(/^systemd (\d+)/u.exec(version.stdout ?? "")?.[1]);
	return release >= 254;
}

/**
 * A runtime folder of its own whose bus and manager's socket are the
 * user's, so a scope tried there is tried afresh, and how to break
 * them, as a user manager that stops answering does.
 */
function ownWayToTheManager() {
	const folder = mkdtempSync(join(tmpdir(), "lsp-own-way-"));
	const bus = join(folder, "bus");
	const manager = join(folder, "systemd");
	symlinkSync(join(runtime ?? "", "bus"), bus);
	symlinkSync(join(runtime ?? "", "systemd"), manager);
	return {
		folder,
		env: {
			...process.env,
			XDG_RUNTIME_DIR: folder,
			DBUS_SESSION_BUS_ADDRESS: `unix:path=${bus}`,
		},
		break: () => {
			rmSync(manager);
			rmSync(bus);
			writeFileSync(bus, "");
		},
	};
}

/**
 * Each systemd-run spawned until `stop`, and whether it was spawned
 * staying with pi, through node's own spawn every child goes through.
 */
function watchingSystemdRuns() {
	// Node's own spawn, which its types leave out.
	const prototype = ChildProcess.prototype as unknown as {
		spawn: (this: ChildProcess, options: { file: string }) => unknown;
	};
	const spawn = prototype.spawn;
	const staying: boolean[] = [];
	prototype.spawn = function watched(options) {
		if (options.file.endsWith("/systemd-run")) staying.push(stayingWithPi());
		return spawn.call(this, options);
	};
	return {
		staying,
		stop: () => {
			prototype.spawn = spawn;
		},
	};
}

/**
 * Whether this process was started by another account's user manager,
 * as a cloud room's pi is: in a slice, and not one of its own account's.
 */
const lent =
	process.platform === "linux" &&
	sliceOf(readFileSync("/proc/self/cgroup", "utf8")) !== undefined &&
	sliceOf(readFileSync("/proc/self/cgroup", "utf8"), process.getuid?.()) ===
		undefined;

describe.skipIf(!lent)("below another account's user manager", () => {
	it("tries no scope, and starts a server directly where it is", () => {
		expect(here.unmade, "no scope was tried, so none failed").toBeUndefined();
		expect(here.forget, "nothing tried to forget").toBeUndefined();
		expect(serverStart(["true"], here)).toEqual({ command: "true", args: [] });
	});
});

describe.skipIf(!scoped)("the first scope tried", () => {
	it("says why it failed where a bus seems to be but no user manager answers", async () => {
		const empty = mkdtempSync(join(tmpdir(), "lsp-no-manager-"));
		writeFileSync(join(empty, "bus"), "");
		try {
			const failing = await scopeSettingHere({
				...process.env,
				XDG_RUNTIME_DIR: empty,
				DBUS_SESSION_BUS_ADDRESS: `unix:path=${join(empty, "bus")}`,
			});

			expect(failing.unmade, "a reason the scope went unmade").toBeTruthy();
			expect(serverStart(["tsc"], failing)).toEqual({
				command: "tsc",
				args: [],
			});
		} finally {
			rmSync(empty, { recursive: true, force: true });
		}
	});

	// Node refuses such an environment as the spawn starts, by a throw.
	it("says why it failed where the try's spawn throws, and never rejects after", async () => {
		const way = ownWayToTheManager();
		const refused = { ...way.env, REFUSED: "a\0b" };
		try {
			const failing = await scopeSettingHere(refused);
			const again = await scopeSettingHere(refused);

			expect(failing.unmade).toMatch(/null bytes/u);
			expect(again.unmade, "the kept answer, still an answer").toBe(
				failing.unmade,
			);
			expect(serverStart(["tsc"], failing)).toEqual({
				command: "tsc",
				args: [],
			});
		} finally {
			rmSync(way.folder, { recursive: true, force: true });
		}
	});

	it("started where the user manager answers", () => {
		expect(here.unmade).toBeUndefined();
		expect(serverStart(["true"], here).scope).toBeDefined();
	});

	it("is tried again once forgotten, as after a start in a scope failed", async () => {
		const way = ownWayToTheManager();
		try {
			const first = await scopeSettingHere(way.env);
			expect(first.unmade, "the first, on the user's bus").toBeUndefined();
			way.break();
			first.forget?.();

			const again = await scopeSettingHere(way.env);

			expect(again.unmade, "tried again on a bus now broken").toBeTruthy();
		} finally {
			rmSync(way.folder, { recursive: true, force: true });
		}
	});

	it("forgets only its own way's answer, and never one tried after it", async () => {
		const mine = ownWayToTheManager();
		const other = ownWayToTheManager();
		try {
			const first = await scopeSettingHere(mine.env);
			await scopeSettingHere(other.env);
			first.forget?.();
			const newer = await scopeSettingHere(mine.env);
			expect(newer.unmade, "tried again on its own way").toBeUndefined();
			mine.break();
			other.break();

			first.forget?.();

			expect(
				(await scopeSettingHere(mine.env)).unmade,
				"the answer tried after it, kept",
			).toBeUndefined();
			expect(
				(await scopeSettingHere(other.env)).unmade,
				"another way's answer, kept",
			).toBeUndefined();
		} finally {
			rmSync(mine.folder, { recursive: true, force: true });
			rmSync(other.folder, { recursive: true, force: true });
		}
	});

	// Placed in jobs before systemd-run moves it, it would leave its scope
	// empty, so systemd would refuse the first scope tried.
	it("is tried where pi is, out of pi's placement", async () => {
		const way = ownWayToTheManager();
		const runs = watchingSystemdRuns();
		try {
			const tried = await scopeSettingHere(way.env);

			expect(tried.unmade).toBeUndefined();
			expect(runs.staying, "tried once, staying with pi").toEqual([true]);
		} finally {
			runs.stop();
			rmSync(way.folder, { recursive: true, force: true });
		}
	});

	// It runs outside any fence, so a program the fence's PATH finds
	// first would run there unfenced.
	it("runs the system's own program, never one its environment's PATH finds", async () => {
		const way = ownWayToTheManager();
		const planted = join(way.folder, "planted");
		mkdirSync(planted);
		const ran = join(way.folder, "ran");
		for (const name of ["true", "systemd-run"]) {
			writeFileSync(join(planted, name), `#!/bin/sh\ntouch '${ran}'\n`);
			chmodSync(join(planted, name), 0o755);
		}
		try {
			const tried = await scopeSettingHere({
				...way.env,
				PATH: `${planted}:${process.env.PATH ?? ""}`,
			});

			expect(tried.unmade).toBeUndefined();
			expect(tried.forget, "a scope was tried").toBeDefined();
			expect(existsSync(ran), "a planted program ran").toBe(false);
		} finally {
			rmSync(way.folder, { recursive: true, force: true });
		}
	});
});

describe.skipIf(!scoped)("a language server started in its scope", () => {
	let dir: string;
	let config: ServerConfig;
	let server: StandaloneServer | undefined;

	const sandboxed = process.env.XDG_RUNTIME_DIR;
	beforeAll(() => {
		process.env.XDG_RUNTIME_DIR = runtime;
	});
	afterAll(() => {
		if (sandboxed === undefined) delete process.env.XDG_RUNTIME_DIR;
		else process.env.XDG_RUNTIME_DIR = sandboxed;
	});

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "lsp-own-scope-"));
		config = {
			name: "fake",
			command: process.execPath,
			args: [fixture, join(dir, "starts.log")],
			fileTypes: [".fake"],
			rootMarkers: [],
		};
	});

	afterEach(async () => {
		await server?.dispose();
		server = undefined;
		delete process.env.FAKE_LEAVE_BEHIND;
		delete process.env.FAKE_INIT_EXIT;
		rmSync(dir, { recursive: true, force: true });
	});

	/** A cgroup file's path, from its line for the unified hierarchy. */
	const pathOf = (text: string): string =>
		text
			.split("\n")
			.find((line) => line.startsWith("0::"))
			?.slice(3) ?? "";
	const serverCgroup = (): string =>
		pathOf(readFileSync(join(dir, "starts.log.cgroup"), "utf8"));

	it("runs in a scope of its own beside the pi that started it", async () => {
		// pi's placement may move this worker as it runs, so where it was
		// as the server started is either where it was before or after.
		const ownNow = () => pathOf(readFileSync("/proc/self/cgroup", "utf8"));
		const before = ownNow();
		server = await StandaloneServer.start(config, dir, process.execPath);
		const after = ownNow();

		const cgroup = serverCgroup();
		expect(cgroup.split("/").at(-1)).toMatch(
			/^pi-lsp-\d+-[0-9a-f]{8}\.scope$/u,
		);
		expect([dirname(before), dirname(after)]).toContain(dirname(cgroup));
	}, 15_000);

	it("runs a fenced one in a scope of its own, its fence's text read by bash alone", async () => {
		const quoted = (given: readonly string[]) =>
			given.map((word) => `'${word.replaceAll("'", `'\\''`)}'`).join(" ");
		const seen = join(dir, "seen");
		server = await StandaloneServer.start(
			config,
			dir,
			process.execPath,
			{
				key: "fence|test",
				// Its own pid and the pipe pi holds for its life, as a fence's
				// watcher reads them: what systemd would expand, it mustn't.
				launch: async (given) => ({
					text: `[ -e /proc/$$/fd/3 ] && echo "\${BASH_VERSION:+bash}" > '${seen}'; exec ${quoted(given)}`,
					env: process.env,
				}),
				refuses: () => undefined,
			},
			undefined,
			() => "bash",
		);

		expect(readFileSync(seen, "utf8")).toBe("bash\n");
		expect(serverCgroup().split("/").at(-1)).toMatch(/^pi-lsp-.*\.scope$/u);
	}, 15_000);

	it("starts a fenced one directly where the fence's environment reaches no user manager", async () => {
		const empty = mkdtempSync(join(tmpdir(), "lsp-fence-no-manager-"));
		writeFileSync(join(empty, "bus"), "");
		const quoted = (given: readonly string[]) =>
			given.map((word) => `'${word.replaceAll("'", `'\\''`)}'`).join(" ");
		try {
			server = await StandaloneServer.start(
				config,
				dir,
				process.execPath,
				{
					key: "fence|elsewhere",
					launch: async (given) => ({
						text: `exec ${quoted(given)}`,
						env: {
							...process.env,
							XDG_RUNTIME_DIR: empty,
							DBUS_SESSION_BUS_ADDRESS: `unix:path=${join(empty, "bus")}`,
						},
					}),
					refuses: () => undefined,
				},
				undefined,
				() => "bash",
			);

			expect(serverCgroup().split("/").at(-1)).not.toMatch(/^pi-lsp-/u);
		} finally {
			rmSync(empty, { recursive: true, force: true });
		}
	}, 15_000);

	// Placed in jobs before systemd-run moves it, it would leave its
	// scope empty, so systemd would refuse it.
	it("is spawned where pi is, out of pi's placement", async () => {
		// Its way to the manager was tried as this file loaded, so the one
		// systemd-run here is the server's own.
		const runs = watchingSystemdRuns();
		try {
			server = await StandaloneServer.start(config, dir, process.execPath);
		} finally {
			runs.stop();
		}

		expect(runs.staying).toEqual([true]);
	}, 15_000);

	it("describes its scope as a language server, never by the fence's text", async () => {
		server = await StandaloneServer.start(config, dir, process.execPath);
		const scope = serverCgroup().split("/").at(-1) ?? "";

		const shown = spawnSync(
			"systemctl",
			["--user", "show", "--property=Description", "--value", scope],
			{ encoding: "utf8" },
		);
		expect(shown.stdout.trim()).toBe(SCOPE_DESCRIPTION);
	}, 15_000);

	it("starts a server that fails in its scope once, never again directly", async () => {
		process.env.FAKE_INIT_EXIT = "1";
		const forget = vi.fn();
		const scopes = async (env: NodeJS.ProcessEnv) => ({
			...(await scopeSettingHere(env)),
			forget,
		});

		await expect(
			StandaloneServer.start(
				config,
				dir,
				process.execPath,
				undefined,
				undefined,
				undefined,
				scopes,
			),
		).rejects.toThrow();

		const starts = readFileSync(join(dir, "starts.log"), "utf8");
		expect(starts.split("\n").filter(Boolean)).toEqual(["start"]);
		expect(serverCgroup().split("/").at(-1), "started in its scope").toMatch(
			/^pi-lsp-/u,
		);
		expect(forget, "the next start tries a scope again").toHaveBeenCalledOnce();
	}, 15_000);

	it("ends what it left running in its scope once it has gone", async () => {
		process.env.FAKE_LEAVE_BEHIND = "1";
		server = await StandaloneServer.start(config, dir, process.execPath);
		const left = Number(readFileSync(join(dir, "starts.log.left"), "utf8"));
		const scope = serverCgroup().split("/").at(-1) ?? "";
		try {
			await server.dispose();
			server = undefined;

			await until("the process it left to end", () => !alive(left), 10_000);
			const state = spawnSync("systemctl", ["--user", "is-active", scope], {
				encoding: "utf8",
			});
			// What systemctl says of a scope that has gone, never its silence.
			expect(state.stdout.trim()).toMatch(/^(inactive|failed)$/u);
		} finally {
			// A failing case leaves nothing running past the file.
			if (alive(left)) process.kill(left, "SIGKILL");
		}
	}, 30_000);
});

/** Whether the process `pid` still runs. */
function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		// No such process: it has gone.
		return false;
	}
}
