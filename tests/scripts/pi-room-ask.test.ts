/**
 * pi-room-ask as the mycelium node runs it: node running the script as
 * it stands, its ask on stdin, in a home and a runtime folder of its
 * own where a stand-in answers asks as the daemon would.
 */

import { spawn } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ROOM_ASK_HELP } from "../../lib/internal/secrets/room-ask.ts";
import { until } from "../support/until.ts";

const SCRIPT = join(
	import.meta.dirname,
	"..",
	"..",
	"scripts",
	"pi-room-ask.ts",
);

/** How long a run may take on a busy machine before it is given up on. */
const RUN_WITHIN = { timeout: 60_000 };

let home: string;
let runtime: string;

/** The folder asks are filed in. */
const asks = (): string => join(runtime, "secret-asks");

/** The folder the person's settings are read from. */
const settingsFolder = (): string =>
	join(home, ".config", "pi", "agentic-harness.pi");

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "pi-room-ask-home-"));
	runtime = mkdtempSync(join(tmpdir(), "pi-room-ask-runtime-"));
	// A daemon that answers asks is known by its socket being there.
	mkdirSync(join(runtime, "daemons"));
	writeFileSync(join(runtime, "daemons", "secret-asks.sock"), "");
	// The person's settings list the production projects to judge by.
	mkdirSync(settingsFolder(), { recursive: true });
	writeFileSync(
		join(settingsFolder(), "config.json"),
		JSON.stringify({
			sections: {
				"production-cloud": { projects: [{ id: "prod-project" }] },
			},
		}),
	);
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	rmSync(runtime, { recursive: true, force: true });
});

/** A body a session on another machine sends, with `over` laid on it. */
function body(over: Record<string, unknown> = {}): string {
	return JSON.stringify({
		kind: "secret-ask",
		item: "op://Work/Registry/token",
		argv: ["curl", "https://example.com/list"],
		why: "To read the registry's list.",
		given: "TOKEN",
		minutes: 1,
		...over,
	});
}

/** A run of pi-room-ask: what it printed, said and exited with. */
interface Run {
	readonly code: number | null;
	readonly stdout: string;
	readonly stderr: string;
}

/** Starts pi-room-ask with `sent` on stdin, and says how it ends. */
function piRoomAsk(sent: string, ...args: string[]) {
	const child = spawn(
		"node",
		["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT, ...args],
		{
			env: {
				PATH: process.env.PATH,
				HOME: home,
				XDG_CONFIG_HOME: join(home, ".config"),
				XDG_RUNTIME_DIR: runtime,
			},
		},
	);
	let stdout = "";
	let stderr = "";
	child.stdout.on("data", (part) => {
		stdout += String(part);
	});
	child.stderr.on("data", (part) => {
		stderr += String(part);
	});
	// A run that ends before it has read all of stdin, as one asked
	// wrongly does, closes the pipe under what is still being sent.
	child.stdin.on("error", () => {});
	child.stdin.end(sent);
	const ended = new Promise<Run>((resolve) => {
		child.on("close", (code) => resolve({ code, stdout, stderr }));
	});
	return { child, ended };
}

/** The asks filed so far, as their files say them. */
function filed(): Record<string, unknown>[] {
	if (!existsSync(asks())) return [];
	return readdirSync(asks())
		.filter((name) => name.endsWith(".ask.json"))
		.map((name) => JSON.parse(readFileSync(join(asks(), name), "utf8")));
}

/** Answers the one ask filed, as the daemon would, once it is there. */
async function answerWhenFiled(said: object): Promise<Record<string, unknown>> {
	await until("the ask is filed", () => filed().length === 1, 30_000);
	const [ask] = filed();
	const id = String(ask?.id);
	writeFileSync(
		join(asks(), `${id}.answer.json`),
		JSON.stringify({ version: 1, id, ...said }),
	);
	return ask ?? {};
}

/** A program that writes the words it is run with to a file beside it. */
function toldProgram(): { program: string; said: () => string | undefined } {
	const program = join(home, "told");
	const record = join(home, "told.said");
	writeFileSync(
		program,
		[
			`#!${process.execPath}`,
			`require("node:fs").writeFileSync(${JSON.stringify(record)}, process.argv.slice(2).join(" "));`,
			"",
		].join("\n"),
	);
	chmodSync(program, 0o755);
	return {
		program,
		said: () => (existsSync(record) ? readFileSync(record, "utf8") : undefined),
	};
}

describe("pi-room-ask", () => {
	it(
		"files the ask on stdin for its machine, prints how it ended as one line, exits 0 once it ran and tells the card of the release",
		RUN_WITHIN,
		async () => {
			const told = toldProgram();
			const run = piRoomAsk(
				body(),
				"file",
				"--from",
				"room-8",
				"--session",
				"ABC123",
				"--told",
				told.program,
			);
			const ask = await answerWhenFiled({
				state: "ran",
				exit: 0,
				output: "TOKEN ****",
				cut: false,
				why: "",
			});
			const ended = await run.ended;

			expect(ended.code, ended.stderr).toBe(0);
			expect(JSON.parse(ended.stdout)).toEqual({
				state: "ran",
				exit: 0,
				output: "TOKEN ****",
				cut: false,
				why: "",
			});
			expect(ended.stdout.trimEnd().split("\n")).toHaveLength(1);
			expect(ask).toMatchObject({ from: "room-8", session: "ABC123" });
			expect(told.said()).toBe(
				"released --room room-8 --name op://Work/Registry/token",
			);
		},
	);

	it(
		"exits 1 and tells the card nothing when Joel refuses",
		RUN_WITHIN,
		async () => {
			const told = toldProgram();
			const run = piRoomAsk(
				body(),
				"file",
				"--from",
				"room-8",
				"--told",
				told.program,
			);
			await answerWhenFiled({ state: "refused", why: "refused by Joel" });
			const ended = await run.ended;

			expect(ended.code, ended.stderr).toBe(1);
			expect(JSON.parse(ended.stdout)).toEqual({
				state: "refused",
				why: "refused by Joel",
			});
			expect(told.said(), "the card was told of a release").toBeUndefined();
		},
	);

	it(
		"refuses a command that changes a production project unseen, exiting 1 with why on stdout",
		RUN_WITHIN,
		async () => {
			const ended = await piRoomAsk(
				body({ argv: ["gcloud", "projects", "delete", "prod-project"] }),
				"file",
				"--from",
				"room-8",
			).ended;

			expect(ended.code, ended.stderr).toBe(1);
			expect(JSON.parse(ended.stdout)).toEqual({
				state: "refused",
				why: "refused before it reached Joel: its command would change a production project, and nothing that may reach production is asked for from another machine",
			});
			expect(filed(), "an ask was filed").toEqual([]);
		},
	);

	it(
		"refuses a bare change where this machine's gcloud points at a production project",
		RUN_WITHIN,
		async () => {
			const gcloud = join(home, ".config", "gcloud");
			mkdirSync(join(gcloud, "configurations"), { recursive: true });
			writeFileSync(
				join(gcloud, "configurations", "config_default"),
				"[core]\nproject = prod-project\n",
			);

			const ended = await piRoomAsk(
				body({ argv: ["gcloud", "compute", "instances", "delete", "x"] }),
				"file",
				"--from",
				"room-8",
			).ended;

			expect(ended.code, ended.stderr).toBe(1);
			expect(JSON.parse(ended.stdout).why).toBe(
				"refused before it reached Joel: its command would change a production project, and nothing that may reach production is asked for from another machine",
			);
			expect(filed(), "an ask was filed").toEqual([]);
		},
	);

	it("holds a machine to one ask waiting and to Joel's no, from one run of it to the next", {
		timeout: 120_000,
	}, async () => {
		const first = piRoomAsk(body(), "file", "--from", "room-8");
		await until("the first is filed", () => filed().length === 1, 30_000);

		const second = await piRoomAsk(
			body({ item: "op://Work/Other/token" }),
			"file",
			"--from",
			"room-8",
		).ended;

		expect(second.code, second.stderr).toBe(1);
		expect(JSON.parse(second.stdout).why).toBe(
			"refused before it reached Joel: that machine already has an ask waiting on Joel, and one waits at a time",
		);
		expect(filed(), "a second line reached Joel").toHaveLength(1);

		await answerWhenFiled({ state: "refused", why: "refused by Joel" });
		await first.ended;
		const again = await piRoomAsk(body(), "file", "--from", "room-8").ended;

		expect(again.code, again.stderr).toBe(1);
		expect(JSON.parse(again.stdout).why).toBe(
			"refused before it reached Joel: Joel said no to this item for this command from that machine within the hour",
		);
		expect(filed(), "Joel was asked again").toEqual([]);
	});

	it(
		"refuses every ask where the person's list of production projects can't be read",
		RUN_WITHIN,
		async () => {
			writeFileSync(join(settingsFolder(), "config.json"), '{"sections": {');

			const ended = await piRoomAsk(body(), "file", "--from", "room-8").ended;

			expect(ended.code, ended.stderr).toBe(1);
			expect(JSON.parse(ended.stdout).why).toBe(
				"refused before it reached Joel: this machine's list of production projects can't be read, so nothing from another machine is asked",
			);
			expect(filed(), "an ask was filed").toEqual([]);
		},
	);

	it(
		"counts at home the program a room asked for that is on no list, and says so beside the answer",
		RUN_WITHIN,
		async () => {
			const ended = await piRoomAsk(
				body({ argv: ["npm", "publish"] }),
				"file",
				"--from",
				"room-8",
			).ended;

			expect(ended.code, ended.stderr).toBe(1);
			expect(JSON.parse(ended.stdout).why).toContain(
				"its command runs npm, which isn't among the programs a room may ask to run with a secret",
			);
			expect(ended.stderr).toContain(
				"pi-room-ask: room-8 asked for npm, which is on no list of programs a room may ask for",
			);
			const counted = join(
				home,
				".local",
				"state",
				"pi",
				"agentic-harness.pi",
				"secret-run",
				"room-asks-unlisted.json",
			);
			expect(JSON.parse(readFileSync(counted, "utf8")).npm).toMatchObject({
				asked: 1,
				from: "room-8",
			});
			expect(ended.stderr).not.toContain("couldn't be counted");
			expect(filed(), "an ask was filed").toEqual([]);
		},
	);

	// The round on #2758, E: the line read the same whether the count
	// was kept or not.
	it(
		"says so where the program asked for couldn't be counted at home",
		RUN_WITHIN,
		async () => {
			const state = join(home, ".local", "state", "pi", "agentic-harness.pi");
			mkdirSync(state, { recursive: true });
			writeFileSync(join(state, "secret-run"), "a file where its folder goes");

			const ended = await piRoomAsk(
				body({ argv: ["npm", "publish"] }),
				"file",
				"--from",
				"room-8",
			).ended;

			expect(ended.code, ended.stderr).toBe(1);
			expect(JSON.parse(ended.stdout).why).toContain("its command runs npm");
			expect(ended.stderr).toContain(
				"pi-room-ask: room-8 asked for npm, which is on no list of programs a room may ask for; that couldn't be counted at home",
			);
		},
	);

	it(
		"takes the ask back on a signal, so no line waits on Joel for a caller that has gone",
		RUN_WITHIN,
		async () => {
			const run = piRoomAsk(body(), "file", "--from", "room-8");
			await until("the ask is filed", () => filed().length === 1, 30_000);
			run.child.kill("SIGTERM");
			const ended = await run.ended;

			expect(ended.code, ended.stderr).toBe(1);
			expect(JSON.parse(ended.stdout)).toEqual({
				state: "stopped",
				why: "taken back before Joel answered",
			});
			expect(filed(), "the ask was left behind").toEqual([]);
		},
	);

	it(
		"refuses every ask where the person's settings are missing, rather than judging by no list",
		RUN_WITHIN,
		async () => {
			rmSync(join(settingsFolder(), "config.json"));

			const ended = await piRoomAsk(body(), "file", "--from", "room-8").ended;

			expect(ended.code, ended.stderr).toBe(1);
			expect(JSON.parse(ended.stdout).state).toBe("refused");
			expect(filed(), "an ask was filed").toEqual([]);
		},
	);

	it(
		"tells the card of the release when it is stopped with its command already running",
		RUN_WITHIN,
		async () => {
			const told = toldProgram();
			const run = piRoomAsk(
				body(),
				"file",
				"--from",
				"room-8",
				"--told",
				told.program,
			);
			await until("the ask is filed", () => filed().length === 1, 30_000);
			// The daemon's mark that the ask is being released.
			writeFileSync(join(asks(), `${String(filed()[0]?.id)}.releasing`), "");
			run.child.kill("SIGTERM");
			const ended = await run.ended;

			expect(ended.code, ended.stderr).toBe(1);
			expect(JSON.parse(ended.stdout).why).toBe(
				"stopped once Joel had said yes, with its command running; how that ended isn't known",
			);
			expect(told.said()).toBe(
				"released --room room-8 --name op://Work/Registry/token",
			);
		},
	);

	it(
		"takes the ask back when the caller that started it dies with no signal sent on",
		RUN_WITHIN,
		async () => {
			// A caller that starts pi-room-ask as its child, hands it the
			// ask and then waits, as the node does.
			const caller = spawn(
				process.execPath,
				[
					"-e",
					[
						'const { spawn } = require("node:child_process");',
						"const [script, sent] = process.argv.slice(1);",
						'const child = spawn(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", script, "file", "--from", "room-8"], { stdio: ["pipe", "ignore", "ignore"] });',
						"child.stdin.end(sent);",
						"setInterval(() => {}, 60_000);",
					].join("\n"),
					SCRIPT,
					body(),
				],
				{
					stdio: "ignore",
					env: {
						PATH: process.env.PATH,
						HOME: home,
						XDG_CONFIG_HOME: join(home, ".config"),
						XDG_RUNTIME_DIR: runtime,
					},
				},
			);
			try {
				await until("the ask is filed", () => filed().length === 1, 30_000);
			} finally {
				caller.kill("SIGKILL");
			}

			await until("the ask is taken back", () => filed().length === 0, 30_000);
		},
	);

	it(
		"says how it is asked on --help, and exits 2 saying what is wrong on stderr",
		RUN_WITHIN,
		async () => {
			const help = await piRoomAsk("", "--help").ended;
			const wrong = await piRoomAsk(body(), "file").ended;
			const long = await piRoomAsk(
				"x".repeat(64 * 1024 + 1),
				"file",
				"--from",
				"room-8",
			).ended;

			expect(help).toEqual({ code: 0, stdout: ROOM_ASK_HELP, stderr: "" });
			expect(wrong).toEqual({
				code: 2,
				stdout: "",
				stderr: "pi-room-ask: --from must name the machine the ask came from\n",
			});
			expect(long).toEqual({
				code: 2,
				stdout: "",
				stderr: "pi-room-ask: the ask on stdin runs past 65536 bytes\n",
			});
		},
	);
});
