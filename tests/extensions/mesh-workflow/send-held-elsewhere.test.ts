/**
 * A send that names a message this machine's folder lacks and the
 * session's own log holds, as a session carried here from the machine
 * that asked it does: it goes with the message's whole id, for the
 * machine that holds it to match, and is judged here as one read.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GLANCE, NOTED } from "../../../extensions/mesh-workflow/delivery.ts";
import {
	loggedIn,
	SEND_TOOL,
} from "../../../extensions/mesh-workflow/tools/logged.ts";
import { type Message, shortId } from "../../../lib/mesh/message.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import { unanswered } from "../../../lib/mesh/unanswered.ts";
import {
	fixture,
	fromElsewhere,
	noNode,
	onQuest,
	peer,
	sentOut,
	startSession,
} from "./support/mesh.ts";

/** The address the fixture's quest signs with. */
const OWN = "7M6JKG";

/** The peer that asked before the session moved. */
const ASKER = "XP2B6K";

/** What a send says of an id it found only in the session's log. */
const elsewhere = (one: Message): string =>
	`[${shortId(one)}] isn't held on this machine, so it went with that id for the machine that holds it to match`;

/**
 * A message as another machine's folder holds it, which this one's
 * doesn't: written there by `from`, in a process that isn't this one.
 */
function heldElsewhere(over: {
	from: string;
	intent: Message["intent"];
	to?: string[];
	text?: string;
}): Message {
	return folderTransport(join(fixture.root, "another-machine")).send({
		to: [`@${OWN}`],
		text: "may I merge it?",
		pid: process.pid + 7,
		...over,
	});
}

/** The log's entry for messages handed over in full. */
const delivery = (...messages: Message[]) => ({
	type: "custom_message",
	customType: NOTED,
	details: { messages, glanced: [], at: Date.now() },
});

/** The log's entry for one glance as it arrived. */
const glance = (message: Message) => ({
	type: "custom",
	customType: GLANCE,
	data: { message, why: "an fyi" },
});

/** The log's entry for a tool's answer. */
const answered = (toolName: string, details: unknown) => ({
	type: "message",
	message: { role: "toolResult", toolName, details },
});

/** A session on the fixture's quest whose log holds `branch`. */
async function carriedHere(branch: unknown[]) {
	onQuest();
	peer("the-asker", [ASKER], []);
	const { tools } = await startSession(noNode(), {}, branch);
	const send = async (params: Record<string, unknown>): Promise<string> => {
		const answer = await tools
			.get("mesh_send")
			?.execute("call-1", { intent: "fyi", text: "yes", ...params });
		return answer?.content[0]?.text ?? "";
	};
	return { send };
}

describe("the messages a session's log holds", () => {
	it("are those handed over in full, those glanced and those it sent, in the log's order", () => {
		const asked = heldElsewhere({ from: ASKER, intent: "question" });
		const news = heldElsewhere({ from: ASKER, intent: "fyi" });
		const said = heldElsewhere({ from: OWN, intent: "hold" });

		expect(
			loggedIn([
				delivery(asked),
				glance(news),
				answered(SEND_TOOL, { sent: true, message: said }),
			]),
		).toEqual([asked, news, said]);
	});

	it("leave out what is no message, another tool's answer and a send that wasn't sent", () => {
		const asked = heldElsewhere({ from: ASKER, intent: "question" });

		expect(
			loggedIn([
				null,
				"a line",
				{ type: "custom_message", customType: NOTED, details: null },
				{
					type: "custom_message",
					customType: NOTED,
					details: { messages: {} },
				},
				delivery({ ...asked, id: 7 } as never),
				{
					type: "custom_message",
					customType: "another",
					details: { messages: [asked] },
				},
				{ type: "custom", customType: "another", data: { message: asked } },
				{ type: "custom", customType: GLANCE, data: null },
				answered("mesh_read", { sent: true, message: asked }),
				answered(SEND_TOOL, { sent: false }),
				answered(SEND_TOOL, null),
				{
					type: "message",
					message: {
						role: "user",
						toolName: SEND_TOOL,
						details: { message: asked },
					},
				},
			]),
		).toEqual([]);
	});
});

describe("a send naming a message only the session's log holds", () => {
	it("answers a question handed over in full, by its whole id, to its asker", async () => {
		const asked = heldElsewhere({ from: ASKER, intent: "question" });
		const { send } = await carriedHere([delivery(asked)]);

		const said = await send({ re: shortId(asked) });

		expect(sentOut().map(({ re, to }) => ({ re, to }))).toEqual([
			{ re: asked.id, to: [`@${ASKER}`] },
		]);
		expect(said).toContain(elsewhere(asked));
		expect(said).not.toContain("answers nothing");
	});

	it("closes the question as the machine that holds it reads the two", async () => {
		const asked = heldElsewhere({ from: ASKER, intent: "question" });
		const { send } = await carriedHere([delivery(asked)]);
		const open = (messages: Message[]) =>
			unanswered(messages, () => []).map((one) => one.message.id);

		await send({ re: shortId(asked) });

		expect(open([asked]), "open until it is answered").toEqual([asked.id]);
		expect(open([asked, ...sentOut()])).toEqual([]);
	});

	it("answers one the log holds twice, glanced and then handed over", async () => {
		const asked = heldElsewhere({ from: ASKER, intent: "question" });
		const { send } = await carriedHere([glance(asked), delivery(asked)]);

		await send({ re: shortId(asked) });

		expect(sentOut().map(({ re }) => re)).toEqual([asked.id]);
	});

	it("answers one it glanced, named whole", async () => {
		const asked = heldElsewhere({ from: ASKER, intent: "question" });
		const { send } = await carriedHere([glance(asked)]);

		const said = await send({ re: asked.id });

		expect(sentOut().map(({ re }) => re)).toEqual([asked.id]);
		expect(said).toContain(elsewhere(asked));
	});

	it("replaces a message of its own, which goes where that one went", async () => {
		const own = heldElsewhere({ from: OWN, intent: "fyi", to: [`@${ASKER}`] });
		const { send } = await carriedHere([
			answered(SEND_TOOL, { sent: true, message: own }),
		]);

		const said = await send({ supersedes: shortId(own), text: "rather, no" });

		expect(sentOut().map(({ supersedes, to }) => ({ supersedes, to }))).toEqual(
			[{ supersedes: own.id, to: [`@${ASKER}`] }],
		);
		expect(said).toContain(elsewhere(own));
		expect(said).not.toContain("replaces nothing");
	});

	it("says another peer's message is not its to replace", async () => {
		const theirs = heldElsewhere({ from: ASKER, intent: "fyi" });
		const { send } = await carriedHere([delivery(theirs)]);

		const said = await send({ to: ASKER, supersedes: shortId(theirs) });

		expect(said).toContain(
			` was sent by ${ASKER}, and only a message's sender may replace it, so it replaces nothing`,
		);
		expect(said).not.toContain("isn't held on this machine");
	});

	it("leaves its own hold held where the send doesn't say it ends it", async () => {
		const hold = heldElsewhere({
			from: OWN,
			intent: "hold",
			to: [`@${ASKER}`],
		});
		const { send } = await carriedHere([
			answered(SEND_TOOL, { sent: true, message: hold }),
		]);

		const said = await send({ to: ASKER, re: shortId(hold) });

		expect(sentOut().map(({ re }) => re)).toEqual([undefined]);
		expect(said).toContain(
			`[${shortId(hold)}] is this peer's own hold, and answering it ends it for every peer it parked, so re was left out and it still holds`,
		);
	});

	it("ends its own hold where the send says so", async () => {
		const hold = heldElsewhere({
			from: OWN,
			intent: "hold",
			to: [`@${ASKER}`],
		});
		const { send } = await carriedHere([
			answered(SEND_TOOL, { sent: true, message: hold }),
		]);

		const said = await send({ to: ASKER, re: shortId(hold), endsHold: true });

		expect(sentOut().map(({ re }) => re)).toEqual([hold.id]);
		expect(said).toContain(elsewhere(hold));
		expect(said).toContain(`It ends [${shortId(hold)}], this peer's own hold`);
	});

	it("says it waits on no hold of another peer's that it answers from here", async () => {
		const hold = heldElsewhere({ from: ASKER, intent: "hold" });
		const { send } = await carriedHere([delivery(hold)]);

		const said = await send({ re: shortId(hold), text: "parked" });

		expect(sentOut().map(({ re }) => re)).toEqual([hold.id]);
		expect(said).not.toContain("This peer waits on");
	});
});

describe("a send naming a message nothing here holds", () => {
	it("answers nothing where the log holds two that end alike", async () => {
		const asked = heldElsewhere({ from: ASKER, intent: "question" });
		const twin = { ...asked, id: `1-${ASKER}-9-${shortId(asked)}` };
		const { send } = await carriedHere([delivery(asked, twin)]);

		const said = await send({ to: ASKER, re: shortId(asked) });

		expect(sentOut().map(({ re }) => re)).toEqual([undefined]);
		expect(said).toContain(
			`No message has the id ${shortId(asked)}, so it answers nothing.`,
		);
	});

	it("answers nothing where neither the folder nor the log holds it", async () => {
		const { send } = await carriedHere([]);

		const said = await send({ to: ASKER, re: "ffffffff" });

		expect(sentOut().map(({ re }) => re)).toEqual([undefined]);
		expect(said).toContain(
			"No message has the id ffffffff, so it answers nothing.",
		);
	});

	it("says nothing of another machine where the folder holds the message", async () => {
		const asked = fromElsewhere({ from: ASKER, intent: "question" });
		const { send } = await carriedHere([delivery(asked)]);

		const said = await send({ re: shortId(asked) });

		expect(sentOut().map(({ re }) => re)).toEqual([asked.id]);
		expect(said).not.toContain("isn't held on this machine");
	});
});
