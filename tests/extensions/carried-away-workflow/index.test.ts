/**
 * A start on a session carried from this machine, with nothing come
 * back, opens no log here: it hands its window to the join where the
 * session runs, or says where it is and ends; one whose arrival never
 * started, or that has run here since, opens as it always did.
 */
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
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	carriedAwayWorkflow,
	OPEN_HERE_ENV,
} from "../../../extensions/carried-away-workflow/index.ts";
import { type Host, installHost } from "../../../lib/core/session/host.ts";
import { HELD_ELSEWHERE_EXIT } from "../../../lib/internal/session/one-writer.ts";
import type { NodeSession } from "../../../lib/mesh/node.ts";

const SESSION = "01a19111-fff0-70a1-9301-f505d5634bf6";
const QUEST = "QEST-20261107-CARRY4";
const HERE = "desk";
const LEFT = Date.parse("2026-12-07T07:00:00.000Z");
const NOW = LEFT + 10 * 60_000;

const dirs: string[] = [];

function folder(name: string): string {
	const dir = mkdtempSync(join(tmpdir(), `carried-away-${name}-`));
	dirs.push(dir);
	return dir;
}

/** How often a test's pi went quiet, which the real one does to this very process. */
let quieted = 0;

/** What a test's pi did to end, in order. */
const steps: string[] = [];

/** How often a test's pi asked the node what it holds. */
let asked = 0;

type Handler = (event: unknown, ctx?: unknown) => unknown;

/** A file at `path` last written at `at`. */
function writtenAt(path: string, at: number, text = "{}"): void {
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, text);
	utimesSync(path, at / 1000, at / 1000);
}

/** Quests' scratch in which the session's carry from here wrote its done file. */
function carried(): string {
	const workspaces = folder("workspaces");
	writtenAt(
		join(workspaces, QUEST, "handover", HERE, `${SESSION}.done.json`),
		LEFT,
	);
	return workspaces;
}

/** The session's log here, its last message written at `at`. */
function logWith(at: number): string {
	const log = join(folder("logs"), `${SESSION}.jsonl`);
	writeFileSync(
		log,
		`${JSON.stringify({ type: "message", timestamp: new Date(at).toISOString() })}\n`,
	);
	return log;
}

/** The node's row of the session on `machine`. */
const on = (machine: string): NodeSession => ({
	id: SESSION,
	machine,
	state: "idle",
	attach: ["ssh", machine],
});

/** The extension loaded into a stand-in pi that looks where a test says. */
function loaded({
	workspaces = carried(),
	rows = [],
	process: own = { env: {}, pid: 1, args: [] },
}: {
	workspaces?: string;
	rows?: readonly NodeSession[] | undefined;
	process?: { env: NodeJS.ProcessEnv; pid: number; args: string[] };
} = {}) {
	const handlers = new Map<string, Handler>();
	const pi = {
		on: (name: string, handler: Handler) => handlers.set(name, handler),
	};
	carriedAwayWorkflow({
		workspaces,
		here: HERE,
		now: () => NOW,
		rows: async () => {
			asked += 1;
			return rows;
		},
		...own,
		quiet: () => {
			quieted += 1;
			steps.push("quiet");
		},
	})(pi as never);
	return handlers;
}

/** A holder's files for a pi it runs itself as `pid`. */
function holderFor(pid: number) {
	const dir = folder("holder");
	writeFileSync(join(dir, "s.json"), JSON.stringify({ pid }));
	return {
		wake: join(dir, "s.wake"),
		again: join(dir, "s.again"),
		env: {
			MYCELIUM_WAKE: join(dir, "s.wake"),
			MYCELIUM_AGAIN: join(dir, "s.again"),
		},
	};
}

/** A pi's context on the session, with what it was told. */
function context(
	mode: "tui" | "print",
	log: string | undefined = logWith(LEFT - 1000),
) {
	const said: Array<{ line: string; kind: string }> = [];
	const ctx = {
		mode,
		hasUI: mode === "tui",
		ui: {
			notify: (line: string, kind: string) => said.push({ line, kind }),
		},
		shutdown: vi.fn(() => {
			steps.push("shutdown");
		}),
		sessionManager: {
			getSessionId: () => SESSION,
			getSessionFile: () => log,
		},
	};
	return { ctx, said };
}

/** Exit listeners a test added, taken off after it whatever it checked. */
const listening: Array<(code: number) => void> = [];

/** The exit listeners `run` adds, which pi's own end would call. */
async function exitListenersOf(run: () => Promise<unknown>) {
	const before = process.listeners("exit");
	await run();
	const added = process
		.listeners("exit")
		.filter((one) => !before.includes(one));
	listening.push(...added);
	return added;
}

/** Whether the pi takes a prompt typed into it. */
const takesInput = (handlers: Map<string, Handler>, ctx: unknown) =>
	handlers.get("input")?.({ text: "hello" }, ctx) === undefined;

const start = (
	handlers: Map<string, Handler>,
	ctx: unknown,
	reason = "startup",
) => handlers.get("session_start")?.({ reason }, ctx);

afterEach(() => {
	quieted = 0;
	asked = 0;
	steps.splice(0);
	for (const listener of listening.splice(0)) process.off("exit", listener);
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
	vi.restoreAllMocks();
});

describe("a start on a session that isn't away", () => {
	it("opens one no carry from this machine names, asking the node nothing", async () => {
		const handlers = loaded({ workspaces: folder("workspaces") });
		const { ctx, said } = context("tui");

		await start(handlers, ctx);

		expect(said).toEqual([]);
		expect(ctx.shutdown).not.toHaveBeenCalled();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(asked, "the node is asked only of a session that left").toBe(0);
	});

	it("opens one that has run here since its carry, as it did before anything asked", async () => {
		const handlers = loaded({ rows: [on("penelope")] });
		const { ctx, said } = context("tui", logWith(LEFT + 1000));

		await start(handlers, ctx);

		expect(said).toEqual([]);
		expect(ctx.shutdown).not.toHaveBeenCalled();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
	});

	it("looks up no session without a log, and none at a reload of one already open", async () => {
		const handlers = loaded({ rows: [on("penelope")] });
		const none = { ...context("tui").ctx };
		none.sessionManager = {
			getSessionId: () => SESSION,
			getSessionFile: () => undefined as never,
		};
		const reloading = context("tui");

		await start(handlers, none);
		await start(handlers, reloading.ctx, "reload");

		expect(none.shutdown).not.toHaveBeenCalled();
		expect(reloading.ctx.shutdown).not.toHaveBeenCalled();
		expect(reloading.said).toEqual([]);
		expect(asked).toBe(0);
	});
});

describe("a start on a session that runs on another machine now", () => {
	it("says where it runs and how to join it there, ends, and takes no prompt", async () => {
		const handlers = loaded({ rows: [on("penelope")] });
		const { ctx, said } = context("tui");

		const added = await exitListenersOf(async () => start(handlers, ctx));

		expect(said).toHaveLength(1);
		expect(said[0]?.kind).toBe("error");
		expect(said[0]?.line).toContain(
			`Session ${SESSION} was carried to penelope and runs there now, so its log here wasn't opened`,
		);
		expect(said[0]?.line).toMatch(
			new RegExp(
				`Join it there with: \\S+ \\S+ \\S+/scripts/carried-join\\.ts --session ${SESSION} --to penelope$`,
			),
		);
		expect(ctx.shutdown).toHaveBeenCalledOnce();
		expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
		expect(added, "one exit listener sets the code").toHaveLength(1);
		const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		const code = process.exitCode;
		(added[0] as () => void)();
		expect(process.exitCode).toBe(HELD_ELSEWHERE_EXIT);
		expect(write).toHaveBeenCalledWith(
			expect.stringContaining("runs there now"),
		);
		process.exitCode = code;
	});

	it("exits at once outside a terminal, where pi's shutdown would wait", async () => {
		const handlers = loaded({ rows: [on("penelope")] });
		const { ctx } = context("print");
		const exit = vi.spyOn(process, "exit").mockImplementation((() => {
			// Kept from ending the test run; the code is what's checked.
		}) as never);
		const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);

		await start(handlers, ctx);

		expect(exit).toHaveBeenCalledWith(HELD_ELSEWHERE_EXIT);
		expect(write).toHaveBeenCalledWith(
			expect.stringContaining("was carried to penelope"),
		);
	});

	it("hands the window its holder runs to the join there, gone quiet, and ends as a park", async () => {
		const holder = holderFor(4242);
		const handlers = loaded({
			rows: [on("penelope")],
			process: { env: holder.env, pid: 4242, args: ["--session", SESSION] },
		});
		const { ctx, said } = context("tui");

		const added = await exitListenersOf(async () => start(handlers, ctx));

		expect(said, "no notice the join would wipe at once").toEqual([]);
		const next: string[] = JSON.parse(readFileSync(holder.again, "utf8"));
		expect(next[2]).toMatch(/\/scripts\/carried-join\.ts$/);
		expect(next.slice(3)).toEqual(["--session", SESSION, "--to", "penelope"]);
		expect(JSON.parse(readFileSync(holder.wake, "utf8"))).toMatchObject({
			session: SESSION,
			carriedTo: "penelope",
		});
		expect(steps, "quiet before pi's shutdown can draw").toEqual([
			"quiet",
			"shutdown",
		]);
		expect(quieted).toBe(1);
		expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
		expect(added, "it ends as a park, with no code of its own").toEqual([]);
	});

	it("hands its window over at a later start too, whatever prompt its first start was given", async () => {
		const holder = holderFor(4242);
		const handlers = loaded({
			rows: [on("penelope")],
			process: {
				env: holder.env,
				pid: 4242,
				args: ["--session", SESSION, "carry on"],
			},
		});
		const { ctx, said } = context("tui");

		await start(handlers, ctx, "resume");

		expect(existsSync(holder.again), "its holder is told the join").toBe(true);
		expect(said).toEqual([]);
		expect(quieted).toBe(1);
	});

	it("hands no window over outside a terminal, though its holder runs it", async () => {
		const holder = holderFor(4242);
		const handlers = loaded({
			rows: [on("penelope")],
			process: { env: holder.env, pid: 4242, args: [] },
		});
		const { ctx } = context("print");
		const exit = vi.spyOn(process, "exit").mockImplementation((() => {
			// Kept from ending the test run; the code is what's checked.
		}) as never);
		vi.spyOn(process.stderr, "write").mockReturnValue(true);

		await start(handlers, ctx);

		expect(existsSync(holder.again), "its holder is told nothing").toBe(false);
		expect(exit).toHaveBeenCalledWith(HELD_ELSEWHERE_EXIT);
		expect(quieted).toBe(0);
	});

	it("keeps a prompt given at its start out of the join, and says where the session is instead", async () => {
		const holder = holderFor(4242);
		const handlers = loaded({
			rows: [on("penelope")],
			process: {
				env: holder.env,
				pid: 4242,
				args: ["--session", SESSION, "carry on"],
			},
		});
		const { ctx, said } = context("tui");

		await exitListenersOf(async () => start(handlers, ctx));

		expect(existsSync(holder.again), "its holder is told nothing").toBe(false);
		expect(said[0]?.line).toContain("was carried to penelope");
		expect(quieted).toBe(0);
		expect(ctx.shutdown).toHaveBeenCalledOnce();
	});

	it("says why its window couldn't be handed over where its holder can't be told", async () => {
		const holder = holderFor(4242);
		mkdirSync(holder.again);
		const handlers = loaded({
			rows: [on("penelope")],
			process: { env: holder.env, pid: 4242, args: [] },
		});
		const { ctx, said } = context("tui");

		await exitListenersOf(async () => start(handlers, ctx));

		expect(said[0]?.line).toMatch(
			/^Its window couldn't be handed to the join on penelope: .+\. Session /,
		);
		expect(said[0]?.line).toMatch(/--to penelope$/);
		expect(quieted, "it never went quiet").toBe(0);
		expect(ctx.shutdown).toHaveBeenCalledOnce();
	});
});

describe("a start on a session carried away that no machine says it holds", () => {
	it("opens no log, saying what that keeps, where to look and how to open it here all the same", async () => {
		const holder = holderFor(4242);
		const handlers = loaded({
			rows: undefined,
			process: { env: holder.env, pid: 4242, args: [] },
		});
		const { ctx, said } = context("tui");

		const added = await exitListenersOf(async () => start(handlers, ctx));

		expect(said).toEqual([
			{
				kind: "error",
				line: `Session ${SESSION} was carried from this machine at 2026-12-07T07:00:00.000Z and nothing here says it came back or where it runs, so its log here wasn't opened: run here beside its copy, each would take lines the other never sees, and the next carry would write one over the other. \`mycelium sessions\` says where each session runs. To open it here all the same, as when it runs nowhere: ${OPEN_HERE_ENV}=${SESSION} pi --session ${SESSION}`,
			},
		]);
		expect(existsSync(holder.again), "there is nowhere to join it").toBe(false);
		expect(ctx.shutdown).toHaveBeenCalledOnce();
		expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
		expect(added).toHaveLength(1);
	});

	it("opens it here where the person's variable names this session, asking the node nothing", async () => {
		const open = loaded({
			process: { env: { [OPEN_HERE_ENV]: SESSION }, pid: 1, args: [] },
		});
		const other = loaded({
			process: { env: { [OPEN_HERE_ENV]: "another" }, pid: 1, args: [] },
		});
		const opened = context("tui");
		const refused = context("tui");

		await start(open, opened.ctx);
		const askedByOpen = asked;
		await exitListenersOf(async () => start(other, refused.ctx));

		expect(opened.ctx.shutdown).not.toHaveBeenCalled();
		expect(opened.said).toEqual([]);
		expect(takesInput(open, opened.ctx), "it takes a prompt").toBe(true);
		expect(askedByOpen).toBe(0);
		expect(
			refused.ctx.shutdown,
			"another session's name opens nothing",
		).toHaveBeenCalledOnce();
	});
});

describe("a start on a session whose arrival never started it", () => {
	/** Quests' scratch where a worker said the session's arrival didn't come whole. */
	function unstarted(): string {
		const workspaces = carried();
		writtenAt(
			join(
				workspaces,
				QUEST,
				"outbox.from-v2s-gcp-provider-lane-1",
				`${SESSION}.arrival.json`,
			),
			NOW,
			JSON.stringify({
				session: SESSION,
				at: new Date(LEFT + 60_000).toISOString(),
				whole: false,
				why: "No file came in 25 minutes.",
				lacking: [],
			}),
		);
		return workspaces;
	}

	it("says so on standard error where it has no screen, and opens all the same", async () => {
		const handlers = loaded({ workspaces: unstarted() });
		const { ctx, said } = context("print");
		const exit = vi.spyOn(process, "exit").mockImplementation((() => {
			// Kept from ending the test run, should it ever be asked.
		}) as never);
		const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);

		await start(handlers, ctx);

		expect(write).toHaveBeenCalledWith(
			expect.stringMatching(/so it never started there and opens here.*\n$/),
		);
		expect(said, "a screen it doesn't have is told nothing").toEqual([]);
		expect(exit).not.toHaveBeenCalled();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
	});

	it("opens it here, saying where it was carried and what that machine said", async () => {
		const handlers = loaded({ workspaces: unstarted() });
		const { ctx, said } = context("tui");

		await start(handlers, ctx);

		expect(said).toEqual([
			{
				kind: "warning",
				line: `Session ${SESSION} was carried to v2s-gcp-provider-lane-1, which said its arrival didn't come whole ("No file came in 25 minutes."), so it never started there and opens here, on its only log.`,
			},
		]);
		expect(ctx.shutdown).not.toHaveBeenCalled();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
	});
});

describe("a host's start on a session carried away", () => {
	/** A host that keeps what it was asked to close, and closes as `close` says. */
	function host(close: () => void = () => undefined) {
		const closed: Array<{ id: string; reason: string }> = [];
		const uninstall = installHost({
			kind: "pi-durable",
			key: "work-background",
			owner: { pid: process.pid, startedAt: 1 },
			close(id: string, reason: string) {
				closed.push({ id, reason });
				close();
			},
		} as unknown as Host);
		return { closed, uninstall };
	}

	/** The close a host is asked isn't awaited; this is its next turn. */
	const settled = () => new Promise((done) => setImmediate(done));

	it("leaves its windows a note of where it runs, and has its host close it", async () => {
		const runtime = folder("runtime");
		const { closed, uninstall } = host();
		const exit = vi.spyOn(process, "exit").mockImplementation((() => {
			// Kept from ending the test run, should it ever be asked.
		}) as never);
		try {
			const handlers = loaded({
				rows: [on("penelope")],
				process: { env: { AGENTS_RUNTIME_DIR: runtime }, pid: 1, args: [] },
			});
			const { ctx } = context("print");

			const added = await exitListenersOf(async () => start(handlers, ctx));
			await settled();

			expect(closed).toEqual([
				{
					id: SESSION,
					reason: "closed, asked by carried-away, since it runs on penelope",
				},
			]);
			expect(
				JSON.parse(
					readFileSync(join(runtime, "pi-carried", `${SESSION}.json`), "utf8"),
				),
			).toMatchObject({ to: "penelope" });
			expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
			expect(
				exit,
				"a host is never ended for one conversation",
			).not.toHaveBeenCalled();
			expect(added).toEqual([]);
			expect(ctx.shutdown).not.toHaveBeenCalled();
		} finally {
			uninstall();
		}
	});

	it("has its host close one no machine says it holds, with no note, saying why in the host's journal", async () => {
		const runtime = folder("runtime");
		const { closed, uninstall } = host();
		const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		try {
			const handlers = loaded({
				process: { env: { AGENTS_RUNTIME_DIR: runtime }, pid: 1, args: [] },
			});
			const { ctx } = context("print");

			await start(handlers, ctx);
			await settled();

			expect(closed).toEqual([
				{
					id: SESSION,
					reason:
						"closed, asked by carried-away, since it was carried and hasn't come back",
				},
			]);
			expect(
				existsSync(join(runtime, "pi-carried")),
				"no note names a machine to join",
			).toBe(false);
			expect(write).toHaveBeenCalledWith(
				expect.stringContaining("nothing here says it came back"),
			);
		} finally {
			uninstall();
		}
	});

	it("still takes no prompt where its host couldn't close it", async () => {
		const { uninstall } = host(() => {
			throw new Error("the close hung");
		});
		vi.spyOn(process.stderr, "write").mockReturnValue(true);
		try {
			const handlers = loaded({ rows: [on("penelope")] });
			const { ctx } = context("print");

			await start(handlers, ctx);
			await settled();

			expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
		} finally {
			uninstall();
		}
	});
});
