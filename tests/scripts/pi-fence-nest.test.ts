/**
 * pi-fence's nest as it runs (lib/internal/fence/fence-nest.ts): node
 * running the script as it stands, its runner serving a store of the
 * test's own, and a command asking it with `pi-fence nest`. Then a
 * strict fence laid for real, where this machine can lay one: a command
 * under its Landlock makes no mount namespace, which a test partition's
 * own bubblewrap needs, while a store program the nest runs for it does,
 * and one outside the store is refused and stays under Landlock.
 */

import { execFile, execFileSync, spawn, spawnSync } from "node:child_process";
import {
	chmodSync,
	closeSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NEVER_THROUGH } from "../../lib/internal/fence/fence.ts";
import { NEST_SOCKET_VARIABLE } from "../../lib/internal/fence/fence-nest.ts";
import { steeringLess } from "../../lib/internal/fence/fence-nest-serve.ts";
import { ROOM_NIX_DOOR } from "../../lib/internal/fence/fence-nix-door.ts";
import { fenceRunText } from "../../lib/internal/fence/fence-run.ts";
import { sandboxFor } from "../../lib/internal/sandbox/sandbox.ts";
import { quoted } from "../../lib/internal/sandbox/sandbox-shell.ts";

const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "pi-fence.ts");

/** A store path's hash, as Nix spells one. */
const HASH = "0123456789abcdfghijklmnpqrsvwxyz";

/** How a refused nested run exits. */
const REFUSED = 126;

/** What a run said, and how it ended. */
interface Ran {
	readonly status: number | null;
	readonly stdout: string;
	readonly stderr: string;
}

/** Writes a program at `path` that runs `body` with sh, or `shell`. */
function program(path: string, body: string, shell = "/bin/sh"): void {
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, `#!${shell}\n${body}\n`, { mode: 0o755 });
}

/** How long a test that waits on what a program left may take. */
const WAITING_MS = 30_000;

/**
 * A program's body that starts a sleep in a session of its own, its pid
 * in `$1`, `how` before it, and says "escaped" once the sleep leads that
 * session, so a test knows it left the group before the program ended.
 */
function escapingBody(how: string): string {
	return [
		// Found first, since `env -i` leaves no PATH to find it by.
		"s=$(command -v sleep)",
		`setsid ${how} sh -c 'echo $$ > "$1"; exec "$2" 120' _ "$1" "$s" &`,
		'for i in $(seq 50); do [ -s "$1" ] && break; sleep 0.1; done',
		'p=$(cat "$1"); [ "$(cut -d" " -f6 /proc/$p/stat)" = "$p" ] && echo escaped',
		"echo ended",
	].join("\n");
}

// The runner reopens its journal through /proc/self/fd, which a Mac
// lacks, and the nest is laid only on Linux.
describe.skipIf(process.platform !== "linux")(
	"pi-fence's nest, served and asked",
	() => {
		let base: string;
		let store: string;
		let journal: string;
		let tec: string;
		let steered: string;
		let unrunnable: string;
		let leaving: string;
		let holding: string;
		let escaping: string;
		let unmarked: string;
		let abandoned: string;
		let traced: string;

		beforeAll(() => {
			// Not resolved further: a Unix socket's path may be at most 107 bytes.
			base = mkdtempSync(join(tmpdir(), "pn-"));
			store = join(base, "store");
			journal = join(base, "runs.jsonl");
			tec = join(store, `${HASH}-tec-1.2/bin/tec`);
			program(tec, 'cat; echo " args:$*"; echo said >&2; exit 3');
			program(join(base, "tec"), "echo ran-outside");
			steered = join(store, `${HASH}-tec-2.0/bin/tec`);
			program(
				steered,
				'for name in LD_LIBRARY_PATH BASH_ENV PYTHONSTARTUP SHELLOPTS PS4 PERL5OPT GIT_CONFIG_COUNT KEPT; do printf "%s=%s " "$name" "$(printenv "$name" || echo unset)"; done; echo',
			);
			unrunnable = join(store, `${HASH}-tec-3.0/bin/tec`);
			program(unrunnable, "echo ran");
			chmodSync(unrunnable, 0o644);
			leaving = join(store, `${HASH}-world-testPartition4/bin/run`);
			program(leaving, 'sleep 30 </dev/null >/dev/null 2>&1 & echo $! > "$1"');
			holding = join(store, `${HASH}-world-testPartition5/bin/run`);
			// Its sleep keeps the program's output open after it exits.
			program(holding, 'sleep 120 & echo $! > "$1"; echo ended');
			escaping = join(store, `${HASH}-world-testPartition7/bin/run`);
			// Its sleep leaves the program's group, so stopping that misses it.
			program(escaping, escapingBody(""));
			unmarked = join(store, `${HASH}-world-testPartition8/bin/run`);
			// Its sleep clears its environment too, so no mark finds it.
			program(unmarked, escapingBody("env -i"));
			abandoned = join(store, `${HASH}-world-testPartition10/bin/run`);
			// It runs on after its sleep escapes, until its asker is gone.
			program(abandoned, `${escapingBody("")}\nexec "$s" 120`);
			traced = join(store, `${HASH}-world-testPartition9/bin/run`);
			program(
				traced,
				"echo plain",
				execFileSync("sh", ["-c", "command -v bash"], {
					encoding: "utf8",
					stdio: ["ignore", "pipe", "pipe"],
				}).trim(),
			);
		});

		afterAll(() => {
			// Here rather than in the test, which a timeout leaves unfinished.
			for (const name of ["escaping.pid", "unmarked.pid", "abandoned.pid"]) {
				const escaped = join(base, name);
				if (!existsSync(escaped)) continue;
				try {
					process.kill(Number(readFileSync(escaped, "utf8")), "SIGKILL");
				} catch {
					// Already gone, so nothing is left running.
				}
			}
			rmSync(base, { recursive: true, force: true });
		});

		/** Runs `inner` with bash as the runner's child, the runner journalling to `journal`. */
		const served = (
			inner: string,
			env: NodeJS.ProcessEnv = {},
		): Promise<Ran> => {
			const socket = join(base, "nest", "sock");
			const fd = openSync(journal, "a");
			const runner = spawn(
				process.execPath,
				[
					SCRIPT,
					"nest-serve",
					"--socket",
					socket,
					"--journal-fd",
					"4",
					"--store",
					store,
					"--",
					"bash",
					"-c",
					inner,
				],
				{
					cwd: base,
					env: {
						...process.env,
						[NEST_SOCKET_VARIABLE]: socket,
						PI_SESSION_ID: "s-1",
						PIFENCE: `${process.execPath} ${SCRIPT}`,
						...env,
					},
					stdio: ["ignore", "pipe", "pipe", "ignore", fd],
				},
			);
			closeSync(fd);
			let stdout = "";
			let stderr = "";
			runner.stdout?.on("data", (data: Buffer) => {
				stdout += data.toString();
			});
			runner.stderr?.on("data", (data: Buffer) => {
				stderr += data.toString();
			});
			return new Promise((settle) => {
				runner.on("close", (status) => settle({ status, stdout, stderr }));
			});
		};

		it("runs a store program for a command asking, passing its input, output and status", async () => {
			const ran = await served(
				`printf hello | $PIFENCE nest -- ${quoted(tec)} a b; echo "rc=$?"; exit 5`,
			);
			expect(ran.stdout, ran.stderr).toBe("hello args:a b\nrc=3\n");
			expect(ran.stderr).toContain("said");
			expect(ran.status, "the runner ends as its command did").toBe(5);
		});

		it("journals each run it makes: the program, the folder and the session", async () => {
			rmSync(journal, { force: true });
			await served(`cd /; $PIFENCE nest -- ${quoted(tec)} </dev/null`);
			const lines = readFileSync(journal, "utf8").trim().split("\n");
			expect(lines).toHaveLength(1);
			expect(JSON.parse(lines[0] ?? "")).toMatchObject({
				program: tec,
				folder: "/",
				session: "s-1",
			});
		});

		it("hands its command no descriptor of the journal's", async () => {
			const ran = await served("ls -l /proc/self/fd");
			expect(ran.stdout).not.toContain(journal);
		});

		it("refuses a program outside the store, running nothing", async () => {
			const ran = await served(
				`$PIFENCE nest -- ${quoted(join(base, "tec"))}; echo "rc=$?"`,
			);
			expect(ran.stdout).toBe(`rc=${REFUSED}\n`);
			expect(ran.stderr).toContain("as Nix built them");
		});

		it("hands a nested program none of the variables that steer how it loads", async () => {
			const ran = await served(
				// Through env, since bash holds its own SHELLOPTS read-only.
				`env LD_LIBRARY_PATH=/nowhere BASH_ENV=/nowhere PYTHONSTARTUP=/nowhere SHELLOPTS=xtrace PS4=x PERL5OPT=-x GIT_CONFIG_COUNT=1 KEPT=yes $PIFENCE nest -- ${quoted(steered)} </dev/null`,
			);
			expect(ran.stdout, ran.stderr).toBe(
				"LD_LIBRARY_PATH=unset BASH_ENV=unset PYTHONSTARTUP=unset SHELLOPTS=unset PS4=unset PERL5OPT=unset GIT_CONFIG_COUNT=unset KEPT=yes \n",
			);
		});

		it("runs none of the asker's code in a bash program through its trace", async () => {
			const ran = await served(
				`env SHELLOPTS=xtrace PS4='$(echo hijacked >&2)' $PIFENCE nest -- ${quoted(traced)} </dev/null`,
			);
			expect(ran.stdout, ran.stderr).toBe("plain\n");
			// Traced, the program says its own line first: the asker steered it.
			expect(ran.stderr).not.toMatch(/echo plain/);
			expect(ran.stderr).not.toContain("hijacked");
		});

		it("says a program that couldn't start as refused, once, and runs on", async () => {
			const ran = await served(
				`$PIFENCE nest -- ${quoted(unrunnable)} </dev/null; echo "rc=$?"; echo after`,
			);
			expect(ran.stdout, ran.stderr).toBe(`rc=${REFUSED}\nafter\n`);
			expect(ran.stderr).toContain("didn't start");
			expect(ran.status).toBe(0);
		});

		it(
			"ends a run once its program exits, though what it left holds its output",
			async () => {
				const pidFile = join(base, "holding.pid");
				const started = Date.now();
				// Polled, since a stopped process is gone only once it is reaped.
				const ran = await served(
					`$PIFENCE nest -- ${quoted(holding)} ${quoted(pidFile)} </dev/null; echo "rc=$?"; for i in $(seq 50); do kill -0 "$(cat ${quoted(pidFile)})" 2>/dev/null || exit 0; sleep 0.1; done; echo left`,
				);
				expect(ran.stdout, ran.stderr).toBe("ended\nrc=0\n");
				expect(Date.now() - started).toBeLessThan(20_000);
			},
			WAITING_MS,
		);

		it(
			"stops what left its program's group once the program ends, by its run's mark",
			async () => {
				const pidFile = join(base, "escaping.pid");
				// Polled for longer than the drain, which ends the run however
				// the sleep fares, since a killed process is gone once reaped.
				const ran = await served(
					`$PIFENCE nest -- ${quoted(escaping)} ${quoted(pidFile)} </dev/null; echo "rc=$?"; for i in $(seq 50); do kill -0 "$(cat ${quoted(pidFile)})" 2>/dev/null || { echo gone; exit 0; }; sleep 0.1; done; echo left`,
				);
				expect(ran.stdout, ran.stderr).toBe("escaped\nended\nrc=0\ngone\n");
			},
			WAITING_MS,
		);

		it(
			"ends a run once its program exits, though what holds its output cleared its mark",
			async () => {
				const pidFile = join(base, "unmarked.pid");
				const started = Date.now();
				const ran = await served(
					`$PIFENCE nest -- ${quoted(unmarked)} ${quoted(pidFile)} </dev/null; echo "rc=$?"; kill -0 "$(cat ${quoted(pidFile)})" && echo lives`,
				);
				// It lives on, in the fence's bubblewrap, until the fence ends.
				expect(ran.stdout, ran.stderr).toBe("escaped\nended\nrc=0\nlives\n");
				expect(Date.now() - started).toBeLessThan(20_000);
			},
			WAITING_MS,
		);

		it(
			"stops a program and what left its group once its asker is gone",
			async () => {
				const pidFile = join(base, "abandoned.pid");
				const ran = await served(
					[
						`$PIFENCE nest -- ${quoted(abandoned)} ${quoted(pidFile)} </dev/null >/dev/null 2>&1 & asker=$!`,
						`for i in $(seq 50); do [ -s ${quoted(pidFile)} ] && break; sleep 0.1; done`,
						'kill -KILL "$asker"; wait "$asker"',
						// Past the stop's grace, since a killed process is gone once reaped.
						`for i in $(seq 80); do kill -0 "$(cat ${quoted(pidFile)})" 2>/dev/null || { echo gone; exit 0; }; sleep 0.1; done; echo left`,
					].join("\n"),
				);
				expect(ran.stdout, ran.stderr).toBe("gone\n");
			},
			WAITING_MS,
		);

		it(
			"stops what a program left in its group once it ends",
			async () => {
				const pidFile = join(base, "left.pid");
				// Polled, since a stopped process is gone only once it is reaped.
				const ran = await served(
					`$PIFENCE nest -- ${quoted(leaving)} ${quoted(pidFile)} </dev/null; for i in $(seq 50); do kill -0 "$(cat ${quoted(pidFile)})" 2>/dev/null || { echo gone; exit 0; }; sleep 0.1; done; echo left`,
				);
				expect(ran.stdout, ran.stderr).toBe("gone\n");
			},
			WAITING_MS,
		);

		it("refuses where the fence lays no nest", async () => {
			const ran = await served(
				`unset ${NEST_SOCKET_VARIABLE}; $PIFENCE nest -- ${quoted(tec)}; echo "rc=$?"`,
			);
			expect(ran.stdout).toBe(`rc=${REFUSED}\n`);
			expect(ran.stderr).toContain("lays no nest");
		});
	},
);

describe("what a nested program is handed of its asker's variables", () => {
	const steering = [
		"LD_PRELOAD",
		"LD_LIBRARY_PATH",
		"BASH_FUNC_ls%%",
		"PYTHONPATH",
		"PYTHONSTARTUP",
		"PERL5OPT",
		"PERL5LIB",
		"GIT_CONFIG_COUNT",
		"GIT_CONFIG_KEY_0",
		"GIT_CONFIG_VALUE_0",
		"GIT_CONFIG",
		"BASH_ENV",
		"ENV",
		"NODE_OPTIONS",
		"SHELLOPTS",
		"BASHOPTS",
		"PS4",
		"RUBYOPT",
		"RUBYLIB",
		"GCONV_PATH",
	];
	const kept = ["PATH", "HOME", "TERM", "LANG", "ENVIRONMENT", "NODE_ENV"];

	it.each(steering)("drops %s, which steers how a program loads", (name) => {
		expect(steeringLess({ [name]: "x" })).toEqual({});
	});

	it.each(kept)("keeps %s, which steers no loading", (name) => {
		expect(steeringLess({ [name]: "x" })).toEqual({ [name]: "x" });
	});
});

/**
 * The sockets on this machine only Landlock kept shut inside the fence,
 * which a nested program, outside it, must not see.
 */
const HIDDEN_HERE = [
	"/nix/var/nix/daemon-socket/socket",
	// A cloud room's door to Nix, which stands where the gate runs.
	ROOM_NIX_DOOR,
	...NEVER_THROUGH.filter((name) => name.startsWith("/")),
].filter((path) => {
	try {
		return statSync(path).isSocket();
	} catch {
		// Not on this machine, so nothing to hide.
		return false;
	}
});

/** A variable named as a token, which `NEVER` keeps from a strict command. */
const PROBE_TOKEN = "NEST_PROBE_TOKEN";

/** The session a strict run here is said to be, which marks its bubblewrap. */
const SESSION = "s-nest";

/** Whether this machine can lay the strict fence: Linux, with both programs. */
function fenceLaid(): boolean {
	if (process.platform !== "linux") return false;
	const sandbox = sandboxFor({ PI_SANDBOX: "fence" });
	if (sandbox.kind !== "fence") return false;
	return spawnSync(sandbox.landrun, ["--rwx", "/", "--", "true"]).status === 0;
}

/**
 * A client of the nest small enough to lie in the fenced folder, which
 * strict reads where it can't read the harness: it asks for `argv` and
 * writes what the runner says back, raw.
 */
const CLIENT = `
const net = require("node:net");
const socket = net.connect(process.env.${NEST_SOCKET_VARIABLE});
socket.on("connect", () => {
	socket.write(JSON.stringify({ t: "ask", argv: process.argv.slice(2), cwd: process.cwd(), env: process.env }) + "\\n");
	socket.write(JSON.stringify({ t: "eof" }) + "\\n");
});
socket.on("data", (data) => process.stdout.write(data));
socket.on("error", (error) => process.stdout.write("unreached " + error.message + "\\n"));
`;

describe.skipIf(!fenceLaid())("pi-fence's nest in a strict fence", () => {
	let base: string;
	let folder: string;
	let store: string;
	let journal: string;
	let runtimeDir: string;
	let home: string;

	beforeAll(() => {
		base = mkdtempSync(join(tmpdir(), "pf-"));
		home = join(base, "h");
		folder = join(base, "w");
		runtimeDir = join(base, "r");
		journal = join(base, "runs.jsonl");
		// In the folder, the one place strict reads that a test can write.
		store = join(folder, "store");
		for (const made of [home, runtimeDir]) {
			mkdirSync(made, { recursive: true, mode: 0o700 });
		}
		program(
			join(store, `${HASH}-world-testPartition1/bin/run`),
			"unshare -Urm true && echo nested-mounts",
		);
		program(join(folder, "run"), "unshare -Urm true && echo outside-mounts");
		program(
			join(store, `${HASH}-world-testPartition2/bin/run`),
			`for door in ${HIDDEN_HERE.map(quoted).join(" ")}; do test -S "$door" && echo "seen $door"; done; echo looked`,
		);
		program(
			join(store, `${HASH}-world-testPartition6/bin/run`),
			`for p in /proc/[0-9]*; do e=$(tr '\\0' '\\n' < "$p/environ" 2>/dev/null); printf '%s\\n' "$e" | grep -q '^${PROBE_TOKEN}=' && echo "held by $p"; [ "$p" = /proc/1 ] && printf '%s\\n' "$e" | grep -qx 'PI_SESSION_ID=${SESSION}' && echo "marked $p"; done; echo looked`,
		);
		writeFileSync(join(folder, "client.cjs"), CLIENT);
	});

	afterAll(() => {
		rmSync(base, { recursive: true, force: true });
	});

	/** Runs `command` with bash through pi-fence's strict fence, its nest laid. */
	const fenced = (command: string): Promise<Ran> => {
		const env = { ...process.env, XDG_RUNTIME_DIR: runtimeDir };
		const laid = sandboxFor({ ...env, PI_SANDBOX: "fence" });
		if (laid.kind !== "fence") throw new Error("no fence here");
		const made = fenceRunText(
			{ kind: "strict", folder, words: ["bash", "-c", command] },
			{
				env,
				home,
				sandbox: {
					...laid,
					grants: () => ({ read: [], write: [], nest: true }),
				},
				nest: { journal, store },
			},
		);
		if ("refused" in made) throw new Error(made.refused);
		return new Promise((settle) => {
			execFile(
				"bash",
				["-c", made.text],
				{
					cwd: made.folder,
					timeout: 30_000,
					encoding: "utf8",
					// A token the strict command is kept from, which nothing a
					// nested program can read may hold either.
					env: {
						...process.env,
						[PROBE_TOKEN]: "withheld",
						PI_SESSION_ID: SESSION,
					},
				},
				(error, stdout, stderr) => {
					const status =
						error && typeof error.code === "number"
							? error.code
							: error
								? null
								: 0;
					settle({ status, stdout, stderr });
				},
			);
		});
	};

	it("makes no mount namespace under Landlock, as a partition's bubblewrap needs", async () => {
		const ran = await fenced("./run; echo rc=$?");
		expect(ran.stdout, ran.stderr).not.toContain("outside-mounts");
		expect(ran.stdout).toMatch(/^rc=1$/m);
	});

	const nestedOut = async (partition: string): Promise<string> => {
		const ran = await fenced(
			`${quoted(process.execPath)} client.cjs ${quoted(join(store, partition))}`,
		);
		try {
			return ran.stdout
				.trim()
				.split("\n")
				.map((line) => JSON.parse(line) as { t: string; d?: string })
				.filter((line) => line.t === "out")
				.map((line) => Buffer.from(line.d ?? "", "base64").toString())
				.join("");
		} catch {
			// Not the client's lines, so said whole for the failure.
			return `${ran.stdout}\n${ran.stderr}`;
		}
	};

	it.skipIf(HIDDEN_HERE.length === 0)(
		"shows a nested program none of the sockets only Landlock kept shut",
		async () => {
			expect(await nestedOut(`${HASH}-world-testPartition2/bin/run`)).toBe(
				"looked\n",
			);
		},
	);

	it("leaves no process a nested program can read holding a token the command was kept from", async () => {
		// Bubblewrap, as pid 1, is read with the rest, and says whose it is,
		// which is how ending a session finds it.
		expect(await nestedOut(`${HASH}-world-testPartition6/bin/run`)).toBe(
			"marked /proc/1\nlooked\n",
		);
	});

	it("makes one in a store partition the nest runs, journalling the run", async () => {
		const partition = join(store, `${HASH}-world-testPartition1/bin/run`);
		const ran = await fenced(
			`${quoted(process.execPath)} client.cjs ${quoted(partition)}`,
		);
		const said = ran.stdout
			.trim()
			.split("\n")
			.map(
				(line) => JSON.parse(line) as { t: string; d?: string; code?: number },
			);
		const out = said
			.filter((line) => line.t === "out")
			.map((line) => Buffer.from(line.d ?? "", "base64").toString())
			.join("");
		expect(out, `${ran.stdout}\n${ran.stderr}`).toBe("nested-mounts\n");
		expect(said.at(-1)).toEqual({ t: "exit", code: 0 });
		const runs = readFileSync(journal, "utf8")
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line) as { program: string });
		expect(runs.filter((run) => run.program === partition)).toEqual([
			expect.objectContaining({ program: partition, session: SESSION }),
		]);
	});

	it("leaves a runner outside the store under Landlock, refused by the nest", async () => {
		const ran = await fenced(
			`${quoted(process.execPath)} client.cjs ${quoted(join(folder, "run"))}`,
		);
		expect(ran.stdout, ran.stderr).toContain('"t":"refused"');
		expect(ran.stdout).not.toContain('"t":"out"');
	});
});
