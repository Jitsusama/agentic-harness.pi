/**
 * Talks followed by a session: from the steer it took to its reply,
 * and what came of it after.
 */
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	assistantText,
	CAME_MS,
	createTalks,
	ended,
	endsForGood,
	followWithheld,
	READING_MS,
	type Talks,
	talkUnwritten,
	userText,
} from "../../../extensions/mesh-workflow/talks.ts";
import { sayReplyWithheld } from "../../../lib/internal/session/withheld.ts";
import type { Steer } from "../../../lib/mesh/steer.ts";
import { talkFile } from "../../../lib/mesh/talk.ts";
import { fakePi } from "../../support/fake-pi.ts";

/** A bus as pi's: what is said on a channel reaches what hears it. */
const fakeBus = () => fakePi().events;

let inbox: string;
let clock: number;

beforeEach(() => {
	inbox = join(mkdtempSync(join(tmpdir(), "talks-")), "WCJQSG");
	clock = Date.parse("2026-10-26T06:00:00Z");
});

afterEach(() => {
	rmSync(join(inbox, ".."), { recursive: true, force: true });
});

const talks = () => createTalks({ session: () => "s1", now: () => clock });

/** Talks whose inbox is a file, so no line of theirs can be written. */
function unwrittenTalks() {
	writeFileSync(inbox, "a file where the inbox should be");
	const unwritten: string[] = [];
	const following = createTalks({
		session: () => "s1",
		now: () => clock,
		unwritten: (id, at, why) => unwritten.push(`${id} ${at} ${why}`),
	});
	return { unwritten, following };
}

/** The message a steer is delivered as, standing in for steerText. */
const said = (steer: Steer) => `[Steered]\n\n${steer.text}`;

/** A steer delivered, and its message reaching the conversation. */
function take(following: Talks, steer: Steer): void {
	following.opened(steer, inbox, said(steer));
	following.heard(said(steer));
}

function stages(id: string): Record<string, unknown>[] {
	return readFileSync(talkFile(inbox, id), "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line))
		.map(({ at: _at, ...rest }) => rest);
}

describe("a talk a session follows", () => {
	// An inbox the session can't write to left its sender reading
	// nothing, with no word on the session of why.
	it("says once, naming the talk and its inbox, when its lines can't be written", () => {
		const { unwritten, following } = unwrittenTalks();

		take(following, {
			text: "are you there?",
			from: "KP0L6A",
			id: "t9",
			file: "f",
		});
		following.step("bash");
		following.wrote("Here.");
		following.settled(false);

		expect(unwritten, "said once, naming the talk and its inbox").toEqual([
			expect.stringMatching(new RegExp(`^t9 ${inbox} .*ENOTDIR`)),
		]);
		expect(talkUnwritten("t9", "/steer/X", "EACCES")).toBe(
			"Talk: t9 was heard, but a line of it couldn't be written back to /steer/X (EACCES), so whoever sent it may not read how it went.",
		);
	});

	// Council 000033, B: once a talk, not once a session.
	it("says it for each talk whose lines can't be written", () => {
		const { unwritten, following } = unwrittenTalks();

		take(following, { text: "one?", from: "KP0L6A", id: "t9", file: "f" });
		take(following, { text: "two?", from: "KP0L6A", id: "t10", file: "g" });

		expect(
			unwritten.map((line) => line.split(" ")[0]),
			"a second talk's loss went unsaid",
		).toEqual(["t9", "t10"]);
	});

	// Council 000033, A: a line written again ends what was said, so a
	// later loss is said anew.
	it("says a loss again after a line of the same talk was written", () => {
		const { unwritten, following } = unwrittenTalks();
		take(following, { text: "there?", from: "KP0L6A", id: "t9", file: "f" });

		rmSync(inbox);
		following.writing("Here");
		expect(stages("t9"), "the mended inbox took no line").toEqual([
			{ stage: "replying", text: "Here" },
		]);
		rmSync(inbox, { recursive: true });
		writeFileSync(inbox, "broken again");
		following.wrote("Here.");
		following.settled(false);

		expect(
			unwritten.map((line) => line.split(" ")[0]),
			"the second loss went unsaid",
		).toEqual(["t9", "t9"]);
	});

	it("goes from delivered through reading and replying to replied", () => {
		const following = talks();
		following.wrote("said before the steer came");
		take(following, {
			text: "how is it going?",
			from: "joel",
			at: "t0",
			id: "t1",
			file: "f",
		});
		clock += 5_000;
		following.step("bash");
		clock += READING_MS - 1;
		following.step("read");
		clock += 1;
		following.step("edit");
		following.writing("Going");
		following.writing("Going well");
		following.wrote("Going well.");
		following.settled(false);
		following.writing("after the talk closed");

		expect(stages("t1")).toEqual([
			{
				stage: "delivered",
				session: "s1",
				text: "how is it going?",
				from: "joel",
				sentAt: "t0",
			},
			{ stage: "reading", after: "bash, 5 s" },
			{ stage: "reading", after: "edit, 35 s" },
			{ stage: "replying", text: "Going" },
			{ stage: "replied", text: "Going well." },
		]);
	});

	it("waits for the run that takes its steer, not the one ending as it came", () => {
		// A busy session's steer is read after the current tool; a run in
		// its last turn can end first, and pi starts a new run for it.
		const following = talks();
		const steer = { text: "status?", id: "t1", file: "f" };
		following.opened(steer, inbox, said(steer));
		following.step("bash");
		following.writing("Done with the build");
		following.wrote("Done with the build.");
		following.settled(false);
		expect(stages("t1").map(({ stage }) => stage)).toEqual(["delivered"]);

		following.heard(`Some words first.\n\n${said(steer)}`);
		following.wrote("All green.");
		following.settled(false);
		expect(stages("t1")).toEqual([
			{ stage: "delivered", session: "s1", text: "status?" },
			{ stage: "replied", text: "All green." },
		]);
	});

	it("into a busy run, is replied by the first text written after it, before the run ends", () => {
		const following = talks();
		following.step("bash");
		take(following, { text: "hello", from: "joel", id: "t1", file: "f" });
		following.writing("Hi Joel, the");
		following.wrote("Hi Joel, the build is next.");
		expect(stages("t1").at(-1)).toEqual({
			stage: "replied",
			text: "Hi Joel, the build is next.",
		});

		following.step("bash");
		following.writing("Build");
		following.wrote("Build passed.");
		following.settled(false);
		expect(stages("t1").map(({ stage }) => stage)).toEqual([
			"delivered",
			"replying",
			"replied",
		]);
	});

	it("into an idle session, is replied by its first text at once, then by its run's last", () => {
		const following = talks();
		take(following, { text: "status?", id: "t1", file: "f" });
		following.wrote("Let me look.");
		expect(stages("t1").at(-1)).toEqual({
			stage: "replied",
			text: "Let me look.",
		});

		following.step("bash");
		following.wrote("All green.");
		following.settled(false);
		expect(stages("t1").map(({ stage }) => stage)).toEqual([
			"delivered",
			"replied",
			"reading",
			"replied",
		]);
		expect(stages("t1").at(-1)).toEqual({
			stage: "replied",
			text: "All green.",
		});
	});

	it("into an idle session, says its reply once when the run ends on the same words", () => {
		const following = talks();
		take(following, { text: "route this", id: "t1", file: "f" });
		following.wrote("→ The Agentic Loop · undo");
		following.wrote("→ The Agentic Loop · undo");
		following.settled(false);

		expect(stages("t1")).toEqual([
			{ stage: "delivered", session: "s1", text: "route this" },
			{ stage: "replied", text: "→ The Agentic Loop · undo" },
		]);
	});

	it("says a reply so far only when it has changed", () => {
		const following = talks();
		take(following, { text: "a", id: "t1", file: "f" });
		for (let second = 0; second < 3; second++) {
			following.writing("Now the tests:");
			clock += 1_000;
		}
		following.writing("Now the tests: all");
		expect(stages("t1").filter(({ stage }) => stage === "replying")).toEqual([
			{ stage: "replying", text: "Now the tests:" },
			{ stage: "replying", text: "Now the tests: all" },
		]);
	});

	it("fails when the run is stopped or writes nothing", () => {
		const following = talks();
		take(following, { text: "a", id: "t1", file: "f" });
		following.settled(true);
		take(following, { text: "b", id: "t2", file: "f" });
		following.settled(false);

		expect(stages("t1").at(-1)).toEqual({ stage: "failed", why: "stopped" });
		expect(stages("t2").at(-1)).toEqual({
			stage: "failed",
			why: "the run wrote no reply",
		});
	});

	it("hears what came of it within the hour, until the next talk opens", () => {
		const following = talks();
		take(following, { text: "a", id: "t1", file: "f" });
		following.wrote("On it.");
		following.settled(false);
		following.came(
			ended("PLAN-20261026-ABCDEF", "concluded"),
			"PLAN-20261026-ABCDEF",
		);
		clock += CAME_MS;
		following.came("quest concluded", "QEST-20261026-LATERQ");
		take(following, { text: "b", id: "t2", file: "f" });
		following.came("quest retired");

		expect(stages("t1").at(-1)).toEqual({
			stage: "came",
			what: "plan concluded",
			ref: "PLAN-20261026-ABCDEF",
		});
		expect(stages("t1")).toHaveLength(3);
		expect(stages("t2").at(-1)).toEqual({
			stage: "came",
			what: "quest retired",
		});
	});

	it("keeps the talk a steer answers in place, as delivered says it", () => {
		const following = talks();
		take(following, { text: "and the tests?", id: "t2", re: "t1", file: "f" });

		expect(stages("t2")[0]).toEqual({
			stage: "delivered",
			session: "s1",
			text: "and the tests?",
			re: "t1",
		});
	});

	it("is over once a newer talk to the session is replied, not while its work carries on", () => {
		const following = talks();
		take(following, { text: "a", id: "t1", file: "f" });
		following.wrote("On it.");
		following.settled(false);
		following.step("bash");
		following.wrote("Carrying on with the build.");
		following.settled(false);
		expect(stages("t1").at(-1)).toEqual({ stage: "replied", text: "On it." });

		take(following, { text: "b", id: "t2", file: "f" });
		following.wrote("Done.");
		following.settled(false);

		expect(stages("t1").at(-1)).toEqual({
			stage: "over",
			why: "a newer talk was answered",
		});
		expect(stages("t2").at(-1)).toEqual({ stage: "replied", text: "Done." });
	});

	it("keeps its own reply when a newer talk comes into the run it started", () => {
		// The void's 18:57 run was still going when Joel's 18:59 line came
		// (8GYNJ6, 13 Nov): the newer line's answer was filed under both.
		const following = talks();
		take(following, { text: "first", id: "t1", file: "f" });
		following.wrote("Loop has it · undo 18:57");
		following.step("bash");
		take(following, { text: "second", id: "t2", file: "f" });
		following.writing("Launcher has");
		following.wrote("Launcher has it · undo 18:59");
		following.step("bash");
		following.settled(false);

		const replies = (id: string) =>
			stages(id)
				.filter(({ stage }) => stage === "replying" || stage === "replied")
				.map(({ text }) => text);
		const own = "Loop has it · undo 18:57";
		expect(replies("t1")).toContain(own);
		expect(replies("t1").filter((text) => text !== own)).toEqual([]);
		expect(stages("t1").at(-1)).toEqual({
			stage: "over",
			why: "a newer talk was answered",
		});
		expect(replies("t2")).toEqual([
			"Launcher has",
			"Launcher has it · undo 18:59",
		]);
		expect(stages("t2").at(-1)).toEqual({
			stage: "replied",
			text: "Launcher has it · undo 18:59",
		});
	});

	it("ends a talk answered before a reload, once, when a newer one is replied after it", () => {
		const before = talks();
		take(before, { text: "a", id: "t1", file: "f" });
		before.wrote("On it.");
		before.settled(false);

		const after = talks();
		for (const id of ["t2", "t3"]) {
			take(after, { text: id, id, file: "f" });
			after.wrote(`Answered ${id}.`);
			after.settled(false);
		}

		expect(stages("t1").filter(({ stage }) => stage === "over")).toHaveLength(
			1,
		);
		expect(stages("t2").at(-1)).toEqual({
			stage: "over",
			why: "a newer talk was answered",
		});
		expect(stages("t3").at(-1)).toEqual({
			stage: "replied",
			text: "Answered t3.",
		});
	});

	it("is over once a newer talk is replied after a rollover gave the session a new id", () => {
		const before = createTalks({ session: () => "s0", now: () => clock });
		take(before, { text: "a", id: "t1", file: "f" });
		before.wrote("On it.");
		before.settled(false);

		const after = talks();
		take(after, { text: "b", id: "t2", file: "f" });
		after.wrote("Done.");
		after.settled(false);

		expect(stages("t1").at(-1)).toEqual({
			stage: "over",
			why: "a newer talk was answered",
		});
	});

	it("is over when the session ends, in every inbox it answers from", () => {
		const following = createTalks({
			session: () => "s1",
			now: () => clock,
			inboxes: () => [inbox],
		});
		take(following, { text: "a", id: "t1", file: "f" });
		following.wrote("On it.");
		following.settled(false);
		take(following, { text: "b", id: "t2", file: "f" });

		following.ended();

		expect(stages("t1").map(({ stage }) => stage)).toEqual([
			"delivered",
			"replied",
			"over",
		]);
		expect(stages("t1").at(-1)).toEqual({
			stage: "over",
			why: "the session ended",
		});
		expect(stages("t2").map(({ stage }) => stage)).toEqual(["delivered"]);
	});

	it("is not opened by a steer without an id", () => {
		const following = talks();
		take(following, { text: "a", file: "f" });
		following.settled(false);
		const replies = join(inbox, "replies");
		expect(existsSync(replies), `${replies} is not made`).toBe(false);
	});
});

describe("a talk handed to a session its person holds", () => {
	it("says no reply is coming and why, and says no more of it whatever the session then reads or ends", () => {
		const following = talks();
		const steer = { text: "look at X", from: "wcjqsg", id: "t7", file: "f" };

		following.opened(steer, inbox, said(steer));
		following.held("t7");
		following.heard(said(steer));
		following.wrote("Here.");
		following.settled(true);

		expect(stages("t7").map((line) => line.stage)).toEqual([
			"delivered",
			"failed",
		]);
		expect(stages("t7")[1]).toEqual({
			stage: "failed",
			why: "its person paused this session, so it starts no run; the words are kept and read once they resume it, so they need no sending again",
		});
	});

	it("leaves a talk the session took, and one under another id, as they were", () => {
		const following = talks();
		const steer = { text: "look at X", from: "wcjqsg", id: "t8", file: "f" };
		const other = { text: "and at Y", from: "wcjqsg", id: "t6", file: "g" };

		following.opened(other, inbox, said(other));
		take(following, steer);
		following.held("t8");
		following.held("t9");
		following.held(undefined);

		expect(stages("t8").map((line) => line.stage)).toEqual(["delivered"]);
		expect(stages("t6").map((line) => line.stage)).toEqual(["delivered"]);
	});
});

describe("a reply withheld after a talk had it", () => {
	const ASK = "Please reboot optimus.";
	const INSTEAD =
		"(Withheld: this asked the person to end a machine's sessions.)";

	it("is replied by what stands in its place, through the run's end", () => {
		const following = talks();
		take(following, { text: "what next?", id: "t1", file: "f" });
		following.wrote(ASK);
		following.withheld(ASK, INSTEAD);
		following.settled(false);

		expect(stages("t1").at(-1)).toEqual({ stage: "replied", text: INSTEAD });
	});

	it("is replied by what stands in its place once the talk has closed", () => {
		const following = talks();
		following.step("bash");
		take(following, { text: "what next?", id: "t1", file: "f" });
		following.wrote(ASK);
		following.withheld(ASK, INSTEAD);

		expect(stages("t1").at(-1)).toEqual({ stage: "replied", text: INSTEAD });
	});

	it("keeps a talk open in either order, the guard's or the mesh's first", () => {
		const following = talks();
		following.step("bash");
		take(following, { text: "what next?", id: "t1", file: "f" });
		following.withheld(ASK, INSTEAD);
		following.wrote(INSTEAD);
		following.wrote("I've asked the orchestrator to schedule it.");
		following.settled(false);

		expect(stages("t1").at(-1)).toEqual({
			stage: "replied",
			text: "I've asked the orchestrator to schedule it.",
		});
	});

	it("leaves a talk an earlier run replied as it was, though this run writes the same", () => {
		const following = talks();
		take(following, { text: "what next?", id: "t1", file: "f" });
		following.wrote(ASK);
		following.settled(false);
		following.wrote(ASK);
		following.withheld(ASK, INSTEAD);
		following.wrote("other");
		following.settled(false);

		expect(stages("t1").at(-1)).toEqual({ stage: "replied", text: ASK });
	});

	it("never ends a newer talk its session replied, as it replies the older one again", () => {
		const following = talks();
		following.step("bash");
		take(following, { text: "what next?", id: "t1", file: "f" });
		following.wrote(ASK);
		take(following, { text: "and then?", id: "t2", file: "f2" });
		following.wrote("Then the docs.");
		following.withheld(ASK, INSTEAD);

		expect(stages("t1").at(-1)).toEqual({ stage: "replied", text: INSTEAD });
		expect(stages("t2").map((one) => one.stage)).not.toContain("over");
	});

	it("keeps a talk taken into work open, so the run's next text replies it", () => {
		const following = talks();
		following.step("bash");
		take(following, { text: "what next?", id: "t1", file: "f" });
		following.wrote(ASK);
		following.withheld(ASK, INSTEAD);
		following.wrote("I've asked the orchestrator to schedule it.");
		following.settled(false);

		expect(stages("t1").at(-1)).toEqual({
			stage: "replied",
			text: "I've asked the orchestrator to schedule it.",
		});
	});

	it("replies a closed talk by the placeholder though a newer talk opened meanwhile", () => {
		const following = talks();
		following.step("bash");
		take(following, { text: "what next?", id: "t1", file: "f" });
		following.wrote(ASK);
		const newer = { text: "and then?", id: "t2", file: "f2" };
		following.opened(newer, inbox, said(newer));
		following.withheld(ASK, INSTEAD);

		expect(stages("t1").at(-1)).toEqual({ stage: "replied", text: INSTEAD });
		expect(stages("t2").map((one) => one.stage)).toEqual(["delivered"]);
	});

	it("is heard on the bus, as the guard says it", () => {
		const bus = fakeBus();
		const following = talks();
		followWithheld(bus, following);
		take(following, { text: "what next?", id: "t1", file: "f" });
		following.wrote(ASK);
		sayReplyWithheld(bus, {
			was: { role: "assistant", content: [{ type: "text", text: ASK }] },
			now: { role: "assistant", content: [{ type: "text", text: INSTEAD }] },
		});
		following.settled(false);

		expect(stages("t1").at(-1)).toEqual({ stage: "replied", text: INSTEAD });
	});

	it("leaves a talk another reply answered as it was", () => {
		const following = talks();
		take(following, { text: "status?", id: "t1", file: "f" });
		following.wrote("All green.");
		following.withheld(ASK, INSTEAD);
		following.settled(false);

		expect(stages("t1").at(-1)).toEqual({
			stage: "replied",
			text: "All green.",
		});
	});
});

describe("a session's shutdown", () => {
	const calm = { parked: false, restarting: false };

	it("ends it for good only when pi quits with nothing to bring it back", () => {
		const quit = { reason: "quit" };
		expect(endsForGood(quit, calm), "a plain quit").toBe(true);
		const parked = { ...calm, parked: true };
		expect(endsForGood(quit, parked), "a park").toBe(false);
		const restarting = { ...calm, restarting: true };
		expect(endsForGood(quit, restarting), "a restart").toBe(false);
		for (const reason of ["reload", "new", "resume", "fork"]) {
			expect(endsForGood({ reason }, calm), reason).toBe(false);
		}
		expect(endsForGood(undefined, calm), "no event").toBe(false);
	});
});

describe("a message's text", () => {
	it("joins its text parts for its own role and ignores everything else", () => {
		const message = {
			role: "assistant",
			content: [
				{ type: "thinking", thinking: "hm" },
				{ type: "text", text: "Hello " },
				{ type: "toolCall", name: "bash" },
				{ type: "text", text: "there" },
			],
		};
		expect(assistantText(message)).toBe("Hello there");
		expect(userText(message)).toBe("");
		expect(userText({ role: "user", content: "hi" })).toBe("hi");
		expect(assistantText(null)).toBe("");
	});
});
