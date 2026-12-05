/**
 * The merge gate on a machine that is no cloud room: merge-gate.sh and
 * lent-check.sh as they stand, in a clone, with a stand-in `hostname`
 * saying which machine this is and a stand-in `mycelium` keeping the
 * words it was run with and answering as a room's gate would. And
 * gate-there-run.sh, the program a room is sent, run from its text as it
 * is sent, against an origin whose main holds a gate of the test's own
 * and a stand-in pnpm.
 */

import { execFile } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	symlinkSync,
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
// Imported only to be named, so `--changed` runs this file when a script
// it runs changes alone; it runs them from their paths below.
import "../../scripts/gate-room.sh";
import "../../scripts/gate-there.sh";
import "../../scripts/gate-there-run.sh";
import "../../scripts/lent-check.sh";
import "../../scripts/merge-gate.sh";

const run = promisify(execFile);
const SCRIPTS = join(import.meta.dirname, "..", "..", "scripts");
const GATE = join(SCRIPTS, "merge-gate.sh");
const THERE = join(SCRIPTS, "gate-there.sh");
const THERE_RUN = join(SCRIPTS, "gate-there-run.sh");
const CHECK = join(SCRIPTS, "lent-check.sh");
/** A machine a person works at. */
const OPTIMUS = "optimus";
/** A cloud room, as the gcp-provider names one. */
const ROOM = "v2s-gcp-provider-pur3w9-1796380160";
/** Where the harness is, as a checkout that signs in over SSH names it. */
const OVER_SSH = "git@github.com:Jitsusama/agentic-harness.pi.git";
/** The same place as a room reads it. */
const OVER_HTTPS = "https://github.com/Jitsusama/agentic-harness.pi.git";
/** What `mycelium run` ends with when the command couldn't run at all. */
const COULD_NOT_RUN = 255;

const made: string[] = [];
afterEach(() => {
	removeAll(made);
});

/** A stand-in mycelium keeping its words, a NUL after each, then answering. */
const MYCELIUM = `#!/usr/bin/env bash
printf '%s\\0' "$@" > "$FAKE_WORDS"
[[ -n \${FAKE_SAID:-} ]] && printf '%s\\n' "$FAKE_SAID"
exit "\${FAKE_EXIT:-0}"
`;

/** Writes a program of the test's own at `bin/name`. */
function program(bin: string, name: string, text: string): void {
	writeFileSync(join(bin, name), text);
	chmodSync(join(bin, name), 0o755);
}

/**
 * A harness clone whose origin is named `origin`, a folder of stand-ins
 * ahead of PATH, and where the stand-in mycelium keeps its words.
 */
async function machine(origin = OVER_SSH) {
	const checkout = await cloneAt(
		await bareOrigin(made),
		join(folder(made, "clone"), "h"),
	);
	await git(checkout, "remote", "set-url", "origin", origin);
	const bin = folder(made, "bin");
	program(bin, "hostname", '#!/bin/sh\necho "$FAKE_HOST"\n');
	program(bin, "mycelium", MYCELIUM);
	const words = join(folder(made, "said"), "words");
	return { checkout, bin, words, state: folder(made, "state") };
}

type Machine = Awaited<ReturnType<typeof machine>>;

/** What `script` answers in `on`'s checkout, as the machine `host`. */
async function answer(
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
function asked(on: Machine): string[] {
	if (!existsSync(on.words)) return [];
	return readFileSync(on.words, "utf8").split("\0").slice(0, -1);
}

/** The commit `on`'s checkout stands at. */
function head(on: Machine): Promise<string> {
	return git(on.checkout, "rev-parse", "HEAD");
}

describe("merge-gate.sh on a machine that is no cloud room", () => {
	it("has a room run the gate on the commit, sending the program and nothing of the checkout", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, OPTIMUS, GATE, [sha], {
			MYCELIUM_REALM: "work",
		});

		expect(answered.code, answered.err).toBe(0);
		expect(asked(on)).toEqual([
			"--realm",
			"work",
			"run",
			"--need",
			"cloud",
			"--lasts",
			"90m",
			"--folder",
			"/tmp",
			"--",
			"bash",
			"-c",
			readFileSync(THERE_RUN, "utf8").replace(/\n+$/, ""),
			"gate-there-run",
			OVER_HTTPS,
			sha,
		]);
		expect(answered.err).toContain(`a room's gate passed ${sha}`);
	});

	it("names origin to the room over HTTPS, however the checkout reaches it", async () => {
		for (const origin of [
			OVER_SSH,
			"ssh://git@github.com/Jitsusama/agentic-harness.pi.git",
			OVER_HTTPS,
		]) {
			const on = await machine(origin);

			const answered = await answer(on, OPTIMUS, GATE, [await head(on)]);

			expect(answered.code, `${origin}: ${answered.err}`).toBe(0);
			expect(asked(on).at(-2), origin).toBe(OVER_HTTPS);
		}
	});

	it("gives the room's refusal as its own, in what a refused merge shows", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, OPTIMUS, GATE, [sha], {
			FAKE_EXIT: "1",
			FAKE_SAID: "lent-check-gate: the check run here ended 1",
		});

		expect(answered.code).toBe(1);
		expect(answered.err).toContain(
			"lent-check-gate: the check run here ended 1",
		);
		expect(answered.err).toContain(
			`a room's gate ended 1 at ${sha}, so it doesn't merge`,
		);
		expect(answered.out, "nothing a refusal would leave out").toBe("");
	});

	it("says no room could be asked when the node ran nothing, and where to merge", async () => {
		const on = await machine();

		const answered = await answer(on, OPTIMUS, GATE, [await head(on)], {
			FAKE_EXIT: String(COULD_NOT_RUN),
		});

		expect(answered.code).toBe(1);
		expect(answered.err).toContain("the node could run nothing on a room");
		expect(answered.err).toContain(
			"Merge it from a session on a cloud room, where the gate runs its checks itself",
		);
	});

	it("asks no room about an origin a room can't read, or a commit not named whole", async () => {
		const elsewhere = await machine("/srv/git/harness.git");
		const short = await machine();

		const unread = await answer(elsewhere, OPTIMUS, GATE, [
			await head(elsewhere),
		]);
		const cut = await answer(short, OPTIMUS, THERE, ["abc1234"]);

		expect(unread.code).toBe(1);
		expect(unread.err).toContain("isn't an address a room can read over HTTPS");
		expect(asked(elsewhere), "no room asked").toEqual([]);
		expect(cut.code).toBe(1);
		expect(cut.err).toContain("abc1234 isn't a commit's full id");
		expect(asked(short), "no room asked").toEqual([]);
	});

	it("says where to merge on a machine with no mycelium to ask a room with", async () => {
		const on = await machine();
		const sha = await head(on);
		// Only what the script runs before it looks for mycelium, so the
		// machine's own mycelium isn't found.
		const tools = folder(made, "tools");
		for (const name of ["bash", "git", "dirname", "env"]) {
			const { stdout } = await run("bash", ["-c", `command -v ${name}`]);
			symlinkSync(stdout.trim(), join(tools, name));
		}
		program(tools, "hostname", `#!/bin/sh\necho ${OPTIMUS}\n`);

		const answered = await answer(on, OPTIMUS, GATE, [sha], { PATH: tools });

		expect(answered.code).toBe(1);
		expect(answered.err).toContain(
			`this machine is no cloud room and has no mycelium to ask one with, so nothing can judge ${sha}`,
		);
	});

	it("asks for no room again from a run the node placed on no room", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, OPTIMUS, GATE, [sha], {
			GATE_THERE_JUDGING: "1",
		});

		expect(answered.code).toBe(1);
		expect(answered.err).toContain(
			`the node ran this on ${OPTIMUS}, which is no cloud room, so nothing judged ${sha}`,
		);
		expect(asked(on), "no room asked").toEqual([]);
	});

	it("judges on a cloud room itself, asking no other", async () => {
		const on = await machine();

		const answered = await answer(on, ROOM, GATE, [await head(on)]);

		expect(asked(on), "no room asked").toEqual([]);
		expect(answered.out + answered.err).not.toContain("gate-there:");
	});
});

describe("lent-check.sh", () => {
	it("has the gate judge the commit checked out, on a room where it stands on none", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, OPTIMUS, CHECK, []);

		expect(answered.code, answered.err).toBe(0);
		expect(asked(on).slice(-3)).toEqual(["gate-there-run", OVER_HTTPS, sha]);
	});

	it("refuses a checkout with changes not committed", async () => {
		const on = await machine();
		writeFileSync(join(on.checkout, "README.md"), "changed\n");

		const answered = await answer(on, OPTIMUS, CHECK, []);

		expect(answered.code).toBe(2);
		expect(answered.err).toContain("commit them first");
		expect(asked(on), "no room asked").toEqual([]);
	});
});

describe("gate-there-run.sh", () => {
	/**
	 * A gate that says which commit it was given, where, and whose it is,
	 * then where it would keep its state and that it was asked for a room.
	 */
	const gateOf = (whose: string): string =>
		`#!/usr/bin/env bash\necho "${whose} gate judged $1 in $PWD, installed: $(cat installed)"\necho "state: $XDG_STATE_HOME, judging: $GATE_THERE_JUDGING"\n`;

	/**
	 * An origin whose main holds a gate of the test's own, a clone to
	 * commit in, and a stand-in pnpm that marks the folder it installs in.
	 */
	async function origin() {
		const bare = await bareOrigin(made);
		const checkout = await cloneAt(bare, join(folder(made, "clone"), "h"));
		mkdirSync(join(checkout, "scripts"));
		writeFileSync(join(checkout, "scripts", "merge-gate.sh"), gateOf("main's"));
		await git(checkout, "add", "scripts");
		await git(checkout, "commit", "-q", "-m", "a gate");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		const bin = folder(made, "bin");
		program(bin, "pnpm", '#!/bin/sh\necho "$*" > installed\n');
		return { bare, checkout, bin };
	}

	/** What the program answers for `sha`, run from its text as it is sent. */
	async function judged(
		on: Awaited<ReturnType<typeof origin>>,
		sha: string,
	): Promise<{ code: number; out: string; err: string }> {
		const text = readFileSync(THERE_RUN, "utf8");
		try {
			const { stdout, stderr } = await run(
				"bash",
				// No startup file: a bash started with `-c` whose input is a
				// socket, as a test's is, takes itself for a remote shell and
				// reads the machine's bashrc, which on NixOS sets PATH anew and
				// loses the stand-in pnpm. The node gives a run no input.
				["--norc", "-c", text, "gate-there-run", `file://${on.bare}`, sha],
				{
					cwd: dirname(on.bare),
					env: {
						PATH: `${on.bin}:${process.env.PATH ?? ""}`,
						HOME: dirname(on.bare),
						GIT_CONFIG_GLOBAL: "/dev/null",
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

	it("runs main's gate on the commit, in a checkout of it with its dependencies, and leaves nothing", async () => {
		const on = await origin();
		// A head that rewrites the gate to pass itself.
		await git(on.checkout, "checkout", "-q", "-b", "work");
		writeFileSync(
			join(on.checkout, "scripts", "merge-gate.sh"),
			gateOf("the head's"),
		);
		await git(on.checkout, "commit", "-q", "-am", "a gate of its own");
		await git(on.checkout, "push", "-q", "origin", "work");
		const sha = await git(on.checkout, "rev-parse", "HEAD");

		const answered = await judged(on, sha);

		expect(answered.code, answered.err).toBe(0);
		const said = /main's gate judged (\S+) in (\S+), installed: (.*)/.exec(
			answered.out,
		);
		expect(said?.[1], answered.out).toBe(sha);
		expect(said?.[3], "its dependencies, as locked").toBe(
			"install --frozen-lockfile",
		);
		const where = said?.[2] ?? "";
		expect(where).toMatch(/^\/tmp\/gate-there\.[^/]+\/head$/);
		// 5 December: the fence a node runs it in keeps pi's state folder
		// read-only, and the first run asked from optimus ended there.
		expect(
			answered.out,
			"the gate's state is the run's own, and it knows a room was asked",
		).toContain(`state: ${dirname(where)}/state, judging: 1`);
		expect(existsSync(dirname(where)), "its folder is gone").toBe(false);
	});

	it("says to push a commit origin doesn't hold, judging nothing", async () => {
		const on = await origin();
		await git(on.checkout, "commit", "-q", "--allow-empty", "-m", "unpushed");
		const sha = await git(on.checkout, "rev-parse", "HEAD");

		const answered = await judged(on, sha);

		expect(answered.code).toBe(1);
		expect(answered.err).toContain(
			`holds no commit ${sha}, so nothing judged it. Push its branch, then ask again.`,
		);
		expect(answered.out).not.toContain("gate judged");
	});
});
