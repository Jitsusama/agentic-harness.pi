import { afterEach, describe, expect, it } from "vitest";
import {
	createPutOff,
	createReloadHold,
	HOLD_FOR_RELOAD_MS,
	HOLD_FOR_TURN_MS,
	MOMENT_GAP_MS,
} from "../../../../lib/internal/reload/hold.ts";
import { reloadSlot } from "../../../../lib/internal/reload/slot.ts";

afterEach(() => {
	const slot = reloadSlot();
	slot.request = undefined;
	slot.reloading = undefined;
	slot.awaitingTurn = undefined;
	slot.turnOwed = undefined;
});

/** A hold read on a clock the test moves, every second as the outbox looks. */
function clocked() {
	let at = 1_000_000;
	const hold = createReloadHold(() => at);
	return {
		hold,
		later(ms: number) {
			at += ms;
			return hold();
		},
	};
}

describe("a delivery held for a waiting reload", () => {
	it("goes at once when no reload is asked for", () => {
		expect(clocked().hold(), "nothing is held with no reload asked for").toBe(
			false,
		);
	});

	it("waits while a reload is asked for, then goes once its moment has passed", () => {
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { hold, later } = clocked();

		expect(hold(), "a delivery is held once a reload is asked for").toBe(true);
		let held = 0;
		while (later(1_000)) held += 1;

		expect(held).toBe(HOLD_FOR_RELOAD_MS / 1_000 - 1);
	});

	it("goes once the reload is under way, which carries it over", () => {
		const slot = reloadSlot();
		slot.request = { reason: "asked", by: "agent" };
		const { hold } = clocked();
		expect(hold(), "a delivery is held once a reload is asked for").toBe(true);

		slot.reloading = true;

		expect(hold(), "a delivery goes once the reload is under way").toBe(false);
	});

	it("starts a moment afresh where the reload stopped waiting in between", () => {
		const slot = reloadSlot();
		slot.request = { reason: "asked", by: "agent" };
		const { hold, later } = clocked();
		hold();
		for (let second = 0; second < 8; second += 1) later(1_000);
		slot.request = undefined;
		later(1_000);

		slot.request = { reason: "asked again", by: "agent" };
		let held = 0;
		while (later(1_000)) held += 1;

		expect(held).toBe(HOLD_FOR_RELOAD_MS / 1_000);
	});

	it("takes each free moment afresh, so a long run never spends the hold", () => {
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { hold, later } = clocked();
		expect(hold(), "a delivery is held once a reload is asked for").toBe(true);
		let spent = false;
		while (!spent) spent = !later(1_000);

		// The outbox stops asking while a run goes, here for 20 minutes.
		expect(
			later(20 * 60_000),
			"a look after a 20 minute gap is held afresh",
		).toBe(true);
		expect(
			later(MOMENT_GAP_MS),
			"a look MOMENT_GAP_MS after that is held afresh too",
		).toBe(true);
	});
});

describe("a delivery held while the session's reload waits its turn in the machine's line", () => {
	it("waits while the turn is another session's, then goes once that hold has passed", () => {
		reloadSlot().awaitingTurn = true;
		const { hold, later } = clocked();

		expect(hold(), "a delivery is held while the reload waits its turn").toBe(
			true,
		);
		let held = 0;
		while (later(1_000)) held += 1;

		expect(held).toBe(HOLD_FOR_TURN_MS / 1_000 - 1);
	});

	it("waits the reload's own moment more once its turn has come and it is asked for", () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		const { hold, later } = clocked();
		hold();
		for (let second = 0; second < 25; second += 1) later(1_000);

		slot.awaitingTurn = undefined;
		slot.request = { reason: "the install moved", by: "self" };
		let held = 0;
		while (later(1_000)) held += 1;

		expect(held).toBe(HOLD_FOR_RELOAD_MS / 1_000);
	});

	it("goes once the reload is under way, whatever the line still says", () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		const { hold } = clocked();
		expect(hold(), "a delivery is held while the reload waits its turn").toBe(
			true,
		);

		slot.reloading = true;

		expect(hold(), "a delivery goes once the reload is under way").toBe(false);
	});

	it("counts the reload's own moment from the ask that follows a wait back in the line", () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		const { hold, later } = clocked();
		hold();
		for (let second = 0; second < 5; second += 1) later(1_000);
		slot.awaitingTurn = undefined;
		slot.request = { reason: "the install moved", by: "self" };
		for (let second = 0; second < 3; second += 1) later(1_000);
		// Its reload was called off, and the turn is another session's again.
		slot.request = undefined;
		slot.awaitingTurn = true;
		for (let second = 0; second < 12; second += 1) later(1_000);

		slot.awaitingTurn = undefined;
		slot.request = { reason: "the install moved", by: "self" };
		let held = 0;
		while (later(1_000)) held += 1;

		expect(held).toBe(HOLD_FOR_RELOAD_MS / 1_000);
	});

	it("holds no longer than both holds together from its first ask", () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		const { hold, later } = clocked();
		hold();
		// Asked every second past the line's hold, which holds nothing by then.
		for (let second = 0; second < 35; second += 1) later(1_000);

		slot.awaitingTurn = undefined;
		slot.request = { reason: "the install moved", by: "self" };
		let held = 0;
		while (later(1_000)) held += 1;

		expect(held).toBe((HOLD_FOR_TURN_MS + HOLD_FOR_RELOAD_MS) / 1_000 - 36);
	});

	it("holds no longer than one hold where the clock is set back as it holds", () => {
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { hold, later } = clocked();
		hold();

		// An hour back, as a clock corrected under a machine that slept.
		expect(later(-3_600_000), "just after the clock went back").toBe(true);
		let held = 0;
		while (later(1_000) && held < 100) held += 1;

		expect(held).toBe(HOLD_FOR_RELOAD_MS / 1_000 - 1);
	});

	it("goes at once where the session waits for no turn", () => {
		reloadSlot().awaitingTurn = undefined;

		expect(clocked().hold(), "nothing is held with no turn waited for").toBe(
			false,
		);
	});
});

/**
 * A session's put-off turns on a clock the test moves, with the timers
 * it armed run as their time comes.
 */
function puttingOff() {
	const began = 1_000_000;
	let at = began;
	let idle = true;
	let stale = false;
	let refuses = false;
	const timers: { at: number; due: () => void; off: boolean }[] = [];
	const started: number[] = [];
	let armed = 0;
	const putOff = createPutOff({
		now: () => at,
		idle: () => {
			if (stale) throw new Error("this context is stale");
			return idle;
		},
		start: () => {
			if (refuses) throw new Error("this pi is stale");
			started.push(at - began);
		},
		after: (ms, due) => {
			armed += 1;
			const timer = { at: at + ms, due, off: false };
			timers.push(timer);
			return () => {
				timer.off = true;
			};
		},
	});
	return {
		putOff,
		started,
		/** How many clocks were armed so far. */
		armed: () => armed,
		busy: () => {
			idle = false;
		},
		rests: () => {
			idle = true;
		},
		replaced: () => {
			stale = true;
		},
		/** pi refuses the turn's start, as a stale one does. */
		refusesStart: () => {
			refuses = true;
		},
		/** Move the clock on, a second at a time, running what comes due. */
		pass(ms: number) {
			for (let step = 0; step < ms / 1_000; step += 1) {
				at += 1_000;
				for (const timer of timers.splice(0)) {
					if (timer.off) continue;
					if (timer.at <= at) timer.due();
					else timers.push(timer);
				}
			}
		},
	};
}

describe("a turn put off for a waiting reload", () => {
	it("is not put off where no reload waits", () => {
		const { putOff, started, pass } = puttingOff();

		expect(putOff.put(), "a turn with no reload waiting").toBe(false);
		pass(60_000);

		expect(started).toEqual([]);
		expect(reloadSlot().turnOwed, "and none is owed").toBeUndefined();
	});

	it("is owed to the reload's landing, and starts itself once the hold has passed with none", () => {
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { putOff, started, pass } = puttingOff();

		expect(putOff.put(), "a turn with a reload waiting").toBe(true);
		expect(reloadSlot()).toMatchObject({ turnOwed: true });
		pass(60_000);

		expect(started).toEqual([HOLD_FOR_RELOAD_MS]);
		expect(
			reloadSlot().turnOwed,
			"taken by the turn it started",
		).toBeUndefined();
	});

	it("is put off while the reload waits its turn in the machine's line, for that hold", () => {
		reloadSlot().awaitingTurn = true;
		const { putOff, started, pass } = puttingOff();

		expect(putOff.put(), "a turn with the reload waiting in line").toBe(true);
		pass(60_000);

		expect(started).toEqual([HOLD_FOR_TURN_MS]);
	});

	it("waits the reload's own moment more once its turn in the line has come", () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		pass(HOLD_FOR_TURN_MS - 1_000);

		slot.awaitingTurn = undefined;
		slot.request = { reason: "the install moved", by: "self" };
		pass(60_000);

		expect(started).toEqual([HOLD_FOR_TURN_MS + HOLD_FOR_RELOAD_MS]);
	});

	it("looks again within the reload's own moment, so a wait in the line that ends early isn't sat out", () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		pass(5_000);

		// The line's turn went to a session that needs no reload after all.
		slot.awaitingTurn = undefined;
		pass(60_000);

		expect(started).toEqual([HOLD_FOR_RELOAD_MS]);
	});

	it("arms one clock for every delivery put off in a moment", () => {
		reloadSlot().awaitingTurn = true;
		const { putOff, armed, pass } = puttingOff();
		putOff.put();
		pass(3_000);

		putOff.put();
		putOff.put();

		expect(armed()).toBe(1);
	});

	it("starts nothing where the turn was taken before the hold passed", () => {
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		const { putOff, started, pass } = puttingOff();
		putOff.put();

		// Taken as a landing takes it, by a runtime this one outlived.
		slot.turnOwed = undefined;
		pass(60_000);

		expect(started).toEqual([]);
	});

	it("leaves a turn owed before the reload got under way to its landing, when a delivery comes as it runs", () => {
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		const { putOff } = puttingOff();
		putOff.put();

		slot.reloading = true;
		putOff.put();

		expect(slot).toMatchObject({ turnOwed: true });
	});

	it("holds a delivery whole long after a run, whose clock the run called off", () => {
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		pass(2_000);
		putOff.ran();
		pass(13_000);

		expect(putOff.put(), "a delivery long after the run").toBe(true);
		pass(60_000);

		expect(started).toEqual([15_000 + HOLD_FOR_RELOAD_MS]);
	});

	it("starts one turn for every delivery put off, on the first one's clock", () => {
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		pass(7_000);

		expect(putOff.put(), "a second delivery, seven seconds on").toBe(true);
		pass(60_000);

		expect(started).toEqual([HOLD_FOR_RELOAD_MS]);
	});

	it("starts nothing after a run that began some other way, which read what was put off", () => {
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		pass(2_000);

		putOff.ran();
		pass(60_000);

		expect(started).toEqual([]);
		expect(reloadSlot().turnOwed, "the run took the turn").toBeUndefined();
	});

	it("holds a delivery afresh after a run, not on a clock armed before it", () => {
		// The second the reload needs comes after the run: a clock armed
		// before it would fire inside that second.
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		pass(2_000);
		putOff.ran();
		pass(7_000);

		expect(putOff.put(), "a delivery as the run ends").toBe(true);
		pass(60_000);

		expect(started).toEqual([9_000 + HOLD_FOR_RELOAD_MS]);
	});

	it("waits out what leaves pi unrested with no run begun, as a compaction does, and starts the turn once it rests", () => {
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { putOff, started, busy, rests, pass } = puttingOff();
		putOff.put();

		// No run began, or it would have called this clock off.
		busy();
		pass(60_000);
		expect(started, "while pi is not at rest").toEqual([]);
		expect(reloadSlot()).toMatchObject({ turnOwed: true });

		rests();
		pass(HOLD_FOR_RELOAD_MS);
		expect(started, "once pi rests").toHaveLength(1);
		expect(reloadSlot().turnOwed, "the turn it started").toBeUndefined();
	});

	it("puts nothing off for a delivery that reaches a run under way, which reads it", () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		const { putOff, armed, busy } = puttingOff();

		busy();

		expect(putOff.put(), "a delivery steered into a run").toBe(false);
		expect(slot.turnOwed, "a turn owed for it").toBeUndefined();
		expect(armed(), "clocks armed for it").toBe(0);
	});

	it("puts nothing off from a runtime a reload replaced, whose own delivery it is", () => {
		reloadSlot().awaitingTurn = true;
		const { putOff, replaced } = puttingOff();

		replaced();

		expect(putOff.put(), "a delivery from a stale runtime").toBe(false);
		expect(reloadSlot().turnOwed, "a turn owed for it").toBeUndefined();
	});

	it("leaves the turn owed to the landing where pi refuses its start, as a stale one does", () => {
		reloadSlot().awaitingTurn = true;
		const { putOff, started, refusesStart, pass } = puttingOff();
		putOff.put();

		refusesStart();
		pass(60_000);

		expect(started).toEqual([]);
		expect(reloadSlot()).toMatchObject({ turnOwed: true });
	});

	it("holds a delivery afresh once a hold has passed and started its turn, the reload still in the line", () => {
		reloadSlot().awaitingTurn = true;
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		pass(HOLD_FOR_TURN_MS);
		expect(started, "the turn the passed hold started").toHaveLength(1);

		expect(putOff.put(), "the next delivery").toBe(true);
	});

	it("holds a delivery afresh once a hold has passed with its turn taken by a landing", () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		// As the landing does, in the runtime it starts.
		slot.turnOwed = undefined;
		pass(HOLD_FOR_TURN_MS);
		expect(started, "turns the passed hold started").toEqual([]);

		expect(putOff.put(), "the next delivery").toBe(true);
	});

	it("leaves the turn to the landing while the reload is under way", () => {
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		const { putOff, started, pass } = puttingOff();
		putOff.put();

		slot.reloading = true;
		pass(60_000);

		expect(started).toEqual([]);
		expect(slot).toMatchObject({ turnOwed: true });
	});

	it("starts the turn itself where the reload under way never landed", () => {
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		slot.reloading = true;
		pass(25_000);

		slot.reloading = undefined;
		slot.request = undefined;
		pass(60_000);

		expect(started).toHaveLength(1);
	});

	it("starts nothing from a runtime the reload replaced, whose landing took the turn", () => {
		reloadSlot().request = { reason: "the install moved", by: "self" };
		const { putOff, started, replaced, pass } = puttingOff();
		putOff.put();

		replaced();
		pass(60_000);

		expect(started).toEqual([]);
		expect(reloadSlot()).toMatchObject({ turnOwed: true });
	});

	it("puts nothing off once the reload is under way, which carries the delivery over", () => {
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		slot.reloading = true;
		const { putOff } = puttingOff();

		expect(putOff.put(), "a turn as the reload runs").toBe(false);
	});

	it("lets a delivery past the hold start its own turn, which is the one owed", () => {
		const slot = reloadSlot();
		slot.awaitingTurn = true;
		const { putOff, started, pass } = puttingOff();
		putOff.put();
		pass(5_000);

		// The line's turn went to a session that needs no reload after all.
		slot.awaitingTurn = undefined;
		expect(putOff.put(), "a delivery with no reload waiting").toBe(false);
		pass(60_000);

		expect(started).toEqual([]);
		expect(slot.turnOwed, "its own turn reads them all").toBeUndefined();
	});
});
