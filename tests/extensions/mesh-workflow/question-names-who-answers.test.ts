/**
 * A question put to a group that names no peer: refused with both
 * ways out, since every member would start a turn to learn it was not
 * theirs to answer, while a question that names who must answer, a
 * hold, an answer and anything else sent to a group go as they did.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { shortId } from "../../../lib/mesh/message.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import {
	fixture,
	fromElsewhere,
	onQuest,
	peer,
	send,
	startSession,
} from "./support/mesh.ts";

/** The messages lying in the fixture's folder. */
function sent() {
	const messages = folderTransport(join(fixture.paths.mesh, "messages"));
	return messages.ids().map((id) => messages.read(id));
}

/** A session beside two peers who share a group. */
async function besideTwo() {
	peer("session-p", ["P9R1KI"], ["#optimus/work"]);
	peer("session-w", ["WCJQSG"], ["#optimus/work"]);
	return startSession();
}

describe("a question put to a group", () => {
	// A question put to a group of seven woke each of them to say it
	// was not theirs (11 December).
	it("is refused where it names no peer, saying both ways out", async () => {
		const { tools } = await besideTwo();

		const answer = await send(
			tools,
			"#optimus/work",
			"question",
			"who holds the queue?",
		);

		expect(answer).toContain(
			"Not sent: a question starts a turn in every peer it reaches, and #optimus/work is a group, so each member would spend one to learn whether it was theirs to answer.",
		);
		expect(answer).toContain(
			"Put it to the peer that must answer, by its address, or to `need` with `about` saying what it is about, which finds the one live cell that works on it.",
		);
		expect(sent()).toEqual([]);
	});

	it("is refused where the mesh picks its work's group for it, saying it did", async () => {
		// Another peer on this peer's quest, so routing keeps it there.
		onQuest();
		peer("session-q", ["5GV2AH"], ["#quest/5gv2ah/7m6jkg"]);
		const { tools } = await startSession();

		const answer = await tools
			.get("mesh_send")
			?.execute("call-1", { intent: "question", text: "Who has lunch?" });

		expect(answer?.content[0]?.text).toContain(
			"Not sent: a question starts a turn in every peer it reaches, and #quest/5gv2ah/7m6jkg is a group",
		);
		expect(answer?.content[0]?.text).toContain(
			"It named no group, so it goes to #quest/5gv2ah/7m6jkg:",
		);
		expect(sent()).toEqual([]);
	});

	// A member of a named group is asked whoever else the question
	// names (`asksEach`), so a peer beside a group saves no turn.
	it("is refused where a peer is named beside the group, saying to leave it out", async () => {
		const { tools } = await besideTwo();

		const answer = await send(
			tools,
			"P9R1KI, #optimus/work",
			"question",
			"who holds the queue?",
		);

		expect(answer).toContain(
			"Not sent: a question starts a turn in every peer it reaches, and #optimus/work is a group",
		);
		expect(answer).toContain(
			"Leave #optimus/work out and it asks P9R1KI alone.",
		);
		expect(sent()).toEqual([]);
	});

	it("is left to the machine's own refusal where it names the machine", async () => {
		const { tools } = await besideTwo();

		const answer = await send(tools, "machine", "question", "who is here?");

		expect(answer).toContain("Not sent: #machine takes only holds");
	});

	it("goes to the peers it opens by naming", async () => {
		const { tools } = await besideTwo();

		const answer = await send(
			tools,
			"#optimus/work",
			"question",
			"P9R1KI: may I write the queue?",
		);

		expect(answer).toContain("Sent as");
		expect(sent().map((one) => one?.to)).toEqual([["@P9R1KI"]]);
	});

	it("goes to each peer named by address, and to several", async () => {
		const { tools } = await besideTwo();

		const answer = await send(
			tools,
			"P9R1KI, WCJQSG",
			"question",
			"which of you holds the queue?",
		);

		expect(answer).toContain("Sent as");
		expect(sent().map((one) => one?.to)).toEqual([["@P9R1KI", "@WCJQSG"]]);
	});
});

describe("a question that replaces what went to a group", () => {
	it("is refused where what it replaces asked nobody", async () => {
		const { tools } = await besideTwo();
		await send(tools, "#optimus/work", "fyi", "the queue is back");
		const [told] = sent();

		const answer = await tools.get("mesh_send")?.execute("call-2", {
			intent: "question",
			text: "who holds the queue?",
			supersedes: told ? shortId(told) : "",
		});

		expect(answer?.content[0]?.text).toContain(
			"Not sent: a question starts a turn",
		);
		expect(sent()).toHaveLength(1);
	});

	it("goes where the question it puts right went", async () => {
		const { tools } = await besideTwo();
		await send(tools, "#optimus/work", "hold", "park for a reboot");
		const [hold] = sent();
		await tools.get("mesh_send")?.execute("call-2", {
			to: "#optimus/work",
			intent: "question",
			text: "is everyone parked?",
			re: hold ? shortId(hold) : "",
		});
		const asked = sent().find((one) => one?.intent === "question");

		const answer = await tools.get("mesh_send")?.execute("call-3", {
			intent: "question",
			text: "is everyone parked and pushed?",
			supersedes: asked ? shortId(asked) : "",
		});

		expect(answer?.content[0]?.text).toContain("Sent as");
		expect(
			sent()
				.filter((one) => one?.intent === "question")
				.map((one) => one?.to),
		).toEqual([["#optimus/work"], ["#optimus/work"]]);
	});
});

describe("what a group still takes", () => {
	it("is a hold, a finding and an fyi, each as before", async () => {
		const { tools } = await besideTwo();

		const hold = await send(
			tools,
			"#optimus/work",
			"hold",
			"park for a reboot",
		);
		const finding = await send(
			tools,
			"#optimus/work",
			"finding",
			"the queue stalls",
		);
		const fyi = await send(tools, "#optimus/work", "fyi", "the queue is back");

		expect([hold, finding, fyi].map((one) => one.includes("Sent as"))).toEqual([
			true,
			true,
			true,
		]);
		expect(sent().map((one) => one?.to)).toEqual([
			["#optimus/work"],
			["#optimus/work"],
			["#optimus/work"],
		]);
	});

	it("is a question under another's hold that went there, which each peer it parked answers", async () => {
		const { tools } = await besideTwo();
		const hold = fromElsewhere({
			from: "P9R1KI",
			to: ["#optimus/work"],
			intent: "hold",
			text: "park for a reboot",
		});

		const answer = await tools.get("mesh_send")?.execute("call-2", {
			to: "#optimus/work",
			intent: "question",
			text: "parked; may I carry on at ten?",
			re: shortId(hold),
		});

		expect(answer?.content[0]?.text).toContain("Sent as");
		expect(
			sent()
				.filter((one) => one?.intent === "question")
				.map((one) => one?.to),
		).toEqual([["#optimus/work"]]);
	});

	it("is no question under a hold put to a group the hold never went to", async () => {
		const { tools } = await besideTwo();
		peer("session-s", ["2HN63P"], ["#stick"]);
		const hold = fromElsewhere({
			from: "P9R1KI",
			to: ["#optimus/work"],
			intent: "hold",
			text: "park for a reboot",
		});

		const answer = await tools.get("mesh_send")?.execute("call-2", {
			to: "#stick",
			intent: "question",
			text: "parked; may I carry on at ten?",
			re: shortId(hold),
		});

		expect(answer?.content[0]?.text).toContain(
			"Not sent: a question starts a turn in every peer it reaches, and #stick is a group",
		);
	});
});
