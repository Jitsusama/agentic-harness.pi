/**
 * Where a language server runs: in a scope of its own in the slice of
 * the pi that starts it, where systemd can make one, and otherwise
 * directly, as before.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "vitest";
import type { ServerConfig } from "../../../../lib/core/lsp/config.ts";
import {
	type ScopeSetting,
	scopeSettingHere,
	serverStart,
	sliceOf,
} from "../../../../lib/core/lsp/standalone/own-scope.ts";
import { StandaloneServer } from "../../../../lib/core/lsp/standalone/server.ts";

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
});

describe("how a language server starts", () => {
	const words: [string, ...string[]] = ["tsc", "--lsp", "--stdio"];

	it("starts in a scope of its own in pi's slice where systemd can make one", () => {
		expect(serverStart(words, linux())).toEqual({
			command: "/run/current-system/sw/bin/systemd-run",
			args: [
				"--user",
				"--scope",
				"--quiet",
				"--collect",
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

	it.each<[string, Partial<ScopeSetting>]>([
		["off Linux", { platform: "darwin" }],
		["without a cgroup to read", { cgroup: undefined }],
		["in no slice", { cgroup: `${MANAGER}/init.scope\n` }],
		["without systemd-run in the system's profile", { find: () => undefined }],
		["without a runtime folder", { env: {} }],
		["where no user manager answers", { exists: () => false }],
		["once a scope has failed to start", { failed: "it exited" }],
	])("starts directly %s", (_, over) => {
		expect(serverStart(words, linux(over))).toEqual({
			command: "tsc",
			args: ["--lsp", "--stdio"],
		});
	});
});

describe("a language server started where it runs", () => {
	let dir: string;
	let config: ServerConfig;
	let server: StandaloneServer | undefined;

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
		rmSync(dir, { recursive: true, force: true });
	});

	// The tests' runtime folder is a sandbox, where no user manager
	// answers, so these start with the user's own, as a pi would.
	const runtime =
		process.getuid === undefined ? undefined : `/run/user/${process.getuid()}`;
	const sandboxed = process.env.XDG_RUNTIME_DIR;
	beforeAll(() => {
		if (runtime !== undefined) process.env.XDG_RUNTIME_DIR = runtime;
	});
	afterAll(() => {
		process.env.XDG_RUNTIME_DIR = sandboxed;
	});

	const here = scopeSettingHere();
	const scoped =
		serverStart(["true"], {
			...here,
			env: { ...here.env, XDG_RUNTIME_DIR: runtime },
		}).scope !== undefined;

	/** The cgroup the fixture found itself in, its last line's path. */
	const serverCgroup = (): string =>
		readFileSync(join(dir, "starts.log.cgroup"), "utf8")
			.split("\n")
			.find((line) => line.startsWith("0::"))
			?.slice(3) ?? "";

	it.skipIf(!scoped)(
		"runs in a scope of its own in the slice of the pi that started it",
		async () => {
			server = await StandaloneServer.start(config, dir, process.execPath);

			const steps = serverCgroup().split("/");
			expect(steps.at(-1)).toMatch(/^pi-lsp-\d+-[0-9a-f]{8}\.scope$/u);
			expect(steps.at(-2)).toBe(sliceOf(here.cgroup ?? ""));
		},
		15_000,
	);

	it.skipIf(!scoped)(
		"runs a fenced one in a scope of its own too, as its fence launches it",
		async () => {
			const words = (given: readonly string[]) =>
				given.map((word) => `'${word.replaceAll("'", `'\\''`)}'`).join(" ");
			server = await StandaloneServer.start(
				config,
				dir,
				process.execPath,
				{
					key: "fence|test",
					launch: async (given) => ({
						text: `exec ${words(given)}`,
						env: process.env,
					}),
					refuses: () => undefined,
				},
				undefined,
				() => "bash",
			);

			expect(serverCgroup().split("/").at(-1)).toMatch(/^pi-lsp-.*\.scope$/u);
		},
		15_000,
	);

	// Last here: a failed scope is remembered for the rest of the process.
	it("starts again directly when its scope fails to start", async () => {
		server = await StandaloneServer.start(
			config,
			dir,
			process.execPath,
			undefined,
			undefined,
			undefined,
			() =>
				linux({ find: () => "false", cgroup: here.cgroup ?? linux().cgroup }),
		);

		expect(server.serverName).toBe("fake");
		if (existsSync("/proc/self/cgroup"))
			expect(serverCgroup().split("/").at(-1)).not.toMatch(/^pi-lsp-/u);
	}, 30_000);
});
