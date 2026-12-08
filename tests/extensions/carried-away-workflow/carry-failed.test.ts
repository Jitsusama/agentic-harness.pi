/**
 * A session whose carry from this machine failed before anything
 * started elsewhere, as the word its node left beside the done file
 * says: a start of it here is let in and sets that done file aside, so
 * no later carry pushes it; and a prompt given to one still open here
 * is judged by its mark alone, which its own carry lifts.
 */
import {
	existsSync,
	mkdirSync,
	renameSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Host, installHost } from "../../../lib/core/session/host.ts";
import { OPEN_HERE_ENV } from "../../../lib/internal/carry/went.ts";
import {
	turnAway,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import {
	asked,
	carried,
	context,
	doneFileIn,
	failedCarry,
	KEEPS,
	LEFT,
	loaded,
	logWith,
	NOW,
	putBack,
	SESSION,
	saidHome,
	start,
	THROUGH,
	takesInput,
	wordIn,
} from "./support/pi.ts";

afterEach(putBack);

const LINE = "This session was carried to kestrel and is closing here.";

describe("a start on a session whose carry from here failed before it left", () => {
	it("is let in, asking no node where it went", async () => {
		const workspaces = failedCarry(carried());
		const handlers = loaded({ workspaces });
		const { ctx, said } = context("tui");

		await start(handlers, ctx);

		expect(turnedAway(SESSION)).toBeUndefined();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(said).toEqual([]);
		expect(asked, "asks of the node").toBe(0);
		expect(ctx.shutdown).not.toHaveBeenCalled();
	});

	// Left standing, a later carry of its quest would push that done
	// file again as it is, and start a second copy on the other machine.
	it("sets the done file of that carry aside, where no share reads it as one", async () => {
		const workspaces = failedCarry(carried());
		const handlers = loaded({ workspaces });
		const file = doneFileIn(workspaces);

		await start(handlers, context("tui").ctx);

		expect(existsSync(file), "its done file stands").toBe(false);
		expect(
			existsSync(join(dirname(file), `${SESSION}.carry-dropped.json`)),
			"set aside beside where it stood",
		).toBe(true);
	});

	// A pi with no log of the session doesn't run it here again.
	it("leaves that done file where the starting pi has no log of the session", async () => {
		const workspaces = failedCarry(carried());
		const { ctx } = context("tui");
		Object.assign(ctx.sessionManager, { getSessionFile: () => undefined });

		await start(loaded({ workspaces }), ctx);

		expect(existsSync(doneFileIn(workspaces)), "its done file stands").toBe(
			true,
		);
	});

	// A done file left standing is pushed by the quest's next carry, so
	// whoever reads the start's output is told it couldn't be moved, and
	// why: on its screen where it has one, which draws over standard
	// error, and in its host's journal where a host runs it.
	it.each([
		["tui", false, "on its screen"],
		["print", false, "on standard error"],
		["tui", true, "on its screen and, under a host, on standard error"],
	] as const)(
		"is let in all the same where that done file can't be set aside, and a %s pi (hosted: %s) says so and why %s",
		async (mode, under, _where) => {
			const uninstall = under
				? installHost({ kind: "pi-durable" } as unknown as Host)
				: () => undefined;
			const workspaces = failedCarry(carried());
			const handover = dirname(doneFileIn(workspaces));
			const real = join(dirname(handover), "real");
			renameSync(handover, real);
			mkdirSync(dirname(handover), { recursive: true });
			symlinkSync(real, handover);
			const handlers = loaded({ workspaces });
			const { ctx, said } = context(mode);
			const written: string[] = [];
			const stderr = vi
				.spyOn(process.stderr, "write")
				.mockImplementation((text) => {
					written.push(String(text));
					return true;
				});
			try {
				await start(handlers, ctx);
			} finally {
				stderr.mockRestore();
				uninstall();
			}

			expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
			expect(existsSync(join(real, `${SESSION}.done.json`)), "it stands").toBe(
				true,
			);
			const line = `carried-away: ${SESSION}: its carry from here failed before it left, but its done file, ${doneFileIn(workspaces)}, couldn't be set aside, so a later carry of its quest would push it again: move it away by hand. What moving it said: ${handover} is a link or no folder, so the carry isn't placed through it.`;
			expect(said).toEqual(mode === "tui" ? [{ line, kind: "warning" }] : []);
			expect(written).toEqual(mode === "tui" && !under ? [] : [`${line}\n`]);
		},
	);

	// Its node takes the word back where it finds the session started
	// elsewhere, which may be between this start's look and its move of
	// the done file: looked at again, the carry left.
	it("is turned away, its done file left standing, where the word was taken back as it was let in", async () => {
		const workspaces = failedCarry(carried());
		let looks = 0;
		const handlers = loaded({
			workspaces,
			now: () => {
				looks += 1;
				if (looks === 2) rmSync(wordIn(workspaces));
				return NOW;
			},
		});
		const { ctx } = context("tui");

		await start(handlers, ctx);

		expect(looks, "it looked again before it moved anything").toBe(2);
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
		expect(turnedAway(SESSION)).toContain("was carried from this machine");
		expect(existsSync(doneFileIn(workspaces)), "its done file stands").toBe(
			true,
		);
	});

	it("leaves the done file of a carry nothing says failed, turned away or opened by the person's variable", async () => {
		const away = carried();
		await start(loaded({ workspaces: away }), context("tui").ctx);
		const named = carried();
		await start(
			loaded({
				workspaces: named,
				process: { env: { [OPEN_HERE_ENV]: SESSION }, pid: 1, args: [] },
			}),
			context("tui").ctx,
		);

		expect(existsSync(doneFileIn(away)), "turned away").toBe(true);
		expect(existsSync(doneFileIn(named)), "opened by the variable").toBe(true);
	});
});

// A word that was wrong outweighs what the session took here since
// (went.ts), so nothing but his variable opens it. He chose this
// machine by it, and the start after is not to ask him again.
describe("a start the person's variable opens on a session whose carry's word was wrong", () => {
	const naming = { env: { [OPEN_HERE_ENV]: SESSION }, pid: 1, args: [] };
	/** Quests' scratch where a machine said home of a carry its node said failed. */
	const wrong = () =>
		saidHome(failedCarry(carried()), "kestrel", { arriving: true });

	it("sets that carry's done file aside under a name nothing reads, so the start after is let in without it", async () => {
		const workspaces = wrong();
		const file = doneFileIn(workspaces);
		await start(loaded({ workspaces, process: naming }), context("tui").ctx);
		const handlers = loaded({ workspaces });
		const { ctx, said } = context("tui", logWith(LEFT + 120_000));

		await start(handlers, ctx);

		expect(existsSync(file), "its done file stands").toBe(false);
		expect(
			existsSync(join(dirname(file), `${SESSION}.carry-opened.json`)),
			"set aside beside where it stood",
		).toBe(true);
		expect(turnedAway(SESSION)).toBeUndefined();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(said).toEqual([]);
	});

	it("is turned away without the variable, whatever it took here since", async () => {
		const handlers = loaded({ workspaces: wrong() });
		const { ctx } = context("tui", logWith(LEFT + 120_000));

		await start(handlers, ctx);

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
	});

	// Once the arrival is no longer waited on, nothing says where the
	// session runs, and the log here holds what it took since: the line
	// says what outweighs that, and what the variable settles.
	it("is told the word was wrong and that the variable opens every later start, where nothing says where it runs", async () => {
		const handlers = loaded({ workspaces: wrong(), now: LEFT + 30 * 60_000 });
		const { ctx } = context("print", logWith(LEFT + 120_000));
		vi.spyOn(process.stderr, "write").mockImplementation(() => true);
		vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);

		await start(handlers, ctx);

		expect(turnedAway(SESSION)).toBe(
			`Session ${SESSION} was carried from this machine at ${new Date(LEFT).toISOString()}. Its node said that carry failed before it left, but a machine said home since that its arrival there began, and nothing here says it came back or where it runs now, so its log here wasn't opened: ${KEEPS}. \`mycelium sessions\` says where each session runs. To open it here all the same, only once it runs nowhere, which also lets every later start of it open here: ${THROUGH}`,
		);
	});

	it("is told, as the variable opens it, that the word was wrong and the carry is set aside for good", async () => {
		const workspaces = wrong();
		const { ctx, said } = context("tui");

		await start(loaded({ workspaces, process: naming }), ctx);

		expect(said).toHaveLength(1);
		expect(said[0]?.line).toContain(
			` Its node said that carry failed before it left, but a machine said home since that its arrival there began, so that carry is now set aside for good: later starts of this session open here without ${OPEN_HERE_ENV}.`,
		);
	});

	it("says nothing of a word, as the variable opens one no word was said of", async () => {
		const { ctx, said } = context("tui");

		await start(loaded({ workspaces: carried(), process: naming }), ctx);

		expect(said).toHaveLength(1);
		expect(said[0]?.line).not.toContain("Its node said");
	});

	it("opens it all the same where that done file can't be set aside, and says a start without the variable is turned away again", async () => {
		const workspaces = wrong();
		const handover = dirname(doneFileIn(workspaces));
		const real = join(dirname(handover), "real");
		renameSync(handover, real);
		symlinkSync(real, handover);
		const handlers = loaded({ workspaces, process: naming });
		const { ctx, said } = context("tui");

		await start(handlers, ctx);

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		const [opened, ...rest] = said.map(({ line }) => line);
		expect(opened).toContain(
			" Its node said that carry failed before it left, but a machine said home since that its arrival there began. ",
		);
		expect(opened).not.toContain("set aside for good");
		expect(rest).toEqual([
			`carried-away: ${SESSION}: ${OPEN_HERE_ENV} opened it here, but the done file of its carry that a machine said it took, ${doneFileIn(workspaces)}, couldn't be set aside, so a start without ${OPEN_HERE_ENV} is turned away again: move it away by hand. What moving it said: ${handover} is a link or no folder, so the carry isn't placed through it.`,
		]);
	});
});

// Its own carry marks a session turned away once its done file is
// written, and where its close then fails it stays open. The mark is
// that carry's to lift once its node says it failed (mesh-workflow's
// carrying.ts): a prompt asks only whether the mark stands, so the
// steerer, a reload and this handler never answer differently.
describe("a prompt given to a session still open here whose carry failed before it left", () => {
	it("is taken once its mark lifted, an extension's as a person's", () => {
		const handlers = loaded({ workspaces: failedCarry(carried()) });
		const { ctx, said } = context("tui");
		turnAway(SESSION, LINE, { until: () => true });

		expect(
			handlers.get("input")?.({ text: "go on", source: "extension" }, ctx),
			"what an extension sent",
		).toBeUndefined();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(said).toEqual([]);
	});

	// The word alone lifts no mark here: a mark that stays for good is a
	// carry's that this pi can't tell failed, or a start's that ends it.
	it.each([
		["its carry's, which asks nothing more", "open" as const],
		["a carry's under way", { while: () => true }],
		["a start's that was turned away", undefined],
	])(
		"comes to nothing while its mark stands, %s, whatever word stands",
		(_, stays) => {
			const workspaces = failedCarry(carried());
			const handlers = loaded({ workspaces });
			const { ctx } = context("tui");
			turnAway(SESSION, LINE, stays);

			expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
			expect(turnedAway(SESSION)).toBe(LINE);
			expect(existsSync(doneFileIn(workspaces)), "its done file stands").toBe(
				true,
			);
		},
	);
});
