/**
 * A session whose carry from this machine failed before anything
 * started elsewhere, as the word its node left beside the done file
 * says: a start of it here is let in and sets that done file aside, so
 * no later carry pushes it; and a prompt given to one still open here
 * is judged by its mark alone, which its own carry lifts.
 */
import {
	chmodSync,
	cpSync,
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
	carriedNotePath,
	noteCarried,
} from "../../../lib/internal/session/carried-note.ts";
import {
	letIn,
	turnAway,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import {
	asked,
	carried,
	context,
	doneFileIn,
	exitListenersOf,
	failedCarry,
	folder,
	HERE,
	holderFor,
	joinOn,
	KEEPS,
	LEFT,
	loaded,
	logWith,
	NOW,
	on,
	putBack,
	quieted,
	SESSION,
	saidHome,
	start,
	THROUGH,
	takesInput,
	wordIn,
} from "./support/pi.ts";

afterEach(putBack);

const LINE = "This session was carried to kestrel and is closing here.";

/** What a person is asked to do with a failed carry's file the disk wouldn't name twice. */
const byHandTo = (handover: string) =>
	`rename it by hand to ${join(handover, `${SESSION}.carry-dropped.json`)}, and don't remove it, since a later word of that carry is weighed against it there`;

/** What he is asked to do with one that wasn't moved for what its handover is. */
const LOOK_BY_HAND = "look at what stands there by hand";

/**
 * Runs `look` with the handover of `workspaces` taking no new name,
 * as a folder its start can't write does; root writes any folder.
 */
async function unwritable(workspaces: string, look: () => unknown) {
	const handover = dirname(doneFileIn(workspaces));
	chmodSync(handover, 0o500);
	try {
		await look();
	} finally {
		// So the folder can be taken out whatever failed above.
		chmodSync(handover, 0o700);
	}
}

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

	// A hosted conversation's carry writes a note as it asks its close,
	// good for minutes. Left standing once the session is let in here,
	// a window whose view of it ends would join a machine it isn't on.
	it.each([
		["on its node's word that its carry failed", {}, failedCarry],
		[
			"by the person's variable",
			{ [OPEN_HERE_ENV]: SESSION },
			(workspaces: string) => workspaces,
		],
	])(
		"takes back the note its carry left a host's windows, where it is let in %s",
		async (_how, more, laid) => {
			const env = { AGENTS_RUNTIME_DIR: folder("runtime"), ...more };
			const note = carriedNotePath(SESSION, env);
			noteCarried(note, "kestrel");
			const uninstall = installHost({ kind: "pi-durable" } as unknown as Host);
			const write = vi
				.spyOn(process.stderr, "write")
				.mockImplementation(() => true);
			const handlers = loaded({
				workspaces: laid(carried()),
				process: { env, pid: 1, args: [] },
			});
			const { ctx } = context("print");
			// A host keeps the mark for each conversation, while it is
			// installed: asked after, a plain pi's is read, which no hosted
			// start wrote.
			let takes = false;
			try {
				await start(handlers, ctx);
				takes = takesInput(handlers, ctx);
			} finally {
				write.mockRestore();
				uninstall();
			}

			expect(takes, "it takes a prompt").toBe(true);
			expect(existsSync(note), "a note its windows would join by").toBe(false);
		},
	);

	// The note is as stale whoever opens the session here: a plain pi
	// let in beside a host's windows would leave them to join a machine
	// the session isn't on.
	it("takes that note back where a plain pi is let in too", async () => {
		const env = { AGENTS_RUNTIME_DIR: folder("runtime") };
		const note = carriedNotePath(SESSION, env);
		noteCarried(note, "kestrel");
		const handlers = loaded({
			workspaces: failedCarry(carried()),
			process: { env, pid: 1, args: [] },
		});
		const { ctx } = context("tui");

		await start(handlers, ctx);

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(existsSync(note), "a note its windows would join by").toBe(false);
	});

	// Opened by the person's variable, nothing says the carry failed:
	// the session may run where the note says, and a plain pi is none of
	// a host's windows, so the note is how they join the copy that runs.
	it("leaves that note where a plain pi opens it by the person's variable", async () => {
		const env = {
			AGENTS_RUNTIME_DIR: folder("runtime"),
			[OPEN_HERE_ENV]: SESSION,
		};
		const note = carriedNotePath(SESSION, env);
		noteCarried(note, "kestrel");
		const handlers = loaded({
			workspaces: carried(),
			process: { env, pid: 1, args: [] },
		});
		const { ctx } = context("tui");

		await start(handlers, ctx);

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(existsSync(note), "a note a host's windows join by").toBe(true);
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
			// Asked while its host is installed, whose mark a hosted start wrote.
			let takes = false;
			try {
				await start(handlers, ctx);
				takes = takesInput(handlers, ctx);
			} finally {
				stderr.mockRestore();
				uninstall();
			}

			expect(takes, "it takes a prompt").toBe(true);
			expect(existsSync(join(real, `${SESSION}.done.json`)), "it stands").toBe(
				true,
			);
			const line = `carried-away: ${SESSION}: its carry from here failed before it left, but its done file, ${doneFileIn(workspaces)}, couldn't be set aside, so a later carry of its quest would push it again: ${LOOK_BY_HAND}. What moving it said: ${handover} is a link or no folder, so the carry isn't placed through it.`;
			expect(said).toEqual(mode === "tui" ? [{ line, kind: "warning" }] : []);
			expect(written).toEqual(mode === "tui" && !under ? [] : [`${line}\n`]);
		},
	);

	// Nothing was named, and the file is the carry's: his rename is the
	// move that failed, to the name a later word is weighed against.
	it.skipIf(process.getuid?.() === 0)(
		"is let in, and says to rename the done file by hand and never remove it, where the disk wouldn't name it twice",
		async () => {
			const workspaces = failedCarry(carried());
			const handover = dirname(doneFileIn(workspaces));
			const handlers = loaded({ workspaces });
			const { ctx, said } = context("tui");

			await unwritable(workspaces, () => start(handlers, ctx));

			expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
			expect(said.map(({ line }) => line)).toEqual([
				expect.stringMatching(
					new RegExp(
						`^carried-away: ${SESSION}: its carry from here failed before it left, but its done file, ${doneFileIn(workspaces)}, couldn't be set aside, so a later carry of its quest would push it again: ${byHandTo(handover)}\\. What moving it said: EACCES: `,
						"u",
					),
				),
			]);
		},
	);

	// Its node takes the word back where it finds the session started
	// elsewhere, which may be between this start's look and its move of
	// the done file: looked at again, the carry left.
	it("is turned away, its done file left standing, where the word was taken back as it was let in", async () => {
		const workspaces = failedCarry(carried());
		let looks = 0;
		// The clock is read once for each look at its carries: the word
		// goes after the first, whenever the second comes.
		const handlers = loaded({
			workspaces,
			now: () => {
				looks += 1;
				if (looks === 2) rmSync(wordIn(workspaces));
				return NOW;
			},
		});
		const { ctx } = context("tui");

		await exitListenersOf(async () => start(handlers, ctx));

		// One look more before the first would take the word ahead of it,
		// and the start be turned away without ever being let in.
		expect(looks, "looks at its carries").toBe(2);
		expect(existsSync(wordIn(workspaces)), "the word stands").toBe(false);
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
		expect(turnedAway(SESSION)).toContain("was carried from this machine");
		expect(existsSync(doneFileIn(workspaces)), "its done file stands").toBe(
			true,
		);
	});

	it("leaves the done file of a carry nothing says failed, turned away or opened by the person's variable", async () => {
		const away = carried();
		await exitListenersOf(async () =>
			start(loaded({ workspaces: away }), context("tui").ctx),
		);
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

// Away by a carry under another quest, the session is opened by his
// variable all the same. The carry that failed is none of it either
// way, and left standing its done file would be pushed again.
describe("a start the person's variable opens on a session away by one carry, another of which failed", () => {
	const naming = { env: { [OPEN_HERE_ENV]: SESSION }, pid: 1, args: [] };
	/** Quests' scratch with a failed carry, and one under another quest that went. */
	function twice() {
		const workspaces = failedCarry(carried());
		const went = join(
			workspaces,
			"QEST-20261107-OTHER1",
			"handover",
			HERE,
			`${SESSION}.done.json`,
		);
		mkdirSync(dirname(went), { recursive: true });
		cpSync(doneFileIn(workspaces), went, { preserveTimestamps: true });
		return { workspaces, went };
	}

	it("sets the failed carry's done file aside, and leaves the other's", async () => {
		const { workspaces, went } = twice();
		const { ctx, said } = context("tui");

		await start(loaded({ workspaces, process: naming }), ctx);

		expect(said, "it is told the variable opened it").toHaveLength(1);
		expect(
			existsSync(doneFileIn(workspaces)),
			"the failed carry's done file stands",
		).toBe(false);
		expect(existsSync(went), "the done file of the carry that went").toBe(true);
	});

	it("says which done file couldn't be set aside, and why", async () => {
		const { workspaces } = twice();
		const handover = dirname(doneFileIn(workspaces));
		const real = join(dirname(handover), "real");
		renameSync(handover, real);
		symlinkSync(real, handover);
		const { ctx, said } = context("tui");

		await start(loaded({ workspaces, process: naming }), ctx);

		expect(said.map(({ line }) => line).slice(1)).toEqual([
			`carried-away: ${SESSION}: its carry from here failed before it left, but its done file, ${doneFileIn(workspaces)}, couldn't be set aside, so a later carry of its quest would push it again: ${LOOK_BY_HAND}. What moving it said: ${handover} is a link or no folder, so the carry isn't placed through it.`,
		]);
	});
});

// What the session took here on a word that was wrong lies in its log
// here alone, which the copy elsewhere never saw: every line that
// turns a start away says so, and what his variable then settles.
describe("a start turned away from a session whose carry's word was wrong", () => {
	const WRONG =
		"Its node said that carry failed before it left, but a machine said home since that its arrival there began: whatever the session took here on that word is in its log here alone.";
	const LATER = ", which also lets every later start of it open here";
	const LOOK = "`mycelium sessions` says where each session runs.";
	const PAST = LEFT + 30 * 60_000;
	/** Quests' scratch where kestrel said `word` home of a carry its node said failed. */
	const wrong = (word: Record<string, unknown> = { arriving: true }) =>
		saidHome(failedCarry(carried()), "kestrel", word);

	/** What a start with no screen, looking as `looking` says, is turned away with. */
	async function refused(looking: Parameters<typeof loaded>[0]) {
		const handlers = loaded(looking);
		const { ctx } = context("print", logWith(LEFT + 120_000));
		vi.spyOn(process.stderr, "write").mockImplementation(() => true);
		vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
		await start(handlers, ctx);
		return turnedAway(SESSION);
	}

	it("is told so, and how to open it here, where a machine says its arrival is under way", async () => {
		const line = await refused({ workspaces: wrong() });

		expect(line).toContain(
			`Session ${SESSION} was carried to kestrel, where its arrival is under way, so its log here wasn't opened: ${KEEPS}. ${WRONG} To open it here all the same, only once it runs nowhere${LATER}: ${THROUGH}. Join it there with: `,
		);
		expect(line).toMatch(joinOn("kestrel"));
	});

	it("is told so where a machine was only last said to hold it", async () => {
		const line = await refused({
			workspaces: wrong(),
			rows: [on("penelope", "ended")],
			now: PAST,
		});

		expect(line).toContain(
			` though nothing says it runs there now, so its log here wasn't opened: ${KEEPS}. ${WRONG} ${LOOK} To open it here all the same, only once it runs nowhere${LATER}: ${THROUGH}. To join it on penelope: `,
		);
	});

	it("is told so where another machine said its arrival didn't come whole", async () => {
		const line = await refused({
			workspaces: saidHome(wrong(), "penelope", {
				whole: false,
				why: "No file came.",
				lacking: [],
			}),
			now: PAST,
		});

		expect(line).toBe(
			`Session ${SESSION} was carried to penelope, which said its arrival didn't come whole ("No file came."). Its log here still wasn't opened: an arrival tried again there would run beside it. ${WRONG} ${LOOK} To open it here, once it runs nowhere${LATER}: ${THROUGH}`,
		);
	});

	// A word home that says neither that the arrival is under way nor
	// how it ended names no place the session is, yet any word but one
	// of an arrival not whole says a pi started.
	it("is told so while its arrival may still be under way", async () => {
		const line = await refused({ workspaces: wrong({}) });

		expect(line).toBe(
			`Session ${SESSION} was carried from this machine 10 minutes ago and its arrival may still be under way, so its log here wasn't opened: ${KEEPS}. ${WRONG} ${LOOK} To open it here all the same, only once it runs nowhere${LATER}: ${THROUGH}`,
		);
	});

	// Handed to the join unsaid, its window would draw over the one
	// line that says its log here may hold what the copy there lacks.
	it("is told so on its screen, its window handed to no join, where its holder runs it", async () => {
		const holder = holderFor(4242);
		const handlers = loaded({
			workspaces: wrong(),
			process: { env: holder.env, pid: 4242, args: [] },
		});
		const { ctx, said } = context("tui");

		await exitListenersOf(async () => start(handlers, ctx));

		expect(said.map(({ line }) => line)).toEqual([turnedAway(SESSION)]);
		expect(said[0]?.line).toContain(` ${WRONG} To open it here all the same`);
		expect(existsSync(holder.again), "its holder is told nothing").toBe(false);
		expect(quieted, "times it went quiet").toBe(0);
		expect(ctx.shutdown).toHaveBeenCalledOnce();
	});

	// A host's conversation has no screen: left a note of where it runs,
	// each window viewing it would join the copy there and never see the
	// line, which went to the host's journal alone.
	// A hosted conversation's carry writes the note itself as it asks
	// its close, good for minutes: left standing, the windows this close
	// ends would read it and join the copy all the same.
	it("leaves a host's windows no note to join it by, not the one its carry wrote, and has the close say why", async () => {
		const runtime = folder("runtime");
		const note = carriedNotePath(SESSION, { AGENTS_RUNTIME_DIR: runtime });
		noteCarried(note, "kestrel");
		const closed: Array<{ id: string; reason: string }> = [];
		const uninstall = installHost({
			kind: "pi-durable",
			key: "work-background",
			owner: { pid: process.pid, startedAt: 1 },
			close(id: string, reason: string) {
				closed.push({ id, reason });
			},
		} as unknown as Host);
		const write = vi
			.spyOn(process.stderr, "write")
			.mockImplementation(() => true);
		// A host keeps the mark for each conversation, while it is installed.
		let line: string | undefined;
		try {
			const handlers = loaded({
				workspaces: wrong(),
				process: { env: { AGENTS_RUNTIME_DIR: runtime }, pid: 1, args: [] },
			});
			await start(handlers, context("print", logWith(LEFT + 120_000)).ctx);
			// The close a host is asked isn't awaited; this is its next turn.
			await new Promise((done) => setImmediate(done));
			line = turnedAway(SESSION);
		} finally {
			// Its mark is the host's, which a plain pi's clearing never reaches.
			letIn(SESSION);
			uninstall();
		}

		expect(closed).toEqual([
			{
				id: SESSION,
				reason:
					"closed, asked by carried-away, since it was carried to kestrel; its log here alone holds what it took on a word that its carry failed, which was wrong, and the host's journal says what opens it here",
			},
		]);
		expect(existsSync(note), "a note its windows would join by").toBe(false);
		expect(line).toContain(` ${WRONG} To open it here`);
		expect(write).toHaveBeenCalledWith(`pi-host: ${line}\n`);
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

		await exitListenersOf(async () => start(handlers, ctx));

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
			`Session ${SESSION} was carried from this machine at ${new Date(LEFT).toISOString()} and nothing here says it came back or where it runs, so its log here wasn't opened: ${KEEPS}. Its node said that carry failed before it left, but a machine said home since that its arrival there began: whatever the session took here on that word is in its log here alone. \`mycelium sessions\` says where each session runs. To open it here all the same, only once it runs nowhere, which also lets every later start of it open here: ${THROUGH}`,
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

	// Its node takes a word back where it finds the session may run
	// elsewhere, as while this start asks it: the carry is then no
	// longer one the variable settles, nothing is set aside, and the
	// start after is turned away by it as by any other.
	// One let in on the word, whose start couldn't move the file, holds a
	// message later than the carry: with the word gone its log says it
	// lives here, and nothing was moved all the same.
	it.each([
		["holds nothing since that carry", LEFT - 1000],
		["holds what it took on that word", LEFT + 120_000],
	])(
		"is not told the carry is set aside for good where its word went while its node was asked, and its log %s",
		async (_what, last) => {
			const workspaces = wrong();
			const { ctx, said } = context("tui", logWith(last));
			const handlers = loaded({
				workspaces,
				process: naming,
				rows: () => {
					rmSync(wordIn(workspaces));
					return [];
				},
			});

			await start(handlers, ctx);

			expect(said).toHaveLength(1);
			expect(said[0]?.line).toContain(
				" Its node said that carry failed before it left, but a machine said home since that its arrival there began.",
			);
			expect(said[0]?.line).not.toContain("set aside for good");
			expect(existsSync(doneFileIn(workspaces)), "its done file stands").toBe(
				true,
			);
		},
	);

	// Nothing reads the name it would have had, so he is asked only to
	// give it that name, and told nothing is weighed against it there.
	it.skipIf(process.getuid?.() === 0)(
		"says to rename that done file by hand to a name nothing reads, where the disk wouldn't name it twice",
		async () => {
			const workspaces = wrong();
			const handover = dirname(doneFileIn(workspaces));
			const { ctx, said } = context("tui");
			const handlers = loaded({ workspaces, process: naming });

			await unwritable(workspaces, () => start(handlers, ctx));

			const [opened, ...rest] = said.map(({ line }) => line);
			expect(opened).not.toContain("set aside for good");
			expect(rest).toEqual([
				expect.stringMatching(
					new RegExp(
						`^carried-away: ${SESSION}: ${OPEN_HERE_ENV} opened it here, but the done file of its carry that a machine said it took, ${doneFileIn(workspaces)}, couldn't be set aside, so a start without ${OPEN_HERE_ENV} is turned away again: rename it by hand to ${join(handover, `${SESSION}.carry-opened.json`)}, a name nothing reads\\. What moving it said: EACCES: `,
						"u",
					),
				),
			]);
		},
	);

	it("says nothing of a word, as the variable opens one no word was said of", async () => {
		const { ctx, said } = context("tui");

		await start(loaded({ workspaces: carried(), process: naming }), ctx);

		expect(said).toHaveLength(1);
		expect(said[0]?.line).not.toContain("Its node said");
	});

	// A host's conversation has a screen only while a window views it:
	// its journal keeps the line once that window is gone.
	it.each([
		["on its screen alone", false],
		["on its screen and, under a host, on standard error", true],
	])(
		"opens it all the same where that done file can't be set aside, and says %s that a start without the variable is turned away again",
		async (_where, under) => {
			const uninstall = under
				? installHost({ kind: "pi-durable" } as unknown as Host)
				: () => undefined;
			const workspaces = wrong();
			const handover = dirname(doneFileIn(workspaces));
			const real = join(dirname(handover), "real");
			renameSync(handover, real);
			symlinkSync(real, handover);
			const handlers = loaded({ workspaces, process: naming });
			const { ctx, said } = context("tui");
			const written: string[] = [];
			const stderr = vi
				.spyOn(process.stderr, "write")
				.mockImplementation((text) => {
					written.push(String(text));
					return true;
				});
			// Asked while its host is installed, whose mark a hosted start wrote.
			let takes = false;
			try {
				await start(handlers, ctx);
				takes = takesInput(handlers, ctx);
			} finally {
				stderr.mockRestore();
				uninstall();
			}

			expect(takes, "it takes a prompt").toBe(true);
			const [opened, ...rest] = said.map(({ line }) => line);
			expect(opened).toContain(
				" Its node said that carry failed before it left, but a machine said home since that its arrival there began. ",
			);
			expect(opened).not.toContain("set aside for good");
			expect(rest).toEqual([
				`carried-away: ${SESSION}: ${OPEN_HERE_ENV} opened it here, but the done file of its carry that a machine said it took, ${doneFileIn(workspaces)}, couldn't be set aside, so a start without ${OPEN_HERE_ENV} is turned away again: ${LOOK_BY_HAND}. What moving it said: ${handover} is a link or no folder, so the carry isn't placed through it.`,
			]);
			expect(written).toEqual(
				under ? [opened, ...rest].map((line) => `${line}\n`) : [],
			);
		},
	);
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
