/**
 * A start on a session carried from this machine, with nothing come
 * back, opens no log here: it hands its window to the join where the
 * session runs, or says where it is and ends, and no run starts on it
 * meanwhile; one that has run here since opens as it always did.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Host, installHost } from "../../../lib/core/session/host.ts";
import { OPEN_HERE_ENV } from "../../../lib/internal/carry/went.ts";
import { HELD_ELSEWHERE_EXIT } from "../../../lib/internal/session/one-writer.ts";
import { quitAsker } from "../../../lib/internal/session/quit-asker.ts";
import { turnedAway } from "../../../lib/internal/session/turned-away.ts";
import {
	asked,
	carried,
	context,
	exitListenersOf,
	folder,
	holderFor,
	joinOn,
	KEEPS,
	LEFT,
	loaded,
	logWith,
	on,
	putBack,
	quieted,
	SESSION,
	saidHome,
	start,
	steps,
	THROUGH,
	takesInput,
} from "./support/pi.ts";

afterEach(putBack);

describe("a start on a session that isn't away", () => {
	it("opens one no carry from this machine names, asking the node nothing", async () => {
		const handlers = loaded({ workspaces: folder("workspaces") });
		const { ctx, said } = context("tui");

		await start(handlers, ctx);

		expect(said).toEqual([]);
		expect(ctx.shutdown).not.toHaveBeenCalled();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(asked, "the node is asked only of a session that left").toBe(0);
		handlers.get("agent_start")?.({}, ctx);
		expect(ctx.abort, "its runs run").not.toHaveBeenCalled();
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
			...none.sessionManager,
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
		expect(said[0]?.line).toContain(" Join it there with: ");
		expect(said[0]?.line).toMatch(joinOn("penelope"));
		expect(ctx.shutdown).toHaveBeenCalledOnce();
		expect(quitAsker(), "the quit is named").toBe(
			`carried-away, refusing: ${said[0]?.line}`,
		);
		expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
		expect(turnedAway(SESSION), "the process keeps what it was told").toBe(
			said[0]?.line,
		);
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
		expect(quitAsker(), "the quit is named").toBe(
			"carried-away, handing its window to the join on penelope",
		);
		expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
		expect(added, "it ends as a park, with no code of its own").toEqual([]);
	});

	it("hands its window to the join on a worker that said it arrived whole, or where its arrival is under way", async () => {
		for (const word of [{ whole: true }, { arriving: true }]) {
			const holder = holderFor(4242);
			const handlers = loaded({
				workspaces: saidHome(carried(), "v2s-gcp-provider-lane-1", word),
				process: { env: holder.env, pid: 4242, args: [] },
			});

			await start(handlers, context("tui").ctx);

			const next: string[] = JSON.parse(readFileSync(holder.again, "utf8"));
			expect(next.slice(3), JSON.stringify(word)).toEqual([
				"--session",
				SESSION,
				"--to",
				"v2s-gcp-provider-lane-1",
			]);
		}
	});

	// "Runs there now" is said only of a row that says so.
	it("says what the machine said of it, where no row says it runs there", async () => {
		const lines: string[] = [];
		for (const word of [{ whole: true }, { arriving: true }]) {
			const handlers = loaded({
				workspaces: saidHome(carried(), "v2s-gcp-provider-lane-1", word),
			});
			const { ctx, said } = context("tui");

			await exitListenersOf(async () => start(handlers, ctx));

			lines.push(said[0]?.line ?? "");
			expect(said[0]?.line).toMatch(joinOn("v2s-gcp-provider-lane-1"));
		}

		expect(lines[0]).toContain(
			`Session ${SESSION} was carried to v2s-gcp-provider-lane-1, which said it arrived whole, so its log here wasn't opened: ${KEEPS}. Join it there with: `,
		);
		expect(lines[1]).toContain(
			`Session ${SESSION} was carried to v2s-gcp-provider-lane-1, where its arrival is under way, so its log here wasn't opened: ${KEEPS}. Join it there with: `,
		);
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
			now: LEFT + 20 * 60_000 + 1,
		});
		const { ctx, said } = context("tui");

		const added = await exitListenersOf(async () => start(handlers, ctx));

		expect(said).toEqual([
			{
				kind: "error",
				line: `Session ${SESSION} was carried from this machine at 2026-12-07T07:00:00.000Z and nothing here says it came back or where it runs, so its log here wasn't opened: ${KEEPS}. \`mycelium sessions\` says where each session runs. To open it here all the same, as when it runs nowhere: ${THROUGH}`,
			},
		]);
		expect(existsSync(holder.again), "there is nowhere to join it").toBe(false);
		expect(ctx.shutdown).toHaveBeenCalledOnce();
		expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
		expect(added).toHaveLength(1);
	});

	// An arrival takes minutes, and says nothing home until it began.
	it("says its arrival may still be under way, for as long after its carry as an arrival may take", async () => {
		const lines: string[] = [];
		for (const now of [LEFT + 20 * 60_000, LEFT + 89_000, LEFT + 29_000]) {
			const handlers = loaded({ now });
			const { ctx, said } = context("tui");

			await exitListenersOf(async () => start(handlers, ctx));

			lines.push(said[0]?.line ?? "");
		}

		expect(lines[0]).toBe(
			`Session ${SESSION} was carried from this machine 20 minutes ago and its arrival may still be under way, so its log here wasn't opened: ${KEEPS}. \`mycelium sessions\` says where each session runs. To open it here all the same, only once it runs nowhere: ${THROUGH}`,
		);
		expect(lines[1]).toContain("was carried from this machine 1 minute ago ");
		expect(lines[2]).toContain(
			"was carried from this machine under a minute ago ",
		);
	});

	// By the one rate on record a log of 150 MiB is half an hour
	// crossing, so at twenty minutes it was said to run nowhere known
	// and how to open it here, with its copy still on its way.
	it("says so past twenty minutes, for a minute more each MiB its carry's done file sizes", async () => {
		const log = `${SESSION}.jsonl.gz`;
		const sent = { sessionFile: log, sizes: { [log]: 150 * 1024 * 1024 } };
		const lines: string[] = [];
		for (const now of [LEFT + 170 * 60_000, LEFT + 170 * 60_000 + 1]) {
			const handlers = loaded({ workspaces: carried(sent), now });
			const { ctx, said } = context("tui");

			await exitListenersOf(async () => start(handlers, ctx));

			lines.push(said[0]?.line ?? "");
		}

		expect(lines[0]).toContain(
			"was carried from this machine 170 minutes ago and its arrival may still be under way",
		);
		expect(lines[1], "past it, as of one nothing says a word of").toContain(
			"nothing here says it came back or where it runs",
		);
	});

	it("opens no log by a variable that names another session", async () => {
		const other = loaded({
			process: { env: { [OPEN_HERE_ENV]: "another" }, pid: 1, args: [] },
		});
		const refused = context("tui");

		await exitListenersOf(async () => start(other, refused.ctx));

		expect(refused.ctx.shutdown).toHaveBeenCalledOnce();
		expect(takesInput(other, refused.ctx), "it takes no prompt").toBe(false);
	});
});

describe("a start on a session carried away that a machine was only last said to hold", () => {
	// The session may have ended there, or been carried on: the join
	// would wait for nothing, so the person is told both ways on.
	it("opens no log and hands no window over, saying where it was last, how to open it here and how to join it there", async () => {
		const holder = holderFor(4242);
		const handlers = loaded({
			rows: [on("penelope", "ended")],
			process: { env: holder.env, pid: 4242, args: [] },
		});
		const { ctx, said } = context("tui");

		await exitListenersOf(async () => start(handlers, ctx));

		expect(said).toHaveLength(1);
		expect(said[0]?.line).toContain(
			`Session ${SESSION} was carried from this machine at 2026-12-07T07:00:00.000Z and was last said to be on penelope, though nothing says it runs there now, so its log here wasn't opened: ${KEEPS}. \`mycelium sessions\` says where each session runs. To open it here all the same, only once it runs nowhere: ${THROUGH}. To join it on penelope: `,
		);
		expect(said[0]?.line).toMatch(joinOn("penelope"));
		expect(existsSync(holder.again), "its holder is told nothing").toBe(false);
		expect(quieted).toBe(0);
		expect(ctx.shutdown).toHaveBeenCalledOnce();
		expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
	});
});

describe("a start on a session carried away that the person's variable names", () => {
	const naming = { env: { [OPEN_HERE_ENV]: SESSION }, pid: 1, args: [] };

	it("opens it here, saying that the variable opened it and when it left", async () => {
		const handlers = loaded({ process: naming });
		const { ctx, said } = context("tui");

		await start(handlers, ctx);

		expect(said).toEqual([
			{
				kind: "warning",
				line: `Session ${SESSION}'s log was opened here because ${OPEN_HERE_ENV} names it. It was carried from this machine at 2026-12-07T07:00:00.000Z, and nothing here says it came back.`,
			},
		]);
		expect(ctx.shutdown).not.toHaveBeenCalled();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(turnedAway(SESSION)).toBeUndefined();
		handlers.get("agent_start")?.({}, ctx);
		expect(ctx.abort, "its runs run").not.toHaveBeenCalled();
	});

	// He typed it, so it opens; what it costs is said where he reads it.
	it("opens it here though a machine holds it, naming that machine and what running both costs", async () => {
		const lines: string[] = [];
		for (const state of ["idle", "ended"] as const) {
			const handlers = loaded({
				rows: [on("penelope", state)],
				process: naming,
			});
			const { ctx, said } = context("tui");

			await start(handlers, ctx);

			expect(said[0]?.kind).toBe("warning");
			expect(said[0]?.line).toMatch(joinOn("penelope"));
			expect(ctx.shutdown).not.toHaveBeenCalled();
			expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
			lines.push(said[0]?.line ?? "");
		}

		expect(lines[0]).toContain(
			`Session ${SESSION}'s log was opened here because ${OPEN_HERE_ENV} names it, though it runs on penelope now: whichever of the two is carried next writes over the other's lines. To join it there instead: `,
		);
		expect(lines[1]).toContain(
			"names it, though it was last said to be on penelope: whichever of the two is carried next ",
		);
	});

	it("says so on standard error where it has no screen", async () => {
		const handlers = loaded({ process: naming });
		const { ctx, said } = context("print");
		const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);

		await start(handlers, ctx);

		expect(write).toHaveBeenCalledWith(
			expect.stringMatching(
				/'s log was opened here because PI_CARRIED_OPEN_HERE names it\. .*\n$/,
			),
		);
		expect(said, "a screen it doesn't have is told nothing").toEqual([]);
	});

	it("says nothing, and asks the node nothing, of a session that isn't away", async () => {
		const handlers = loaded({
			workspaces: folder("workspaces"),
			process: naming,
		});
		const { ctx, said } = context("tui");

		await start(handlers, ctx);

		expect(said).toEqual([]);
		expect(asked).toBe(0);
	});

	// A reload starts the session again in the same process, the
	// variable still set.
	it("lets in a session an earlier start in this process turned away", async () => {
		const refused = context("tui");
		await exitListenersOf(async () => start(loaded(), refused.ctx));
		const handlers = loaded({ process: naming });
		const { ctx } = context("tui");

		await start(handlers, ctx);

		expect(turnedAway(SESSION)).toBeUndefined();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
	});
});

describe("a session turned away, for as long as its pi lasts", () => {
	// A turn another extension starts is no prompt, and is never asked
	// of the input gate.
	it("stops any run that starts on it", async () => {
		const handlers = loaded({ rows: [on("penelope")] });
		const { ctx } = context("tui");
		await exitListenersOf(async () => start(handlers, ctx));

		handlers.get("agent_start")?.({}, ctx);

		expect(ctx.abort).toHaveBeenCalledOnce();
	});

	// A reload loads the extension afresh, and starts the session it
	// turned away again.
	it("still takes no prompt and runs nothing once its pi reloads", async () => {
		const first = context("tui");
		await exitListenersOf(async () =>
			start(loaded({ rows: [on("penelope")] }), first.ctx),
		);
		const reloaded = loaded({ rows: [on("penelope")] });
		const { ctx, said } = context("tui");

		await start(reloaded, ctx, "reload");

		expect(takesInput(reloaded, ctx), "it takes no prompt").toBe(false);
		reloaded.get("agent_start")?.({}, ctx);
		expect(ctx.abort).toHaveBeenCalledOnce();
		expect(said, "it was told once already").toEqual([]);
		expect(asked, "the reload looks nothing up").toBe(1);
	});

	it("takes a prompt again once a later start of it finds it back", async () => {
		const handlers = loaded({ rows: [on("penelope")] });
		const refused = context("tui");
		await exitListenersOf(async () => start(handlers, refused.ctx));
		const back = context("tui", logWith(LEFT + 1000));

		await start(handlers, back.ctx, "resume");

		expect(takesInput(handlers, back.ctx), "it takes a prompt").toBe(true);
		handlers.get("agent_start")?.({}, back.ctx);
		expect(back.ctx.abort).not.toHaveBeenCalled();
	});
});

describe("a start on a session whose arrival said it didn't come whole", () => {
	/** Quests' scratch where a worker said the session's arrival didn't come whole. */
	const unstarted = () =>
		saidHome(carried(), "v2s-gcp-provider-lane-1", {
			whole: false,
			why: "No file came in 25 minutes.",
			lacking: [],
		});

	// The same carry's arrival is started again there, and one that
	// then came whole would run beside a log opened here meanwhile.
	it("opens no log, saying what that machine said, why it still isn't opened and how to open it", async () => {
		const holder = holderFor(4242);
		const handlers = loaded({
			workspaces: unstarted(),
			process: { env: holder.env, pid: 4242, args: [] },
		});
		const { ctx, said } = context("tui");

		await exitListenersOf(async () => start(handlers, ctx));

		expect(said).toEqual([
			{
				kind: "error",
				line: `Session ${SESSION} was carried to v2s-gcp-provider-lane-1, which said its arrival didn't come whole ("No file came in 25 minutes."). Its log here still wasn't opened: an arrival tried again there would run beside it. \`mycelium sessions\` says where each session runs. To open it here, once it runs nowhere: ${THROUGH}`,
			},
		]);
		expect(existsSync(holder.again), "there is nothing to join").toBe(false);
		expect(ctx.shutdown).toHaveBeenCalledOnce();
		expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);
	});

	it("ends at once outside a terminal, saying the same on standard error", async () => {
		const handlers = loaded({ workspaces: unstarted() });
		const { ctx } = context("print");
		const exit = vi.spyOn(process, "exit").mockImplementation((() => {
			// Kept from ending the test run; the code is what's checked.
		}) as never);
		const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);

		await start(handlers, ctx);

		expect(write).toHaveBeenCalledWith(
			expect.stringMatching(/which said its arrival didn't come whole .*\n$/),
		);
		expect(exit).toHaveBeenCalledWith(HELD_ELSEWHERE_EXIT);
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
				now: LEFT + 20 * 60_000 + 1,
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

	// It stays open for as long as its host lives, so each prompt it
	// swallows says why, and the note still sends its windows on.
	it("where its host couldn't close it, says so in the journal, keeps the note, and says why at each prompt it swallows", async () => {
		const runtime = folder("runtime");
		const { uninstall } = host(() => {
			throw new Error("the close hung");
		});
		const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		try {
			const handlers = loaded({
				rows: [on("penelope")],
				process: { env: { AGENTS_RUNTIME_DIR: runtime }, pid: 1, args: [] },
			});
			const { ctx, said } = context("print");
			ctx.hasUI = true;

			await start(handlers, ctx);
			await settled();

			expect(write).toHaveBeenCalledWith(
				`pi-host: ${SESSION} didn't close, asked by carried-away, since it runs on penelope: the close hung\n`,
			);
			expect(
				existsSync(join(runtime, "pi-carried", `${SESSION}.json`)),
				"the note stays, since the session does run there",
			).toBe(true);
			expect(said, "nothing is put on a window at its start").toEqual([]);
			write.mockClear();

			expect(takesInput(handlers, ctx), "it takes no prompt").toBe(false);

			expect(write).toHaveBeenCalledWith(
				expect.stringMatching(
					/^pi-host: Session \S+ was carried to penelope and runs there now, .*\n$/,
				),
			);
			expect(said.map((one) => one.kind)).toEqual(["error"]);
			expect(said[0]?.line).toContain("was carried to penelope");
			handlers.get("agent_start")?.({}, ctx);
			expect(ctx.abort, "and no run starts on it").toHaveBeenCalledOnce();
		} finally {
			uninstall();
		}
	});

	// A note that can't be written only costs its windows the join.
	it("still has its host close it where the note can't be written", async () => {
		const runtime = join(folder("runtime"), "a-file");
		writeFileSync(runtime, "");
		const { closed, uninstall } = host();
		vi.spyOn(process.stderr, "write").mockReturnValue(true);
		try {
			const handlers = loaded({
				rows: [on("penelope")],
				process: { env: { AGENTS_RUNTIME_DIR: runtime }, pid: 1, args: [] },
			});

			await start(handlers, context("print").ctx);
			await settled();

			expect(closed.map((one) => one.id)).toEqual([SESSION]);
		} finally {
			uninstall();
		}
	});

	// The join would wait there for nothing, so its windows get no note.
	it("leaves no note for one a machine was only last said to hold, or whose arrival didn't come whole", async () => {
		const notWhole = { whole: false, why: "No file came.", lacking: [] };
		const reasons: string[] = [];
		for (const looking of [
			{ rows: [on("penelope", "ended")] },
			{ workspaces: saidHome(carried(), "v2s-gcp-provider-lane-1", notWhole) },
		]) {
			const runtime = folder("runtime");
			const { closed, uninstall } = host();
			vi.spyOn(process.stderr, "write").mockReturnValue(true);
			try {
				const handlers = loaded({
					...looking,
					process: { env: { AGENTS_RUNTIME_DIR: runtime }, pid: 1, args: [] },
				});

				await start(handlers, context("print").ctx);
				await settled();

				reasons.push(...closed.map((one) => one.reason));
				expect(
					existsSync(join(runtime, "pi-carried")),
					"a carried note left for its windows",
				).toBe(false);
			} finally {
				uninstall();
			}
		}

		expect(reasons).toEqual([
			"closed, asked by carried-away, since it was carried and hasn't come back",
			"closed, asked by carried-away, since it was carried and hasn't come back",
		]);
	});

	it("says it was carried there, not that it runs there, of one a worker only said arrived", async () => {
		const runtime = folder("runtime");
		const { closed, uninstall } = host();
		vi.spyOn(process.stderr, "write").mockReturnValue(true);
		try {
			const handlers = loaded({
				workspaces: saidHome(carried(), "v2s-gcp-provider-lane-1", {
					whole: true,
				}),
				process: { env: { AGENTS_RUNTIME_DIR: runtime }, pid: 1, args: [] },
			});

			await start(handlers, context("print").ctx);
			await settled();

			expect(closed.map((one) => one.reason)).toEqual([
				"closed, asked by carried-away, since it was carried to v2s-gcp-provider-lane-1",
			]);
			expect(
				JSON.parse(
					readFileSync(join(runtime, "pi-carried", `${SESSION}.json`), "utf8"),
				),
			).toMatchObject({ to: "v2s-gcp-provider-lane-1" });
		} finally {
			uninstall();
		}
	});
});
