/**
 * Threads: how messages answer and replace one another.
 */
import { describe, expect, it } from "vitest";
import { ALL } from "../../../lib/mesh/group.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import {
	answeredBy,
	answers,
	answersQuestion,
	askedWhole,
	depthOf,
	idNamed,
	MOST_THREAD_DEPTH,
	mayReplace,
} from "../../../lib/mesh/thread.ts";

function message(id: string, over: Partial<Message> = {}): Message {
	return {
		v: 1,
		id,
		at: "2026-10-22T04:00:00.000Z",
		from: "WCJQSG",
		to: [ALL],
		intent: "question",
		text: "who has qemu?",
		pid: 7,
		...over,
	};
}

/** A mesh holding these messages, read by id. */
function holding(...messages: Message[]) {
	const byId = new Map(messages.map((one) => [one.id, one]));
	return (id: string) => byId.get(id);
}

describe("a reply's depth", () => {
	it("counts each answer down the thread", () => {
		const asked = message("1-WCJQSG-7-aaaaaaaa");
		const answer = message("2-LUQ49E-8-bbbbbbbb", { re: asked.id });
		const again = message("3-WCJQSG-7-cccccccc", { re: answer.id });
		const read = holding(asked, answer, again);

		expect(depthOf(asked, read)).toBe(0);
		expect(depthOf(answer, read)).toBe(1);
		expect(depthOf(again, read)).toBe(2);
	});

	it("counts what it can see of a thread it cannot read, and ends a loop", () => {
		const orphan = message("2-LUQ49E-8-bbbbbbbb", { re: "1-GONE-1-dddddddd" });
		expect(depthOf(orphan, holding(orphan))).toBe(1);

		const one = message("1-A-1-aaaaaaaa", { re: "2-B-1-bbbbbbbb" });
		const other = message("2-B-1-bbbbbbbb", { re: one.id });
		expect(depthOf(one, holding(one, other))).toBe(2);
	});
});

describe("what a reply answers", () => {
	it("is nothing for a proposal, and through each proposal above a plain reply", () => {
		const asked = message("1-WCJQSG-7-aaaaaaaa");
		const proposed = message("2-LUQ49E-8-bbbbbbbb", {
			re: asked.id,
			proposes: true,
		});
		const again = message("3-LUQ49E-8-cccccccc", {
			re: proposed.id,
			proposes: true,
		});
		const confirmed = message("4-P9R1KI-9-dddddddd", { re: again.id });
		const plain = message("5-P9R1KI-9-eeeeeeee", { re: confirmed.id });
		const read = holding(asked, proposed, again, confirmed, plain);

		expect(answeredBy(asked, read)).toEqual([]);
		expect(answeredBy(proposed, read)).toEqual([]);
		expect(answeredBy(confirmed, read)).toEqual([
			again.id,
			proposed.id,
			asked.id,
		]);
		expect(answeredBy(plain, read), "never past a plain answer").toEqual([
			confirmed.id,
		]);
	});

	it("reaches an ask above a proposal only for a replier it was asked of", () => {
		const asked = message("1-WCJQSG-7-aaaaaaaa", { to: ["@P9R1KI"] });
		const proposed = message("2-LUQ49E-8-bbbbbbbb", {
			from: "LUQ49E",
			re: asked.id,
			proposes: true,
		});
		const followUp = message("3-LUQ49E-8-cccccccc", {
			from: "LUQ49E",
			re: proposed.id,
		});
		const confirmed = message("4-QX7AAA-9-dddddddd", {
			from: "QX7AAA",
			re: proposed.id,
		});
		const read = holding(asked, proposed, followUp, confirmed);

		expect(answeredBy(followUp, read), "the proposer's own").toEqual([
			proposed.id,
		]);
		expect(answeredBy(confirmed, read), "by one address").toEqual([
			proposed.id,
		]);
		expect(
			answeredBy(confirmed, read, () => ["QX7AAA", "P9R1KI"]),
			"by another it goes by",
		).toEqual([proposed.id, asked.id]);
	});

	// Looking a sender up reads every presence, so a reply that reaches
	// no ask put to anyone by name never pays for it.
	it("looks its replier up only once the walk reaches an ask named to someone", () => {
		const told = message("1-WCJQSG-7-aaaaaaaa", { to: ["@P9R1KI"] });
		const plain = message("2-P9R1KI-8-bbbbbbbb", {
			from: "P9R1KI",
			re: told.id,
		});
		const proposed = message("3-LUQ49E-8-cccccccc", {
			from: "LUQ49E",
			re: told.id,
			proposes: true,
		});
		const confirmed = message("4-P9R1KI-9-dddddddd", {
			from: "P9R1KI",
			re: proposed.id,
		});
		const grouped = message("5-WCJQSG-7-eeeeeeee", { to: ["#all"] });
		const proposedToAll = message("6-LUQ49E-8-ffffffff", {
			from: "LUQ49E",
			re: grouped.id,
			proposes: true,
		});
		const confirmedToAll = message("7-P9R1KI-9-aaaaaaab", {
			from: "P9R1KI",
			re: proposedToAll.id,
		});
		const read = holding(
			told,
			plain,
			proposed,
			confirmed,
			grouped,
			proposedToAll,
			confirmedToAll,
		);
		let lookups = 0;
		const replier = () => {
			lookups += 1;
			return ["P9R1KI"];
		};

		expect(answeredBy(plain, read, replier)).toEqual([told.id]);
		expect(lookups, "for a plain answer").toBe(0);
		expect(answeredBy(confirmedToAll, read, replier)).toEqual([
			proposedToAll.id,
			grouped.id,
		]);
		expect(lookups, "for an ask put to a group").toBe(0);
		expect(answeredBy(confirmed, read, replier)).toEqual([
			proposed.id,
			told.id,
		]);
		expect(lookups, "for an ask above a proposal").toBe(1);
	});

	it("follows proposals up a thread no deeper than an answer is followed", () => {
		const chain = [message("0-A-1-00000000")];
		for (let n = 1; n <= MOST_THREAD_DEPTH + 5; n++) {
			chain.push(
				message(`${n}-A-1-${String(n).padStart(8, "0")}`, {
					re: chain[n - 1]?.id,
					proposes: true,
				}),
			);
		}
		const reply = message("99-B-1-99999999", { re: chain.at(-1)?.id });

		expect(answeredBy(reply, holding(...chain, reply))).toHaveLength(
			MOST_THREAD_DEPTH,
		);
	});

	it("ends a loop of proposals", () => {
		const one = message("1-A-1-aaaaaaaa", {
			re: "2-B-1-bbbbbbbb",
			proposes: true,
		});
		const other = message("2-B-1-bbbbbbbb", { re: one.id, proposes: true });
		const reply = message("3-C-1-cccccccc", { re: other.id });
		expect(answeredBy(reply, holding(one, other, reply))).toEqual([
			other.id,
			one.id,
		]);
	});
});

describe("an answer", () => {
	it("is to this peer when what it answers was sent by it", () => {
		const asked = message("1-LUQ49E-8-aaaaaaaa", { from: "LUQ49E", pid: 8 });
		const answer = message("2-WCJQSG-7-bbbbbbbb", { re: asked.id });
		const read = holding(asked, answer);

		expect(
			answers(answer, read, { addresses: ["LUQ49E"], pid: 1 }),
			"it answers the peer by the address that asked",
		).toBe(true);
		expect(
			answers(answer, read, { addresses: ["P9R1KI"], pid: 8 }),
			"it answers the peer by the process that asked",
		).toBe(true);
		expect(
			answers(answer, read, { addresses: ["P9R1KI"], pid: 1 }),
			"it does not answer a peer that did not ask",
		).toBe(false);
		expect(
			answers(asked, read, { addresses: ["LUQ49E"], pid: 8 }),
			"a message answering nothing answers no one",
		).toBe(false);
	});

	it("takes no other pid 1 lane's question for this lane's own, as fenced lanes on a room are", () => {
		const asked = message("1-LUQ49E-1-aaaaaaaa", { from: "LUQ49E", pid: 1 });
		const answer = message("2-WCJQSG-7-bbbbbbbb", { re: asked.id });
		const read = holding(asked, answer);

		expect(
			answers(answer, read, { addresses: ["P9R1KI"], pid: 1 }),
			"another lane's pid 1 is no one process",
		).toBe(false);
		expect(
			answers(answer, read, { addresses: ["LUQ49E"], pid: 1 }),
			"the lane that asked still knows its own by address",
		).toBe(true);
	});

	it("answers this peer's question only when what it answers asked one", () => {
		const self = { addresses: ["LUQ49E"], pid: 1 };
		const asked = message("1-LUQ49E-8-aaaaaaaa", { from: "LUQ49E", pid: 8 });
		const told = message("2-LUQ49E-8-cccccccc", {
			from: "LUQ49E",
			pid: 8,
			intent: "finding",
		});
		const answer = message("3-WCJQSG-7-bbbbbbbb", {
			re: asked.id,
			intent: "fyi",
		});
		const thanks = message("4-WCJQSG-7-dddddddd", { re: told.id });
		const read = holding(asked, told, answer, thanks);

		expect(
			answersQuestion(answer, read, self),
			"an answer to the peer's question answers it",
		).toBe(true);
		expect(
			answersQuestion(thanks, read, self),
			"a reply to the peer's finding answers no question",
		).toBe(false);
		expect(
			answersQuestion(answer, read, { addresses: ["P9R1KI"], pid: 1 }),
			"an answer to another peer's question does not answer this one's",
		).toBe(false);
		expect(
			answersQuestion(asked, read, self),
			"the question itself answers nothing",
		).toBe(false);
	});
});

describe("the groups a question may not go to", () => {
	it("are every named group, a peer beside them or none", () => {
		expect(askedWhole("question", ["#harness", "#optimus"], [])).toEqual([
			"#harness",
			"#optimus",
		]);
		expect(askedWhole("question", ["#harness", "@P9R1KI"], [])).toEqual([
			"#harness",
		]);
		expect(askedWhole("question", ["@P9R1KI"], [])).toEqual([]);
	});

	it("leave the machine's group to its own refusal", () => {
		expect(askedWhole("question", ["#harness", ALL], [])).toEqual(["#harness"]);
		expect(askedWhole("question", [ALL], [])).toEqual([]);
	});

	it("are none for any other intent", () => {
		for (const intent of ["fyi", "finding", "hold", "pivot"]) {
			expect(askedWhole(intent, ["#harness"], []), intent).toEqual([]);
		}
	});

	it("leave out where a hold or the question put right went, and no other", () => {
		expect(askedWhole("question", ["#harness"], ["#harness"])).toEqual([]);
		expect(
			askedWhole("question", ["#harness", "#optimus"], ["#harness"]),
		).toEqual(["#optimus"]);
	});
});

describe("a replacement", () => {
	it("may replace only what its own sender said before it", () => {
		const said = message("1-WCJQSG-7-aaaaaaaa");
		expect(
			mayReplace(message("2-WCJQSG-9-bbbbbbbb"), said),
			"a later message from the same address may replace it",
		).toBe(true);
		expect(
			mayReplace(message("2-X-7-bbbbbbbb", { from: "X" }), said),
			"a later message from the same process may replace it",
		).toBe(true);
		expect(
			mayReplace(
				message("2-P9R1KI-3-bbbbbbbb", { from: "P9R1KI", pid: 3 }),
				said,
			),
			"another sender's message may not replace it",
		).toBe(false);
		expect(
			mayReplace(message("0-WCJQSG-7-bbbbbbbb"), said),
			"an earlier message may not replace it",
		).toBe(false);
	});
});

describe("an id as written", () => {
	const ids = ["1-WCJQSG-7-aaaaaaaa", "2-LUQ49E-8-bbbbbbbb", "3-X-1-ab"];

	it("names a message whole or by its last part", () => {
		expect(idNamed("2-LUQ49E-8-bbbbbbbb", ids)).toBe("2-LUQ49E-8-bbbbbbbb");
		expect(idNamed(" aaaaaaaa ", ids)).toBe("1-WCJQSG-7-aaaaaaaa");
	});

	it("names nothing it does not match exactly once", () => {
		expect(idNamed("cccccccc", ids)).toBeUndefined();
		expect(idNamed("", ids)).toBeUndefined();
		expect(idNamed("a", ids)).toBeUndefined();
		expect(idNamed("ab", [...ids, "4-Y-1-ab"])).toBeUndefined();
	});
});
