/**
 * lent-check-gate.sh and host-gate.sh on a cloud room, which runs no
 * nix-offload keeper and borrows no builder: each runs its check there
 * itself, in a checkout it cuts from its own store. On 4 December every
 * seat but two moved to a room, where both gates refused every harness
 * change and three merged on the gate's steps run by hand. bash runs
 * each script as it stands, in a clone of a bare origin, with stand-ins
 * on its PATH: a nix-offload with no keeper, a hostname that says which
 * machine this is, and the tools a run looks for. The check a commit
 * runs is the commit's own scripts/lent-check-run.sh, as on a lender,
 * so each case commits one that says what it was run with.
 */

import { execFile, spawn } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { isRecord } from "../../lib/internal/record.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
	removeAll,
} from "../lib/internal/carry/support/machines.ts";
import { git } from "../support/git-fixture.ts";
import { until } from "../support/until.ts";
// Imported only to be named, so `--changed` runs this file when a script
// it runs changes alone; it runs them from their paths below.
import "../../scripts/gate-here.sh";
import "../../scripts/host-gate.sh";
import "../../scripts/lent-check-gate.sh";
// The check a gate runs on a room is the commit's own, which each case
// commits a stand-in for at this path.
import "../../scripts/lent-check-run.sh";
import "./gate-here-check.sh";
import "./gate-here-pnpm.sh";

const run = promisify(execFile);
const SCRIPTS = join(import.meta.dirname, "..", "..", "scripts");
const LENT_GATE = join(SCRIPTS, "lent-check-gate.sh");
const HOST_GATE = join(SCRIPTS, "host-gate.sh");
/** The tools a gate's words name, which it finds in the profiles. */
const TOOLS = ["bash", "mycelium", "fd", "rg", "script"] as const;
/** A cloud room's name, as the gcp-provider gives one. */
const ROOM = "v2s-gcp-provider-pur3w9-1796380160";

const made: string[] = [];
afterEach(() => {
	removeAll(made);
});

/** A program on the stand-in PATH. */
function program(bin: string, name: string, script: string): void {
	writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${script}\n`);
	chmodSync(join(bin, name), 0o755);
}

/** The check a commit carries, scripts/lent-check-run.sh's stand-in. */
const CHECK = readFileSync(
	join(import.meta.dirname, "gate-here-check.sh"),
	"utf8",
);
/** pnpm's stand-in, which runs test:host's. */
const PNPM = join(import.meta.dirname, "gate-here-pnpm.sh");

/**
 * A harness clone on a machine with no keeper, named `ROOM` unless a
 * case says otherwise, with a runtime, a profile of the tools a gate's words name, and
 * stand-ins for the tools a run here looks for.
 */
async function machine() {
	const origin = await bareOrigin(made);
	const checkout = await cloneAt(origin, join(folder(made, "clone"), "h"));
	const state = folder(made, "state");
	const runtime = folder(made, "runtime");
	const profile = folder(made, "profile");
	const store = folder(made, "store");
	for (const tool of TOOLS) {
		const home = join(store, `0000-${tool}`, "bin");
		mkdirSync(home, { recursive: true });
		writeFileSync(join(home, tool), "");
		chmodSync(join(home, tool), 0o755);
		symlinkSync(join(home, tool), join(profile, tool));
	}
	const bin = folder(made, "bin");
	program(
		bin,
		"nix-offload",
		'[[ "$1 $2" == "passed ran" ]] || exit 64\nexit 69',
	);
	program(bin, "hostname", 'echo "$FAKE_HOST"');
	for (const tool of ["gcc", "mycelium"]) program(bin, tool, "exit 0");
	// A stand-in for the node a run here looks for, which still walks what
	// a host's program reaches when host-gate.sh asks it to.
	program(
		bin,
		"node",
		`if [[ "$1" == */host-reach.ts ]]; then exec "${process.execPath}" "$@"; fi\nexit 0`,
	);
	copyFileSync(PNPM, join(bin, "pnpm"));
	chmodSync(join(bin, "pnpm"), 0o755);
	const runs = join(folder(made, "runs"), "runs");
	writeFileSync(runs, "");
	return { checkout, state, runtime, profile, bin, runs, origin };
}

type Machine = Awaited<ReturnType<typeof machine>>;

/** Commits `files`, and the check, on a branch of its own. */
async function change(on: Machine, ...files: string[]): Promise<string> {
	await git(on.checkout, "checkout", "-q", "-B", "work", "origin/main");
	const all = [...files, "scripts/lent-check-run.sh"];
	for (const file of all) {
		const path = join(on.checkout, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, file.endsWith("lent-check-run.sh") ? CHECK : file);
	}
	await git(on.checkout, "add", ...all);
	await git(on.checkout, "commit", "-q", "-m", `change ${files.join(" ")}`);
	return git(on.checkout, "rev-parse", "HEAD");
}

/** What `gate` answers for `sha` on a machine named `host`. */
async function answer(
	on: Machine,
	gate: string,
	sha: string,
	host = ROOM,
	given: NodeJS.ProcessEnv = {},
): Promise<{ code: number; said: string }> {
	const env: NodeJS.ProcessEnv = {
		PATH: `${on.bin}:${process.env.PATH ?? ""}`,
		HOME: on.state,
		XDG_STATE_HOME: on.state,
		PI_HOST_RUNTIME: on.runtime,
		HOST_TEST_PROFILES: on.profile,
		FAKE_HOST: host,
		FAKE_RUNS: on.runs,
		// Never the build this machine's own node published: the stand-in
		// mycelium is a script, so the gate would look behind it.
		HOST_GATE_PUBLISHED: join(on.state, "published-none"),
		...given,
	};
	try {
		const { stdout, stderr } = await run("bash", [gate, sha], {
			cwd: on.checkout,
			env,
		});
		return { code: 0, said: stdout + stderr };
	} catch (error) {
		if (!isRecord(error)) throw error;
		const { code, stdout, stderr } = error;
		return {
			code: typeof code === "number" ? code : -1,
			said: `${typeof stdout === "string" ? stdout : ""}${typeof stderr === "string" ? stderr : ""}`,
		};
	}
}

/** Where the gates keep their store, and what a run here said. */
function gateHome(on: Machine): string {
	return join(on.state, "pi", "agentic-harness.pi", "merge-gate");
}

/** What the run of `check` at `sha` said, as the gate kept it. */
function kept(on: Machine, sha: string, check: string): string {
	return readFileSync(
		join(gateHome(on), "here", `${sha}.${check}.log`),
		"utf8",
	);
}

/** How many times a check ran on `on`. */
function runs(on: Machine): number {
	return readFileSync(on.runs, "utf8").split("\n").filter(Boolean).length;
}

/** The checkouts a run left under the gate's home. */
function trees(on: Machine): string[] {
	return readdirSync(gateHome(on)).filter((name) => name.startsWith("tree."));
}

/** The scratch folder the run of `check` at `sha` said it was given. */
function scratchOf(on: Machine, sha: string, check: string): string {
	const said = /TMPDIR (\/tmp\/gate\.[A-Za-z0-9]+),/.exec(kept(on, sha, check));
	if (said?.[1] === undefined) throw new Error("the run named no scratch");
	return said[1];
}

/** How long a gate is given to start its check, under the case's own limit. */
const STARTS_WITHIN_MS = 20_000;

describe("lent-check-gate.sh on a cloud room", () => {
	it("runs the check itself at the commit, in a checkout of its own, and hands on", async () => {
		const on = await machine();
		const base = await git(on.checkout, "rev-parse", "origin/main");
		const sha = await change(on, "lib/tidy.ts");

		const answered = await answer(on, LENT_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(
			`this room runs no keeper, so the check runs here at ${sha} against ${base}`,
		);
		expect(answered.said).toContain(
			`the check passed here at ${sha} against ${base}`,
		);
		expect(answered.said, "host-gate judges it next").toContain(
			`host-gate: ${sha} touches nothing`,
		);
		const said = kept(on, sha, "lent-check");
		expect(said).toContain(
			`checked ${sha} against ${base} in ${gateHome(on)}/tree.`,
		);
		expect(said, "the room's own tools serve it").toContain("inside 1,");
		expect(said, "its temporary files have a short folder").toMatch(
			/TMPDIR \/tmp\/gate\.[A-Za-z0-9]+,/,
		);
		expect(said, "it names the session's origin").toContain(
			`origin ${on.origin}`,
		);
	});

	it("leaves no checkout and no temporary folder behind", async () => {
		const on = await machine();
		const sha = await change(on, "lib/tidy.ts");

		await answer(on, LENT_GATE, sha);

		expect(trees(on)).toEqual([]);
		const scratch = scratchOf(on, sha, "lent-check");
		expect(existsSync(scratch), scratch).toBe(false);
	});

	// A whole-suite run on a room on 4 December was cut off at fifty
	// minutes and left its checkout and its scratch behind.
	it("leaves neither behind when it is stopped mid-run", async () => {
		const on = await machine();
		const sha = await change(on, "lib/slow.ts");
		const gate = spawn("bash", [LENT_GATE, sha], {
			cwd: on.checkout,
			detached: true,
			stdio: "ignore",
			env: {
				PATH: `${on.bin}:${process.env.PATH ?? ""}`,
				HOME: on.state,
				XDG_STATE_HOME: on.state,
				FAKE_HOST: ROOM,
				FAKE_RUNS: on.runs,
			},
		});
		const ended = new Promise<void>((settle) =>
			gate.on("exit", () => settle()),
		);
		await until("the check's start", () => runs(on) === 1, STARTS_WITHIN_MS);
		const scratch = scratchOf(on, sha, "lent-check");
		expect(trees(on), "its checkout is there while it runs").toHaveLength(1);

		// The whole group, as stopping a job stops it.
		if (gate.pid === undefined) throw new Error("the gate never started");
		process.kill(-gate.pid, "SIGTERM");
		await ended;

		expect(trees(on)).toEqual([]);
		expect(existsSync(scratch), scratch).toBe(false);
	}, 30_000);

	it("sweeps a checkout a killed run left hours ago, and not a young one", async () => {
		const on = await machine();
		const sha = await change(on, "lib/tidy.ts");
		const old = join(gateHome(on), "tree.killed");
		const young = join(gateHome(on), "tree.running");
		mkdirSync(join(old, "node_modules"), { recursive: true });
		mkdirSync(young, { recursive: true });
		const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60_000);
		utimesSync(old, fourHoursAgo, fourHoursAgo);

		const answered = await answer(on, LENT_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(trees(on)).toEqual(["tree.running"]);
	});

	it("hands its run no GIT_ variable the gate was given", async () => {
		const on = await machine();
		const sha = await change(on, "lib/tidy.ts");

		const answered = await answer(on, LENT_GATE, sha, ROOM, {
			GIT_PLANTED: "a variable a session set",
		});

		expect(answered.code, answered.said).toBe(0);
		expect(kept(on, sha, "lent-check")).toContain("handed no GIT_ variable");
	});

	it("refuses what fails there, with what the run said and where the rest is", async () => {
		const on = await machine();
		const base = await git(on.checkout, "rev-parse", "origin/main");
		const sha = await change(on, "lib/broken.ts");

		const answered = await answer(on, LENT_GATE, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("tsc: lib/broken.ts is wrong");
		expect(answered.said).toContain(
			`the check run here at ${sha} against ${base} ended 3, so it doesn't merge.`,
		);
		expect(answered.said).toContain(
			`All it said is in ${gateHome(on)}/here/${sha}.lent-check.log.`,
		);
		expect(answered.said).not.toContain("host-gate:");
	});

	it("checks the commit's own files, whatever the checkout holds since", async () => {
		const on = await machine();
		const sha = await change(on, "lib/broken.ts");
		rmSync(join(on.checkout, "lib/broken.ts"));
		writeFileSync(
			join(on.checkout, "scripts/lent-check-run.sh"),
			"#!/usr/bin/env bash\nexit 0\n",
		);

		const answered = await answer(on, LENT_GATE, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("tsc: lib/broken.ts is wrong");
	});

	it("keeps no pass, so a merge asked again runs its check again", async () => {
		const on = await machine();
		const sha = await change(on, "lib/tidy.ts");

		const first = await answer(on, LENT_GATE, sha);
		const again = await answer(on, LENT_GATE, sha);

		expect([first.code, again.code], again.said).toEqual([0, 0]);
		expect(runs(on)).toBe(2);
	});

	it("refuses with no keeper on a machine that is no room, running nothing", async () => {
		const on = await machine();
		const sha = await change(on, "lib/tidy.ts");

		const answered = await answer(on, LENT_GATE, sha, "kestrel");

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("runs no nix-offload keeper");
		expect(answered.said).toContain(
			"Merge it from a machine that runs one, or from a cloud room, where the gate runs the check itself.",
		);
		expect(runs(on)).toBe(0);
	});

	it.each([
		"v2s-gcp-provide-pur3w9-1796380160",
		"xv2s-gcp-provider-pur3w9-1796380160",
		"V2S-GCP-PROVIDER-pur3w9-1796380160",
		"v2s-gcp-provider",
	])("takes %s for no room, however near a room's name", async (host) => {
		const on = await machine();
		const sha = await change(on, "lib/tidy.ts");

		const answered = await answer(on, LENT_GATE, sha, host);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("runs no nix-offload keeper");
		expect(runs(on)).toBe(0);
	});
});

describe("host-gate.sh on a cloud room", () => {
	it("runs test:host itself at the commit, on the runtime named, for a change hosts run", async () => {
		const on = await machine();
		const sha = await change(on, "host/engine/engine.ts");

		const answered = await answer(on, HOST_GATE, sha, ROOM, {
			PI_HOST_WORKERS: "3",
		});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(
			`this room runs no keeper, so test:host runs here at ${sha} on ${on.runtime}`,
		);
		expect(answered.said).toContain(
			`test:host passed here at ${sha} on ${on.runtime}`,
		);
		expect(kept(on, sha, "test-host")).toContain(
			`test:host at ${sha} on ${on.runtime} with ${on.bin}/mycelium, 3 at once, in ${gateHome(on)}/tree.`,
		);
	});

	// On 8 December a room's own mycelium was a wrapper script that picks
	// the build to run. The attach cases read their client's bytes, found
	// a script, and failed test:host on every such room.
	describe("whose mycelium is a wrapper", () => {
		/** A made build's folder, holding `client` as its mycelium. */
		const build = (name: string, client = "\x7fELF a client") => {
			const home = join(folder(made, name), "bin");
			mkdirSync(home, { recursive: true });
			writeFileSync(join(home, "mycelium"), client);
			chmodSync(join(home, "mycelium"), 0o755);
			return dirname(home);
		};
		/** A file naming `taken` as the build the node published. */
		const publishing = (taken: string) => {
			const file = join(folder(made, "taken"), "build");
			writeFileSync(file, `${taken}\n`);
			return file;
		};
		/** The wrapper, as an image writes it, naming `own` as its own. */
		const wrapper = (on: Machine, own: string) =>
			program(
				on.bin,
				"mycelium",
				`own=${own}\nown=\${own:?}\nexec "\${own}" "$@"`,
			);
		const BEHIND =
			"is a wrapper, so test:host's attach cases run the build behind it, ";
		const AS_IT_IS =
			"is a wrapper that names no build this account can run, so test:host's attach cases run it as it is";

		it.each([
			["the image's build, which the wrapper names", () => undefined, "image"],
			[
				"the build the node published, before the image's",
				() => publishing(build("published")),
				"published",
			],
			// What a room meets as its node takes another build: the one
			// published is swept, or what stands there is no build.
			[
				"the image's build, where the one published is gone",
				() => publishing(join(folder(made, "gone"), "none")),
				"image",
			],
			[
				"the image's build, where the one published is a script itself",
				() => publishing(build("scripted", "#!/bin/sh\nexit 0\n")),
				"image",
			],
		])("hands test:host %s, and says so", async (_, published, which) => {
			const on = await machine();
			const sha = await change(on, "host/engine/engine.ts");
			const image = build("image");
			wrapper(on, `${image}/bin/mycelium`);
			const taken = published();

			const answered = await answer(on, HOST_GATE, sha, ROOM, {
				PI_HOST_WORKERS: "3",
				...(taken === undefined ? {} : { HOST_GATE_PUBLISHED: taken }),
			});

			expect(answered.code, answered.said).toBe(0);
			expect(kept(on, sha, "test-host")).toMatch(
				new RegExp(` with \\S+-${which}-\\S+/bin/mycelium, 3 at once`),
			);
			expect(answered.said).toMatch(
				new RegExp(`${BEHIND}\\S+-${which}-\\S+/bin/mycelium`),
			);
		});

		it.each([
			["a build that isn't there", () => "/nonexistent/bin/mycelium"],
			// A folder can be "run" as far as a test of its mode goes.
			["a folder", () => join(build("folder"), "bin")],
			[
				"a file that can't be run",
				() => {
					const client = join(build("plain"), "bin", "mycelium");
					chmodSync(client, 0o644);
					return client;
				},
			],
		])(
			"hands test:host the room's mycelium as it is, and says so, where the wrapper names %s",
			async (_, own) => {
				const on = await machine();
				const sha = await change(on, "host/engine/engine.ts");
				wrapper(on, own());

				const answered = await answer(on, HOST_GATE, sha, ROOM, {
					PI_HOST_WORKERS: "3",
				});

				expect(answered.code, answered.said).toBe(0);
				expect(kept(on, sha, "test-host")).toContain(
					` with ${on.bin}/mycelium, 3 at once`,
				);
				expect(answered.said).toContain(AS_IT_IS);
			},
		);

		it("looks behind nothing where the room's mycelium is a build already", async () => {
			const on = await machine();
			const sha = await change(on, "host/engine/engine.ts");
			writeFileSync(join(on.bin, "mycelium"), "\x7fELF a client");

			const answered = await answer(on, HOST_GATE, sha, ROOM, {
				PI_HOST_WORKERS: "3",
				HOST_GATE_PUBLISHED: publishing(build("published")),
			});

			expect(answered.code, answered.said).toBe(0);
			expect(kept(on, sha, "test-host")).toContain(
				` with ${on.bin}/mycelium, 3 at once`,
			);
			expect(answered.said).not.toContain("wrapper");
		});
	});

	// A case that passed only when asked again is no reason to hold a
	// merge, and is never hidden: the gate's own lines name it.
	it("says which cases test:host asked twice, where it passed", async () => {
		const on = await machine();
		const sha = await change(on, "host/twice.ts");

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(
			[
				"host-gate: test:host asked 2 case(s) twice, each passing the second time:",
				"  tests/host/end-to-end/early-attach.test.ts: draws a window",
				"  tests/host/engine/engine.test.ts: opens",
				"",
			].join("\n"),
		);
		// The names end at the first line that isn't one.
		expect(answered.said).not.toContain("Test Files");
		expect(answered.said).not.toContain("Duration");
	});

	it("names the first twenty of the cases asked twice, under their whole count", async () => {
		const on = await machine();
		const sha = await change(on, "host/twice-many.ts");

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain("test:host asked 25 case(s) twice");
		expect(answered.said).toContain("  engine.test.ts: case 20\n");
		expect(answered.said).not.toContain("engine.test.ts: case 21");
	});

	it("says nothing of asking twice where no case was", async () => {
		const on = await machine();
		const sha = await change(on, "host/engine/engine.ts");

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).not.toContain("twice");
	});

	it("refuses a change whose test:host fails there, with what it said", async () => {
		const on = await machine();
		const sha = await change(on, "host/broken.ts");

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("E7: a case failed");
		expect(answered.said).toContain(
			`test:host run here on ${on.runtime} ended 1, so it doesn't merge.`,
		);
	});

	it("refuses, running no suite, where the commit's dependencies can't be installed", async () => {
		const on = await machine();
		const sha = await change(on, "host/uninstalled.ts");

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("so it doesn't merge.");
		expect(runs(on), "test:host never ran").toBe(0);
	});

	it("runs nothing for a change that touches nothing hosts run", async () => {
		const on = await machine();
		const sha = await change(on, "docs/notes.md");

		const answered = await answer(on, HOST_GATE, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(`${sha} touches nothing pi hosts run`);
		expect(runs(on)).toBe(0);
	});

	it("says how a room is brought a runtime, where none is named", async () => {
		const on = await machine();
		const sha = await change(on, "host/engine/engine.ts");

		const answered = await answer(on, HOST_GATE, sha, ROOM, {
			PI_HOST_RUNTIME: join(on.runtime, "none"),
		});

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("names nothing");
		expect(answered.said).toContain(
			"A room runs no hosts, so it holds that runtime only once it is brought: nix-store -r STORE-PATH, with the path the desktop's hosts run, then name it in PI_HOST_RUNTIME",
		);
		expect(runs(on)).toBe(0);
	});

	it("refuses with no keeper on a machine that is no room, running nothing", async () => {
		const on = await machine();
		const sha = await change(on, "host/engine/engine.ts");

		const answered = await answer(on, HOST_GATE, sha, "kestrel");

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("runs no nix-offload keeper");
		expect(runs(on)).toBe(0);
	});
});
