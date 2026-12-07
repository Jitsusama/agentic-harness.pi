/** A parked conversation's terminal keeps its viewers and every key they type for the screen it wakes into. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ambientSession } from "../../../lib/core/session/index.ts";
import { ViewerTerminal } from "../../../lib/core/viewer/terminal.ts";
import { until } from "../../support/until.ts";

const terminals: ViewerTerminal[] = [];
afterEach(() => {
	for (const terminal of terminals.splice(0)) terminal.dispose();
});

const viewer = () => ({
	rows: 40,
	columns: 120,
	write: vi.fn(),
	disconnect: vi.fn(),
});

/** A terminal on conversation "a", its screen started, with what each screen read. */
function parkable() {
	const terminal = new ViewerTerminal("a", () => {});
	terminals.push(terminal);
	const first: string[] = [];
	terminal.start(
		(data) => first.push(data),
		() => {},
	);
	return { terminal, first };
}

/** Park it as the host does: hold keys, then stop the screen. */
function park(terminal: ViewerTerminal) {
	const wakes: (string | undefined)[] = [];
	terminal.sleep(() => {
		wakes.push(ambientSession());
		return Promise.resolve();
	});
	terminal.stop();
	return wakes;
}

/** Start the screen it wakes into, which reads into `read`. */
function wakeInto(terminal: ViewerTerminal, read: string[]) {
	terminal.start(
		(data) => read.push(data),
		() => {},
	);
}

describe("a parked conversation's terminal", () => {
	it("holds what its viewers type, says the first key once, and gives them all to its next screen in order", () => {
		const { terminal, first } = parkable();
		const one = terminal.attach(viewer());
		const two = terminal.attach(viewer());
		const wakes = park(terminal);

		one.input("ty");
		two.input("pe");
		one.input("d");
		expect(
			wakes,
			"the first key asked for the wake, in its conversation",
		).toEqual(["a"]);
		expect(
			terminal.isAsleep(),
			"it sleeps until its next screen takes the keys",
		).toBe(true);

		const next: string[] = [];
		wakeInto(terminal, next);
		two.input("!");
		expect(
			next,
			"the screen just started reads nothing before it is awake",
		).toEqual([]);
		terminal.awake();
		one.input(" after");

		expect(first, "the screen that parked read none of it").toEqual([]);
		// pi's stdin buffer splits what it reads into keys, so read them joined.
		expect(
			next.join(""),
			"the woken screen read every key, in the order typed",
		).toBe("typed! after");
		expect(wakes, "it asked for the wake once").toHaveLength(1);
		expect(terminal.isAsleep(), "awake, it holds nothing").toBe(false);
	});

	it("says a wake that failed, and asks again at the next key, every key still held", async () => {
		const { terminal } = parkable();
		const watching = viewer();
		const one = terminal.attach(watching);
		const refusals = ["the rollout gate said no"];
		const wakes = vi.fn(() => {
			const refused = refusals.shift();
			return refused === undefined
				? Promise.resolve()
				: Promise.reject(new Error(refused));
		});
		terminal.sleep(wakes);
		terminal.stop();

		one.input("first");
		await until("its window to say why the wake failed", () =>
			watching.write.mock.calls
				.map(([data]) => String(data))
				.join("")
				.includes(
					"Couldn't wake it: the rollout gate said no. A key tries again.",
				),
		);
		one.input(" second");
		expect(wakes, "the next key asked again").toHaveBeenCalledTimes(2);
		one.input(" third");
		expect(wakes, "a wake under way is asked once").toHaveBeenCalledTimes(2);
		const next: string[] = [];
		wakeInto(terminal, next);
		terminal.awake();

		expect(
			next.join(""),
			"the woken screen read every key, the failed wake's among them",
		).toBe("first second third");
	});

	it("drops the keys of a viewer who left before it woke", () => {
		const { terminal } = parkable();
		const one = terminal.attach(viewer());
		const two = terminal.attach(viewer());
		park(terminal);

		one.input("gone");
		two.input("kept");
		one.detach();
		const next: string[] = [];
		wakeInto(terminal, next);
		terminal.awake();

		expect(next.join(""), "only the viewer still there is read").toBe("kept");
	});

	it("cuts off a viewer who types over its bound while it wakes, leaving the other", () => {
		const { terminal } = parkable();
		const flooding = viewer();
		const one = terminal.attach(flooding);
		const two = terminal.attach(viewer());
		park(terminal);

		one.input("a".repeat(1024 * 1024 + 1));
		two.input("b");
		const next: string[] = [];
		wakeInto(terminal, next);
		terminal.awake();

		expect(
			flooding.disconnect,
			"the flooding viewer was cut off",
		).toHaveBeenCalledWith(
			"Viewer typed over 1 MiB while its conversation woke",
		);
		expect(next.join(""), "the other viewer's key was read").toBe("b");
	});

	it("parking settles a quit still asked as unanswered, and holds that viewer's next key for the wake", async () => {
		const terminal = new ViewerTerminal("a", () => {});
		terminals.push(terminal);
		const verdicts: Promise<unknown>[] = [];
		terminal.start(
			(data) => {
				if (data === "\x04") verdicts.push(terminal.confirmQuit(false));
			},
			() => {},
		);
		const asked = viewer();
		const one = terminal.attach(asked);
		// A lone viewer's quit holds at once; it's asked only while another
		// window watches.
		terminal.attach(viewer());
		one.input("\x04");
		park(terminal);

		await expect(
			verdicts.at(0),
			"the quit doesn't hold once its screen parks",
		).resolves.toEqual({ holds: false });
		one.input("y");
		const next: string[] = [];
		wakeInto(terminal, next);
		terminal.awake();

		expect(asked.disconnect, "its viewer stays").not.toHaveBeenCalled();
		expect(next.join(""), "its y is a key for the wake, not an answer").toBe(
			"y",
		);
	});

	it("closed while parked, holds and wakes nothing", () => {
		const { terminal } = parkable();
		const one = terminal.attach(viewer());
		const wakes = park(terminal);
		terminal.dispose();

		one.input("late");

		expect(wakes, "nothing asks a closed conversation to wake").toEqual([]);
		expect(terminal.isAsleep(), "a closed terminal is not parked").toBe(false);
	});
});

// On 7 December a host's restart dropped the windows viewing three
// parked conversations, each dialled again at once, and each attach
// woke its conversation as a person opening it would: three whole
// runtimes built in one fifteen seconds for nobody.
describe("a window coming back to a parked conversation", () => {
	const named = (window?: string) => ({
		...viewer(),
		...(window === undefined ? {} : { window }),
	});
	/** A window joins, and its host says it restarts as its link ends. */
	const dropped = (terminal: ViewerTerminal, window?: string) => {
		const joined = terminal.attach(named(window));
		joined.leave("restarting");
		joined.detach();
	};
	const DROPPED = Date.parse("2026-12-07T17:55:00Z");
	const clockAt = (at: number) => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(at);
	};
	afterEach(() => {
		vi.useRealTimers();
	});

	it("is one whose host said it restarts as its link ended, before the park or during it", () => {
		const { terminal } = parkable();
		dropped(terminal, "before");
		const during = terminal.attach(named("during"));
		park(terminal);
		during.leave("restarting");
		during.detach();

		expect(terminal.returning("before"), "dropped before it parked").toBe(true);
		expect(terminal.returning("during"), "dropped while it was parked").toBe(
			true,
		);
		expect(terminal.returning("other"), "a window it never saw").toBe(false);
		expect(terminal.returning(undefined), "a window naming none").toBe(false);
	});

	// Our own council and a pool room's host gate, with the client as it
	// is: it names no window and says no close, so a window opened on a
	// parked conversation after another was shut read as that one coming
	// back, and its person's ask woke nothing.
	it.each([
		["one that named itself", "w1"],
		["one naming none, as the client is", undefined],
	])(
		"is not %s whose link ended with no word, as a shut window's does",
		(_which, name) => {
			const { terminal } = parkable();
			terminal.attach(named(name)).detach();
			park(terminal);

			expect(
				terminal.returning(name),
				"a window opened on it now is its person asking",
			).toBe(false);
		},
	);

	it("is not one its person closed, whatever its host said before", () => {
		const { terminal } = parkable();
		const first = terminal.attach(named("w1"));
		const one = terminal.attach(named("w1"));
		first.leave("restarting");
		first.detach();
		one.leave("closed");
		one.detach();
		park(terminal);

		expect(
			terminal.returning("w1"),
			"its person closed it, so opening it again asks for the conversation",
		).toBe(false);
	});

	it("is not one the host let go itself, as for its person's Ctrl+Z", () => {
		const terminal = new ViewerTerminal("a", () => {});
		terminals.push(terminal);
		terminal.start(
			(data) => {
				if (data === "\x1a") terminal.suspendViewer();
			},
			() => {},
		);
		const stopping = {
			...named("w1"),
			features: ["suspend"],
			suspend: vi.fn(),
		};
		const attached = terminal.attach(stopping);
		attached.input("\x1a");
		expect(stopping.suspend, "it was let go to stop").toHaveBeenCalledOnce();
		attached.detach();
		park(terminal);

		expect(
			terminal.returning("w1"),
			"its person brings it back, which asks for the conversation",
		).toBe(false);
	});

	it("is none while the conversation runs, where a join wakes nothing", () => {
		const { terminal } = parkable();
		dropped(terminal, "w1");

		expect(terminal.returning("w1"), "nothing is parked").toBe(false);
	});

	it.each([
		["one that named itself", "w1"],
		["one naming none", undefined],
	])("is %s only inside the minute after its link ended", (_which, name) => {
		clockAt(DROPPED);
		const { terminal } = parkable();
		dropped(terminal, name);
		park(terminal);

		vi.setSystemTime(DROPPED + 60_000);
		expect(terminal.returning(name), "a minute on, to the millisecond").toBe(
			true,
		);
		vi.setSystemTime(DROPPED + 60_001);
		expect(
			terminal.returning(name),
			"past the minute, a window opened is its person asking",
		).toBe(false);
	});

	it("is one for each that dropped and no more, each join taking one", () => {
		const { terminal } = parkable();
		for (const window of [terminal.attach(named()), terminal.attach(named())]) {
			window.leave("restarting");
			window.detach();
		}
		park(terminal);

		terminal.attach(named());
		expect(terminal.returning(undefined), "the second of two").toBe(true);
		const second = terminal.attach(named());
		expect(terminal.returning(undefined), "both are here").toBe(false);
		second.leave("restarting");
		second.detach();
		expect(terminal.returning(undefined), "dropped again").toBe(true);
	});

	it("forgets one past its minute, so a stale one never stands in for a fresh one", () => {
		clockAt(DROPPED);
		const { terminal } = parkable();
		// Two windows dropped, and only one dialled again.
		for (const window of [terminal.attach(named()), terminal.attach(named())]) {
			window.leave("restarting");
			window.detach();
		}
		const stayed = terminal.attach(named());
		park(terminal);

		// Past the minute a second restart drops it, and it dials again.
		vi.setSystemTime(DROPPED + 60_001);
		stayed.leave("restarting");
		stayed.detach();
		terminal.attach(named());

		expect(
			terminal.returning(undefined),
			"the one that came back was the one that just dropped",
		).toBe(false);
	});

	it("remembers the last 32 that dropped, and no more", () => {
		const { terminal } = parkable();
		for (let n = 0; n <= 32; n += 1) dropped(terminal, `w${n}`);
		park(terminal);

		expect(terminal.returning("w0"), "the first of 33 is forgotten").toBe(
			false,
		);
		expect(terminal.returning("w1"), "the second is kept").toBe(true);
		expect(terminal.returning("w32"), "the last is kept").toBe(true);
	});
});
