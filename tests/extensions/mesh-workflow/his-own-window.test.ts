/**
 * The person's own window takes no turn from an agent. On 9 December
 * a cell's question, put to the address of a window the person sat
 * typing in, started a turn there, and his words waited behind it. So
 * a question, hold or pivot put to such a window is kept whole and
 * read with his next line, as a pause keeps one, and its sender is
 * told at once where to send it for an answer now. Every other seat
 * takes its turn as before.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NOTED } from "../../../extensions/mesh-workflow/delivery.ts";
import {
	automatedText,
	START_WORDS_REASON,
} from "../../../lib/internal/automated.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { quietFor, until } from "../../support/until.ts";
import {
	fixture,
	fromElsewhere,
	onQuest,
	ownBoard,
	ownPresence,
	peer,
	type Sent,
	send,
	sentOut,
	startSession,
} from "./support/mesh.ts";

/** A log entry holding words a user said. */
const user = (content: string, id = "e1") => ({
	type: "message",
	id,
	message: { role: "user", content },
});

/** A screen that answers every call it takes with nothing. */
const ui = new Proxy({}, { get: () => () => undefined });

/** A pi of its own with a window, idle. */
const window = { hasUI: true, ui, isIdle: () => true };

/** A window the person opened and has typed in. */
const hisOwn = () => startSession({}, window, [user("fix the lock")]);

/** The fixture's quest `id` made one that orchestrates those below it. */
function orchestrating(id: string) {
	onQuest();
	writeFileSync(
		join(fixture.paths.quests, id, "README.md"),
		`---\nid: ${id}\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\norchestrator: true\n---\n# ${id}\n`,
	);
}

/** What the session was handed in full holding `text`. */
const handed = (sent: readonly Sent[], text: string) =>
	sent.filter(
		(one) =>
			one.message.customType === NOTED && one.message.content.includes(text),
	);

/** Whether anything the session was handed started a turn. */
const turned = (sent: readonly Sent[]) =>
	sent.some(
		(one) => (one.options as { triggerTurn?: boolean })?.triggerTurn === true,
	);

describe("the person's own window", () => {
	it.each([
		["question", "are you still on the lock?"],
		["hold", "hold heavy builds until I say"],
	] as const)(
		"keeps an agent's %s and starts no turn",
		async (intent, text) => {
			const { sent } = await hisOwn();

			fromElsewhere({ intent, to: ["@7M6JKG"], text });

			await until("it is handed over", () => handed(sent, text).length === 1);
			expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: false });
			await quietFor(150);
			expect(turned(sent), "a turn started in his window").toBe(false);
		},
	);

	it("keeps its orchestrator's pivot and starts no turn", async () => {
		orchestrating("QEST-20261021-5GV2AH");
		peer("session-o", ["5GV2AH"], ["#orchestration/5gv2ah"]);
		const { sent } = await hisOwn();
		const text = "drop the lock and take the queue";

		fromElsewhere({ from: "5GV2AH", intent: "pivot", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: false });
	});

	it("owes the agent no answer until its person reads it", async () => {
		const { sent } = await hisOwn();
		const text = "are you still on the lock?";

		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		await quietFor(100);
		expect(
			ownBoard().some((lease) => lease.kind === "answer"),
			"it says it is answering",
		).toBe(false);
	});

	it("still takes its turn for the answer to a question it asked", async () => {
		const { sent, tools } = await hisOwn();
		peer("session-w", ["WCJQSG"], []);
		await send(tools, "WCJQSG", "question", "who has qemu?");
		const asked = sentOut()[0]?.id ?? "";
		const text = "I do, until 03:00.";

		fromElsewhere({ intent: "fyi", re: asked, to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: true });
	});

	it("keeps what it was handed, once, across a reload", async () => {
		const { sent, reload } = await hisOwn();
		const text = "are you still on the lock?";
		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });
		await until("it is handed over", () => handed(sent, text).length === 1);

		await reload();

		await quietFor(200);
		expect(handed(sent, text)).toHaveLength(1);
		expect(turned(sent), "the reload started a turn over it").toBe(false);
	});

	it("says so in its presence, for a sender to read", async () => {
		await hisOwn();

		await until("it says so", () => ownPresence()?.ownWindow === true, 2_000);
	});

	it("is his from the first line he types in it", async () => {
		const { fire, sent } = await startSession({}, window);
		const text = "are you still on the lock?";

		await fire("input", { text: "fix the lock", source: "interactive" });
		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: false });
		expect(ownPresence()?.ownWindow, "its presence").toBe(true);
	});
});

describe("a seat that is not the person's own window", () => {
	const text = "are you still on the lock?";

	it("takes its turn where nobody has typed in it", async () => {
		const { sent } = await startSession({}, window);

		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: true });
		expect(ownPresence()?.ownWindow, "its presence").toBeUndefined();
	});

	it("takes its turn where a start's words opened it, typed in since", async () => {
		const { sent } = await startSession({}, window, [
			user(automatedText(START_WORDS_REASON, "mend the queue")),
			user("how far along is it?", "e2"),
		]);

		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: true });
		expect(ownPresence()?.ownWindow, "its presence").toBeUndefined();
	});

	it("takes its turn where it orchestrates, since it is there to be asked", async () => {
		orchestrating("QEST-20261021-7M6JKG");
		const { sent } = await hisOwn();

		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: true });
		expect(ownPresence()?.ownWindow, "its presence").toBeUndefined();
	});

	it("takes its turn where it has no window", async () => {
		const { sent } = await startSession({}, { isIdle: () => true }, [
			user("fix the lock"),
		]);

		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: true });
	});
});

describe("a sender to the person's own window", () => {
	/** Another session's presence saying it is its person's own window. */
	const theirs = (over: Record<string, unknown> = {}) =>
		createPresences(join(fixture.paths.mesh, "presence")).publish({
			session: "session-p",
			addresses: ["85PKB2"],
			groups: [],
			worksOn: "",
			owns: [],
			busy: false,
			ownWindow: true,
			at: new Date().toISOString(),
			...over,
		});

	it("is told at once where to send it for an answer now", async () => {
		theirs({ orchestratedBy: "5GV2AH", stewardedBy: "WCJQSG" });
		const { tools } = await startSession();

		const answer = await send(tools, "85PKB2", "question", "which lock?");

		expect(answer).toContain(
			"85PKB2 is the person's own window: this starts no turn there and is read with their next line; for an answer now send it to 5GV2AH (its quest's orchestrator) or to: person (WCJQSG).",
		);
	});

	it("is pointed at the person's steward where no orchestrator is said", async () => {
		theirs();
		const { tools } = await startSession();

		const answer = await send(tools, "85PKB2", "hold", "hold the builds");

		expect(answer).toContain(
			"85PKB2 is the person's own window: this starts no turn there and is read with their next line; for an answer now send it to: person.",
		);
	});

	it("is told nothing of it for news, which starts no turn anywhere", async () => {
		theirs({ orchestratedBy: "5GV2AH" });
		const { tools } = await startSession();

		const answer = await send(tools, "85PKB2", "fyi", "the lock is free");

		expect(answer).not.toContain("own window");
	});
});
