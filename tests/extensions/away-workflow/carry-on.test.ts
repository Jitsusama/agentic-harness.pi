import { describe, expect, it } from "vitest";
import {
	askedNotice,
	carryOnText,
	endsAsking,
	freshCarryOn,
	shouldWait,
	takeBackOnNothingLeft,
} from "../../../extensions/away-workflow/carry-on.ts";
import {
	MAX_NUDGES,
	type RunSummary,
} from "../../../extensions/away-workflow/keep-going.ts";

const open = { document: "PLAN-9", done: 1, total: 4, next: "Docs" };

function ran(lastText: string, toolCalls = 1): RunSummary {
	return { lastText, toolCalls, aborted: false };
}

describe("shouldWait", () => {
	it("waits after a run that left a plan in build open", () => {
		expect(
			shouldWait(ran("Merged the first piece."), open, freshCarryOn()),
			"a run that leaves a plan open waits",
		).toBe(true);
	});

	it("does not wait without an open plan", () => {
		const memory = freshCarryOn();
		expect(
			shouldWait(ran("Here you go."), undefined, memory),
			"no plan at all",
		).toBe(false);
		expect(
			shouldWait(ran("All of it."), { ...open, done: 4 }, memory),
			"a plan with every item done",
		).toBe(false);
	});

	it("lets a run that said Done or Blocked rest", () => {
		const memory = freshCarryOn();
		expect(
			shouldWait(ran("Done: all shipped."), open, memory),
			"a run that said Done:",
		).toBe(false);
		expect(
			shouldWait(ran("Blocked: needs your OTP."), open, memory),
			"a run that said Blocked:",
		).toBe(false);
	});

	it("does not wait after a run the person stopped", () => {
		expect(
			shouldWait({ ...ran("Half"), aborted: true }, open, freshCarryOn()),
			"a run the person stopped",
		).toBe(false);
	});

	it("never carries on a reply that only talked, such as agreeing to wait", () => {
		expect(
			shouldWait(ran("Holding.", 0), open, freshCarryOn()),
			"a run with no tool calls",
		).toBe(false);
	});

	it("stops after as many carry-ons as away mode allows nudges", () => {
		const memory = freshCarryOn();
		memory.carried = MAX_NUDGES;
		expect(
			shouldWait(ran("Next piece."), open, memory),
			`a run after ${MAX_NUDGES} carry-ons`,
		).toBe(false);
	});
});

describe("what the session is told", () => {
	it("names the plan's next item", () => {
		const text = carryOnText(open, false);
		expect(text).toContain(
			"Nobody has answered for 10 minutes, and PLAN-9 has 3 open items. Next: Docs",
		);
		expect(text).toContain("If the user asked you to stop or wait");
		expect(text).toContain(
			"`Done:`, `Blocked:` naming what needs the user, or `Waiting:`",
		);
	});

	it("lets a later question reach the person once one is taken back", () => {
		// Round 000012, A: the latch stayed set, so a new question in the
		// same stretch never reached the desktop.
		const memory = freshCarryOn();
		const settled: string[] = [];
		const wanting = {
			say: () => {},
			takeBack: (kind: string) => settled.push(kind),
			standing: () => ({ said: "Shall I merge?" }),
		};
		askedNotice("PLAN-9", "Shall I merge?", memory);

		const taken = takeBackOnNothingLeft(
			"Took it.\n\nWaiting: #12.",
			wanting,
			memory,
		);

		expect(settled).toEqual(["question"]);
		expect(taken, "an ending is its own record").toBeUndefined();
		expect(askedNotice("PLAN-9", "Shall I deploy?", memory)).toBeDefined();
	});

	it("answers with the question a Needs you: nothing line took back", () => {
		const memory = freshCarryOn();
		const settled: string[] = [];
		const wanting = {
			say: () => {},
			takeBack: (kind: string) => settled.push(kind),
			standing: () => ({ said: "Shall I merge?" }),
		};
		askedNotice("PLAN-9", "Shall I merge?", memory);

		const taken = takeBackOnNothingLeft(
			"A peer merged it.\n\nNeeds you: nothing, a peer merged it.",
			wanting,
			memory,
		);

		expect(settled).toEqual(["question"]);
		expect(taken).toEqual({
			asked: "Shall I merge?",
			by: "Needs you: nothing, a peer merged it.",
		});
		expect(askedNotice("PLAN-9", "Shall I deploy?", memory)).toBeDefined();
	});

	// The session asked nothing: the row says a reply answered them
	// unseen, which the model cannot know stands.
	it("takes back no unseen answer by a Needs you: nothing line", () => {
		const memory = freshCarryOn();
		const settled: string[] = [];
		const wanting = {
			say: () => {},
			takeBack: (kind: string) => settled.push(kind),
			standing: () =>
				({ said: "Answered you: green.", answered: true }) as const,
		};

		const taken = takeBackOnNothingLeft(
			"Told the peer.\n\nNeeds you: nothing",
			wanting,
			memory,
		);
		expect(settled, "left to the window that shows it").toEqual([]);
		expect(taken).toBeUndefined();

		takeBackOnNothingLeft("Done: all of it.", wanting, memory);
		expect(settled, "an ending still ends it").toEqual(["question"]);
	});

	it("takes nothing back, and says nothing, where no question stands", () => {
		const memory = freshCarryOn();
		const wanting = {
			say: () => {},
			takeBack: () => {},
			standing: () => undefined,
		};

		expect(
			takeBackOnNothingLeft("Read it.\n\nNeeds you: nothing", wanting, memory),
		).toBeUndefined();
		expect(
			takeBackOnNothingLeft(
				"Read it.\n\nNeeds you: nothing else",
				wanting,
				memory,
			),
		).toBeUndefined();
	});

	it("keeps a question standing and carries on with the rest", () => {
		expect(carryOnText(open, true)).toContain(
			"Your question stands for the user, who has been reached at their desktop.",
		);
		expect(
			carryOnText(open, true),
			"a Waiting: line would take a standing question back",
		).toContain("it still needs their answer, end with `Blocked:`");
	});

	// The carry-on is where a run closes on what it could do with its
	// question still out: it names every line that would take it back.
	it("tells a run under a standing question each line that takes it back", () => {
		const text = carryOnText(open, true);

		expect(text).toContain(
			"a `Done:` or `Waiting:` line takes the question back, and so does a last line `Needs you: nothing`",
		);
		expect(text).toContain(
			"write none of the three while it still needs their answer",
		);
	});
});

describe("a question left unanswered", () => {
	it("is read from what the reply ends on, or its mark", () => {
		expect(
			endsAsking("Built it.\n\nShall I merge it?\n"),
			"a last line ending in a question mark",
		).toBe(true);
		expect(
			endsAsking("Plan ready.\n\nNeeds you: say go, and I'll deploy."),
			"a marked line with no question mark",
		).toBe(true);
		expect(
			endsAsking("Which?\n\n1. Tonight\n2. The window"),
			"a question over its choices",
		).toBe(true);
		expect(
			endsAsking("Is it? Yes.\nMerged."),
			"a question answered on its own line, further up",
		).toBe(false);
		expect(endsAsking(""), "an empty reply").toBe(false);
	});

	it("is never a Waiting: or Done: line, which leave nothing for the person", () => {
		expect(
			endsAsking("Waiting: Thu 09:00, then ask whether B opens now or waits?"),
			"a Waiting: line ending in a question mark",
		).toBe(false);
		expect(endsAsking("Done: merged; anything else?"), "a Done: line").toBe(
			false,
		);
		expect(
			endsAsking("Blocked: may I push to your branch?"),
			"a Blocked: line, which says its own want",
		).toBe(false);
	});

	it("reaches the person once a stretch", () => {
		const memory = freshCarryOn();
		const notice = askedNotice("PLAN-9", "Built.\nShall I merge it?", memory);
		expect(notice).toEqual({
			title: "PLAN-9 asked you something",
			body: "Shall I merge it? It carries on with the rest meanwhile.",
			urgency: "normal",
		});
		expect(askedNotice("PLAN-9", "Again?", memory)).toBeUndefined();
	});

	it("reaches them with what the mark says, not the remark under it", () => {
		const notice = askedNotice(
			"PLAN-9",
			"Ready.\n\nNeeds you: say go to deploy.\n\nI keep watching the build.",
			freshCarryOn(),
		);

		expect(notice?.body).toBe(
			"say go to deploy. It carries on with the rest meanwhile.",
		);
	});
});
