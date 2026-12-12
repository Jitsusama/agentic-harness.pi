/**
 * What the tests of a gate asked of a room share: a machine that is no
 * cloud room, with a stand-in mycelium keeping the words it was run
 * with, and a script's answer there; and, for gate-there-run.sh, the
 * program a room is sent, an origin whose main holds a gate of the
 * test's own, at the repository's top or in a folder of it, with the
 * program's answer for a commit, run from its text as it is sent.
 */

import { execFile } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { isRecord } from "../../../lib/internal/record.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
} from "../../lib/internal/carry/support/machines.ts";
import { git } from "../../support/git-fixture.ts";
// Imported only to be named, so `--changed` runs the files that use
// these when one changes alone.
import "../../../scripts/gate-there-run.sh";
import "../../../scripts/merge-gate.sh";
import "../gate-there-mycelium.sh";
import "../gate-there-sleep.sh";
import { ROOM } from "./room-gates.ts";

const run = promisify(execFile);
const THERE_RUN = join(
	import.meta.dirname,
	"..",
	"..",
	"..",
	"scripts",
	"gate-there-run.sh",
);
/** A machine a person works at. */
export const OSPREY = "osprey";
/** Where the harness is, as the gate names it to a room. */
export const HARNESS = "https://github.com/Jitsusama/agentic-harness.pi.git";
/** The line the room's program closes on when main's gate passed `sha`. */
export const passed = (sha: string): string =>
	`gate-there-run: main's gate passed ${sha}`;

/** mycelium's stand-in: what it was asked, and how it answers. */
const MYCELIUM = readFileSync(
	join(import.meta.dirname, "..", "gate-there-mycelium.sh"),
	"utf8",
);
/** sleep's stand-in, which keeps how long it was asked for and waits none. */
const SLEEP = readFileSync(
	join(import.meta.dirname, "..", "gate-there-sleep.sh"),
	"utf8",
);

/** Writes a program of the test's own at `bin/name`. */
export function program(bin: string, name: string, text: string): void {
	writeFileSync(join(bin, name), text);
	chmodSync(join(bin, name), 0o755);
}

/**
 * A folder holding only the machine's own `names`, each by a link. It
 * goes with what `made` holds.
 */
export async function only(
	made: string[],
	names: readonly string[],
): Promise<string> {
	const tools = folder(made, "tools");
	for (const name of names) {
		const { stdout } = await run("bash", ["-c", `command -v ${name}`]);
		symlinkSync(stdout.trim(), join(tools, name));
	}
	return tools;
}

/**
 * A harness clone whose origin is a folder beside it, never the
 * harness's, a folder of stand-ins ahead of PATH, and where the
 * stand-in mycelium keeps its words. It goes with what `made` holds.
 */
export async function machine(made: string[]) {
	const checkout = await cloneAt(
		await bareOrigin(made),
		join(folder(made, "clone"), "h"),
	);
	const bin = folder(made, "bin");
	program(bin, "hostname", '#!/bin/sh\necho "$FAKE_HOST"\n');
	program(bin, "mycelium", MYCELIUM);
	program(bin, "sleep", SLEEP);
	const words = join(folder(made, "said"), "words");
	return { checkout, bin, words, state: folder(made, "state") };
}

export type Machine = Awaited<ReturnType<typeof machine>>;

/** What `script` answers in `on`'s checkout, as the machine `host`. */
export async function answer(
	on: Machine,
	host: string,
	script: string,
	words: string[],
	given: NodeJS.ProcessEnv = {},
): Promise<{ code: number; out: string; err: string }> {
	const env: NodeJS.ProcessEnv = {
		PATH: `${on.bin}:${process.env.PATH ?? ""}`,
		HOME: on.state,
		XDG_STATE_HOME: on.state,
		FAKE_HOST: host,
		FAKE_WORDS: on.words,
		...given,
	};
	try {
		const { stdout, stderr } = await run("bash", [script, ...words], {
			cwd: on.checkout,
			env,
		});
		return { code: 0, out: stdout, err: stderr };
	} catch (error) {
		if (!isRecord(error)) throw error;
		const { code, stdout, stderr } = error;
		return {
			code: typeof code === "number" ? code : -1,
			out: typeof stdout === "string" ? stdout : "",
			err: typeof stderr === "string" ? stderr : "",
		};
	}
}

/** The words the stand-in mycelium was run with, or none when it wasn't. */
export function asked(on: Machine): string[] {
	if (!existsSync(on.words)) return [];
	return readFileSync(on.words, "utf8").split("\0").slice(0, -1);
}

/** The commit `on`'s checkout stands at. */
export function head(on: Machine): Promise<string> {
	return git(on.checkout, "rev-parse", "HEAD");
}

/** The store path the machine's bash stands in, or none off Nix. */
export function storePath(): string | undefined {
	const found = /^\/nix\/store\/[a-z0-9]{32}-[A-Za-z0-9._+-]+/.exec(
		realpathSync(process.env.SHELL ?? "/bin/sh"),
	);
	return found?.[0];
}

/**
 * A gate that says which commit it was given, where, and whose it is,
 * then where it would keep its state and that it was asked for a
 * room, and ends as `ends` says.
 */
const gateOf = (whose: string, ends = 0): string =>
	`#!/usr/bin/env bash\necho "${whose} gate judged $1 in $PWD, installed: $(cat installed)"\necho "state: $XDG_STATE_HOME, judging: $GATE_THERE_JUDGING, runtime: \${PI_HOST_RUNTIME-none}"\nexit ${ends}\n`;

/**
 * An origin whose main holds a gate of the test's own, under `pkg`
 * where the package is a folder of the repository, a clone to commit
 * in, and stand-ins: a pnpm that marks the folder it installs in, the
 * node and gcc the program looks for, and a hostname. It goes with
 * what `made` holds.
 */
export async function origin(made: string[], ends = 0, pkg = "") {
	const bare = await bareOrigin(made);
	const checkout = await cloneAt(bare, join(folder(made, "clone"), "h"));
	const scripts = join(pkg, "scripts");
	mkdirSync(join(checkout, scripts), { recursive: true });
	writeFileSync(
		join(checkout, scripts, "merge-gate.sh"),
		gateOf("main's", ends),
	);
	await git(checkout, "add", scripts);
	await git(checkout, "commit", "-q", "-m", "a gate");
	await git(checkout, "push", "-q", "origin", "HEAD:main");
	const bin = folder(made, "bin");
	program(bin, "pnpm", '#!/bin/sh\necho "$*" > installed\n');
	program(bin, "node", "#!/bin/sh\n");
	program(bin, "gcc", "#!/bin/sh\n");
	program(bin, "hostname", '#!/bin/sh\necho "$FAKE_HOST"\n');
	return { bare, checkout, bin, pkg };
}

export type Origin = Awaited<ReturnType<typeof origin>>;

/**
 * What the program answers for `sha`, run from its text as it is sent,
 * on the machine `host`, with `more` words after the commit.
 */
export async function judged(
	on: Origin,
	sha: string,
	how: {
		host?: string;
		more?: string[];
		path?: string;
		door?: string;
		doorAt?: string;
	} = {},
): Promise<{ code: number; out: string; err: string }> {
	const text = readFileSync(THERE_RUN, "utf8");
	try {
		const { stdout, stderr } = await run(
			"bash",
			// No startup file: a bash started with `-c` whose input is a
			// socket, as a test's is, takes itself for a remote shell and
			// reads the machine's bashrc, which on NixOS sets PATH anew and
			// loses the stand-ins. The node gives a run no input.
			[
				"--norc",
				"-c",
				text,
				"gate-there-run",
				`file://${on.bare}`,
				sha,
				...(how.more ?? []),
			],
			{
				cwd: dirname(on.bare),
				env: {
					PATH: how.path ?? `${on.bin}:${process.env.PATH ?? ""}`,
					HOME: dirname(on.bare),
					GIT_CONFIG_GLOBAL: "/dev/null",
					FAKE_HOST: how.host ?? ROOM,
					FAKE_NIX: join(on.bin, "nix-words"),
					// Never the room's own door, where a test runs on one: a
					// stand-in, which is there only once a test wrote it.
					GATE_THERE_DOOR: how.doorAt ?? join(on.bin, "pick-room"),
					FAKE_DOOR_WORDS: join(on.bin, "door-words"),
					...(how.door ? { FAKE_DOOR: how.door } : {}),
				},
			},
		);
		return { code: 0, out: stdout, err: stderr };
	} catch (error) {
		if (!isRecord(error)) throw error;
		const { code, stdout, stderr } = error;
		return {
			code: typeof code === "number" ? code : -1,
			out: typeof stdout === "string" ? stdout : "",
			err: typeof stderr === "string" ? stderr : "",
		};
	}
}

/** A commit pushed to `on`'s origin on a branch, not main. */
export async function pushed(on: Origin): Promise<string> {
	await git(on.checkout, "checkout", "-q", "-b", "work");
	// A head that rewrites the gate to pass itself.
	writeFileSync(
		join(on.checkout, on.pkg, "scripts", "merge-gate.sh"),
		gateOf("the head's"),
	);
	await git(on.checkout, "commit", "-q", "-am", "a gate of its own");
	await git(on.checkout, "push", "-q", "origin", "work");
	return git(on.checkout, "rev-parse", "HEAD");
}

/**
 * A room's PATH with no node or gcc of the machine's, and a nix that
 * keeps its words and runs what follows them, on no input, as the
 * node gives a run none: on a socket, the bash it starts would read
 * the machine's bashrc and lose these stand-ins.
 */
export async function bareKit(made: string[]): Promise<string> {
	const tools = await only(made, [
		"bash",
		"git",
		"tar",
		"mktemp",
		"chmod",
		"rm",
		"mkdir",
		"tail",
		"cat",
		"find",
		"id",
		"env",
	]);
	program(tools, "pnpm", '#!/bin/sh\necho "$*" > installed\n');
	program(tools, "hostname", `#!/bin/sh\necho ${ROOM}\n`);
	program(
		tools,
		"nix",
		'#!/bin/sh\nprintf \'%s\\n\' "$@" > "$FAKE_NIX"\nwhile [ "$1" != "-c" ]; do shift; done\nshift\nexec "$@" < /dev/null\n',
	);
	return tools;
}
