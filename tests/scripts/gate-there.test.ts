/**
 * The merge gate on a machine that is no cloud room: merge-gate.sh and
 * lent-check.sh as they stand, in a clone, with a stand-in `hostname`
 * saying which machine this is and a stand-in `mycelium` keeping the
 * words it was run with and answering as a room's gate would. And
 * gate-there-run.sh, the program a room is sent, run from its text as it
 * is sent, against an origin whose main holds a gate of the test's own,
 * with stand-ins for the tools it looks for.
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
import "./gate-there-door.sh";
import "./gate-there-mycelium.sh";
import "./gate-there-sleep.sh";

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
/** Where the harness is, as the gate names it to a room. */
const HARNESS = "https://github.com/Jitsusama/agentic-harness.pi.git";
/** What `mycelium run` ends with when the command couldn't run at all. */
const COULD_NOT_RUN = 255;
/** The line the room's program closes on when main's gate passed `sha`. */
const passed = (sha: string): string =>
	`gate-there-run: main's gate passed ${sha}`;

const made: string[] = [];
afterEach(() => {
	removeAll(made);
});

/** mycelium's stand-in: what it was asked, and how it answers. */
const MYCELIUM = readFileSync(
	join(import.meta.dirname, "gate-there-mycelium.sh"),
	"utf8",
);
/** sleep's stand-in, which keeps how long it was asked for and waits none. */
const SLEEP = readFileSync(
	join(import.meta.dirname, "gate-there-sleep.sh"),
	"utf8",
);
/** The stand-in for a room's door, which may end an asking its own way. */
const DOOR = readFileSync(
	join(import.meta.dirname, "gate-there-door.sh"),
	"utf8",
);

/** Writes a program of the test's own at `bin/name`. */
function program(bin: string, name: string, text: string): void {
	writeFileSync(join(bin, name), text);
	chmodSync(join(bin, name), 0o755);
}

/** A folder holding only the machine's own `names`, each by a link. */
async function only(names: readonly string[]): Promise<string> {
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
 * stand-in mycelium keeps its words.
 */
async function machine() {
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

/**
 * The lines a stand-in kept beside mycelium's words: one for each time
 * mycelium was asked, or the seconds of each pause between askings.
 */
function kept(on: Machine, what: "askings" | "sleeps"): string[] {
	if (!existsSync(`${on.words}.${what}`)) return [];
	return readFileSync(`${on.words}.${what}`, "utf8").split("\n").slice(0, -1);
}

/** The commit `on`'s checkout stands at. */
function head(on: Machine): Promise<string> {
	return git(on.checkout, "rev-parse", "HEAD");
}

/** The store path the machine's bash stands in, or none off Nix. */
function storePath(): string | undefined {
	const found = /^\/nix\/store\/[a-z0-9]{32}-[A-Za-z0-9._+-]+/.exec(
		realpathSync(process.env.SHELL ?? "/bin/sh"),
	);
	return found?.[0];
}

describe("merge-gate.sh on a machine that is no cloud room", () => {
	it("has a room run the gate on the commit, sending the program and nothing of the checkout", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, OPTIMUS, GATE, [sha], {
			MYCELIUM_REALM: "home",
			FAKE_SAID: passed(sha),
		});

		expect(answered.code, answered.err).toBe(0);
		expect(asked(on)).toEqual([
			"--realm",
			"home",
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
			// The harness's own address, whatever the checkout's origin says:
			// a checkout's config is a session's to write.
			HARNESS,
			sha,
		]);
		expect(answered.err).toContain(`a room's gate passed ${sha}`);
		expect(answered.err, "the time it needs is said first").toContain(
			'"minutes": 90',
		);
	});

	it.skipIf(storePath() === undefined)(
		"sends the runtime this machine's hosts are proven on, for a change pi hosts run",
		async () => {
			const on = await machine();
			const sha = await head(on);
			const runtime = storePath() ?? "";

			await answer(on, OPTIMUS, GATE, [sha], {
				PI_HOST_RUNTIME: runtime,
				FAKE_SAID: passed(sha),
			});
			const outside = await machine();
			await answer(outside, OPTIMUS, GATE, [sha], {
				PI_HOST_RUNTIME: outside.state,
				FAKE_SAID: passed(sha),
			});

			expect(asked(on).slice(-4)).toEqual([
				"gate-there-run",
				HARNESS,
				sha,
				runtime,
			]);
			expect(
				asked(outside).slice(-3),
				"a runtime outside the store isn't sent",
			).toEqual(["gate-there-run", HARNESS, sha]);
		},
	);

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

	it("takes a run that ends 0 without the room's word as judging nothing", async () => {
		const on = await machine();
		const sha = await head(on);

		const silent = await answer(on, OPTIMUS, GATE, [sha]);
		const other = await answer(on, OPTIMUS, GATE, [sha], {
			FAKE_SAID: passed("0".repeat(40)),
		});
		const asTerminal = await answer(on, OPTIMUS, GATE, [sha], {
			FAKE_SAID: `${passed(sha)}\r`,
		});

		expect(silent.code, "nothing said").toBe(1);
		expect(silent.err).toContain(
			`ended 0 without the room saying its gate passed ${sha}`,
		);
		expect(other.code, "another commit's pass").toBe(1);
		expect(asTerminal.code, "a line ended as a terminal ends one").toBe(0);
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

	it("asks again where the room turned the gate away, and takes the pass that follows", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, OPTIMUS, GATE, [sha], {
			FAKE_TURNED_AWAY: "2",
			FAKE_SAID: passed(sha),
		});

		expect(answered.code, answered.err).toBe(0);
		expect(kept(on, "askings")).toHaveLength(3);
		expect(kept(on, "sleeps"), "a minute before each asking again").toEqual([
			"60",
			"60",
		]);
		expect(answered.err).toContain(
			`nothing has judged ${sha} yet. Asking again in 60 s: asking 2 of 10 took none.`,
		);
	});

	it("says nothing judged the commit once every asking was turned away, never that a gate refused it", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, OPTIMUS, GATE, [sha], {
			FAKE_TURNED_AWAY: "99",
		});

		expect(answered.code).toBe(1);
		expect(kept(on, "askings")).toHaveLength(10);
		expect(kept(on, "sleeps"), "none after the last asking").toHaveLength(9);
		expect(answered.err).toContain(
			`no room took the gate in 10 askings (mycelium run ended 75 each time; what each room said is above), so nothing judged ${sha}.`,
		);
		expect(answered.err).toContain("Ask again once a room has cores free.");
		expect(answered.err).not.toContain("doesn't merge");
	});

	it("takes no pass from an asking that was turned away", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, OPTIMUS, GATE, [sha], {
			FAKE_TURNED_AWAY: "1",
			FAKE_SAID_AWAY: passed(sha),
		});

		expect(answered.code).toBe(1);
		expect(answered.err).toContain(
			`ended 0 without the room saying its gate passed ${sha}`,
		);
	});

	it("asks no room for a commit not named whole, or in a realm that is no name", async () => {
		const short = await machine();
		const odd = await machine();

		const cut = await answer(short, OPTIMUS, THERE, ["abc1234"]);
		const realm = await answer(odd, OPTIMUS, GATE, [await head(odd)], {
			MYCELIUM_REALM: "work; true",
		});

		expect(cut.code).toBe(1);
		expect(cut.err).toContain("abc1234 isn't a commit's full id");
		expect(asked(short), "no room asked").toEqual([]);
		expect(realm.code).toBe(1);
		expect(realm.err).toContain("isn't a realm's name");
		expect(asked(odd), "no room asked").toEqual([]);
	});

	it("says where to merge on a machine with no mycelium to ask a room with", async () => {
		const on = await machine();
		const sha = await head(on);
		// Only what the script runs before it looks for mycelium, so the
		// machine's own mycelium isn't found.
		const tools = await only(["bash", "git", "dirname", "env"]);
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
		// Its origin is the folder beside it, so the gate's own fetch
		// reaches no network; the commit holds no package.json, so the gate
		// ends reading it, having begun to judge.
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, ROOM, GATE, [sha]);

		expect(asked(on), "no room asked").toEqual([]);
		expect(answered.out + answered.err).not.toContain("gate-there:");
		expect(answered.err, "it read the commit itself").toContain(sha);
	});
});

describe("lent-check.sh", () => {
	it("has the gate judge the commit checked out, on a room where it stands on none", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(on, OPTIMUS, CHECK, [], {
			FAKE_SAID: passed(sha),
		});

		expect(answered.code, answered.err).toBe(0);
		expect(asked(on).slice(-3)).toEqual(["gate-there-run", HARNESS, sha]);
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
	 * then where it would keep its state and that it was asked for a
	 * room, and ends as `ends` says.
	 */
	const gateOf = (whose: string, ends = 0): string =>
		`#!/usr/bin/env bash\necho "${whose} gate judged $1 in $PWD, installed: $(cat installed)"\necho "state: $XDG_STATE_HOME, judging: $GATE_THERE_JUDGING, runtime: \${PI_HOST_RUNTIME-none}"\nexit ${ends}\n`;

	/**
	 * An origin whose main holds a gate of the test's own, a clone to
	 * commit in, and stand-ins: a pnpm that marks the folder it installs
	 * in, the node and gcc the program looks for, and a hostname.
	 */
	async function origin(ends = 0) {
		const bare = await bareOrigin(made);
		const checkout = await cloneAt(bare, join(folder(made, "clone"), "h"));
		mkdirSync(join(checkout, "scripts"));
		writeFileSync(
			join(checkout, "scripts", "merge-gate.sh"),
			gateOf("main's", ends),
		);
		await git(checkout, "add", "scripts");
		await git(checkout, "commit", "-q", "-m", "a gate");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		const bin = folder(made, "bin");
		program(bin, "pnpm", '#!/bin/sh\necho "$*" > installed\n');
		program(bin, "node", "#!/bin/sh\n");
		program(bin, "gcc", "#!/bin/sh\n");
		program(bin, "hostname", '#!/bin/sh\necho "${FAKE_HOST}"\n');
		return { bare, checkout, bin };
	}

	/**
	 * What the program answers for `sha`, run from its text as it is sent,
	 * on the machine `host`, with `more` words after the commit.
	 */
	async function judged(
		on: Awaited<ReturnType<typeof origin>>,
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
	async function pushed(
		on: Awaited<ReturnType<typeof origin>>,
	): Promise<string> {
		await git(on.checkout, "checkout", "-q", "-b", "work");
		// A head that rewrites the gate to pass itself.
		writeFileSync(
			join(on.checkout, "scripts", "merge-gate.sh"),
			gateOf("the head's"),
		);
		await git(on.checkout, "commit", "-q", "-am", "a gate of its own");
		await git(on.checkout, "push", "-q", "origin", "work");
		return git(on.checkout, "rev-parse", "HEAD");
	}

	it("runs main's gate on the commit, in a checkout of it with its dependencies, and leaves nothing", async () => {
		const on = await origin();
		const sha = await pushed(on);

		const answered = await judged(on, sha);

		expect(answered.code, answered.err).toBe(0);
		const said = /main's gate judged (\S+) in (\S+), installed: (.*)/.exec(
			answered.out,
		);
		expect(said?.[1], answered.out).toBe(sha);
		expect(said?.[3], "its dependencies as locked, their scripts unrun").toBe(
			"install --frozen-lockfile --ignore-scripts",
		);
		const where = said?.[2] ?? "";
		expect(where).toMatch(/^\/tmp\/gate-there\.[^/]+\/head$/);
		// 5 December: the fence a node runs it in keeps pi's state folder
		// read-only, and the first run asked from optimus ended there.
		expect(
			answered.out,
			"the gate's state is the run's own, and it knows a room was asked",
		).toContain(`state: ${dirname(where)}/state, judging: 1, runtime: none`);
		expect(answered.out, "the word a pass is known by").toContain(passed(sha));
		expect(existsSync(dirname(where)), "its folder is gone").toBe(false);
	});

	it("ends as main's gate ended when it refuses, without the word a pass is known by", async () => {
		const on = await origin(3);
		const sha = await pushed(on);

		const answered = await judged(on, sha);

		expect(answered.code).toBe(3);
		expect(answered.err).toContain(`main's gate ended 3 at ${sha}`);
		expect(answered.out).not.toContain(passed(sha));
	});

	it("starts the gate through the room's door where it has one, saying its cores", async () => {
		const on = await origin();
		program(on.bin, "pick-room", DOOR);
		const sha = await pushed(on);

		const answered = await judged(on, sha);

		expect(answered.code, answered.err).toBe(0);
		expect(
			readFileSync(join(on.bin, "door-words"), "utf8").split("\n"),
		).toEqual([
			"--cores 16 --check",
			expect.stringMatching(
				new RegExp(
					`^--cores 16 --name gate-there-${sha.slice(0, 12)} -- bash -c .* gate-there-started (/tmp/gate-there\\.[^/]+)/started bash \\1/gate/scripts/merge-gate\\.sh ${sha}$`,
				),
			),
			"",
		]);
		expect(answered.out).toContain(passed(sha));
	});

	it("ends 75 where the door turns the gate away, before it fetches or as it starts, judging nothing", async () => {
		const on = await origin();
		program(on.bin, "pick-room", DOOR);
		const sha = await pushed(on);

		const atOnce = await judged(on, sha, { door: "check:75" });
		const later = await judged(on, sha, { door: "run:75" });

		for (const one of [atOnce, later]) {
			expect(one.code).toBe(75);
			expect(one.err).toContain(
				`has no 16 cores free for a gate now, as its door said, so nothing judged ${sha}.`,
			);
			expect(one.out + one.err).not.toContain("main's gate");
		}
		expect(atOnce.out, "nothing fetched").not.toContain("judging");
		expect(later.out).toContain(`judging ${sha}`);
	});

	it("judges nothing where the door fails on its own or runs no gate, never calling that the gate's word", async () => {
		const on = await origin();
		program(on.bin, "pick-room", DOOR);
		const sha = await pushed(on);

		const unasked = await judged(on, sha, { door: "check:70" });
		const unstarted = await judged(on, sha, { door: "run:70" });
		const swallowed = await judged(on, sha, { door: "run:0" });

		for (const [one, ended] of [
			[unasked, 70],
			[unstarted, 70],
			[swallowed, 0],
		] as const) {
			expect(one.code, one.err).toBe(75);
			expect(one.err).toContain(
				`the door of ${ROOM} ended ${ended} and started no gate, so nothing judged ${sha}.`,
			);
			expect(one.out + one.err).not.toContain("main's gate");
		}
		expect(unasked.out, "nothing fetched").not.toContain("judging");
	});

	it("asks the door before it brings nixpkgs' tools, where the room has none", async () => {
		const on = await origin();
		const sha = await pushed(on);
		const tools = await bareKit();
		program(tools, "pick-room", DOOR);

		const answered = await judged(on, sha, {
			path: tools,
			door: "check:75",
			doorAt: join(tools, "pick-room"),
		});

		expect(answered.code, answered.err).toBe(75);
		expect(existsSync(join(on.bin, "nix-words")), "nix was run").toBe(false);
	});

	it("ends 1, never 75, where main's gate itself ended 75, through a door or with none", async () => {
		const on = await origin(75);
		const sha = await pushed(on);

		const bare = await judged(on, sha);
		program(on.bin, "pick-room", DOOR);
		const through = await judged(on, sha);

		for (const one of [bare, through]) {
			expect(one.code).toBe(1);
			expect(one.err).toContain(`main's gate ended 75 at ${sha}`);
		}
	});

	it.skipIf(storePath() === undefined)(
		"names the gate a runtime this room holds, and none it wasn't given whole",
		async () => {
			const on = await origin();
			const sha = await pushed(on);
			const runtime = storePath() ?? "";

			const given = await judged(on, sha, { more: [runtime] });
			const odd = await judged(on, sha, { more: ["/tmp/a-runtime"] });

			expect(given.out).toContain(`runtime: ${runtime}`);
			expect(odd.out, "a path outside the store").toContain("runtime: none");
		},
	);

	it("judges nothing on a machine that is no cloud room, before it fetches or installs", async () => {
		const on = await origin();
		const sha = await pushed(on);

		const answered = await judged(on, sha, { host: OPTIMUS });

		expect(answered.code).toBe(1);
		expect(answered.err).toContain(
			`the node ran this on ${OPTIMUS}, which is no cloud room, so nothing judged ${sha}`,
		);
		expect(answered.out).not.toContain("gate judged");
		expect(existsSync(join(on.bin, "installed")), "nothing installed").toBe(
			false,
		);
	});

	/**
	 * A room's PATH with no node or gcc of the machine's, and a nix that
	 * keeps its words and runs what follows them, on no input, as the
	 * node gives a run none: on a socket, the bash it starts would read
	 * the machine's bashrc and lose these stand-ins.
	 */
	async function bareKit(): Promise<string> {
		const tools = await only([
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

	// Council 000027: the fence's door to Nix is what lets this restart
	// run on a room at all, and it dropped the runtime it was given.
	it("hands the runtime on where it starts itself again, and shows what Nix said of one it can't bring", async () => {
		const on = await origin();
		const sha = await pushed(on);
		const runtime = `/nix/store/${"a".repeat(32)}-a-runtime-1.0`;
		const tools = await bareKit();
		program(
			tools,
			"nix-store",
			'#!/bin/sh\necho "cannot connect to socket: Permission denied" >&2\nexit 1\n',
		);

		const answered = await judged(on, sha, { path: tools, more: [runtime] });

		expect(answered.code, answered.err).toBe(0);
		expect(answered.err).toContain(`this room couldn't bring ${runtime}`);
		expect(answered.err, "what Nix said").toContain(
			"cannot connect to socket: Permission denied",
		);
		expect(answered.out, "the gate is named no runtime").toContain(
			"runtime: none",
		);
	});

	it("starts itself again among nixpkgs' tools where the room has none, from its text", async () => {
		const on = await origin();
		const sha = await pushed(on);
		const tools = await bareKit();

		const answered = await judged(on, sha, { path: tools });

		expect(answered.code, answered.err).toBe(0);
		expect(answered.out).toContain(passed(sha));
		const words = readFileSync(join(on.bin, "nix-words"), "utf8").split("\n");
		expect(words.slice(0, 1), "nix's own shell").toEqual(["shell"]);
		expect(words, "nixpkgs' node, pnpm, gcc and git").toEqual(
			expect.arrayContaining([
				"nixpkgs#nodejs_24",
				"nixpkgs#pnpm",
				"nixpkgs#gcc",
				"nixpkgs#git",
			]),
		);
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
