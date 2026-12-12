/**
 * pi-sweep as its timer runs it: node running the script as it stands,
 * in a sealed environment of its own, sweeping once and saying so.
 */

import { execFile } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, it as everywhere, expect } from "vitest";
import {
	listsFirstProcess,
	seesEveryProcess,
} from "../../extensions/work-integration/sweep.ts";

const run = promisify(execFile);
// The script fails before sweeping where it can't see every process, as
// in the agents' fence, on a Mac or under a /proc that hides others'
// processes, so its cases run only where it can.
const it = everywhere.skipIf(
	!(await seesEveryProcess()) || !(await listsFirstProcess()),
);
const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "pi-sweep.ts");
// Each case starts node afresh, which a loaded machine can keep past
// vitest's few seconds; the run's own clock is 20 s.
const CASE_MS = 30_000;

const made: string[] = [];
/** What the last run said in its unit's journal, which is its stderr. */
let journal = "";
afterEach(() => {
	for (const dir of made.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

/** A home of its own, and the sweep's state folder in it, not yet made. */
function freshHome(): { home: string; work: string } {
	const home = mkdtempSync(join(tmpdir(), "pi-sweep-"));
	made.push(home);
	// Where the quests are by default, which a machine that runs pi has.
	mkdirSync(
		join(home, "data", "pi", "agentic-harness.pi", "quest-workflow", "quests"),
		{ recursive: true },
	);
	return {
		home,
		work: join(home, "state", "pi", "agentic-harness.pi", "work"),
	};
}

/**
 * Run the script once, as its timer would, in `home` alone, and give the
 * code it exited with. `providers` is its PI_SWEEP_PROVIDERS, when given,
 * and `more` what else its environment holds.
 */
async function sweepIn(
	home: string,
	timeout = 20_000,
	providers?: string,
	more: Record<string, string> = {},
): Promise<number> {
	try {
		const { stderr } = await run(
			process.execPath,
			["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT],
			{
				env: {
					PATH: process.env.PATH,
					HOME: home,
					TMPDIR: home,
					XDG_STATE_HOME: join(home, "state"),
					XDG_DATA_HOME: join(home, "data"),
					XDG_CONFIG_HOME: join(home, "config"),
					...(providers === undefined ? {} : { PI_SWEEP_PROVIDERS: providers }),
					...more,
				},
				timeout,
			},
		);
		journal = stderr;
		return 0;
	} catch (error) {
		journal = String((error as { stderr?: unknown }).stderr ?? "");
		const code = (error as { code?: unknown }).code;
		if (typeof code === "number") return code;
		throw error;
	}
}

/** The sweep log's lines, each as the object it was written from. */
function logLines(work: string): Record<string, unknown>[] {
	return readFileSync(join(work, "sweep.log"), "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as Record<string, unknown>);
}

it(
	"sweeps once on a machine that has never swept, standing the hosts' sweeps down",
	async () => {
		const { home, work } = freshHome();

		expect(await sweepIn(home), "the code it exited with").toBe(0);

		expect(
			JSON.parse(readFileSync(join(work, "sweep.lock.outside"), "utf8")),
			"the stamp that stands the hosts' sweeps down",
		).toEqual({ judged: ["git-worktree"] });
		expect(
			JSON.parse(readFileSync(join(work, "sweep.lock.sweeper"), "utf8")),
			"what it said of its start, which stands them down for a week",
		).toEqual({ loads: ["git-worktree"] });
		expect(logLines(work), "one line for its one sweep").toHaveLength(1);
		expect(
			existsSync(join(work, "sweep.lock")),
			"a lock left behind once it was done",
		).toBe(false);
	},
	CASE_MS,
);

it(
	"rests where a sweep has only just ended, as a host's does, and sweeps there when run by hand or when none of its own ended in two hours",
	async () => {
		const { home, work } = freshHome();
		mkdirSync(work, { recursive: true });
		writeFileSync(join(work, "sweep.lock.ended"), "");
		// A sweep of its own reached its end a moment ago.
		const own = join(work, "sweep.lock.outside");
		writeFileSync(own, JSON.stringify({ judged: ["git-worktree"] }));

		expect(await sweepIn(home), "the code a rested run exits with").toBe(0);
		expect(
			existsSync(join(work, "sweep.log")),
			"a line in the log for a sweep that rested",
		).toBe(false);

		await sweepIn(home, 20_000, undefined, { PI_SWEEP_BY_HAND: "1" });

		const lines = logLines(work);
		expect(lines, "one line for the sweep a person asked for").toHaveLength(1);

		// Another sweep's mark, fresh, and its own last sweep long ago:
		// a session that still sweeps must not keep it from sweeping.
		writeFileSync(join(work, "sweep.lock.ended"), "");
		const longAgo = Date.now() / 1000 - 2 * 60 * 60 - 1;
		utimesSync(own, longAgo, longAgo);
		await sweepIn(home);

		expect(
			logLines(work),
			"a second line, for the sweep it was owed",
		).toHaveLength(2);
		expect(lines[0], "a sweep that ran, rather than failed or rested").toEqual(
			expect.objectContaining({ taken: [], refused: [] }),
		);
	},
	CASE_MS,
);

// Run everywhere: the modules load before the script looks at the machine.
everywhere(
	"loads a provider module on this install, though its package installed a copy of its own",
	async () => {
		const { home, work } = freshHome();
		// A package as pnpm installs it: its module, and the copy of this
		// package it depends on, in TypeScript under node_modules, where node
		// strips no types. The module writes down what the import gave it.
		const installed = join(home, "package");
		const copy = join(installed, "node_modules", "agentic-harness.pi");
		mkdirSync(join(copy, "lib", "core", "exec"), { recursive: true });
		writeFileSync(
			join(copy, "package.json"),
			JSON.stringify({
				name: "agentic-harness.pi",
				exports: { "./core/exec": "./lib/core/exec/index.ts" },
			}),
		);
		writeFileSync(
			join(copy, "lib", "core", "exec", "index.ts"),
			'export const EXIT_TIMED_OUT: string = "the copy";\n',
		);
		const providers = join(installed, "providers.ts");
		writeFileSync(
			providers,
			'import { writeFileSync } from "node:fs";\n' +
				'import { EXIT_TIMED_OUT } from "agentic-harness.pi/core/exec";\n' +
				"writeFileSync(`${import.meta.dirname}/given`, typeof EXIT_TIMED_OUT);\n" +
				"export default () => [{\n" +
				'\tid: "world-dev-tree",\n' +
				"\tspecificity: 10,\n" +
				"\tappliesTo: () => false,\n" +
				'\tensure: async () => ({ path: "" }),\n' +
				"\trelease: async () => {},\n" +
				"\twhyKept: async () => undefined,\n" +
				"}];\n",
		);

		await sweepIn(home, undefined, providers);

		expect(
			logLines(work).filter((line) => "passedOver" in line),
			"the modules it passed over",
		).toEqual([]);
		expect(
			readFileSync(join(installed, "given"), "utf8"),
			"what the import gave: this install's exit code, a number",
		).toBe("number");
	},
	CASE_MS,
);

it(
	"leaves no stamp when its sweep fails, having said it starts here",
	async () => {
		const { home, work } = freshHome();
		mkdirSync(work, { recursive: true });
		// Where the trees' records go, as a file: the sweep can't list them.
		writeFileSync(join(work, "cut"), "");

		expect(await sweepIn(home), "the code it exited with").toBe(1);

		expect(logLines(work)[0]?.failed, "the line it logged").toContain(
			"ENOTDIR",
		);
		expect(
			existsSync(join(work, "sweep.lock.outside")),
			"a stamp of a whole run after a sweep that failed",
		).toBe(false);
		expect(
			existsSync(join(work, "sweep.lock.sweeper")),
			"what it said of its start",
		).toBe(true);
	},
	CASE_MS,
);

it("waits its turn behind another sweep rather than standing down", async () => {
	const { home, work } = freshHome();
	// A lock it can't take or read, as one another sweep is making, let
	// go a second in: the run looks again ten seconds after its first
	// try, as it would behind a host's sweep.
	const lock = join(work, "sweep.lock");
	mkdirSync(lock, { recursive: true });
	const letGo = setTimeout(
		() => rmSync(lock, { recursive: true, force: true }),
		1000,
	);

	try {
		expect(await sweepIn(home, 45_000), "the code it exited with").toBe(0);
	} finally {
		clearTimeout(letGo);
	}

	expect(
		logLines(work).map((line) => line.skipped),
		"what it logged as skipped",
	).not.toContain("another sweep is starting");
}, 60_000);

it(
	"says what the host engine's folders hold, and marks one it first sees unheld, removing none",
	async () => {
		const { home } = freshHome();
		const state = join(home, "state", "pi", "agentic-harness.pi");
		const folder = join(
			state,
			"host-engine",
			"work-attended",
			"a0000000-0000-4000-8000-000000000001",
		);
		mkdirSync(folder, { recursive: true });
		// Its key was sighted before, so this is no first sighting, whose
		// mark would be dated at the folder's last write.
		mkdirSync(join(state, "host-engine", "work-attended", ".unheld"));
		writeFileSync(join(folder, "durable.sqlite"), "x".repeat(2 * 1024 * 1024));
		const long = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
		utimesSync(join(folder, "durable.sqlite"), long, long);
		utimesSync(folder, long, long);
		// The folder pi's logs lie under, with no log for it: its log is
		// gone, where no such folder would say only that none was read.
		mkdirSync(join(home, ".pi", "agent", "sessions"), { recursive: true });
		// A roster that holds nothing: the conversation reads unheld.
		mkdirSync(join(state, "host-rosters"), { recursive: true });
		writeFileSync(
			join(state, "host-rosters", "work-attended.json"),
			JSON.stringify({ v: 1, key: "work-attended", sessions: [] }),
		);

		expect(await sweepIn(home), "the code it exited with").toBe(0);

		expect(journal).toContain(
			"pi-sweep: host engine folders, counted: 1 (2 MiB); " +
				"held by a roster 0 (0 MiB); rosters unread 0 (0 MiB); " +
				"unheld and written within a day 0 (0 MiB); " +
				"unheld, a day quiet, log gone 1 (2 MiB); " +
				"unheld, a day quiet, log stands 0 (0 MiB); " +
				"of the unheld and a day quiet, 1 (2 MiB) are over seven days " +
				"quiet and 1 (2 MiB) of those over thirty; unread 0",
		);
		// Whatever the hour it runs at: a folder goes only once it was
		// seen unheld seven days, and it is first seen so now.
		expect(journal).toContain("pi-sweep: engine folders: ");
		expect(journal, "a pass that failed").not.toContain("the pass failed");
		expect(existsSync(folder), `${folder} still stands`).toBe(true);
		expect(
			existsSync(
				join(
					state,
					"host-engine",
					"work-attended",
					".unheld",
					"a0000000-0000-4000-8000-000000000001",
				),
			),
			"its mark",
		).toBe(true);
	},
	CASE_MS,
);

it(
	"says what each bounded pass last took, from its stamp",
	async () => {
		const { home } = freshHome();
		const state = join(home, "state", "pi", "agentic-harness.pi");
		const rounds = join(state, "review", "transcripts");
		mkdirSync(rounds, { recursive: true });
		const began = Date.UTC(2026, 11, 10, 13, 48, 40);
		const said = JSON.stringify({
			began,
			ended: began + 13_400,
			removed: 17,
			bytes: 3 * 1024 * 1024,
			full: true,
		});
		writeFileSync(join(rounds, ".runs-swept.json"), said);

		expect(await sweepIn(home), "the code it exited with").toBe(0);

		expect(journal).toContain(
			"pi-sweep: last bounded passes, as their stamps say: " +
				"review rounds: began 2026-12-10T13:48:40Z, ended 13 s on, " +
				"rounds removed 17, 3.0 MiB, stopped full; fleet runs: no stamp; " +
				"tool results: no stamp; compiled code: no stamp; " +
				"engine folders: no stamp",
		);
		expect(
			readFileSync(join(rounds, ".runs-swept.json"), "utf8"),
			"the stamp stands as it was",
		).toBe(said);
	},
	CASE_MS,
);

it(
	"counts no folder on a run that stood down for a quiet disk",
	async () => {
		const { home } = freshHome();
		const run = join(home, "run");
		mkdirSync(join(run, "integration"), { recursive: true });
		writeFileSync(join(run, "integration", "armed"), "switch 1 a case\n");

		const code = await sweepIn(home, 20_000, undefined, {
			XDG_RUNTIME_DIR: run,
		});

		expect(code, "the code it exited with").toBe(0);
		expect(journal).toContain("stood down for an armed switch");
		expect(journal).not.toContain("engine folders");
		expect(journal).not.toContain("last bounded passes");
		expect(journal).not.toContain("scratch folders");
	},
	CASE_MS,
);

it(
	"counts quests' scratch folders by the quests it read, removing none",
	async () => {
		const { home } = freshHome();
		const quests = join(
			home,
			"data",
			"pi",
			"agentic-harness.pi",
			"quest-workflow",
			"quests",
		);
		const done = "QEST-20261201-AAAAAA";
		mkdirSync(join(quests, done));
		writeFileSync(
			join(quests, done, "README.md"),
			[
				"---",
				`id: ${done}`,
				"kind: quest",
				"parent: null",
				"status: concluded",
				"priority: active",
				"rank: 1",
				"started: 2026-12-01",
				"updated: 2026-12-01",
				"aliases: []",
				"sessions: []",
				"---",
				"",
				"# A Quest",
				"",
			].join("\n"),
		);
		const scratch = join(home, "scratch");
		mkdirSync(join(scratch, done, "clone", ".git"), { recursive: true });
		mkdirSync(join(scratch, "QEST-20261201-BBBBBB"));
		mkdirSync(join(scratch, ".carrying"));

		const code = await sweepIn(home, 20_000, undefined, {
			PI_QUEST_WORKSPACES: scratch,
		});

		expect(code, "the code it exited with").toBe(0);
		expect(journal).toContain(
			`pi-sweep: quests' scratch folders under ${scratch}, counted and not weighed: 2 of 2; ` +
				"of a quest concluded or retired 1 (0 top a week quiet, 1 a checkout within three folders); " +
				"of a quest under way 0 (0 top a week quiet, 0 a checkout within three folders); " +
				"of no quest read 1 (0 top a week quiet, 0 a checkout within three folders); " +
				"quests not read whole 0 (0 top a week quiet, 0 a checkout within three folders); " +
				"not a quest's folder 0; would not list 0; not reached in time 0",
		);
		expect(
			existsSync(join(scratch, done, "clone", ".git")),
			"the finished quest's scratch still stands",
		).toBe(true);
	},
	CASE_MS,
);
