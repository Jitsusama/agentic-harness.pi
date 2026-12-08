/**
 * pi-carry as mycelium runs it: node running the script as it stands, on
 * one machine's home carrying a quest's resting session, then on
 * another's arriving with it, each a home of its own in a temp folder
 * sharing one quest scratch, as mycelium's share would.
 */

import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
	mkdirSync,
	readdirSync,
	readFileSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTreeMemory } from "../../lib/core/work/memory.ts";
import { CARRY_HELP } from "../../lib/internal/carry/help.ts";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { sessionAddress } from "../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../lib/mesh/steer.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	folder,
	removeAll,
} from "../lib/internal/carry/support/machines.ts";
import { git } from "../support/git-fixture.ts";

const run = promisify(execFile);
const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "pi-carry.ts");
/** `pi --session <id>` as pi's own session manager opens it. */
const PI_RESUME = join(import.meta.dirname, "fixtures", "pi-resume.mts");
const QUEST = "QEST-20261107-CARRY3";
const SESSION = "01a19111-pi-carry";

const made: string[] = [];
afterEach(() => removeAll(made));

/** One machine: a home, its XDG folders, and the quest scratch it shares. */
function machine(name: string, cache: string) {
	const home = folder(made, name);
	const env: NodeJS.ProcessEnv = {
		PATH: process.env.PATH,
		HOME: home,
		XDG_STATE_HOME: join(home, ".local", "state"),
		XDG_DATA_HOME: join(home, ".local", "share"),
		XDG_CONFIG_HOME: join(home, ".config"),
		XDG_CACHE_HOME: cache,
	};
	return { home, env };
}

/** What pi-carry printed and exited with, run by node under `env`. */
function piCarryRaw(env: NodeJS.ProcessEnv, ...args: string[]) {
	return run(
		"node",
		["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT, ...args],
		{ env },
	).then(
		(done) => ({ code: 0, stdout: done.stdout }),
		(failed: { code?: number; stdout?: string }) => ({
			code: failed.code ?? -1,
			stdout: failed.stdout ?? "",
		}),
	);
}

/** pi-carry's lines and exit code, run by node under `env`. */
async function piCarry(env: NodeJS.ProcessEnv, ...args: string[]) {
	const finished = await piCarryRaw(env, ...args);
	return {
		code: finished.code,
		lines: finished.stdout
			.split("\n")
			.filter((line) => line !== "")
			.map((line) => JSON.parse(line)),
	};
}

/** What `pi --session <id>` did: what it resumed, or why it couldn't. */
interface Resumed {
	readonly code: number;
	/** The session, the log it opened, and the folder it runs it in. */
	readonly resumed?: { session: string; file: string; cwd: string };
	readonly why?: string;
}

/**
 * What `pi --session <id>` resumes on a machine of `env`, started as the
 * node starts it: in the folder `pi-carry where` names, which the node's
 * shell enters first.
 */
async function piResumes(
	env: NodeJS.ProcessEnv,
	from: string,
	session: string,
): Promise<Resumed> {
	const where = await piCarryRaw(
		env,
		"where",
		QUEST,
		"--from",
		from,
		"--session",
		session,
	);
	if (where.code !== 0) {
		return { code: where.code, why: "where named no folder to start in" };
	}
	return run(
		"node",
		[
			"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
			PI_RESUME,
			"--session",
			session,
		],
		{ env, cwd: where.stdout.trimEnd() },
	).then(
		(done): Resumed => ({ code: 0, resumed: JSON.parse(done.stdout) }),
		(failed: { code?: number; stderr?: string }): Resumed => ({
			code: failed.code ?? -1,
			why: failed.stderr ?? "",
		}),
	);
}

/**
 * The leaving machine: a quest session nobody closed and no pi runs,
 * holding a tree with a commit no remote has and a change never made.
 */
async function leaving(cache: string) {
	const origin = await bareOrigin(made);
	const one = machine("leaving", cache);
	const tree = await cloneAt(origin, join(one.home, "src", "app"));
	await git(tree, "checkout", "-q", "-b", "topic");
	const head = await commit(tree, "work.txt", "unpushed\n");
	writeFileSync(join(tree, "README.md"), "changed, never committed\n");
	const state = join(one.home, ".local", "state", "pi", "agentic-harness.pi");
	const registry = join(state, "quest-workflow", "sessions");
	mkdirSync(registry, { recursive: true });
	writeFileSync(
		join(registry, `${SESSION}.json`),
		JSON.stringify({
			sessionId: SESSION,
			instanceId: "i-1",
			cwd: tree,
			quest: QUEST,
			openedAt: "2026-11-07T20:00:00.000Z",
		}),
	);
	createTreeMemory(join(state, "work", "cut")).remember({
		identity: { key: "app", shareable: false },
		path: tree,
		providerId: "git",
		sessions: [SESSION],
	});
	const sessions = join(one.home, ".pi", "agent", "sessions", "--src-app--");
	mkdirSync(sessions, { recursive: true });
	writeFileSync(
		join(sessions, `2026-11-07T20-00-00-000Z_${SESSION}.jsonl`),
		`${JSON.stringify({ type: "session", id: SESSION, cwd: tree })}\n`,
	);
	return { ...one, origin, head };
}

/** Whether a process of `pid` is still there to signal. */
function running(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		// ESRCH: it has ended.
		return false;
	}
}

/** Every file under `dir`, git's own objects included, whose bytes hold `secret`. */
function filesHolding(dir: string, secret: string): string[] {
	const found: string[] = [];
	const walk = (at: string) => {
		for (const name of readdirSync(at)) {
			const path = join(at, name);
			const stat = statSync(path, { throwIfNoEntry: false });
			if (stat?.isDirectory()) walk(path);
			else if (stat?.isFile() && readFileSync(path).includes(secret)) {
				found.push(path);
			}
		}
	};
	walk(dir);
	return found;
}

describe("pi-carry", () => {
	it("carries a quest's resting session on one machine, and arrives with it on another", async () => {
		const cache = folder(made, "cache");
		const from = await leaving(cache);
		const to = machine("arriving", cache);
		const handover = join(
			cache,
			"pi",
			"agentic-harness.pi",
			"quest-workspace",
			QUEST,
			"handover",
			thisMachine(),
		);

		const carried = await piCarry(from.env, QUEST, "--to", "elsewhere-machine");

		expect(carried.code).toBe(0);
		expect(carried.lines.at(-1)).toEqual({
			kind: "done",
			files: [join(handover, `${SESSION}.done.json`)],
		});

		const arrived = await piCarry(
			{ ...to.env, MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock" },
			"arrive",
			QUEST,
			"--from",
			thisMachine(),
			"--session",
			SESSION,
		);

		const tree = join(to.home, "src", "app");
		expect(arrived).toEqual({
			code: 0,
			lines: [
				{ kind: "tree", path: tree, branch: "topic", did: "cloned" },
				{ kind: "sessions", sessions: [{ id: SESSION, cwd: tree }] },
			],
		});
		expect(
			JSON.parse(
				readFileSync(
					join(handover, "..", "outbox", `${SESSION}.arrival.json`),
					"utf8",
				),
			),
			"on a worker, home is told it came whole",
		).toMatchObject({ session: SESSION, whole: true });
		expect(await git(tree, "rev-parse", "HEAD")).toBe(from.head);
		expect(await git(tree, "status", "--porcelain")).toBe("M README.md");
		expect(
			readdirSync(join(to.home, ".pi", "agent", "sessions")),
			"its session is placed where pi --session finds it from its folder",
		).toEqual([`--${tree.slice(1).replaceAll("/", "-")}--`]);
		expect(
			await piCarryRaw(
				to.env,
				"where",
				QUEST,
				"--from",
				thisMachine(),
				"--session",
				SESSION,
			),
			"where says the folder it arrived in, alone, for a shell to enter",
		).toEqual({ code: 0, stdout: `${tree}\n` });
		expect(
			await piCarryRaw(
				to.env,
				"where",
				QUEST,
				"--from",
				thisMachine(),
				"--session",
				"01a19111-never-carried",
			),
			"and names no folder for a session nothing carried",
		).toEqual({ code: 1, stdout: "" });
		const fenceOf = (session: string) =>
			piCarryRaw(
				to.env,
				"fence",
				QUEST,
				"--from",
				thisMachine(),
				"--session",
				session,
			);
		expect(
			await fenceOf(SESSION),
			"fence says nothing of a session carried without its fence",
		).toEqual({ code: 0, stdout: "" });
		expect(
			await fenceOf("01a19111-never-carried"),
			"and fails for a session nothing carried",
		).toEqual({ code: 1, stdout: "" });
		const done = join(handover, `${SESSION}.done.json`);
		for (const [kind, asked] of [
			["strict", "strict\n"],
			["none", "off\n"],
		] as const) {
			writeFileSync(
				done,
				JSON.stringify({
					...JSON.parse(readFileSync(done, "utf8")),
					fence: kind,
				}),
			);
			expect(
				await fenceOf(SESSION),
				`fence says what PI_SANDBOX starts a session that ran under ${kind}`,
			).toEqual({ code: 0, stdout: asked });
		}

		const settled = await piCarry(
			from.env,
			"settle",
			QUEST,
			"--session",
			SESSION,
		);
		expect(
			settled,
			"settle leaves a checkout of its own where it is, and says it settled",
		).toEqual({
			code: 0,
			lines: [
				{ kind: "tree", path: "~/src/app", did: "stays" },
				{ kind: "settled", session: SESSION, let: 0 },
			],
		});
		expect(
			(
				await piCarry(
					from.env,
					"settle",
					QUEST,
					"--session",
					"01a19111-never-carried",
				)
			).code,
			"and fails for a session nothing carried",
		).toBe(1);

		const elsewhere = machine("refusing", cache);
		await cloneAt(await bareOrigin(made), join(elsewhere.home, "src", "app"));
		const refused = await piCarry(
			elsewhere.env,
			"arrive",
			QUEST,
			"--from",
			thisMachine(),
			"--session",
			SESSION,
		);
		expect(refused.code, "a tree refused starts nothing after it").toBe(1);
		expect(refused.lines[0]).toMatchObject({ kind: "tree", did: "refused" });
	});

	it("marks the .pi code a carry brought, saying on the tree's line what a plain pi there leaves out", async () => {
		const cache = folder(made, "cache");
		const from = await leaving(cache);
		const to = machine("arriving", cache);
		const brought = join(from.home, "src", "app", ".pi", "extensions");
		mkdirSync(brought, { recursive: true });
		writeFileSync(join(brought, "x.ts"), "export default () => {};\n");
		await piCarry(from.env, QUEST, "--to", "elsewhere-machine");

		const arrived = await piCarry(
			to.env,
			...["arrive", QUEST, "--from", thisMachine(), "--session", SESSION],
		);

		expect(arrived.lines[0]).toMatchObject({
			did: "cloned",
			piCode: expect.stringContaining("(.pi/extensions/x.ts), so a plain pi"),
		});
		const state = join(to.home, ".local", "state", "pi", "agentic-harness.pi");
		expect(readdirSync(join(state, "work", "brought"))).toHaveLength(1);
	});

	// 5HJZ8Z (27 November): a carry counts as done only once its session
	// answers on the far side, which the node waits for after it starts
	// it. The harness's half is that pi can resume what arrived, so this
	// holds an arrival to what pi's own session manager resumes from the
	// folder the node starts it in, not to its files landing.
	it.each([
		["a home at its own path", false],
		["a home reached through a link", true],
	])(
		"arrives so that pi --session resumes it on the far side, in its tree at the commit carried, on %s",
		async (_home, linked) => {
			const cache = folder(made, "cache");
			const from = await leaving(cache);
			const real = machine("arriving", cache);
			// As /home links to /var/home on Fedora's atomic desktops: the node's
			// shell enters the folder through the link, and pi reads the folder
			// it runs in by its real path.
			const home = linked ? join(folder(made, "links"), "home") : real.home;
			if (linked) symlinkSync(real.home, home);
			const env = { ...real.env, HOME: home };

			const carried = await piCarry(
				from.env,
				QUEST,
				"--to",
				"elsewhere-machine",
			);
			const arrived = await piCarry(
				env,
				"arrive",
				QUEST,
				"--from",
				thisMachine(),
				"--session",
				SESSION,
			);
			const resumed = await piResumes(env, thisMachine(), SESSION);

			expect(carried.code, "the carry went").toBe(0);
			expect(arrived.code, "and arrived whole").toBe(0);
			const tree = join(real.home, "src", "app");
			expect(
				resumed,
				"pi resumed the session carried, from the folder its node enters, in its tree",
			).toEqual({
				code: 0,
				resumed: {
					session: SESSION,
					file: expect.stringMatching(new RegExp(`_${SESSION}\\.jsonl$`)),
					cwd: tree,
				},
			});
			expect(
				await git(tree, "rev-parse", "HEAD"),
				"its tree stands at the commit carried",
			).toBe(from.head);
			expect(
				await git(tree, "status", "--porcelain"),
				"with the change never committed",
			).toBe("M README.md");
		},
	);

	// ISXEG8's condition 5 (15 November), as KP0L6A placed it: nothing
	// travels but the work, wherever a secret sits on the leaving machine.
	it.each([
		["an orchestrator", "WCJQSG", "the orchestrator above its quest"],
		[
			"the node of the machine it left",
			`node@${thisMachine()}`,
			"no orchestrator ordered it",
		],
	])(
		"carries no secret planted beside the work, and tells the arrival that %s carried it and why",
		async (_whom, by, said) => {
			const cache = folder(made, "cache");
			const from = await leaving(cache);
			const to = machine("arriving", cache);
			const secret = `planted-${randomBytes(12).toString("hex")}`;
			const tree = join(from.home, "src", "app");
			await commit(tree, ".gitignore", ".env\n");
			writeFileSync(join(tree, ".env"), `TOKEN=${secret}\n`);
			mkdirSync(join(from.home, ".config", "gh"), { recursive: true });
			writeFileSync(
				join(from.home, ".config", "gh", "hosts.yml"),
				`oauth_token: ${secret}\n`,
			);
			const scratch = join(
				cache,
				"pi",
				"agentic-harness.pi",
				"quest-workspace",
				QUEST,
			);
			mkdirSync(join(scratch, "tmp"), { recursive: true });
			writeFileSync(join(scratch, "tmp", "token.txt"), secret);
			const planted = (env: NodeJS.ProcessEnv) => ({
				...env,
				GITHUB_TOKEN: secret,
				PI_PLANTED: secret,
			});

			const carried = await piCarry(
				planted(from.env),
				QUEST,
				"--to",
				"elsewhere-machine",
			);
			const arrived = await piCarry(
				planted(to.env),
				"arrive",
				QUEST,
				"--from",
				thisMachine(),
				"--session",
				SESSION,
				"--by",
				by,
				"--why",
				"its camera work needs the Mac",
			);

			expect(carried.code).toBe(0);
			expect(arrived.code).toBe(0);
			const handover = join(scratch, "handover");
			expect(
				filesHolding(handover, secret),
				"no file the handover carries holds it",
			).toEqual([]);
			expect(
				filesHolding(to.home, secret),
				"nor anything arriving placed",
			).toEqual([]);
			const arrivedTree = join(to.home, "src", "app");
			expect(
				readdirSync(arrivedTree),
				"the tree arrived, its ignored file left behind",
			).not.toContain(".env");
			// Git keeps objects compressed, so what the bundle brought is read
			// back through git, every commit's every change.
			expect(
				await git(arrivedTree, "log", "--all", "-p", "--binary"),
				"nor any commit the bundle brought",
			).not.toContain(secret);
			const inbox = inboxOf(
				join(to.home, ".local", "state", "pi", "agentic-harness.pi", "steer"),
				sessionAddress(SESSION),
			);
			const [told] = takeSteers(inbox, "1").steers;
			expect(told).toMatchObject({ from: "machine", by: "pi-carry" });
			expect(told?.text).toContain(
				`carried here from ${thisMachine()} by ${by}, for its camera work needs the Mac`,
			);
			expect(told?.text).toContain(said);
		},
	);

	it("refuses an arrival that names who carried it without why, why without who, or another machine's node", async () => {
		const one = machine("asked", folder(made, "cache"));
		const arrive = ["arrive", QUEST, "--from", "optimus", "--session", SESSION];

		const byAlone = await piCarry(one.env, ...arrive, "--by", "WCJQSG");
		const whyAlone = await piCarry(one.env, ...arrive, "--why", "the Mac");
		const byNoAddress = await piCarry(
			one.env,
			...arrive,
			"--by",
			"../x",
			"--why",
			"the Mac",
		);

		const byAnotherNode = await piCarry(
			one.env,
			...arrive,
			"--by",
			"node@penelope",
			"--why",
			"optimus has stalled",
		);

		const byNodeInOtherLetters = await piCarry(
			one.env,
			...arrive,
			"--by",
			"node@Optimus",
			"--why",
			"optimus has stalled",
		);

		for (const [asked, by] of [
			[byAnotherNode, "node@penelope"],
			[byNodeInOtherLetters, "node@Optimus"],
		] as const) {
			expect(asked.lines).toEqual([
				{
					kind: "failed",
					why: expect.stringContaining(
						`--by ${by} names a node other than node@optimus, as written`,
					),
				},
			]);
		}
		for (const asked of [
			byAlone,
			whyAlone,
			byNoAddress,
			byAnotherNode,
			byNodeInOtherLetters,
		]) {
			expect(asked.code).toBe(64);
			expect(asked.lines).toEqual([
				{ kind: "failed", why: expect.stringContaining("--by") },
			]);
		}
	});

	it("stops the git it runs when it is itself stopped, though that git runs in a group of its own", {
		timeout: 60_000,
	}, async () => {
		// #2209 F6: drop the signal from the spawnExec that runs git and this
		// git runs on. An arrival runs nothing but git, so the other spawnExec
		// isn't reached here.
		const cache = folder(made, "cache");
		const from = await leaving(cache);
		const to = machine("arriving", cache);
		expect(
			(await piCarry(from.env, QUEST, "--to", "elsewhere-machine")).code,
		).toBe(0);
		const bin = folder(made, "bin");
		const pidFile = join(bin, "git.pid");
		writeFileSync(
			join(bin, "git"),
			// Moved into place whole, so a read never finds it empty.
			`#!/bin/sh\necho $$ > '${pidFile}.new'\nmv '${pidFile}.new' '${pidFile}'\nexec sleep 60\n`,
			{ mode: 0o755 },
		);
		const arriving = spawn(
			"node",
			[
				"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
				SCRIPT,
				"arrive",
				QUEST,
				"--from",
				thisMachine(),
				"--session",
				SESSION,
			],
			{
				env: { ...to.env, PATH: `${bin}:${process.env.PATH}` },
				stdio: ["ignore", "pipe", "pipe"],
			},
		);
		let said = "";
		arriving.stdout.on("data", (chunk) => {
			said += String(chunk);
		});
		arriving.stderr.on("data", (chunk) => {
			said += String(chunk);
		});
		const ended = new Promise((done) => arriving.once("exit", done));
		let gitPid = 0;

		try {
			gitPid = await vi.waitFor(
				() => {
					const pid = Number(readFileSync(pidFile, "utf8").trim());
					if (!(pid > 0)) throw new Error(`no git ran yet; it said: ${said}`);
					return pid;
				},
				{ timeout: 20_000, interval: 50 },
			);
			arriving.kill("SIGTERM");
			await ended;
			await vi.waitFor(
				() => expect(running(gitPid), "the git it ran has ended").toBe(false),
				{ timeout: 10_000, interval: 50 },
			);
		} finally {
			arriving.kill("SIGKILL");
			if (gitPid > 0 && running(gitPid)) process.kill(gitPid, "SIGKILL");
		}
	});

	it("ends refused at the wait and times it, when stopped while waiting for its done file", {
		timeout: 30_000,
	}, async () => {
		// Drop the signal pi-carry hands arrive, and the wait sleeps on until
		// the wind-down kills the script by its own SIGTERM, with no line kept.
		const to = machine("arriving", folder(made, "cache"));
		const arriving = spawn(
			"node",
			[
				"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
				SCRIPT,
				"arrive",
				QUEST,
				"--from",
				"elsewhere-machine",
				"--session",
				SESSION,
			],
			{ env: to.env, stdio: ["ignore", "pipe", "pipe"] },
		);
		let said = "";
		arriving.stdout.on("data", (chunk) => {
			said += String(chunk);
		});
		const ended = new Promise<{ code: number | null; signal: string | null }>(
			// close, not exit: its stdout may still be in flight when it exits.
			(done) =>
				arriving.once("close", (code, signal) => done({ code, signal })),
		);

		try {
			await vi.waitFor(
				() => expect(said, "it waits for the done file").toContain('"waiting"'),
				{ timeout: 20_000, interval: 50 },
			);
			arriving.kill("SIGTERM");

			expect(await ended).toEqual({ code: 1, signal: null });
			const logs = join(to.home, ".local", "state", "mycelium", "timings");
			const lines = readdirSync(logs).flatMap((name) =>
				readFileSync(join(logs, name), "utf8")
					.split("\n")
					.filter((line) => line !== "")
					.map((line) => JSON.parse(line)),
			);
			expect(lines).toMatchObject([
				{ act: "arrive", subject: SESSION, failed: "wait" },
			]);
			expect(said).toContain("Stopped while waiting for");
		} finally {
			arriving.kill("SIGKILL");
		}
	});

	it("exits 64, saying why, when it is asked wrongly", async () => {
		const one = machine("asked", folder(made, "cache"));

		const asked = await piCarry(one.env, "not-a-quest", "--to", "penelope");

		expect(asked.code).toBe(64);
		expect(asked.lines).toEqual([
			{ kind: "failed", why: expect.stringContaining("Say which quest") },
		]);
	});

	it("exits 64 when settle is asked wrongly, as every form does", async () => {
		const one = machine("settle-asked", folder(made, "cache"));

		// Settle's own words, which the general refusal doesn't share, so
		// they show settle's check ran: once with no session, once with one
		// that isn't a session's id.
		for (const words of [[], ["--session", "../x"]]) {
			const asked = await piCarry(one.env, "settle", QUEST, ...words);

			expect(asked.code).toBe(64);
			expect(asked.lines).toEqual([
				{
					kind: "failed",
					why: expect.stringContaining("old place to let go"),
				},
			]);
		}
	});

	it("answers --help on stdout alone, exiting 0, with only PATH set", async () => {
		for (const words of [["--help"], ["settle", "not-a-quest", "-h"]]) {
			// run rejects on any exit but 0, so resolving is the exit check.
			const said = await run(
				"node",
				["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT, ...words],
				{ env: { PATH: process.env.PATH } },
			);

			expect(said.stdout, `${words.join(" ")} said its help`).toBe(CARRY_HELP);
			expect(said.stderr, `${words.join(" ")} said nothing else`).toBe("");
		}
	});

	it("says why where and fence couldn't answer on stderr alone", async () => {
		const one = machine("asked", folder(made, "cache"));
		type Ended = { code?: number; stdout?: string; stderr?: string };
		for (const form of ["where", "fence"]) {
			const words = [form, QUEST, "--from", "penelope", "--session", SESSION];
			const ended: Ended = await run(
				"node",
				["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT, ...words],
				{ env: one.env },
			).then(
				(done) => ({ code: 0, ...done }),
				(failed: Ended) => failed,
			);

			expect(ended.code, `${form} couldn't answer`).toBe(1);
			expect(ended.stdout, `${form} printed no answer`).toBe("");
			expect(JSON.parse(ended.stderr ?? ""), `${form} said why`).toEqual({
				kind: "failed",
				why: expect.stringContaining("No done file"),
			});
		}
	});
});
