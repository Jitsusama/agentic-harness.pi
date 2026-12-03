/**
 * Every question on the mesh still waiting on a peer it named, so a
 * stuck session shows up before the person notices it.
 */
import { describe, expect, it } from "vitest";
import type { Message } from "../../../lib/mesh/message.ts";
import {
	aliasesIn,
	UNANSWERED_WITHIN_MS,
	unanswered,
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
			{ addresses: ["AAAAAA", "BBBBBB", "1160B060"] },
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
