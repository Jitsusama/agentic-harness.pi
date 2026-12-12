/**
 * Every question on the mesh still waiting on a peer it named, so a
 * stuck session shows up before the person notices it.
 */
import { describe, expect, it } from "vitest";
import type { Message } from "../../../lib/mesh/message.ts";
import {
	aliasesIn,
	SAID_BY_THE_MESH,
	UNANSWERED_WITHIN_MS,
	unanswered,
	WRITTEN_WITHIN_MS,
	waitsInSilence,
	withinOrchestration,
} from "../../../lib/mesh/unanswered.ts";

const now = Date.parse("2026-10-26T01:30:00.000Z");
let made = 0;

function message(over: Partial<Message>): Message {
	made += 1;
	return {
		v: 1,
		id: `${made}-WCJQSG-1-${String(made).padStart(8, "0")}`,
		at: new Date(now - 60_000).toISOString(),
		from: "WCJQSG",
		to: ["@5FWIUS"],
		text: "what does the disk guard say?",
		intent: "question",
		pid: 1,
		...over,
	};
}

const aliases = (address: string) =>
	["WCJQSG", "P9R1KI"].includes(address) ? ["WCJQSG", "P9R1KI"] : [address];

describe("questions still unanswered", () => {
	it("waits on each address that has not answered, oldest question first", () => {
		const late = message({ at: new Date(now - 60_000).toISOString() });
		const early = message({
			at: new Date(now - 600_000).toISOString(),
			to: ["@85PKB2", "@Y2YBTS"],
		});
		const answer = message({
			from: "Y2YBTS",
			to: ["@WCJQSG"],
			intent: "fyi",
			re: early.id,
		});

		expect(unanswered([late, early, answer], aliases, now)).toEqual([
			{ message: early, waitingOn: ["85PKB2"] },
			{ message: late, waitingOn: ["5FWIUS"] },
		]);
	});

	it("stays open past an answer only proposed, until the answer itself comes", () => {
		const ask = message({ from: "F0BKO3", to: ["@WCJQSG"] });
		const proposed = message({
			from: "WCJQSG",
			to: ["@F0BKO3"],
			intent: "fyi",
			re: ask.id,
			proposes: true,
		});
		const under = message({
			from: "F0BKO3",
			to: ["@WCJQSG"],
			intent: "fyi",
			re: proposed.id,
		});
		const proposedBelow = message({
			from: "WCJQSG",
			to: ["@F0BKO3"],
			intent: "fyi",
			re: under.id,
			proposes: true,
		});

		expect(
			unanswered([ask, proposed, under, proposedBelow], aliases, now),
			"nor does one further down its thread answer it",
		).toEqual([{ message: ask, waitingOn: ["WCJQSG"] }]);

		const answer = message({
			from: "WCJQSG",
			to: ["@F0BKO3"],
			intent: "fyi",
			re: ask.id,
		});
		expect(unanswered([ask, proposed, answer], aliases, now)).toEqual([]);

		const confirmed = message({
			from: "WCJQSG",
			to: ["@F0BKO3"],
			intent: "fyi",
			re: proposed.id,
		});
		expect(
			unanswered([ask, proposed, confirmed], aliases, now),
			"a plain reply to the proposal answers, as mycelium's listing has it",
		).toEqual([]);
	});

	it("waits on nobody for a question that crossed from another realm", () => {
		// No answer reaches back there, so its receiver is never stuck on it.
		const crossed = message({ fromRealm: "personal" });
		expect(unanswered([crossed], aliases, now)).toEqual([]);
	});

	it("waits on nobody for a question the machine's node signed, which starts a turn and owes no answer", () => {
		// J181AW, 6 December: a desk cell's turn is started by such a
		// question, and it was listed as stuck on the cell for two hours.
		const nodes = message({ from: "mycelium@osprey", to: ["@5FWIUS"] });
		expect(unanswered([nodes], aliases, now)).toEqual([]);
	});

	it("counts an answer from any address the peer goes by", () => {
		const asked = message({ from: "5FWIUS", to: ["@P9R1KI"] });
		const answer = message({ from: "WCJQSG", intent: "fyi", re: asked.id });
		expect(unanswered([asked, answer], aliases, now)).toEqual([]);
	});

	it("counts an answer from a quest's address, whichever of its sessions first held it", () => {
		// 3 December: the quest's ended session of the night before came
		// first, naming another session's address than the lane asked.
		const held = aliasesIn([
			{ addresses: ["AK8X1X", "5C2203ED"], ended: "2026-12-02T23:51:00Z" },
			{ addresses: ["AK8X1X", "1195239F"] },
			{ addresses: ["0OQCZD", "66E160DE"] },
		]);
		const asked = message({ from: "5HJZ8Z", to: ["@1195239F", "@66E160DE"] });
		const answer = message({ from: "AK8X1X", intent: "fyi", re: asked.id });
		expect(unanswered([asked, answer], held, now)).toEqual([
			{ message: asked, waitingOn: ["66E160DE"] },
		]);
		expect(held("NOBODY")).toEqual(["NOBODY"]);
	});

	it("keeps a question to one quest open when a session that once listed it answers for another", () => {
		// A session keeps the address of every quest whose README lists
		// it, between the one it signs with and its own.
		const held = aliasesIn([
			{
				session: "019c0000-0000-7000-8000-00001160b060",
				addresses: ["AAAAAA", "BBBBBB", "1160B060"],
			},
			{ addresses: ["BBBBBB", "22222222"] },
		]);
		const asked = message({ from: "5HJZ8Z", to: ["@BBBBBB"] });
		const answer = message({ from: "AAAAAA", intent: "fyi", re: asked.id });
		expect(unanswered([asked, answer], held, now)).toEqual([
			{ message: asked, waitingOn: ["BBBBBB"] },
		]);
		expect(held("1160B060")).toEqual(["1160B060", "AAAAAA"]);
		expect(held("22222222")).toEqual(["22222222", "BBBBBB"]);
	});

	it("counts an answer from a session that signs as itself while it answers to its quest", () => {
		// 5 December: a stale node's word left eight seats signing as
		// their sessions; such a one lists its own address first, then
		// its quest's, then its older quests'.
		const held = aliasesIn([
			{
				session: "019c0000-0000-7000-8000-0000fbece0e1",
				addresses: ["FBECE0E1", "1RU80Y", "OLDER1"],
			},
		]);
		const asked = message({ from: "5HJZ8Z", to: ["@1RU80Y"] });
		const answer = message({ from: "FBECE0E1", intent: "fyi", re: asked.id });

		expect(unanswered([asked, answer], held, now)).toEqual([]);
		expect(held("FBECE0E1")).toEqual(["FBECE0E1", "1RU80Y"]);
		expect(held("OLDER1"), "an older quest's is still left out").toEqual([
			"OLDER1",
		]);
	});

	it("reads a session that lists its own address alone as going by that one", () => {
		const held = aliasesIn([
			{
				session: "019c0000-0000-7000-8000-0000fbece0e1",
				addresses: ["FBECE0E1"],
			},
		]);

		expect(held("FBECE0E1")).toEqual(["FBECE0E1"]);
	});

	it("takes no address from a session that has ended", () => {
		const held = aliasesIn([
			{ addresses: ["AK8X1X", "5C2203ED"], ended: "2026-12-02T23:51:00Z" },
		]);
		expect(held("AK8X1X")).toEqual(["AK8X1X"]);
	});

	it("counts an answer anywhere in the question's thread", () => {
		const asked = message({ to: ["@5FWIUS", "@Y2YBTS"] });
		const reply = message({ from: "Y2YBTS", intent: "fyi", re: asked.id });
		const more = message({ to: ["@Y2YBTS"], re: reply.id, intent: "fyi" });
		const late = message({ from: "5FWIUS", intent: "fyi", re: more.id });
		expect(unanswered([asked, reply, more, late], aliases, now)).toEqual([]);
	});

	it("closes a question its asker moved on from by asking again", () => {
		const asked = message({ to: ["@85PKB2"] });
		const instead = message({ to: ["@85PKB2"], re: asked.id });
		expect(
			unanswered([asked, instead], aliases, now).map((one) => one.message),
		).toEqual([instead]);
	});

	it("leaves out what needs no answer here", () => {
		const toGroup = message({ to: ["#quest/wcjqsg"] });
		const told = message({ intent: "fyi" });
		const old = message({
			at: new Date(now - UNANSWERED_WITHIN_MS - 1).toISOString(),
		});
		const withdrawn = message({});
		const instead = message({ supersedes: withdrawn.id });
		const toItself = message({ to: ["@WCJQSG"] });

		expect(unanswered([toGroup, told, old, toItself], aliases, now)).toEqual(
			[],
		);
		expect(
			unanswered([withdrawn, instead], aliases, now).map((one) => one.message),
		).toEqual([instead]);
	});
});

describe("an orchestration's own unanswered questions", () => {
	it("keeps those asked in it or waiting on it, and leaves the rest of the mesh out", () => {
		const fromInside = message({ from: "QCXZEB", to: ["@N10TYF"] });
		const toInside = message({ from: "N10TYF", to: ["@85PKB2"] });
		const elsewhere = message({ from: "N10TYF", to: ["@19AMVE"] });
		const open = unanswered([fromInside, toInside, elsewhere], aliases, now);

		const mine = withinOrchestration(open, new Set(["QCXZEB", "85PKB2"]));

		expect(mine.map((one) => one.message)).toEqual([fromInside, toInside]);
	});
});

// At 05:01Z on 5 December the view listed 172 questions, and of 31 old
// waits naming four room seats at most two were unanswered: each seat
// had heard the question as a relay's copy and answered the copy.
describe("a question a later message names by its short id", () => {
	const short = (one: Message) => one.id.slice(one.id.lastIndexOf("-") + 1);

	it("is answered for the peer whose message names it", () => {
		const asked = message({ to: ["@5FWIUS", "@Y2YBTS"] });
		const copy = message({ from: "5HJZ8Z", to: ["@5FWIUS"] });
		const answer = message({
			from: "5FWIUS",
			to: ["@5HJZ8Z"],
			intent: "fyi",
			re: copy.id,
			text: `on ${short(asked)}: the guard says 81%`,
		});

		expect(unanswered([asked, copy, answer], aliases, now, "named")).toEqual([
			{ message: asked, waitingOn: ["Y2YBTS"] },
		]);
	});

	// What drives a session goes by re alone: a named answer starts no
	// turn for its asker, so resting on it as answered would wait on nothing.
	it("stays open for whoever doesn't ask for named ids to count", () => {
		const asked = message({});
		const answer = message({
			from: "5FWIUS",
			to: ["@WCJQSG"],
			intent: "fyi",
			text: `on ${short(asked)}: the guard says 81%`,
		});

		expect(
			unanswered([asked, answer], aliases, now).map((one) => one.message),
		).toEqual([asked]);
	});

	// A peer telling its own orchestrator that a question will have to
	// wait has answered nobody, and the asker was sent nothing.
	it("stays open when the peer asked names it to someone else, in answer to nothing", () => {
		const asked = message({});
		const aside = message({
			from: "5FWIUS",
			to: ["@K205V7"],
			intent: "fyi",
			text: `${short(asked)} from WCJQSG will have to wait for the build`,
		});

		expect(
			unanswered([asked, aside], aliases, now, "named").map(
				(one) => one.message,
			),
		).toEqual([asked]);
	});

	it("is answered by a line put to any address its asker goes by", () => {
		const asked = message({});
		const answer = message({
			from: "5FWIUS",
			to: ["@P9R1KI"],
			intent: "fyi",
			text: `on ${short(asked)}: the guard says 81%`,
		});

		expect(unanswered([asked, answer], aliases, now, "named")).toEqual([]);
	});

	it("stays open when its asker names it in a later question on another matter", () => {
		const asked = message({});
		const other = message({ from: "K205V7", to: ["@WCJQSG"], intent: "fyi" });
		const next = message({
			to: ["@K205V7"],
			re: other.id,
			text: `as I asked 5FWIUS in ${short(asked)}: and what does yours say?`,
		});

		expect(
			unanswered([asked, other, next], aliases, now, "named").map(
				(one) => one.message,
			),
		).toEqual([asked, next]);
	});

	it("stays open past a proposal that names it", () => {
		const asked = message({});
		const copy = message({ from: "5HJZ8Z", to: ["@5FWIUS"] });
		const proposed = message({
			from: "5FWIUS",
			to: ["@5HJZ8Z"],
			intent: "fyi",
			re: copy.id,
			proposes: true,
			text: `on ${short(asked)}: say 81%?`,
		});

		expect(
			unanswered([asked, copy, proposed], aliases, now, "named").map(
				(one) => one.message,
			),
		).toEqual([asked, copy]);
	});

	it("stays open when only another peer names it, as a relay carrying it on does", () => {
		const asked = message({});
		const carried = message({
			from: "5HJZ8Z",
			to: ["@5FWIUS"],
			intent: "fyi",
			text: `WCJQSG asks in ${short(asked)}: what does the disk guard say?`,
		});

		expect(unanswered([asked, carried], aliases, now, "named")).toEqual([
			{ message: asked, waitingOn: ["5FWIUS"] },
		]);
	});

	it("is not answered by a reply to a message that names it", () => {
		const asked = message({});
		const list = message({
			from: "K205V7",
			to: ["@5FWIUS"],
			intent: "fyi",
			text: `still open: ${short(asked)}`,
		});
		const noted = message({
			from: "5FWIUS",
			to: ["@K205V7"],
			intent: "fyi",
			re: list.id,
			text: "noted",
		});

		expect(
			unanswered([asked, list, noted], aliases, now, "named").map(
				(one) => one.message,
			),
		).toEqual([asked]);
	});

	it("answers the thread above what it names too", () => {
		const asked = message({});
		const more = message({ intent: "fyi", re: asked.id, text: "and by when?" });
		const answer = message({
			from: "5FWIUS",
			to: ["@WCJQSG"],
			intent: "fyi",
			text: `to ${short(more)}: 81%, by noon`,
		});

		expect(unanswered([asked, more, answer], aliases, now, "named")).toEqual(
			[],
		);
	});

	it("is named by no short id two messages share", () => {
		const asked = message({ id: "1-WCJQSG-1-0000abcd" });
		const other = message({ id: "2-Y2YBTS-1-0000abcd", intent: "fyi" });
		const answer = message({
			from: "5FWIUS",
			to: ["@WCJQSG"],
			intent: "fyi",
			text: "on 0000abcd: 81%",
		});

		expect(
			unanswered([other, asked, answer], aliases, now, "named").map(
				(one) => one.message,
			),
			"the question read last",
		).toEqual([asked]);
		expect(
			unanswered([asked, other, answer], aliases, now, "named").map(
				(one) => one.message,
			),
			"the question read first",
		).toEqual([asked]);
	});

	it("is named once by a message read twice", () => {
		const asked = message({});
		const answer = message({
			from: "5FWIUS",
			to: ["@WCJQSG"],
			intent: "fyi",
			text: `on ${short(asked)}: 81%`,
		});

		expect(unanswered([asked, asked, answer], aliases, now, "named")).toEqual(
			[],
		);
	});

	it("is not named by eight digits inside a longer word, as a commit's are", () => {
		const asked = message({ id: "1-WCJQSG-1-d6ad7b1d" });
		const landed = message({
			from: "5FWIUS",
			to: ["@WCJQSG"],
			intent: "fyi",
			text: "main is d6ad7b1de92b0e01ea6322d8c4dd0a1a0437f930",
		});
		const ends = message({ id: "1-WCJQSG-1-0437f930", to: ["@5FWIUS"] });

		expect(
			unanswered([asked, ends, landed], aliases, now, "named").map(
				(one) => one.message,
			),
		).toEqual([asked, ends]);
	});

	it("is not withdrawn by its asker naming it in a later question", () => {
		const asked = message({});
		const next = message({
			to: ["@Y2YBTS"],
			text: `as in ${short(asked)}, what does yours say?`,
		});

		expect(
			unanswered([asked, next], aliases, now, "named").map(
				(one) => one.message,
			),
		).toEqual([asked, next]);
	});
});

// On the desktop at 09:45Z on 5 December about half the questions still
// open had the peer asked writing to the asker since, in a line of its
// own: no answer a rule can tell, and no stuck session either.
describe("a peer that has written to the asker since, though not in answer", () => {
	const at = (ago: number) => new Date(now - ago).toISOString();

	it("is named beside the question, which stays open", () => {
		const asked = message({ at: at(600_000), to: ["@5FWIUS", "@Y2YBTS"] });
		const line = message({
			at: at(300_000),
			from: "5FWIUS",
			to: ["@WCJQSG"],
			intent: "fyi",
			text: "the guard says 81%",
		});

		expect(unanswered([asked, line], aliases, now)).toEqual([
			{ message: asked, waitingOn: ["5FWIUS", "Y2YBTS"], written: ["5FWIUS"] },
		]);
	});

	it("is one under any address it goes by, writing to any the asker goes by", () => {
		const asked = message({ at: at(600_000), from: "5FWIUS", to: ["@P9R1KI"] });
		const line = message({
			at: at(300_000),
			from: "WCJQSG",
			to: ["@85PKB2", "@5FWIUS"],
			intent: "fyi",
		});

		expect(unanswered([asked, line], aliases, now)[0]?.written).toEqual([
			"P9R1KI",
		]);

		const other = message({ at: at(600_000), from: "P9R1KI" });
		const back = message({
			at: at(300_000),
			from: "5FWIUS",
			to: ["@WCJQSG"],
			intent: "fyi",
		});
		expect(unanswered([other, back], aliases, now)[0]?.written).toEqual([
			"5FWIUS",
		]);
	});

	it("is none for a line from before the question, to a group or to another peer", () => {
		const asked = message({ at: at(600_000) });
		const before = message({
			at: at(600_000),
			from: "5FWIUS",
			to: ["@WCJQSG"],
			intent: "fyi",
		});
		const toGroup = message({
			at: at(300_000),
			from: "5FWIUS",
			to: ["#WCJQSG"],
			intent: "fyi",
		});
		const toAnother = message({
			at: at(300_000),
			from: "5FWIUS",
			to: ["@Y2YBTS"],
			intent: "fyi",
		});

		expect(
			unanswered([asked, before, toGroup, toAnother], aliases, now),
		).toEqual([{ message: asked, waitingOn: ["5FWIUS"] }]);
	});
});

describe("a line that is no word of the peer's to its asker", () => {
	const at = (ago: number) => new Date(now - ago).toISOString();
	const asked = message({ at: at(40 * 60_000) });
	const line = (over: Partial<Message>) =>
		message({ from: "5FWIUS", to: ["@WCJQSG"], intent: "fyi", ...over });

	// A session that wrote one line and then hung would otherwise stay
	// out of the list for the two hours its question is kept.
	it("is one from over half an hour ago", () => {
		const old = line({ at: at(WRITTEN_WITHIN_MS + 1) });
		const late = line({ at: at(WRITTEN_WITHIN_MS) });

		expect(unanswered([asked, old], aliases, now)).toEqual([
			{ message: asked, waitingOn: ["5FWIUS"] },
		]);
		expect(unanswered([asked, old, late], aliases, now)[0]?.written).toEqual([
			"5FWIUS",
		]);
	});

	it("is a proposal, which the peer didn't write", () => {
		const proposed = line({ at: at(60_000), re: asked.id, proposes: true });

		expect(unanswered([asked, proposed], aliases, now)).toEqual([
			{ message: asked, waitingOn: ["5FWIUS"] },
		]);
	});

	// A session fallen onto no model has its harness say so in its name:
	// the one peer that by its own word can answer nothing.
	it("is one the mesh sent in the peer's name", () => {
		const told = line({
			at: at(60_000),
			text: `5FWIUS${SAID_BY_THE_MESH}this session is on no model, so it answers nothing`,
		});

		expect(unanswered([asked, told], aliases, now)).toEqual([
			{ message: asked, waitingOn: ["5FWIUS"] },
		]);
	});
});

describe("a question that waits in silence", () => {
	const asked = message({ to: ["@5FWIUS", "@Y2YBTS"] });
	const everyone = new Set(["5FWIUS", "Y2YBTS"]);

	it("waits on a peer still on the mesh that has written its asker nothing", () => {
		expect(
			waitsInSilence(
				{ message: asked, waitingOn: ["5FWIUS", "Y2YBTS"] },
				everyone,
			),
			"neither has written",
		).toBe(true);
		expect(
			waitsInSilence(
				{
					message: asked,
					waitingOn: ["5FWIUS", "Y2YBTS"],
					written: ["5FWIUS"],
				},
				everyone,
			),
			"one of the two has",
		).toBe(true);
	});

	it("does not once each such peer has written, or has gone", () => {
		expect(
			waitsInSilence(
				{
					message: asked,
					waitingOn: ["5FWIUS", "Y2YBTS"],
					written: ["5FWIUS"],
				},
				new Set(["5FWIUS"]),
			),
			"the silent one has gone",
		).toBe(false);
		expect(
			waitsInSilence({ message: asked, waitingOn: ["5FWIUS"] }, new Set()),
			"nobody is left",
		).toBe(false);
	});
});
