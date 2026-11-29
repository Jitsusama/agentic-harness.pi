/**
 * E17: a plain pi whose background command is still running moves into
 * the realm's background host by /host, without waiting for the command,
 * and the command runs on. Its end is said in the host, in the same
 * conversation and under the same job id, and nothing it kept on disk is
 * left once it is said. Before this a move waited out every job, so a
 * session that always had one never moved (OSPHT4, 12 November).
 *
 * The command runs until the case releases its follow by writing a
 * file, and its end said must be its own, a plain exit 0: one that
 * ended itself after 45 s could end before a loaded lender's turn and
 * move did, as about half of E17's runs there failed (OSPHT4), one
 * killed with its shell is said as lost, and a follow ended by a signal
 * has bash print `Terminated` into it (E19 on a lent builder). Its kept
 * shell is looked at as soon as the move or the release is made, so a
 * shell lost on the way says when, and what of the call was left.
 *
 * E19 goes the other way: a hosted conversation whose command runs is
 * released to plain pi, as item 11's rollback releases every one. The
 * host spares the command when the conversation closes, and the plain
 * pi opened on the same file says its end.
 *
 * Runs on the host's pi, as support/host-pi.ts finds it, skipped saying
 * why without one. E17 runs its command through pi-spawner where the
 * system's profile has one, as a machine's pis do, and holds that it
 * did; where there is none, the plain pi starts its kept command apart
 * from its own tracking (kept-apart.ts), which a quit from pi 1.6 would
 * otherwise kill, as it did on htt66.
 */

import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect } from "vitest";
import { isRecord } from "../../../lib/internal/record.ts";
import { systemProgram } from "../../../lib/internal/sandbox/system-program.ts";
import { SPAWNER_PROGRAM } from "../../../lib/internal/shell/spawner.ts";
import { alive, runningWith } from "../../support/processes.ts";
import { saidAfter, startHeldPi } from "./support/held-pi.ts";
import { type HostProcess, startHost } from "./support/host-process.ts";
import {
	onHostPi,
	ROUND_TRIP_MS,
	textOf,
	turnEnded,
	untilAnswered,
} from "./support/hosted-case.ts";
import { itOnlyOn, SCRIPT_REFUSES_A_SOCKET } from "./support/only-on.mts";
import {
	CARRIED_END,
	CARRIED_FOLLOW,
	CARRY_ON,
	CARRY_RELEASE,
	CARRYING_ON,
	SCRIPTED,
} from "./support/scripted-model.ts";
import { type Seal, seal } from "./support/seal.ts";
import { startTerminalPi, type TerminalPi } from "./support/terminal-pi.ts";

const PI_ENGINE = resolve(import.meta.dirname, "support/pi-engine.ts");
const ROOT = resolve(import.meta.dirname, "../../..");
const run = promisify(execFile);

/** How long the release may wait on what holds a conversation, in minutes. */
const RELEASE_MINUTES = 1;

/**
 * How long the move may take once asked: its 5 s with no key pressed, a
 * look every 2 s, the pi's end, and the take-up's look every 2 s. The
 * carried command runs until the case ends it, so a move that waits it
 * out fails.
 */
const MOVE_MS = 30_000;

/**
 * How long the follow may take to appear once its turn ended: the turn
 * ends as the shell hands the command to the background, and `timeout`
 * starts the follow after, which a loaded builder can take seconds to do.
 */
const FOLLOW_STARTS_MS = 10_000;

let sealed: Seal;
let host: HostProcess | undefined;
let plain: TerminalPi | undefined;
beforeEach(async () => {
	sealed = await seal();
	host = undefined;
	plain = undefined;
});
afterEach(async () => {
	await plain?.stop();
	await host?.kill();
	// A case that failed before releasing the follow leaves it running.
	const follow = followIn(sealed.home);
	if (follow !== undefined) {
		releaseFollow(sealed.home);
		try {
			process.kill(follow, "SIGTERM");
		} catch {
			// Released and gone already.
		}
	}
	await sealed.dispose();
});

/** What the host and the plain pi wrote, for a failure. */
function said(): string {
	return [
		host ? `The host wrote:\n${host.errors()}` : "",
		plain ? `The plain pi wrote:\n${plain.errors()}` : "",
	].join("\n");
}

/** The pid of the carried command's follow, by its command and the seal's HOME. */
function followIn(home: string): number | undefined {
	return runningWith(["bash", "-c", CARRIED_FOLLOW], `HOME=${home}`);
}

/**
 * The carried command's follow, waited for, since a single look just as
 * its turn ends can come before the follow starts (E17 on a lent builder,
 * 22 November).
 */
async function followUp(home: string): Promise<number> {
	let follow: number | undefined;
	try {
		await untilAnswered(
			"the carried command's follow to start",
			async () => {
				follow = followIn(home);
				return follow !== undefined;
			},
			FOLLOW_STARTS_MS,
		);
	} catch {
		// It never started: said below, with what each process wrote.
	}
	if (follow === undefined)
		throw new Error(`the carried command isn't running; ${said()}`);
	return follow;
}

/**
 * Release the carried command's follow, as the case's own end of it:
 * the follow exits 0, and its shell echoes CARRIED_END and exits 0, with
 * no signal sent to anything.
 */
function releaseFollow(home: string): void {
	writeFileSync(join(home, CARRY_RELEASE), "");
}

/** What a process's `/proc` file says, or nothing once it can't be read. */
function procOf(pid: number | string, file: string): string | undefined {
	try {
		return readFileSync(`/proc/${pid}/${file}`, "utf8");
	} catch {
		// Gone, or another user's.
		return undefined;
	}
}

/**
 * Each process running with the seal's HOME: its pid, parent, group,
 * cgroup and command, so a shell lost on the way shows what of its call
 * was left and where each part ran.
 */
function processesOf(home: string): string {
	// A Mac has no /proc to read them from; its failure says so instead.
	if (!existsSync("/proc/self")) return "unread, with no /proc here";
	const rows = readdirSync("/proc").flatMap((name) => {
		if (!Number.isInteger(Number(name))) return [];
		if (!procOf(name, "environ")?.split("\0").includes(`HOME=${home}`))
			return [];
		// Its fields after the command's name, which may hold spaces.
		const stat = procOf(name, "stat")?.split(") ")[1]?.split(" ") ?? [];
		const cgroup = procOf(name, "cgroup")?.trim().replaceAll("\n", " ");
		const command = procOf(name, "cmdline")?.replaceAll("\0", " ").trim();
		return [
			`${name} ppid ${stat[1]} pgid ${stat[2]} ${cgroup ?? "?"}: ${command ?? "?"}`,
		];
	});
	return rows.length > 0 ? rows.join("\n") : "none";
}

/** The pi-spawner a pi on this machine starts commands through, if any. */
function machineSpawner(): string | undefined {
	return systemProgram(SPAWNER_PROGRAM);
}

/** Hold that the kept call's shell was started by pi-spawner. */
function startedThrough(seal: Seal, spawner: string): void {
	const shell = keptShellIn(seal);
	// Its parent is the field after its state, after its name.
	const parent =
		shell === undefined
			? undefined
			: procOf(shell, "stat")?.split(") ")[1]?.split(" ")[1];
	expect(
		parent !== undefined && procOf(parent, "comm")?.trim() === SPAWNER_PROGRAM,
		[
			`the plain pi started its command through ${spawner}`,
			`the seal's processes:\n${processesOf(seal.home)}`,
		].join("\n"),
	).toBe(true);
}

/** The kept call's shell, from the pid its stub wrote, if one did. */
function keptShellIn(seal: Seal): number | undefined {
	const pid = keptIn(seal).find((name) => name.endsWith(".pid"));
	if (pid === undefined) return undefined;
	try {
		return (
			Number(readFileSync(join(keptFolderOf(seal), pid), "utf8").trim()) ||
			undefined
		);
	} catch {
		// Removed since it was listed: its end was said, and it kept none.
		return undefined;
	}
}

/**
 * Hold that the kept call's shell still runs, as soon as it moved, so a
 * shell lost on the way fails here, saying what was left, rather than as
 * a loss once the case releases its follow.
 */
function keptShellRuns(seal: Seal, after: string): void {
	const shell = keptShellIn(seal);
	expect(
		shell !== undefined && alive(shell),
		[
			`the call's kept shell ${shell ?? "(no pid kept)"} runs on after ${after}`,
			`kept: ${keptIn(seal).join(", ") || "nothing"}`,
			`the seal's processes:\n${processesOf(seal.home)}`,
			said(),
		].join("\n"),
	).toBe(true);
}

/**
 * Whether `said` holds the carried command's end under its job id, its
 * own or not: a shell killed with it is said as lost, naming the command,
 * whose words hold CARRIED_END too.
 */
function endSaid(said: string): boolean {
	return said.includes(CARRIED_END) && said.includes("[j1]");
}

/**
 * Whether `said` holds the carried command's own end: it exited 0 and
 * printed CARRIED_END, as only its shell running to the end does.
 */
function ownEndSaid(said: string): boolean {
	return new RegExp(`\` exited 0 after [^\n]*\n${CARRIED_END}$`, "m").test(
		said,
	);
}

/**
 * Wait for the carried command's end under its job id in `file`, after
 * the case ended its follow, and hold that it was its own.
 */
async function ownEndIn(
	file: string,
	held: number,
	where: string,
): Promise<void> {
	await untilAnswered(
		`the command's end is said in ${where}, under its job id`,
		async () => endSaid(saidAfter(file, held)),
		ROUND_TRIP_MS,
	);
	const there = saidAfter(file, held);
	expect(ownEndSaid(there), `the command's own end, not a loss: ${there}`).toBe(
		true,
	);
}

/** Where the shell keeps its commands on disk, under the seal's state. */
function keptFolderOf(seal: Seal): string {
	return join(
		seal.env.XDG_STATE_HOME ?? "",
		"pi",
		"agentic-harness.pi",
		"shell-workflow",
		"kept",
	);
}

/** What the shell keeps of its commands on disk, under the seal's state. */
function keptIn(seal: Seal): string[] {
	const folder = keptFolderOf(seal);
	return existsSync(folder)
		? readdirSync(folder, { recursive: true }).map(String)
		: [];
}

/** Cases a Mac can't yet run, as BSD script there refuses its input. */
const onLinux = itOnlyOn("linux", SCRIPT_REFUSES_A_SOCKET);

onLinux(
	"E17: /host moves a plain pi with its background command running, and the command's end is said in the host",
	async ({ skip }) => {
		const spawner = machineSpawner();
		await onHostPi(skip, said, async (pi) => {
			host = await startHost({
				seal: sealed,
				engine: PI_ENGINE,
				kind: "background",
				env: { PI_HOST_PACKAGE_DIR: pi },
			});
			plain = await startHeldPi(sealed, pi, "e17");
			await plain.prompt(CARRY_ON);
			await untilAnswered(
				"the turn that started the command to end",
				async () =>
					textOf(plain?.file()).includes(CARRYING_ON) &&
					turnEnded(plain?.file()),
				ROUND_TRIP_MS,
			);
			const file = plain.file() ?? "";
			const follow = await followUp(sealed.home);
			const held = await readFile(file, "utf8");
			if (spawner !== undefined) startedThrough(sealed, spawner);

			plain.type("/host");
			await untilAnswered(
				"the plain pi ends, handing its window on",
				async () => plain?.ended() ?? true,
				MOVE_MS,
			);
			expect(
				alive(follow),
				"the pi moved while its command ran, and the command runs on",
			).toBe(true);
			keptShellRuns(sealed, "the pi ended");
			await untilAnswered(
				"the background host lists the conversation",
				async () =>
					((await host?.list()) ?? []).some(
						(one) => one.sessionId === plain?.sessionId,
					),
				MOVE_MS,
			);
			expect(
				textOf(file).startsWith(held),
				"its log keeps what the pi held",
			).toBe(true);

			releaseFollow(sealed.home);
			await ownEndIn(file, held.length, "the host");
			await untilAnswered(
				"nothing the shell kept of the command is left once its end is said",
				async () => keptIn(sealed).length === 0,
				ROUND_TRIP_MS,
			).catch((failed: unknown) => {
				throw new Error(
					`${String(failed)}; left: ${keptIn(sealed).join(", ")}`,
				);
			});
		});
	},
	ROUND_TRIP_MS * 4 + MOVE_MS * 2 + FOLLOW_STARTS_MS,
);

/** Release every hosted conversation as item 11's rollback does, answering its exit and output. */
async function releaseAll(): Promise<{ code: number; out: string }> {
	try {
		const { stdout } = await run(
			process.execPath,
			[
				"--no-warnings",
				join(ROOT, "scripts", "host-release.ts"),
				"--all",
				// The seal has no launcher: Sessions to Reopen offers each.
				"--offer",
				"--deadline",
				String(RELEASE_MINUTES),
			],
			{ cwd: ROOT, env: sealed.env, timeout: MOVE_MS * 2 },
		);
		return { code: 0, out: stdout };
	} catch (error: unknown) {
		// execFile fails on a non-zero exit, carrying what the script wrote.
		if (!isRecord(error)) throw error;
		return {
			code: typeof error.code === "number" ? error.code : 1,
			out: `${String(error.stdout ?? "")}${String(error.stderr ?? "")}`,
		};
	}
}

/** A case a Mac can't yet run, as its timeout stand-in reads as a command still out. */
const onLinuxTimeout = itOnlyOn(
	"linux",
	"on a Mac its perl timeout stand-in reads as a command still out (#2481)",
);

onLinuxTimeout(
	"E19: a hosted conversation released to plain pi with its command running, and the command's end is said in plain pi",
	async ({ skip }) => {
		await onHostPi(skip, said, async (pi) => {
			host = await startHost({
				seal: sealed,
				engine: PI_ENGINE,
				kind: "background",
				env: { PI_HOST_PACKAGE_DIR: pi },
			});
			// Trusted as Joel's own folders are, for the plain pi after.
			await mkdir(join(sealed.home, ".pi", "agent"), { recursive: true });
			await writeFile(
				join(sealed.home, ".pi", "agent", "trust.json"),
				JSON.stringify({ [await realpath(sealed.home)]: true }),
			);
			const cwd = join(sealed.home, "w");
			await mkdir(cwd, { recursive: true });
			const one = await host.open(cwd, { model: SCRIPTED, first: CARRY_ON });
			const file = one.file ?? "";
			await untilAnswered(
				"the hosted turn that started the command to end",
				async () => textOf(file).includes(CARRYING_ON) && turnEnded(file),
				ROUND_TRIP_MS,
			);
			const follow = await followUp(sealed.home);
			const held = await readFile(file, "utf8");

			const released = await releaseAll();
			expect(released.code, released.out).toBe(0);
			expect(released.out, "released without waiting it out").toContain(
				"1 released",
			);
			expect(await host.list(), "the host lets it go").toEqual([]);
			expect(
				alive(follow),
				[
					"the host spared the command as the conversation closed",
					`kept: ${keptIn(sealed).join(", ") || "nothing"}`,
					`the log records a carry: ${textOf(file).includes('"job-carried"')}`,
					`the release said: ${released.out}`,
					said(),
				].join("\n"),
			).toBe(true);
			keptShellRuns(sealed, "the host let it go");

			// Reopen Them All: plain pi, from the same file.
			plain = await startTerminalPi({
				seal: sealed,
				packageDir: pi,
				file,
				cwd,
			});
			releaseFollow(sealed.home);
			await ownEndIn(file, held.length, "plain pi");
			await untilAnswered(
				"nothing the shell kept of the command is left once its end is said",
				async () => keptIn(sealed).length === 0,
				ROUND_TRIP_MS,
			).catch((failed: unknown) => {
				throw new Error(
					`${String(failed)}; left: ${keptIn(sealed).join(", ")}`,
				);
			});
		});
	},
	ROUND_TRIP_MS * 4 + MOVE_MS * 2 + FOLLOW_STARTS_MS,
);
