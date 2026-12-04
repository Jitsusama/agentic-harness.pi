/**
 * A question whose asker lived on a linked machine and has gone: an
 * answer to it is read by nobody, so it is owed no more and not asked
 * again. On 4 December a question from a room lane that had gone was
 * asked again every five minutes, its answer refused each time
 * (PUR3W9 [bf0bf18e]).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fromElsewhere, goneFrom, peer, startSession } from "./support/mesh.ts";

describe("a question from an asker gone elsewhere", () => {
	const later = () => vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
	afterEach(() => vi.useRealTimers());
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
	const asked = () =>
		fromElsewhere({
			from: "ZQ7K2M",
			intent: "question",
			to: ["@7M6JKG"],
			text: "ready?",
		});
	const askedAgain = (sent: readonly { message: { content: unknown } }[]) =>
		sent.map((one) => String(one.message.content)).join("\n");

	it("is asked nothing again once an answer to it is refused", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent, tools } = await start();
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);
		const answer = await tools
			.get("mesh_send")
			?.execute("call-1", { intent: "fyi", text: "yes", re: question.id });
		expect(answer?.content[0]?.text, "refused").toMatch(/^Not sent: /);
		// Gone no longer, so only the refusal writes it off.
		goneFrom("room-a", "ZQ7K2M", 0);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		// Time for an ask-again it shouldn't send to arrive.
		await new Promise((done) => setTimeout(done, 100));

		expect(askedAgain(sent)).not.toContain("Asked again");
	});

	it("is asked nothing again where its asker has gone since it asked", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start();
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		// Time for an ask-again it shouldn't send to arrive.
		await new Promise((done) => setTimeout(done, 100));

		expect(askedAgain(sent)).not.toContain("Asked again");
	});

	it("is asked again where a session here still goes by its asker's address", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start();
		peer("01a2-zq7k2m", ["ZQ7K2M"], []);
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();

		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(sent[1]?.message.content).toMatch(/^Asked again: this question/);
	});

	it("is asked again where its asker went only a moment ago", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start();
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 5 * 60 * 1000);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();

		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(sent[1]?.message.content).toMatch(/^Asked again: this question/);
	});

	it("is asked again once its asker is seen again", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start();
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		// Time for an ask-again it shouldn't send to arrive.
		await new Promise((done) => setTimeout(done, 100));
		expect(askedAgain(sent), "while gone").not.toContain("Asked again");

		peer("01a2-zq7k2m", ["ZQ7K2M"], []);
		later();

		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(sent[1]?.message.content).toMatch(/^Asked again: this question/);
	});

	it("is asked again where its asker went before it asked", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start();
		asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));

		vi.useFakeTimers({ toFake: ["Date"] });
		later();

		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(sent[1]?.message.content).toMatch(/^Asked again: this question/);
	});
});
