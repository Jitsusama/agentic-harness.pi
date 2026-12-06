/**
 * A session's asks held true to what they are of, on the looks clock:
 * an ask opens for a look or a to-do that already stood with none
 * said, marked as nothing new, and one kept nearly as long as its
 * message is said again in its place.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { RESTATES_A_PASS } from "../../../extensions/mesh-workflow/tools/asks-true.ts";
import { askOf } from "../../../lib/mesh/ask.ts";
import { clearLook, pointAt } from "../../../lib/mesh/looks/looks.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import { addWaiting } from "../../../lib/mesh/waiting.ts";
import { useStandInNode } from "../../support/worker-node.ts";
import {
	asksKept,
	kept,
	left,
	longStanding,
	looks,
	MARK,
	OTHER,
	PAGE,
	POINTER,
	QUEST,
	steward,
	TO_DO,
	telling,
	useAsksClock,
	waiting,
} from "./support/asks.ts";
import { fixture, onQuest, peer, session, stewarded } from "./support/mesh.ts";

useStandInNode();
useAsksClock();

// The module that runs the pass, with each pass it begins kept to wait for.
vi.mock(
	"../../../extensions/mesh-workflow/tools/asks-true.ts",
	async (original) => {
		const { watching } = await import("./support/passes.ts");
		return watching(
			await original<
				typeof import("../../../extensions/mesh-workflow/tools/asks-true.ts")
			>(),
		);
	},
);

describe("a look or to-do that stands with no ask said", () => {
	it("opens one saying it is nothing new, dated from when it was first raised", async () => {
		stewarded();
		const look = longStanding();
		const { pass } = await telling();

		await pass(1);
		await pass(1);

		const [message] = kept();
		expect(message).toMatchObject({
			from: "7M6JKG",
			to: ["@5GV2AH"],
			intent: "fyi",
			text: `${MARK}Already on his list, nothing new: ${PAGE.title}`,
		});
		expect(askOf(message as Message)).toMatchObject({
			kind: "look",
			title: PAGE.title,
			restates: true,
			at: { opened: look.at },
			thread: `thread-7M6JKG-${look.id}`,
		});
		expect(asksKept()).toHaveLength(1);
	});

	it("opens one for a to-do this session raised, the same way", async () => {
		stewarded();
		const raisedAt = new Date(Date.now() - 10 * 60_000).toISOString();
		addWaiting(waiting(), {
			...TO_DO,
			doneWhen: { by: "person" },
			window: null,
			quest: QUEST,
			ready: true,
			owner: { session, address: "7M6JKG" },
			raisedAt,
		});
		const { pass } = await telling();

		await pass(1);

		const [message] = kept();
		expect(message?.text).toBe(
			`${MARK}Already on his list, nothing new: ${TO_DO.title}`,
		);
		expect(askOf(message as Message)).toMatchObject({
			kind: "unblock",
			restates: true,
			at: { opened: raisedAt },
			steps: TO_DO.steps,
		});
	});

	it("opens none for a look that left his list before any ask was said of it", async () => {
		stewarded();
		const look = longStanding();
		clearLook(looks(), look.id);
		longStanding(...OTHER);
		const { pass } = await telling();

		await pass(1);

		expect(kept()[0]?.text).toContain(OTHER[0]);
	});

	it("opens none for a to-do another running session of the quest raised", async () => {
		stewarded();
		addWaiting(waiting(), {
			...TO_DO,
			doneWhen: { by: "person" },
			window: null,
			quest: QUEST,
			ready: true,
			owner: { session: "session-other", address: "7M6JKG" },
			raisedAt: new Date(Date.now() - 10 * 60_000).toISOString(),
		});
		longStanding(...OTHER);
		const { pass } = await telling();

		await pass(1);

		expect(kept()[0]?.text).toContain(OTHER[0]);
		expect(asksKept()).toHaveLength(1);
	});

	it("closes like any other once what it restated leaves", async () => {
		stewarded();
		const look = longStanding();
		const { pass } = await telling();
		await pass(1);
		clearLook(looks(), look.id);

		await pass(2);

		expect(kept()[1]).toMatchObject({
			re: kept()[0]?.id,
			text: `${MARK}Settled: ${PAGE.title}`,
		});
	});

	// The tool that raised it opens its own ask as it answers.
	it("waits out what was only just raised, which its own tool tells", async () => {
		stewarded();
		steward(true);
		const { show, pass } = await telling();
		await show(PAGE);
		steward(false);
		longStanding(...OTHER);

		await pass(1);

		expect(kept()[0]?.text).toContain(OTHER[0]);
		expect(asksKept()).toHaveLength(1);
	});

	it("opens a few a pass, so what already stood comes a few lines a minute", async () => {
		stewarded();
		for (let one = 0; one < RESTATES_A_PASS + 2; one++) {
			longStanding(`Look ${one}`, `https://example.com/${one}`);
		}
		const { pass } = await telling();

		await pass(RESTATES_A_PASS);
		await pass(RESTATES_A_PASS + 2);
		await pass(RESTATES_A_PASS + 2);

		expect(asksKept()).toHaveLength(RESTATES_A_PASS + 2);
	});

	it("gives no place in a later pass to one whose record can never fit", async () => {
		stewarded();
		for (let one = 0; one < 2 * RESTATES_A_PASS; one++) {
			longStanding(`Look ${one}`, `https://example.com/${one}`);
		}
		// The newest, so the first a pass chooses.
		pointAt(
			looks(),
			{
				kind: "page",
				target: `https://example.com/${"a".repeat(9000)}`,
				title: "Too long to carry",
				why: "It never fits.",
				ask: "Look.",
			},
			POINTER,
			new Date(Date.now() - 5 * 60_000),
		);
		const { pass } = await telling();

		await pass(RESTATES_A_PASS - 1);
		await pass(2 * RESTATES_A_PASS - 1);
	});

	it("opens none for another session's look, nor one whose quest is another's", async () => {
		stewarded();
		pointAt(
			looks(),
			{
				kind: "page",
				target: PAGE.target,
				title: PAGE.title,
				why: "Theirs.",
				ask: "Look.",
			},
			{ session: "session-other", quest: "QEST-20261021-0THER1" },
			new Date(Date.now() - 10 * 60_000),
		);
		longStanding(...OTHER);
		const { pass } = await telling();

		await pass(1);

		expect(kept()[0]?.text).toContain(OTHER[0]);
		expect(asksKept()).toHaveLength(1);
	});

	it("is said once in a run where what it opened can't be kept", async () => {
		stewarded();
		longStanding();
		const asks = join(fixture.paths.mesh, "asks");
		mkdirSync(asks, { recursive: true });
		// Where a record is written before it takes its name: a file there
		// refuses every write.
		writeFileSync(join(asks, ".writing"), "");
		const { pass } = await telling();

		await pass(1);
		await pass(1);

		expect(kept()[0]?.text).toContain("Already on his list");
		expect(asksKept(), "nothing kept").toEqual([]);
	});

	// Past a week the message that opened an ask is forgotten, and no
	// word could close it; what it is of may stand for weeks.
	it("says again, in its place, one kept nearly as long as its message is", async () => {
		stewarded();
		const { show, pass } = await telling();
		await show(PAGE);
		const asks = join(fixture.paths.mesh, "asks");
		const [file] = asksKept();
		const record = JSON.parse(readFileSync(join(asks, file ?? ""), "utf8"));
		const longAgo = new Date(Date.now() - 6.5 * 24 * 60 * 60_000);
		writeFileSync(
			join(asks, file ?? ""),
			JSON.stringify({ ...record, at: longAgo.toISOString() }),
		);
		left({ at: longAgo.toISOString() });

		await pass(3);
		await pass(3);

		const [opened, withdrawn, again] = kept();
		expect(withdrawn).toMatchObject({
			re: opened?.id,
			omni: {
				withdraws: { why: "said again", by: askOf(again as Message)?.id },
			},
		});
		expect(askOf(again as Message)).toMatchObject({
			restates: true,
			at: { opened: longAgo.toISOString() },
		});
		expect(asksKept()).toHaveLength(1);
	});

	it("opens none where no steward is above the session", async () => {
		onQuest();
		peer("session-s", ["5GV2AH"], []);
		longStanding();
		const { pass } = await telling();

		await pass(0);

		expect(asksKept()).toEqual([]);
	});

	it("keeps what its line said, so the close can name it", async () => {
		stewarded();
		longStanding();
		const { pass } = await telling();
		await pass(1);

		const [file] = asksKept();
		const keptAsk = JSON.parse(
			readFileSync(join(fixture.paths.mesh, "asks", file ?? ""), "utf8"),
		);

		expect(keptAsk).toMatchObject({
			title: PAGE.title,
			from: "7M6JKG",
			session,
		});
	});
});
