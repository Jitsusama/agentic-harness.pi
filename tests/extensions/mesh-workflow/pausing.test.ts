/**
 * Pause, Resume, Stop, Park and Close from outside a session's window.
 */
import { describe, expect, it, vi } from "vitest";
import {
	CLOCKS_DIFFER_MS,
	NOTHING_WAKES,
} from "../../../extensions/mesh-workflow/pausing.ts";
import { type Session, session } from "./support/pausing.ts";

describe("carrying a session from code its install has left", () => {
	it("refuses before it ends the run under way, saying why, so the person's run goes on", async () => {
		const behind =
			"it runs harness 03c16f4cfe6b, which its install left 16 minutes ago";
		const one = session(false, async () => {}, { behind: () => behind });

		await one.pausing.carry("penelope", "launcher");

		expect(one.did, "neither its run nor the carry is touched").toEqual([]);
		expect(one.told.join("\n")).toContain(
			`This session's work couldn't be carried to penelope, so it stays open: ${behind}`,
		);
	});
});

describe("carrying a session to a machine that wouldn't take what it holds", () => {
	const ROOM = "v2s-gcp-provider-lane-1";
	const UNTAKEN = `it holds ~/src/app, which ${ROOM} doesn't take`;

	it("refuses before it ends the run under way, saying what it holds, so the person's run goes on", async () => {
		const asked: string[] = [];
		const one = session(false, async () => {}, {
			untakenBy: async (to) => {
				asked.push(to);
				return UNTAKEN;
			},
		});

		await one.pausing.carry(ROOM, "launcher");

		expect(asked, "asked of the machine it would go to").toEqual([ROOM]);
		expect(one.did, "neither its run nor the carry is touched").toEqual([]);
		expect(one.told).toEqual([
			`This session's work couldn't be carried to ${ROOM}, so it stays open: ${UNTAKEN}.`,
		]);
	});

	it("refuses, touching nothing, where what it holds couldn't be looked at", async () => {
		const one = session(false, async () => {}, {
			untakenBy: async () => {
				throw new Error("the records folder is gone");
			},
		});

		await one.pausing.carry(ROOM, "launcher");

		expect(one.did).toEqual([]);
		expect(one.told).toEqual([
			`This session's work couldn't be carried to ${ROOM}, so it stays open: what it holds couldn't be looked at: the records folder is gone.`,
		]);
	});

	it("carries where that machine takes everything it holds", async () => {
		const one = session(false, async () => {}, {
			untakenBy: async () => undefined,
		});

		await one.pausing.carry(ROOM, "launcher");

		expect(one.did).toEqual(["abort", `carry to ${ROOM}`, "close"]);
	});

	// Only a Carry to a room waits; a second, waiting on nothing, finds it.
	it("leaves a second Carry, asked while the first looks at what it holds, to the first", async () => {
		let looked: (() => void) | undefined;
		const looking = new Promise<void>((done) => {
			looked = done;
		});
		let carried: (() => void) | undefined;
		const asked: string[] = [];
		const one = session(
			true,
			() =>
				new Promise<void>((done) => {
					carried = done;
				}),
			{
				untakenBy: (to) => {
					asked.push(to);
					return to === ROOM ? looking.then(() => undefined) : undefined;
				},
			},
		);

		const first = one.pausing.carry(ROOM, "launcher");
		await one.pausing.carry("penelope", "launcher");
		const meanwhile = [...one.did];
		looked?.();
		await vi.waitFor(() => expect(carried).toBeDefined());

		expect(meanwhile, "the second carries nothing").toEqual([]);
		expect(asked, "nor looks at what it holds").toEqual([ROOM]);
		expect(one.told[0]).toContain(
			`was left to the carry to ${ROOM} already under way`,
		);
		expect(one.did, "only the first carries").toEqual([`carry to ${ROOM}`]);
		carried?.();
		await first;
	});
});

describe("pausing a session", () => {
	it("lets the turn under way finish, then ends every run until resumed", () => {
		const one = session(false);
		one.pausing.act("pause");
		expect(one.did).toEqual([]);
		one.pausing.turnEnded();
		expect(one.did).toEqual(["abort"]);

		one.idle = true;
		one.pausing.turnEnded();
		one.pausing.started();
		expect(one.did).toEqual(["abort", "abort"]);
		expect(one.pausing.paused, "the session stays paused until resumed").toBe(
			true,
		);

		one.pausing.act("resume");
		expect(one.pausing.paused, "resuming ends the pause").toBe(false);
		expect(one.did).toEqual(["abort", "abort", "carry on"]);
		one.pausing.started();
		expect(one.did).toHaveLength(3);
	});

	it("ends with a talk, or the person typing in the window, whose words are the turn", () => {
		const one = session(true);
		one.pausing.act("pause");
		one.pausing.talked();
		one.pausing.started();
		expect(one.pausing.paused, "a talk ends the pause").toBe(false);
		expect(one.did).toEqual([]);
	});

	it("resumes nothing that was not paused", () => {
		const one = session(true);
		one.pausing.act("resume");
		expect(one.did).toEqual([]);
	});
});

describe("stopping a session", () => {
	it("ends the run in progress at once and leaves it listening, unpaused", () => {
		const one = session(false);
		one.pausing.act("pause");
		one.pausing.act("stop");
		expect(one.did).toEqual(["abort"]);
		expect(one.pausing.paused, "a stop ends the pause").toBe(false);

		const idle = session(true);
		idle.pausing.act("stop");
		expect(idle.did).toEqual([]);
	});
});

/** A steer's `at`, written `ms` into the test's clock. */
function written(ms: number): string {
	return new Date(ms).toISOString();
}

describe("a pause that waits in its inbox as it starts", () => {
	it("counts it as paused, though nothing has paused it yet", () => {
		const one = session(true);

		one.pausing.ahead(true);

		expect(one.pausing.paused, "it counts as running").toBe(true);
		expect(one.heldBy(), "a hold was put").toBeUndefined();
		expect(one.told, "something was said").toEqual([]);
	});

	it("counts it as running again once its first look has taken the inbox", () => {
		const one = session(true);
		one.pausing.ahead(true);

		one.pausing.ahead(false);

		expect(one.pausing.paused, "it still counts as paused").toBe(false);
	});

	it("counts it as running again once words reach it", () => {
		const one = session(true);
		one.pausing.ahead(true);

		one.pausing.talked(written(1_000), "joel");

		expect(one.pausing.paused, "it still counts as paused").toBe(false);
	});
});

describe("a stop or pause written before what it would end", () => {
	// A conversation that parks takes its inbox only as it starts again,
	// so a Stop pressed on a row still showing it under way was read on
	// the next wake, and ended the run a key the person typed had begun.
	it("drops a Stop written before the run in progress began, saying so", () => {
		const woken = session(true);
		woken.time = 20_000;
		woken.idle = false;
		woken.pausing.started();

		woken.pausing.act("stop", "joel", written(15_000));

		expect(woken.did, "the run the wake began goes on").toEqual([]);
		expect(woken.told.at(-1)).toContain("dropped");
		expect(woken.told.at(-1)).toContain(written(15_000));
		expect(woken.told.at(-1)).toContain("the run in progress began");
		expect(woken.journal, "and in a host's journal").toEqual(woken.told);
	});

	it("drops a Pause written before the person last talked to it, saying so", () => {
		// A talk ends a pause, so one pressed before the words that woke
		// the session, and read after them, is already over.
		const woken = session(true);
		woken.time = 20_000;
		woken.pausing.talked();
		woken.idle = false;
		woken.pausing.started();

		woken.pausing.act("pause", "joel", written(15_000));
		woken.pausing.turnEnded();

		expect(
			woken.pausing.paused,
			"a pause from before the talk is dropped",
		).toBe(false);
		expect(woken.did, "the run the talk began goes on").toEqual([]);
		expect(woken.told.at(-1)).toContain("the person last talked");
	});

	it("reads a talk by the time its steer says, so a later Pause still holds", () => {
		const one = session(true);
		one.time = 30_000;
		one.pausing.talked(written(10_000));

		one.pausing.act("pause", "joel", written(20_000));

		expect(one.pausing.paused, "the pause came after the talk").toBe(true);
	});

	it("keeps a Pause left for a parked session through its wake", () => {
		// A pause does nothing to a session that isn't running, so it waits
		// for its next start, and holds whatever woke it but the person.
		const woken = session(true);
		woken.time = 20_000;
		woken.pausing.act("pause", "joel", written(5_000));
		woken.idle = false;
		woken.pausing.started();

		expect(woken.pausing.paused, "the pause waited for its start").toBe(true);
		expect(woken.did, "the run a peer's wake began is ended").toEqual([
			"abort",
		]);
	});

	it("still stops the run it was written during", () => {
		const one = session(true);
		one.time = 20_000;
		one.idle = false;
		one.pausing.started();

		one.pausing.act("stop", "joel", written(25_000));

		expect(one.did).toEqual(["abort"]);
	});

	it("still stops a run begun as it was written, within what clocks differ by", () => {
		for (const early of [0, CLOCKS_DIFFER_MS]) {
			const one = session(true);
			one.time = 20_000;
			one.idle = false;
			one.pausing.started();

			one.pausing.act("stop", "joel", written(20_000 - early));

			expect(one.did, `written ${early} ms before`).toEqual(["abort"]);
		}
	});

	it("stops a run it saw no start of, as a reload made mid-run sees", () => {
		const reloaded = session(false);
		reloaded.time = 20_000;

		reloaded.pausing.act("stop", "joel", written(5_000));

		expect(reloaded.did).toEqual(["abort"]);
	});

	it("still pauses after a run it was written during has ended", () => {
		const one = session(true);
		one.time = 20_000;
		one.idle = false;
		one.pausing.started();
		one.idle = true;

		one.pausing.act("pause", "joel", written(25_000));
		one.pausing.started();

		expect(one.pausing.paused, "the pause holds for later runs").toBe(true);
		expect(one.did, "the next run is ended as it starts").toEqual(["abort"]);
	});

	it("acts on a steer that says no time, or one it can't read, as written now", () => {
		for (const at of [undefined, "not a time"]) {
			const one = session(true);
			one.time = 20_000;
			one.idle = false;
			one.pausing.started();

			one.pausing.act("stop", "joel", at);

			expect(one.did, String(at)).toEqual(["abort"]);
		}
	});

	it("never drops a Close or a Resume for its time", () => {
		const closing = session(true);
		closing.time = 20_000;
		closing.pausing.started();
		closing.pausing.act("close", "joel", written(5_000));
		expect(closing.did).toEqual(["close"]);

		const resuming = session(true);
		resuming.pausing.act("pause");
		resuming.time = 20_000;
		resuming.pausing.started();
		resuming.pausing.act("resume", "joel", written(5_000));
		expect(resuming.pausing.paused, "the resume still lands").toBe(false);
		expect(resuming.did.at(-1)).toBe("carry on");
	});
});

// Joel, 24 November, by 42P0R4 [f00e0dec]: hold a cell parked from the
// launcher, so its process ends and frees memory, then wake it on a
// message, a key or a window.
describe("parking a session from outside its window", () => {
	it("parks an idle one at once, saying who steered it in its host's journal", () => {
		const idle = session(true);

		idle.pausing.act("park", "joel", written(0));

		expect(idle.did).toEqual(["park"]);
		expect(idle.journal).toEqual([
			"Parked from outside its window, steered by joel.",
		]);
	});

	it("lets the turn under way finish, ends the run there, and parks once it settles", () => {
		const busy = session(false);

		busy.pausing.act("park", "joel", written(0));
		expect(busy.did, "nothing parks mid-turn").toEqual([]);
		expect(busy.told.at(-1)).toContain("after the current turn");

		busy.pausing.turnEnded();
		expect(busy.did).toEqual(["abort"]);

		busy.idle = true;
		busy.pausing.settled();
		busy.pausing.settled();
		expect(busy.did, "asked once, as it settles").toEqual(["abort", "park"]);
		expect(busy.pausing.paused, "a park is no pause").toBe(false);
	});

	it("stays awake and says why where its park watch refuses, on screen and in the journal", () => {
		const held = session(true, undefined, { park: () => "a prompt is open" });

		held.pausing.act("park", "joel", written(0));

		const line =
			"A Park from outside its window, steered by joel, was refused: a prompt is open.";
		expect(held.told).toEqual([line]);
		expect(held.journal).toEqual([line]);
	});

	it("says why where nothing would wake it, in the words the host gives", () => {
		const unheld = session(true, undefined, { park: () => NOTHING_WAKES });

		unheld.pausing.act("park", "joel", written(0));

		expect(unheld.told.at(-1)).toContain("parking it would only end it");
	});

	// A Park its watch would refuse once the run settles would otherwise
	// stop the person's run for nothing.
	it("leaves a run going where its park watch would refuse once it settles, saying why", () => {
		const busy = session(false, undefined, {
			parkable: () => "a hold it sent stands",
		});

		busy.pausing.act("park", "joel", written(0));
		busy.pausing.turnEnded();
		busy.idle = true;
		busy.pausing.settled();

		expect(busy.did, "neither stopped nor parked").toEqual([]);
		const line =
			"A Park from outside its window, steered by joel, was refused: a hold it sent stands.";
		expect(busy.told).toEqual([line]);
		expect(busy.journal).toEqual([line]);
	});

	// The run itself may come to hold it: a hold it sent, work it led.
	it("leaves a run going where what would refuse its park came during the turn, saying why", () => {
		let asked = 0;
		const busy = session(false, undefined, {
			parkable: () => {
				asked += 1;
				return asked === 1 ? undefined : "peers wait on a hold it sent";
			},
		});

		busy.pausing.act("park", "joel", written(0));
		busy.pausing.turnEnded();
		busy.idle = true;
		busy.pausing.settled();

		expect(asked, "as it came and as its turn ended").toBe(2);
		expect(busy.did, "neither stopped nor parked").toEqual([]);
		expect(busy.journal).toEqual([
			"A Park from outside its window, steered by joel, was refused: peers wait on a hold it sent.",
		]);
	});

	it("says a refused Park in its journal though its screen throws", () => {
		const busy = session(false, undefined, {
			parkable: () => "a hold it sent stands",
			telling: () => {
				throw new Error("the context is stale");
			},
		});

		busy.pausing.act("park", "joel", written(0));

		expect(busy.journal).toEqual([
			"A Park from outside its window, steered by joel, was refused: a hold it sent stands.",
		]);
	});

	it("is called off by a talk, Resume, Stop, Pause or Close before it lands", () => {
		const after: Record<string, (one: Session) => void> = {
			talk: (one) => one.pausing.talked(),
			resume: (one) => one.pausing.act("resume"),
			stop: (one) => one.pausing.act("stop"),
			pause: (one) => one.pausing.act("pause"),
			close: (one) => one.pausing.act("close"),
		};
		for (const [what, then] of Object.entries(after)) {
			const busy = session(false);
			busy.pausing.act("park", "joel", written(0));
			then(busy);
			busy.idle = true;
			busy.pausing.settled();

			expect(busy.did, what).not.toContain("park");
			expect(busy.told.join("\n"), what).toContain("called off");
		}
	});

	it("is called off by a Carry before it lands", async () => {
		const busy = session(false);
		busy.pausing.act("park", "joel", written(0));

		await busy.pausing.carry("osprey", "joel");
		busy.idle = true;
		busy.pausing.settled();

		expect(busy.did).not.toContain("park");
		expect(busy.told.join("\n")).toContain("a Carry came after it");
	});

	// A Park doesn't wake a session already parked, so one left for it is
	// read as a message wakes it, and would park it again before it read
	// the message.
	it("drops a Park written before it last started here, saying so", () => {
		const woken = session(true, undefined, { startsAt: 20_000 });

		woken.pausing.act("park", "joel", written(5_000));

		expect(woken.did, "the wake's message is read").toEqual([]);
		expect(woken.told.at(-1)).toContain("this session last started");
		expect(woken.journal).toEqual(woken.told);
	});

	it("parks for one written as it started, within what clocks differ by", () => {
		const one = session(true, undefined, { startsAt: 20_000 });

		one.pausing.act("park", "joel", written(20_000 - CLOCKS_DIFFER_MS));

		expect(one.did).toEqual(["park"]);
	});

	it("drops a Park that can't say when it was written, since it may be one left for it", () => {
		for (const at of [undefined, "not a time"]) {
			const woken = session(true, undefined, { startsAt: 20_000 });

			woken.pausing.act("park", "joel", at);

			expect(woken.did, String(at)).toEqual([]);
			expect(woken.told.at(-1), String(at)).toContain(
				"can't say when it was written",
			);
			expect(woken.journal).toEqual(woken.told);
		}
	});

	it("drops a Park written before the person last talked to it", () => {
		const one = session(true);
		one.time = 30_000;
		one.pausing.talked(written(20_000));

		one.pausing.act("park", "joel", written(10_000));

		expect(one.did).toEqual([]);
		expect(one.told.at(-1)).toContain("the person last talked");
	});

	it("asks nothing as a run settles where no Park waits", () => {
		const one = session(true);

		one.pausing.settled();

		expect(one.did).toEqual([]);
	});
});

describe("closing a session", () => {
	it("ends the run in progress, then the session, as /exit does", () => {
		const busy = session(false);
		busy.pausing.act("close");
		expect(busy.did).toEqual(["abort", "close"]);

		const idle = session(true);
		idle.pausing.act("close");
		expect(idle.did).toEqual(["close"]);
	});

	it("says who steered the close, for its host's journal", () => {
		const one = session(true);
		one.pausing.act("close", "joel");
		expect(one.closedBy).toEqual([
			"Close from outside its window, steered by joel",
		]);

		const unsigned = session(true);
		unsigned.pausing.act("close");
		expect(unsigned.closedBy, "a steer with no writer says so").toEqual([
			"Close from outside its window, steered by a writer that didn't sign it",
		]);
	});
});

describe("carrying a session to another machine", () => {
	it("ends the run in progress, carries its work, then closes it", async () => {
		const busy = session(false);
		await busy.pausing.carry("penelope");
		expect(busy.did).toEqual(["abort", "carry to penelope", "close"]);

		const idle = session(true);
		await idle.pausing.carry("penelope");
		expect(idle.did).toEqual(["carry to penelope", "close"]);
	});

	it("says the carry and who steered it as it closes, for its host's journal", async () => {
		const one = session(true);
		await one.pausing.carry("penelope", "joel");
		expect(one.closedBy).toEqual([
			"a carry to penelope from outside its window, steered by joel",
		]);
	});

	it("ends any run that starts once its work is being carried", async () => {
		let carried = () => {};
		const one = session(
			true,
			() =>
				new Promise((done) => {
					carried = done;
				}),
		);

		const carrying = one.pausing.carry("penelope");
		one.pausing.started();
		carried();
		await carrying;

		expect(one.did).toEqual(["carry to penelope", "abort", "close"]);
		one.pausing.started();
		expect(one.did.at(-1), "and while pi winds down to close").toBe("abort");
	});

	it("stays open and says why when its work could not be carried", async () => {
		const one = session(true, async () => {
			throw new Error("the scratch folder can't be written");
		});

		await one.pausing.carry("penelope");

		expect(one.did).toEqual(["carry to penelope"]);
		expect(one.told.at(-1)).toContain("the scratch folder can't be written");
		one.pausing.started();
		expect(one.did, "and goes on working as it was").toHaveLength(1);
	});

	// A second press while the first carry bundles once turned its run
	// guard off and said the session stays open (PV3TE0's F1 and F9).
	it("leaves a second Carry to the one under way, which still ends every run", async () => {
		let carried = () => {};
		const one = session(
			true,
			() =>
				new Promise((done) => {
					carried = done;
				}),
		);

		const first = one.pausing.carry("penelope");
		await one.pausing.carry("equilibrius", "launcher");
		const left =
			"A Carry to equilibrius from outside its window, steered by launcher, was left to the carry to penelope already under way, which closes this session if it carries; if that one is refused, Carry again.";
		expect(one.did, "carries once").toEqual(["carry to penelope"]);
		expect(one.told.at(-1)).toBe(left);
		expect(one.journal, "kept for a window nobody watches").toEqual([left]);
		one.pausing.started();
		expect(one.did.at(-1), "a run started mid-carry still ends").toBe("abort");

		carried();
		await first;
		expect(one.did).toEqual(["carry to penelope", "abort", "close"]);
	});
});

describe("the person's Carry from outside the window, once carried", () => {
	const UNCLOSED =
		"Carried to penelope, but it couldn't close here: the engine is gone. Each run here is stopped, so the two never both work.";
	const STOPPED =
		"This run is stopped: the session was carried to penelope and runs there.";

	it("says once, in its journal too, where its close fails late, and why each run after it is stopped", async () => {
		let failClose: ((error: unknown) => void) | undefined;
		const one = session(true, async () => {}, {
			afterwards: (failed) => {
				failClose = failed;
			},
		});
		await one.pausing.carry("penelope");

		failClose?.(new Error("the engine is gone"));
		failClose?.(new Error("the engine is gone"));
		one.pausing.started();

		expect(one.told.filter((line) => line === UNCLOSED)).toHaveLength(1);
		expect(one.journal, "a window nobody watches is told too").toContain(
			UNCLOSED,
		);
		expect(one.did.at(-1)).toBe("abort");
		expect(one.told.at(-1)).toBe(STOPPED);
	});

	it("hands its window to the session where it went before it closes", async () => {
		const handed: string[] = [];
		const one = session(true, async () => {}, {
			carriedHandOver: (to) => ({
				tell: () => {
					handed.push(`tell ${to}`);
					return undefined;
				},
				untell: () => handed.push("untell"),
				quiet: () => handed.push("quiet"),
			}),
		});
		await one.pausing.carry("penelope");

		expect(handed).toEqual(["tell penelope", "quiet"]);
		expect(one.did.at(-1), "and then it closes").toBe("close");
	});

	it("says why its window closes rather than joining, in its journal too", async () => {
		const one = session(true, async () => {}, {
			carriedHandOver: () => ({
				tell: () => "its holder couldn't be told the join: no wake folder",
				untell: () => undefined,
				quiet: () => undefined,
			}),
		});
		await one.pausing.carry("penelope");

		const line =
			"This window closes rather than joining the session on penelope, since its holder couldn't be told the join: no wake folder. Reach it there with mycelium's attach.";
		expect(one.told).toContain(line);
		expect(one.journal, "a window nobody watches is told too").toContain(line);
		expect(one.did.at(-1), "and then it closes").toBe("close");
	});

	it("counts a close that hangs past its deadline as failed", async () => {
		const one = session(true, async () => {}, {
			afterwards: () => undefined,
			closeMs: 20,
		});
		await one.pausing.carry("penelope");

		await vi.waitFor(() =>
			expect(one.told).toContain(
				"Carried to penelope, but it couldn't close here: it hadn't closed after 0.02 s. Each run here is stopped, so the two never both work.",
			),
		);
	});

	it("says a close that lands past its deadline closed after all, once, in its journal too", async () => {
		let land: (() => void) | undefined;
		const one = session(true, async () => {}, {
			afterwards: (_failed, closed) => {
				land = closed;
			},
			closeMs: 20,
		});
		await one.pausing.carry("penelope");
		await vi.waitFor(() =>
			expect(
				one.journal.some((line) => line.includes("hadn't closed")),
				`the journal says the close hadn't closed: ${one.journal.join(" | ")}`,
			).toBe(true),
		);

		land?.();
		land?.();

		const after = "Carried to penelope, and it closed here after all.";
		expect(one.told.filter((line) => line === after)).toHaveLength(1);
		expect(one.journal.at(-1)).toBe(after);
	});

	it("hands its window over again for a close that lands past its deadline", async () => {
		const handed: string[] = [];
		let land: (() => void) | undefined;
		const one = session(true, async () => {}, {
			afterwards: (_failed, closed) => {
				land = closed;
			},
			closeMs: 20,
			carriedHandOver: () => ({
				tell: () => {
					handed.push("tell");
					return undefined;
				},
				untell: () => handed.push("untell"),
				quiet: () => handed.push("quiet"),
			}),
		});
		await one.pausing.carry("penelope");
		await vi.waitFor(() => expect(handed).toContain("untell"));

		land?.();

		expect(handed, "told, taken back at the deadline, told again").toEqual([
			"tell",
			"quiet",
			"untell",
			"tell",
			"quiet",
		]);
	});

	it("never counts a close that landed as failed, once its deadline has passed", async () => {
		const one = session(true, async () => {}, { closeMs: 20 });
		await one.pausing.carry("penelope");

		// Past its deadline, as the clock it was given reads it.
		await new Promise((done) => setTimeout(done, 60));
		one.pausing.started();

		expect(one.journal).toEqual([]);
		expect(one.told.filter((line) => line.includes("couldn't close"))).toEqual(
			[],
		);
		expect(one.told.at(-1), "nor says a run stopped for it").toBe(
			"Carried to penelope; closing.",
		);
	});

	it("says nothing more where its close lands", async () => {
		const one = session(true);
		await one.pausing.carry("penelope");

		one.pausing.started();

		expect(one.told.at(-1)).toBe("Carried to penelope; closing.");
		expect(one.did.at(-1), "a run is still ended while it closes").toBe(
			"abort",
		);
	});
});
