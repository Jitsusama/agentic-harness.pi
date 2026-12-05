/**
 * An answer that names its question by short id instead of replying to
 * it: the asker's turn and what it is told is stuck, and what the peer
 * that sent it is asked again.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { shortId } from "../../../lib/mesh/message.ts";
import { fromElsewhere, peer, sentOut, startSession } from "./support/mesh.ts";

type Session = Awaited<ReturnType<typeof startSession>>;

/** Past the time a question is asked again, or said to be stuck. */
const later = () => vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
afterEach(() => vi.useRealTimers());

/** A session looking at what it owes and awaits every 20 ms. */
const start = () =>
	startSession(
		{},
		{ isIdle: () => true },
		[],
		undefined,
		undefined,
		undefined,
		20,
	);

/** What was handed over with a turn of its own. */
const turns = (sent: Session["sent"]) =>
	sent.filter((one) => JSON.stringify(one.options) === '{"triggerTurn":true}');

const said = (sent: Session["sent"]) =>
	sent.map((one) => String(one.message.content)).join("\n");

/** Ask WCJQSG whether equilibrius is ready, answering the question sent. */
async function askedOfWcjqsg(tools: Session["tools"]) {
	peer("session-w", ["WCJQSG"], []);
	await tools.get("mesh_send")?.execute("call-1", {
		to: "WCJQSG",
		intent: "question",
		text: "is equilibrius ready again?",
	});
	const asked = sentOut().at(-1);
	if (asked?.intent !== "question") throw new Error("no question was sent");
	return asked;
}

describe("a line put to an asker that names its question", () => {
	it("starts an idle asker's turn as its answer, though sent as an fyi", async () => {
		const { sent, tools } = await start();
		const asked = await askedOfWcjqsg(tools);

		fromElsewhere({
			to: ["@7M6JKG"],
			text: `on ${shortId(asked)}: yes, since noon`,
		});

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.options).toEqual({ triggerTurn: true });
		expect(JSON.stringify(sent[0]?.message.details)).toContain(
			"answering this peer's question",
		);
	});

	it("starts one turn, however many lines name the question after", async () => {
		const { sent, tools } = await start();
		const asked = await askedOfWcjqsg(tools);
		const names = (text: string) =>
			fromElsewhere({ to: ["@7M6JKG"], text: `${text} ${shortId(asked)}` });

		names("yes, on");
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		names("as I said on");
		names("and once more,");
		await vi.waitFor(() => expect(said(sent)).toContain("and once more,"));

		expect(turns(sent), "the first line alone").toHaveLength(1);
	});

	it("starts no turn for a line naming a question a reply has answered", async () => {
		const { sent, tools } = await start();
		const asked = await askedOfWcjqsg(tools);
		fromElsewhere({ to: ["@7M6JKG"], re: asked.id, text: "yes, since noon" });
		await vi.waitFor(() => expect(sent).toHaveLength(1));

		fromElsewhere({
			to: ["@7M6JKG"],
			text: `as I said on ${shortId(asked)}, since noon`,
		});
		await vi.waitFor(() => expect(said(sent)).toContain("as I said on"));

		expect(turns(sent), "the reply alone").toHaveLength(1);
	});

	it("starts no turn when it names no question, as any fyi to an idle peer", async () => {
		const { sent, tools } = await start();
		await askedOfWcjqsg(tools);

		fromElsewhere({ to: ["@7M6JKG"], text: "yes, since noon" });

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.options).not.toEqual({ triggerTurn: true });
	});

	it("starts no turn when a peer the question wasn't asked of names it", async () => {
		const { sent, tools } = await start();
		const asked = await askedOfWcjqsg(tools);

		fromElsewhere({
			from: "A2VLJN",
			pid: process.pid + 2,
			to: ["@7M6JKG"],
			text: `still open: ${shortId(asked)}`,
		});

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.options).not.toEqual({ triggerTurn: true });
	});

	it("starts no turn when the question named is another peer's", async () => {
		const { sent } = await start();
		peer("session-w", ["WCJQSG"], []);
		const theirs = fromElsewhere({
			from: "ZQ7K2M",
			pid: process.pid + 2,
			intent: "question",
			to: ["@WCJQSG"],
			text: "is equilibrius ready again?",
		});

		fromElsewhere({
			to: ["@7M6JKG"],
			text: `I told ZQ7K2M yes on ${shortId(theirs)}`,
		});

		await vi.waitFor(() => expect(said(sent)).toContain("I told ZQ7K2M"));
		expect(
			sent.map((one) => one.options),
			"no turn for either line",
		).not.toContainEqual({ triggerTurn: true });
	});

	it("leaves the asker told of nothing stuck", async () => {
		const { sent, tools } = await start();
		const asked = await askedOfWcjqsg(tools);
		fromElsewhere({
			to: ["@7M6JKG"],
			text: `on ${shortId(asked)}: yes, since noon`,
		});
		await vi.waitFor(() => expect(sent).toHaveLength(1));

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		// any time: several looks, none of which may say it is stuck.
		await new Promise((done) => setTimeout(done, 100));

		expect(said(sent)).not.toContain("has had no answer");
	});

	it("leaves the asker told it is stuck when another peer names it", async () => {
		const { sent, tools } = await start();
		const asked = await askedOfWcjqsg(tools);
		fromElsewhere({
			from: "A2VLJN",
			pid: process.pid + 2,
			to: ["@7M6JKG"],
			text: `still open: ${shortId(asked)}`,
		});
		await vi.waitFor(() => expect(sent).toHaveLength(1));

		vi.useFakeTimers({ toFake: ["Date"] });
		later();

		await vi.waitFor(() =>
			expect(said(sent)).toContain("has had no answer from WCJQSG"),
		);
	});
});

// Two questions from one asker: with one alone open, a line to its
// asker that names no `re` is taken as its answer anyway (send.ts).
describe("a peer that answers two questions in a line naming them", () => {
	/** ZQ7K2M asks this peer two questions; both handed over. */
	async function askedTwice(sent: Session["sent"]) {
		peer("01a2-zq7k2m", ["ZQ7K2M"], []);
		peer("session-w", ["WCJQSG"], []);
		const asks = (text: string) =>
			fromElsewhere({
				from: "ZQ7K2M",
				intent: "question",
				to: ["@7M6JKG"],
				text,
			});
		const first = asks("ready?");
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		const second = asks("and tested?");
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		return [shortId(first), shortId(second)] as const;
	}

	/** Say `text` to `to` as an fyi, then pass the time to be asked again. */
	async function saysThenWaits(
		tools: Session["tools"],
		to: string,
		text: string,
	) {
		const before = sentOut().length;
		await tools
			.get("mesh_send")
			?.execute("call-1", { to, intent: "fyi", text });
		expect(sentOut(), "it went").toHaveLength(before + 1);
		expect(sentOut().at(-1)?.re, "sent as no reply").toBeUndefined();
		vi.useFakeTimers({ toFake: ["Date"] });
		later();
	}

	it("is asked neither again", async () => {
		const { sent, tools } = await start();
		const [first, second] = await askedTwice(sent);

		await saysThenWaits(tools, "ZQ7K2M", `${first}: ready. ${second}: yes.`);
		// any time: several looks, none of which may ask either again.
		await new Promise((done) => setTimeout(done, 100));

		expect(said(sent)).not.toContain("Asked again");
	});

	it("is asked again the one its line didn't name", async () => {
		const { sent, tools } = await start();
		const [first] = await askedTwice(sent);

		await saysThenWaits(tools, "ZQ7K2M", `${first}: ready since noon`);

		await vi.waitFor(() =>
			expect(said(sent)).toContain("Asked again: this question was"),
		);
	});

	it("is asked both again when its line names them to somebody else", async () => {
		const { sent, tools } = await start();
		const [first, second] = await askedTwice(sent);

		await saysThenWaits(tools, "WCJQSG", `${first} and ${second} must wait`);

		await vi.waitFor(() =>
			expect(said(sent)).toContain("Asked again: these questions were"),
		);
	});
});
