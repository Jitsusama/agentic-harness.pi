/**
 * A question whose asker lived on a linked machine and has gone: an
 * answer to it is read by nobody, so it is held back, still owed, while
 * the node keeps its asker gone, and asked again once it is back. On
 * 4 December a question from a room lane that had gone was
 * asked again every five minutes, its answer refused each time
 * (PUR3W9 [bf0bf18e]).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fromElsewhere, goneFrom, peer, startSession } from "./support/mesh.ts";

describe("a question from an asker gone elsewhere", () => {
	const later = () => vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
	// Past the two minutes a going is kept before an answer is refused.
	const keptGone = () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(Date.now() + 3 * 60 * 1000);
	};
	afterEach(() => vi.useRealTimers());
	const start = (ctx: Record<string, unknown> = {}) =>
		startSession(
			{},
			{ isIdle: () => true, ...ctx },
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
	// A session with a screen, whose notices go to `notify`.
	const onScreen = (notify: (...said: unknown[]) => void) => ({
		hasUI: true,
		ui: new Proxy(
			{},
			{ get: (_, name) => (name === "notify" ? notify : () => undefined) },
		),
	});
	const askedAgain = (sent: readonly { message: { content: unknown } }[]) =>
		sent.map((one) => String(one.message.content)).join("\n");

	it("is still owed once an answer to it is refused, asked again when its asker is back", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent, tools } = await start();
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);
		keptGone();
		const answer = await tools
			.get("mesh_send")
			?.execute("call-1", { intent: "fyi", text: "yes", re: question.id });
		expect(answer?.content[0]?.text, "refused").toMatch(/^Not sent: /);
		peer("01a2-zq7k2m", ["ZQ7K2M"], []);

		later();

		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(sent[1]?.message.content).toMatch(/^Asked again: this question/);
	});

	it("is asked again in full once its asker is back, though answers to it were refused", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent, tools } = await start();
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		const refused = async (call: string) => {
			goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);
			const answer = await tools
				.get("mesh_send")
				?.execute(call, { intent: "fyi", text: "yes", re: question.id });
			expect(answer?.content[0]?.text, "refused").toMatch(/^Not sent: /);
			goneFrom("room-a", "ZQ7K2M", 0);
		};
		keptGone();
		await refused("call-1");
		for (const [call, count] of [
			["call-2", 2],
			["call-3", 3],
		] as const) {
			later();
			await vi.waitFor(() => expect(sent).toHaveLength(count));
			await refused(call);
		}

		later();
		await vi.waitFor(() => expect(sent).toHaveLength(4));
		expect(sent[3]?.message.content).toMatch(/^Asked again: this question/);
		later();
		await vi.waitFor(() => expect(sent).toHaveLength(5));
		later();
		// Time for several looks, none of which may ask it again.
		await new Promise((done) => setTimeout(done, 100));
		expect(sent, "asked no more").toHaveLength(5);
	});

	// Without the bound, an asker that keeps coming and going is asked
	// until the hour (round 000013 on #2798, B; round 000001 on #2800, B).
	it("takes back only so many askings, however often its asker comes and goes", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent, tools } = await start();
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		vi.useFakeTimers({ toFake: ["Date"] });
		for (const [call, count] of [
			["call-1", 2],
			["call-2", 3],
			["call-3", 4],
			["call-4", 5],
		] as const) {
			later();
			await vi.waitFor(() => expect(sent).toHaveLength(count));
			goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);
			const answer = await tools
				.get("mesh_send")
				?.execute(call, { intent: "fyi", text: "yes", re: question.id });
			expect(answer?.content[0]?.text, "refused").toMatch(/^Not sent: /);
			goneFrom("room-a", "ZQ7K2M", 0);
		}

		later();
		// Time for several looks, none of which may ask it again.
		await new Promise((done) => setTimeout(done, 100));
		expect(sent, "asked twice more, then two taken back").toHaveLength(5);
	});

	it("takes back an asking once, however often an answer to it is refused", async () => {
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent, tools } = await start();
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		later();
		await vi.waitFor(() => expect(sent).toHaveLength(3));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);
		for (const call of ["call-1", "call-2"]) {
			const answer = await tools
				.get("mesh_send")
				?.execute(call, { intent: "fyi", text: "yes", re: question.id });
			expect(answer?.content[0]?.text, "refused").toMatch(/^Not sent: /);
		}
		goneFrom("room-a", "ZQ7K2M", 0);

		later();
		await vi.waitFor(() => expect(sent).toHaveLength(4));
		later();
		// Time for several looks, none of which may ask it again.
		await new Promise((done) => setTimeout(done, 100));
		expect(sent, "asked once more").toHaveLength(4);
	});

	it("says nothing of letting go a question never held back", async () => {
		const notify = vi.fn();
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start(onScreen(notify));
		asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		later();
		await vi.waitFor(() => expect(sent).toHaveLength(3));
		later();
		// Time for the look past its last asking, which lets it go.
		await new Promise((done) => setTimeout(done, 100));

		const letGo = notify.mock.calls.filter(([text]) =>
			String(text).startsWith("Mesh: let go"),
		);
		expect(letGo, "said nothing").toHaveLength(0);
	});

	it("says once on screen that it holds a question back", async () => {
		const notify = vi.fn();
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start(onScreen(notify));
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		// Time for several looks, each holding it back.
		await new Promise((done) => setTimeout(done, 100));
		later();
		// Time for the next look, which must say nothing more.
		await new Promise((done) => setTimeout(done, 100));

		const held = notify.mock.calls.filter(([text]) =>
			String(text).startsWith("Mesh: holding back"),
		);
		expect(held, "said once").toHaveLength(1);
	});

	it("says so again once it is held back after it was asked again", async () => {
		const notify = vi.fn();
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start(onScreen(notify));
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		const gone = () =>
			goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);
		const heldSaid = () =>
			notify.mock.calls.filter(([text]) =>
				String(text).startsWith("Mesh: holding back"),
			).length;

		gone();
		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		await vi.waitFor(() => expect(heldSaid(), "held").toBe(1));
		goneFrom("room-a", "ZQ7K2M", 0);
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		gone();
		later();

		await vi.waitFor(() => expect(heldSaid(), "held again").toBe(2));
	});

	it("says on screen when it lets a once held question go past its last asking", async () => {
		const notify = vi.fn();
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start(onScreen(notify));
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		await vi.waitFor(() =>
			expect(String(notify.mock.calls.at(-1)?.[0])).toMatch(
				/^Mesh: holding back/,
			),
		);
		goneFrom("room-a", "ZQ7K2M", 0);
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		later();
		await vi.waitFor(() => expect(sent).toHaveLength(3));
		later();

		await vi.waitFor(() =>
			expect(String(notify.mock.calls.at(-1)?.[0])).toMatch(/^Mesh: let go /),
		);
	});

	it("says on screen when it lets a held question go at the hour", async () => {
		const notify = vi.fn();
		goneFrom("room-a", "ZQ7K2M", 0);
		const { sent } = await start(onScreen(notify));
		const question = asked();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		goneFrom("room-a", "ZQ7K2M", Date.parse(question.at) + 1000);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		await vi.waitFor(() =>
			expect(String(notify.mock.calls.at(-1)?.[0])).toMatch(
				/^Mesh: holding back/,
			),
		);
		vi.setSystemTime(Date.parse(question.at) + 61 * 60 * 1000);

		await vi.waitFor(() =>
			expect(String(notify.mock.calls.at(-1)?.[0])).toMatch(/^Mesh: let go /),
		);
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
