import { beforeEach, describe, expect, it } from "vitest";
import {
	awayGoal,
	backHereAlone,
	calledAway,
	comeBack,
	decide,
	fingerprintOf,
	goAway,
	hereAloneFrom,
	hold,
	isAway,
	onAwayChange,
	planProgress,
	resetAway,
	restore,
	runBegan,
	sawTyping,
	setProgressSource,
	snapshot,
	takeBackHeld,
	typedSince,
} from "../../../../lib/internal/away/state.ts";

beforeEach(() => {
	resetAway();
});

describe("an absence", () => {
	it("starts once and ends with what waited", () => {
		expect(
			goAway("finish the plan", new Date("2026-10-12T22:00:00Z")),
			"going away when present starts an absence",
		).toBe(true);
		expect(isAway(), "the person is away once they have gone").toBe(true);

		hold({ guard: "slack", title: "Send", body: "hi" });
		decide({ question: "Which?", answer: "a", by: "recommendation" });
		const back = comeBack();

		expect(isAway(), "the person is back once they come back").toBe(false);
		expect(back?.since).toBe("2026-10-12T22:00:00.000Z");
		expect(back?.goal).toBe("finish the plan");
		expect(back?.held.map((h) => [h.id, h.title])).toEqual([[1, "Send"]]);
		expect(back?.decided.map((d) => d.answer)).toEqual(["a"]);
		expect(comeBack()).toBeUndefined();
	});

	it("takes a goal said again as the newer one, without starting over", () => {
		goAway("first");
		hold({ guard: "slack", title: "Send" });

		expect(
			goAway("second"),
			"going away while already away starts no new absence",
		).toBe(false);
		expect(awayGoal()).toBe("second");
		expect(snapshot().held).toHaveLength(1);
	});

	it("marks a goal said in the session, and none that was only taken", () => {
		goAway("taken from the machine's word");
		const taken = snapshot().goalSaid;
		comeBack();
		goAway("said here", new Date(), true);

		expect(taken, "a goal taken carries no mark").toBeUndefined();
		expect(snapshot().goalSaid, "the goal said here is marked").toBe(true);
	});

	it("marks an absence the person said here, with a goal or none", () => {
		goAway(undefined, new Date(), true);
		const bare = snapshot().saidHere;
		comeBack();
		goAway("said here", new Date(), true);

		expect(bare, "a leave said with no goal is theirs too").toBe(true);
		expect(snapshot().saidHere, "one said with a goal is theirs").toBe(true);
	});

	it("marks no absence that was taken from a word said elsewhere", () => {
		goAway("taken from the machine's word");

		expect(snapshot().saidHere).toBeUndefined();
	});

	it("marks an absence under way as theirs once they say it here", () => {
		goAway(undefined, new Date("2026-12-10T03:00:00Z"));

		goAway(undefined, new Date(), true);

		expect(snapshot().saidHere, "said here since").toBe(true);
		expect(snapshot().since, "it began when it began").toBe(
			"2026-12-10T03:00:00.000Z",
		);
	});

	it("takes the mark off as the absence ends, and keeps it through a restore", () => {
		goAway(undefined, new Date(), true);
		const kept = snapshot();
		comeBack();
		const ended = snapshot().saidHere;
		goAway("taken from the machine's word");
		const next = snapshot().saidHere;

		restore(kept);

		expect(ended, "no absence, no mark").toBeUndefined();
		expect(next, "the next absence is not theirs for it").toBeUndefined();
		expect(snapshot().saidHere, "a reload keeps whose it was").toBe(true);
	});

	it("marks a goal that was only taken once the same words are said here", () => {
		goAway("the same words");

		goAway("the same words", new Date(), true);

		expect(snapshot().goalSaid, "the goal said here is marked").toBe(true);
	});

	it("takes the mark off where a goal taken replaces one said here", () => {
		goAway("said here", new Date(), true);

		goAway("taken from the machine's word");

		expect(snapshot().goal).toBe("taken from the machine's word");
		expect(snapshot().goalSaid).toBeUndefined();
	});

	it("keeps the mark where the same goal is taken again", () => {
		goAway("said here", new Date(), true);

		goAway("said here");

		expect(snapshot().goalSaid, "the goal said here is marked").toBe(true);
	});

	it("tells nobody of a goal said here again that was marked already", () => {
		goAway("said here", new Date(), true);
		let told = 0;
		const stop = onAwayChange(() => {
			told += 1;
		});

		goAway("said here", new Date(), true);
		stop();

		expect(told).toBe(0);
	});

	it("marks no absence that has no goal, and none once it has ended", () => {
		goAway(undefined, new Date(), true);
		const none = snapshot().goalSaid;
		goAway("said here", new Date(), true);
		comeBack();
		const ended = snapshot().goalSaid;
		goAway();

		expect(none, "no goal, no mark").toBeUndefined();
		expect(ended, "an ended absence keeps no mark").toBeUndefined();
		expect(
			snapshot().goalSaid,
			"the next absence starts unmarked",
		).toBeUndefined();
	});

	it("restores the mark with its goal, and reads anything else as no mark", () => {
		restore({
			since: "2026-12-07T17:00:00.000Z",
			goal: "said here",
			goalSaid: true,
			held: [],
			decided: [],
		});
		const marked = snapshot().goalSaid;
		restore({
			since: "2026-12-07T17:00:00.000Z",
			goal: "from before the mark",
			held: [],
			decided: [],
		});
		const unmarked = snapshot().goalSaid;
		restore({
			since: "2026-12-07T17:00:00.000Z",
			goalSaid: true,
			held: [],
			decided: [],
		});

		expect(marked, "the mark comes back with its goal").toBe(true);
		expect(unmarked).toBeUndefined();
		expect(
			snapshot().goalSaid,
			"a mark with no goal marks nothing",
		).toBeUndefined();
	});

	it("starts the next absence with nothing held", () => {
		goAway();
		hold({ guard: "slack", title: "Send" });
		comeBack();
		goAway();

		expect(hold({ guard: "slack", title: "Other" }).id).toBe(1);
	});

	// A hold stood until the person came back, which on a cloud room
	// nobody does (OA18TQ 8765ffc9, 4 December).
	it("takes back a call no longer wanted, by its number, and numbers the next past those standing", () => {
		goAway();
		hold({ guard: "slack", title: "Send" });
		const second = hold({ guard: "slack", title: "Other" });

		expect(takeBackHeld(1)?.title).toBe("Send");
		expect(takeBackHeld(1), "no call goes by it now").toBeUndefined();

		expect(snapshot().held).toEqual([second]);
		expect(hold({ guard: "slack", title: "Third" }).id).toBe(3);
	});

	// Numbered by those standing, the next hold took the number just
	// taken back, and a take-back said twice removed a call still wanted.
	it("never gives a taken-back number to another call, through a restart too", () => {
		goAway();
		hold({ guard: "slack", title: "Send" });
		takeBackHeld(1);
		const saved = snapshot();
		resetAway();
		restore(saved);

		const next = hold({ guard: "slack", title: "Other" });

		expect(next.id).toBe(2);
		expect(takeBackHeld(1), "the old number names nothing").toBeUndefined();
		expect(snapshot().held).toEqual([next]);
	});

	it("holds again, under a new number, a call taken back and made again", () => {
		goAway();
		hold({ guard: "slack", title: "Send", body: "hi" });
		takeBackHeld(1);

		expect(hold({ guard: "slack", title: "Send", body: "hi" }).id).toBe(2);
		expect(snapshot().held).toHaveLength(1);
	});

	// A gate held the call for the person's eyes: taking it back must
	// not take it out of what they are told on their return.
	it("keeps a taken-back call among what was decided without the person", () => {
		goAway();
		hold({ guard: "cloud", title: "Production Cloud Change" });
		takeBackHeld(1, new Date("2026-12-04T23:50:00Z"));

		expect(comeBack()).toMatchObject({
			held: [],
			decided: [
				{
					question: "Held call #1, Production Cloud Change (cloud)",
					answer: "taken back as no longer wanted; it was not made",
					by: "model",
					at: "2026-12-04T23:50:00.000Z",
				},
			],
		});
	});

	it("holds the same call once", () => {
		goAway();
		const first = hold({ guard: "slack", title: "Send", body: "hi" });
		const again = hold({ guard: "slack", title: "Send", body: "hi" });

		expect(again.id).toBe(first.id);
		expect(snapshot().held).toHaveLength(1);
	});
});

describe("fingerprints", () => {
	it("tell calls apart by guard, title and body", () => {
		const base = fingerprintOf("slack", "Send", "hi");

		expect(fingerprintOf("google", "Send", "hi")).not.toBe(base);
		expect(fingerprintOf("slack", "Reply", "hi")).not.toBe(base);
		expect(fingerprintOf("slack", "Send", "bye")).not.toBe(base);
		expect(fingerprintOf("slack", "Send")).toBe(
			fingerprintOf("slack", "Send", ""),
		);
	});
});

describe("plan progress", () => {
	it("comes from whoever registered it, and is absent otherwise", () => {
		expect(planProgress()).toBeUndefined();

		setProgressSource(() => ({ document: "PLAN-1", done: 1, total: 3 }));

		expect(planProgress()).toEqual({ document: "PLAN-1", done: 1, total: 3 });
	});

	it("is absent when the source throws", () => {
		setProgressSource(() => {
			throw new Error("stale");
		});

		expect(planProgress()).toBeUndefined();
	});
});

describe("persistence", () => {
	it("survives a snapshot and restore", () => {
		goAway("asleep");
		hold({ guard: "slack", title: "Send", body: "hi" });
		const saved = snapshot();
		resetAway();

		restore(saved);

		expect(isAway(), "the restored snapshot is still away").toBe(true);
		expect(snapshot()).toEqual(saved);
	});

	it("keeps the absence a session came back from alone", () => {
		goAway("asleep", new Date("2026-11-30T05:00:00Z"));
		backHereAlone("2026-11-30T04:00:00.000Z");
		comeBack();
		const saved = snapshot();
		resetAway();

		restore(saved);

		expect(
			hereAloneFrom(),
			"the machine's absence, not this session's own",
		).toBe("2026-11-30T04:00:00.000Z");
		goAway("again");
		expect(hereAloneFrom(), "a fresh leave forgets it").toBeUndefined();
	});

	it("tells whether the person typed since a moment", () => {
		expect(typedSince("2026-11-30T05:00:00.000Z"), "nothing typed yet").toBe(
			false,
		);

		sawTyping(new Date("2026-11-30T06:00:00Z"));

		expect(
			typedSince("2026-11-30T05:00:00.000Z"),
			"typed after the moment",
		).toBe(true);
		expect(typedSince("2026-11-30T06:00:00.000Z"), "the leaving line").toBe(
			false,
		);
		expect(
			typedSince("2026-11-30T07:00:00.000Z"),
			"typed before the moment",
		).toBe(false);
	});

	// A restart must still know the person typed in the session they came
	// back to, or saying they are back is refused there.
	it("keeps when the person typed across a restore", () => {
		sawTyping(new Date("2026-11-30T06:00:00Z"));
		const saved = snapshot();
		resetAway();

		restore(saved);

		expect(
			typedSince("2026-11-30T05:00:00.000Z"),
			"a restore keeps the typing",
		).toBe(true);
	});

	it("keeps a line typed since the save through a reload's restore", () => {
		sawTyping(new Date("2026-11-30T06:00:00Z"));
		const saved = snapshot();
		sawTyping(new Date("2026-11-30T08:00:00Z"));

		restore(saved);

		expect(
			typedSince("2026-11-30T07:00:00.000Z"),
			"a reload's restore keeps the line typed since the save",
		).toBe(true);
	});

	it("takes a saved line later than the one in memory", () => {
		sawTyping(new Date("2026-11-30T08:00:00Z"));
		const saved = snapshot();
		sawTyping(new Date("2026-11-30T06:00:00Z"));

		restore(saved);

		expect(
			typedSince("2026-11-30T07:00:00.000Z"),
			"the later saved line wins",
		).toBe(true);
	});

	// A clock set back, or a session carried from a machine ahead, leaves a
	// time to come, which would open the return for a later absence.
	it("takes a typed line over a kept time ahead of the clock", () => {
		sawTyping(new Date("2099-01-01T00:00:00Z"));
		const line = new Date(Date.now() - 60_000);

		sawTyping(line);

		expect(
			typedSince(new Date(Date.now() - 30_000).toISOString()),
			"typing lowers a time to come",
		).toBe(false);
		expect(
			typedSince(new Date(line.getTime() - 1).toISOString()),
			"typing seen since just before the line",
		).toBe(true);
	});

	it("reads a kept time ahead of the clock as no line typed", () => {
		sawTyping(new Date("2099-01-01T00:00:00Z"));

		expect(
			typedSince(new Date(Date.now() - 60_000).toISOString()),
			"a time to come opens no return before anything writes again",
		).toBe(false);
	});

	it("takes a saved time ahead of the clock as no line typed", () => {
		sawTyping(new Date("2099-01-01T00:00:00Z"));
		const saved = snapshot();
		resetAway();

		restore(saved);

		expect(
			typedSince(new Date().toISOString()),
			"a carried time to come opens nothing",
		).toBe(false);
	});

	// The later of the two would keep the time to come over a line he
	// really typed since the save, and refuse the return it opens.
	it("keeps a line typed since the save over a saved time ahead", () => {
		sawTyping(new Date("2099-01-01T00:00:00Z"));
		const saved = snapshot();
		resetAway();
		const line = new Date(Date.now() - 60_000);
		sawTyping(line);

		restore(saved);

		expect(
			typedSince(new Date(line.getTime() - 1).toISOString()),
			"the line typed since still opens the return",
		).toBe(true);
	});

	it("tells listeners about every change, and survives one that throws", () => {
		const seen: boolean[] = [];
		const disposeBroken = onAwayChange(() => {
			throw new Error("stale pi");
		});
		const dispose = onAwayChange((now) => seen.push(now.since !== undefined));

		goAway();
		comeBack();
		dispose();
		disposeBroken();
		goAway();

		expect(seen).toEqual([true, false]);
	});
});

describe("an absence a call began", () => {
	/** The model's call saying they left, as the away tool makes it. */
	const call = (): void => calledAway(goAway("carry on", new Date(), true));

	it("is nobody's in a run no line of the person's began or joined", () => {
		runBegan();
		call();

		expect(snapshot().unbidden, "no line was in the run").toBe(true);
	});

	it("is theirs in a run a line of theirs began, and in one a line joined", () => {
		sawTyping();
		runBegan();
		call();
		const began = snapshot().unbidden;
		comeBack();
		runBegan();
		sawTyping();
		call();

		expect(began, "their line began the run").toBe(undefined);
		expect(snapshot().unbidden, "their line joined the run").toBe(undefined);
	});

	it("is theirs where no run is known of, and where they said it by command", () => {
		call();
		const unknown = snapshot().unbidden;
		comeBack();
		runBegan();
		goAway("carry on", new Date(), true);

		expect(unknown, "nothing is known of the run").toBe(undefined);
		expect(snapshot().unbidden, "a command is their own word").toBe(undefined);
	});

	it("counts a line for one run alone", () => {
		sawTyping();
		runBegan();
		runBegan();
		call();

		expect(snapshot().unbidden, "the second run had no line").toBe(true);
	});

	it("stays nobody's through a call in a later run with no line, and becomes theirs in one with a line", () => {
		runBegan();
		call();
		runBegan();
		call();
		const still = snapshot().unbidden;
		sawTyping();
		runBegan();
		call();

		expect(still, "a second call with no line changes nothing").toBe(true);
		expect(snapshot().unbidden, "they said it again").toBe(undefined);
	});

	it("is kept by a snapshot, forgotten with the absence, and marks none that is over", () => {
		runBegan();
		call();
		const saved = snapshot();
		comeBack();
		const ended = snapshot().unbidden;
		calledAway(true);
		const none = snapshot().unbidden;
		restore(saved);
		const restored = snapshot().unbidden;
		restore({ held: [], decided: [], unbidden: true });

		expect(ended, "the mark outlived its absence").toBe(undefined);
		expect(none, "no absence is under way to mark").toBe(undefined);
		expect(restored, "a reload keeps how it began").toBe(true);
		expect(snapshot().unbidden, "a mark with no absence").toBe(undefined);
	});
});
