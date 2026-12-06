/**
 * A session's asks held true to what they are of, on the looks clock:
 * an ask closes once its look or to-do has left the person's list by
 * a way no tool of the session saw, saying whether he did it.
 */

import {
	chmodSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { lookClose } from "../../../extensions/mesh-workflow/tools/asks-true.ts";
import { askOf } from "../../../lib/mesh/ask.ts";
import { askOfLook, askOfToDo, keepAsk } from "../../../lib/mesh/asks-kept.ts";
import {
	clearLook,
	type Look,
	looksIn,
} from "../../../lib/mesh/looks/looks.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import { settleWaiting, waitingFile } from "../../../lib/mesh/waiting.ts";
import { useStandInNode } from "../../support/worker-node.ts";
import {
	asksKept,
	kept,
	keptBefore,
	left,
	longStanding,
	looks,
	MARK,
	OTHER,
	PAGE,
	QUEST,
	steward,
	TO_DO,
	telling,
	useAsksClock,
	waiting,
} from "./support/asks.ts";
import { fixture, fromElsewhere, session, stewarded } from "./support/mesh.ts";
import { passes } from "./support/passes.ts";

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

describe("how a look that left his list closes its ask", () => {
	const look = (over: Partial<Look>) =>
		({ state: "resolved", ...over }) as Look;

	it("stays open while the look stands", () => {
		expect([
			lookClose(look({ state: "waiting" })),
			lookClose(look({ state: "opened" })),
		]).toEqual([undefined, undefined]);
	});

	// FZ9MFJ bfa87cf8: settled is read by every door as his act.
	it.each([
		["he cleared it", { state: "cleared" as const }],
		[
			"he cleared it, as its resolution says",
			{ how: "cleared by you" as const },
		],
		["he saw one that only shows", { how: "seen" as const }],
		["his account reviewed its change", { how: "reviewed by joel" as const }],
	])("settles where %s", (_, over) => {
		expect(lookClose(look(over))).toEqual({ settles: true });
	});

	it("settles with what he chose, and his words where he answered in them", () => {
		expect([
			lookClose(look({ how: "answered: Keep It", answer: "keep" })),
			lookClose(
				look({
					how: "answered: his own words",
					answer: "Keep it, but narrower.",
					answeredInWords: true,
				}),
			),
		]).toEqual([
			{ settles: true, answered: "Keep It" },
			{
				settles: true,
				answered: "his own words",
				words: "Keep it, but narrower.",
			},
		]);
	});

	it.each([
		[
			"its change merged without him",
			{ how: "merged" as const },
			"its change merged",
		],
		["its change closed", { how: "closed" as const }, "its change closed"],
		["its session took it back", { how: "taken back" as const }, "taken back"],
		["another took its place", { how: "replaced" as const }, "replaced"],
		["its quest ended", { how: "its quest ended" as const }, "its quest ended"],
		[
			"its session ended",
			{ how: "its session ended" as const },
			"its session ended",
		],
		[
			"it expired unopened",
			{ state: "expired" as const },
			"unopened for a day",
		],
		[
			"it expired after he opened it",
			{ state: "expired" as const, openedAt: "2026-12-05T10:00:00.000Z" },
			"opened, unanswered for a day",
		],
		["it left with no word of how", {}, "it is no longer on his list"],
	])("withdraws where %s", (_, over, why) => {
		expect(lookClose(look(over))).toEqual({ withdraws: why });
	});
});

describe("an ask whose look or to-do left the person's list", () => {
	it("is settled once he cleared the look, in a line re the one that opened it, and kept no longer", async () => {
		stewarded();
		const { show, pass } = await telling();
		await show(PAGE);
		const [look] = looksIn(looks());
		clearLook(looks(), look?.id ?? "");

		await pass(2);
		expect(asksKept()).toEqual([]);
		longStanding(...OTHER);
		await pass(3);

		const [opened, closed, next] = kept();
		expect(closed).toMatchObject({
			from: "7M6JKG",
			to: ["@5GV2AH"],
			intent: "fyi",
			re: opened?.id,
			text: `${MARK}Settled: ${PAGE.title}`,
			omni: { settles: true },
		});
		expect(next?.text, "said once").toContain(OTHER[0]);
	});

	it("is closed once where two passes come one on the other", async () => {
		stewarded();
		const { show, pass } = await telling();
		await show(PAGE);
		const [look] = looksIn(looks());
		clearLook(looks(), look?.id ?? "");

		vi.advanceTimersByTime(60_000);
		vi.advanceTimersByTime(60_000);
		expect(passes, "the second passed over").toHaveLength(1);
		await Promise.all(passes.splice(0));
		expect(asksKept()).toEqual([]);
		longStanding(...OTHER);
		await pass(3);

		expect(kept().map((one) => one.omni)).toMatchObject([
			{ ask: {} },
			{ settles: true },
			{ ask: { restates: true } },
		]);
	});

	it("is settled with what he answered kept in its line", async () => {
		stewarded();
		const { show, pass } = await telling();
		await show(PAGE);
		left({
			state: "resolved",
			how: "answered: Keep It",
			answer: "Keep it, but narrower.",
			answeredInWords: true,
		});

		await pass(2);

		expect(kept()[1]).toMatchObject({
			text: `${MARK}Settled: ${PAGE.title}. Answered: Keep It.`,
			omni: { settles: true, words: "Keep it, but narrower." },
		});
	});

	it.each([
		[
			"its change merged",
			{ state: "resolved" as const, how: "merged" as const },
			"its change merged",
			"its change merged",
		],
		[
			"it expired unopened",
			{ state: "expired" as const },
			"unopened for a day",
			"it went a day unopened",
		],
		[
			"its quest ended",
			{ state: "resolved" as const, how: "its quest ended" as const },
			"its quest ended",
			"its quest ended",
		],
	])("is withdrawn, never settled, once %s", async (_, over, why, since) => {
		stewarded();
		const { show, pass } = await telling();
		await show(PAGE);
		left(over);

		await pass(2);

		expect(kept()[1]).toMatchObject({
			re: kept()[0]?.id,
			text: `${MARK}Withdrawn, since ${since}: ${PAGE.title}`,
			omni: { withdraws: { why } },
		});
		expect(asksKept()).toEqual([]);
	});

	it("is withdrawn once its look is nowhere to be read", async () => {
		stewarded();
		const { show, pass } = await telling();
		await show(PAGE);
		rmSync(looks(), { recursive: true, force: true });

		await pass(2);

		expect(kept()[1]).toMatchObject({
			omni: { withdraws: { why: "it is no longer on his list" } },
		});
	});

	it("is settled once its to-do waits no longer, as the daemon's check passing leaves it", async () => {
		stewarded();
		const { raise, pass } = await telling();
		await raise(TO_DO);
		settleWaiting(waiting(), QUEST, TO_DO.id);

		await pass(2);
		await pass(2);

		expect(kept()[1]).toMatchObject({
			re: kept()[0]?.id,
			text: `${MARK}Settled: ${TO_DO.title}`,
			omni: { settles: true },
		});
		expect(asksKept()).toEqual([]);
	});

	// A later word is held to the ask naming its to-do's quest as its
	// asker's, so the two must agree from the first line a session says
	// under a quest it has only just loaded.
	it("is settled where its session loaded another quest just before raising its to-do", async () => {
		stewarded();
		const { raise, pass } = await telling();
		const loaded = "QEST-20261021-S1BL1N";
		mkdirSync(join(fixture.paths.quests, loaded));
		writeFileSync(
			join(fixture.paths.quests, loaded, "README.md"),
			readFileSync(
				join(fixture.paths.quests, QUEST, "README.md"),
				"utf8",
			).replaceAll(QUEST, loaded),
		);
		writeFileSync(
			join(fixture.paths.sessions, `${session}.json`),
			JSON.stringify({ quest: loaded }),
		);
		await raise(TO_DO);
		settleWaiting(waiting(), loaded, TO_DO.id);

		await pass(2);
		await pass(2);

		expect(askOf(kept()[0] ?? { from: "", omni: {} })?.from).toMatchObject({
			cell: "S1BL1N",
			hypha: loaded,
		});
		expect(kept()[1]).toMatchObject({ omni: { settles: true } });
	});

	it("is withdrawn, never settled, where its to-do went with its quest", async () => {
		stewarded();
		const { raise, pass } = await telling();
		await raise(TO_DO);
		settleWaiting(waiting(), QUEST, TO_DO.id);
		const readme = join(fixture.paths.quests, QUEST, "README.md");
		writeFileSync(
			readme,
			readFileSync(readme, "utf8").replace(
				"status: active",
				"status: concluded",
			),
		);

		await pass(2);

		expect(kept()[1]).toMatchObject({
			text: `${MARK}Withdrawn, since its quest ended: ${TO_DO.title}`,
			omni: { withdraws: { why: "its quest ended" } },
		});
	});

	// A file being replaced, or one this minute can't read, is not his
	// having done it: the settle clock reads its to-dos the same way.
	it("closes nothing on a to-do's file it can't read, and settles once it reads as gone", async () => {
		stewarded();
		const { raise, pass } = await telling();
		await raise(TO_DO);
		writeFileSync(waitingFile(waiting(), QUEST), "{");

		await pass(1);
		expect(asksKept(), "its ask still kept").toHaveLength(1);
		rmSync(waitingFile(waiting(), QUEST));
		await pass(2);

		expect(kept()[1]).toMatchObject({ omni: { settles: true } });
	});

	it("closes nothing on a look's file it can't read, and withdraws once the file is gone", async () => {
		stewarded();
		const { show, pass } = await telling();
		await show(PAGE);
		const [look] = looksIn(looks());
		const file = join(looks(), `${look?.id}.json`);
		writeFileSync(file, "{");

		await pass(1);
		expect(asksKept(), "its ask still kept").toHaveLength(1);
		rmSync(file);
		await pass(2);

		expect(kept()[1]).toMatchObject({
			omni: { withdraws: { why: "it is no longer on his list" } },
		});
	});

	// Another quest's than the session's own, whose README it needs to
	// know its steward by.
	it("closes nothing for a to-do whose quest has no README to say whether it ended", async () => {
		stewarded();
		const { pass } = await telling();
		keptBefore(
			"7M6JKG",
			{ session },
			askOfToDo("QEST-20261021-G0NE00", TO_DO.id),
		);

		await pass(1);

		expect(asksKept(), "its ask still kept").toHaveLength(1);
	});

	it("is closed by the address it was opened under where no session is kept with it", async () => {
		stewarded();
		const { pass } = await telling();
		const opened = keptBefore("7M6JKG");

		await pass(2);

		expect(kept()[1]).toMatchObject({ re: opened.id });
		expect(asksKept()).toEqual([]);
	});

	it("is closed by the session that opened it, whatever address it signed with then", async () => {
		stewarded();
		const { pass } = await telling();
		const opened = keptBefore("0LDADR", {
			session,
			// As a file another program wrote might hold it: said on one line.
			title: "The old\nbar",
		});

		await pass(2);

		expect(kept()[1]).toMatchObject({
			from: "7M6JKG",
			re: opened.id,
			text: `${MARK}Withdrawn, since it is no longer on his list: The old bar`,
		});
		expect(asksKept()).toEqual([]);
	});

	it.skipIf(process.getuid?.() === 0)(
		"is closed once in a run where its record can't be forgotten",
		async () => {
			stewarded();
			const { show, pass } = await telling();
			await show(PAGE);
			const [look] = looksIn(looks());
			clearLook(looks(), look?.id ?? "");
			const asks = join(fixture.paths.mesh, "asks");
			chmodSync(asks, 0o500);
			try {
				await pass(2);
				await pass(2);
			} finally {
				chmodSync(asks, 0o700);
			}

			expect(kept()[1]).toMatchObject({ omni: { settles: true } });
			expect(asksKept(), "its record still there").toHaveLength(1);
		},
	);

	it("stays open while its look stands and its to-do waits", async () => {
		stewarded();
		const { show, raise, pass } = await telling();
		await show(PAGE);
		await raise(TO_DO);
		longStanding(...OTHER);

		await pass(3);

		expect(kept()[2]?.text).toContain(OTHER[0]);
		expect(asksKept()).toHaveLength(3);
	});

	// #2898's round, F26: the asks folder is every session's, so a file
	// there is held to the message it names before a word goes re it.
	/** A file kept under `of` that names the ask `opened` opened. */
	const forged = (of: string, opened: Message | undefined) =>
		keepAsk(join(fixture.paths.mesh, "asks"), {
			of,
			ask: askOf(opened ?? { from: "", omni: {} })?.id ?? "",
			message: opened?.id ?? "",
			from: "7M6JKG",
			session,
			at: new Date().toISOString(),
			said: "0".repeat(32),
		});

	it("is left open by a file that names a look's ask for a look or a to-do it was never of", async () => {
		stewarded();
		const { show, pass } = await telling();
		await show(PAGE);
		const [opened] = kept();
		const [look] = looksIn(looks());
		forged(askOfLook("gone-look"), opened);
		// A name that only trims to the look's own, and the look's own
		// name as a to-do's of the session's quest, which stands.
		forged(askOfLook(`${look?.id} `), opened);
		forged(askOfToDo(QUEST, look?.id ?? ""), opened);

		await pass(1);

		expect(kept(), "nothing said of it").toHaveLength(1);
		expect(asksKept()).toHaveLength(4);
	});

	it("is left open by a file that names a to-do's ask for another quest's to-do or a look", async () => {
		stewarded();
		const { raise, pass } = await telling();
		await raise(TO_DO);
		const [opened] = kept();
		// Under the steward's quest, which stands and holds no such to-do.
		forged(askOfToDo("QEST-20261021-5GV2AH", TO_DO.id), opened);
		forged(askOfLook(TO_DO.id), opened);

		await pass(1);

		expect(kept(), "nothing said of it").toHaveLength(1);
		expect(asksKept()).toHaveLength(3);
	});

	it("is left kept, never closed, where the line that opened it carries no record", async () => {
		stewarded();
		const { pass } = await telling();
		const opened = fromElsewhere({
			from: "7M6JKG",
			to: ["@5GV2AH"],
			text: "For the person, a look: said with no record.",
		});
		forged(askOfLook("gone-look"), opened);

		await pass(1);

		expect(asksKept()).toHaveLength(1);
	});

	it("is left open by a file whose message another cell sent, or that names another ask", async () => {
		stewarded();
		const { pass } = await telling();
		const others = keptBefore("0THER1", { from: "7M6JKG" });
		const own = keptBefore(
			"7M6JKG",
			{ ask: "ask-20261206T0100-aaaa" },
			askOfLook("another-gone-look"),
		);

		await pass(2);

		expect(kept().map((one) => one.id)).toEqual([others.id, own.id]);
		expect(asksKept()).toHaveLength(2);
	});

	it("is left alone where another cell opened it", async () => {
		stewarded();
		const { pass } = await telling();
		keptBefore("0THER1");
		longStanding(...OTHER);

		await pass(2);

		expect(kept()[1]?.text).toContain(OTHER[0]);
		expect(asksKept()).toHaveLength(2);
	});

	it("stays kept, its close still to say, while the steward has stopped the session", async () => {
		stewarded();
		const { show, pass } = await telling();
		await show(PAGE);
		const [look] = looksIn(looks());
		clearLook(looks(), look?.id ?? "");
		steward(true);

		await pass(1);
		expect(asksKept()).toHaveLength(1);
		steward(false);
		await pass(2);

		expect(kept()[1]).toMatchObject({ omni: { settles: true } });
	});
});
