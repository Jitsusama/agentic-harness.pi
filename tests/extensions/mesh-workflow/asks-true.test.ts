/**
 * A session's asks held true to what they are of, on the looks clock:
 * an ask closes once its look or to-do has left the person's list by
 * a way no tool of the session saw, saying whether he did it, and one
 * opens for what already stood with none said.
 */

import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	lookClose,
	RESTATES_A_PASS,
} from "../../../extensions/mesh-workflow/tools/asks-true.ts";
import { askOf } from "../../../lib/mesh/ask.ts";
import { askOfLook, keepAsk } from "../../../lib/mesh/asks-kept.ts";
import {
	clearLook,
	type Look,
	looksIn,
	pointAt,
} from "../../../lib/mesh/looks/looks.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import { addWaiting, settleWaiting } from "../../../lib/mesh/waiting.ts";
import { useStandInNode } from "../../support/worker-node.ts";
import {
	fixture,
	fromElsewhere,
	noNode,
	onQuest,
	peer,
	session,
	startSession,
	stewarded,
} from "./support/mesh.ts";

useStandInNode();

afterEach(() => vi.useRealTimers());

const MARK = "7M6JKG, said by the mesh: ";
const QUEST = "QEST-20261021-7M6JKG";
const POINTER = { session, quest: QUEST };

const PAGE = {
	kind: "page",
	target: "https://example.com/status-bar",
	title: "The status bar at narrow widths",
	happened: "Your status bar keeps the model at 76 columns.",
	matters: "It showed only the folder there",
	act: "Try the Bar",
	choices: ["Keep It", "Roll It Back"],
	follows: ["It stays as it is.", "I put the old bar back tonight."],
};

const TO_DO = {
	id: "eero-login",
	title: "Log in to eero",
	why: "Only Joel has the account",
	minutes: 2,
	doneWhen: { by: "person" },
	steps: ["Open the app", "Sign in"],
};

const looks = () => join(fixture.root, "looks");
const waiting = () => join(fixture.root, "waiting");

/** Every message kept in the fixture's folder, oldest first. */
function kept(): Message[] {
	const transport = folderTransport(join(fixture.paths.mesh, "messages"));
	return transport.ids().flatMap((id) => transport.read(id) ?? []);
}

/** The files of the asks kept until closed. */
function asksKept(): string[] {
	try {
		return readdirSync(join(fixture.paths.mesh, "asks")).filter((name) =>
			name.endsWith(".json"),
		);
	} catch {
		return [];
	}
}

/**
 * A session with somewhere to keep looks and to-dos, its two tools,
 * and its looks clock in the test's hands: `pass` is a minute gone.
 */
async function telling() {
	fixture.paths = { ...fixture.paths, looks: looks(), waiting: waiting() };
	vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
	const { tools } = await startSession(noNode());
	const call = (tool: string) => async (params: Record<string, unknown>) => {
		const answer = await tools.get(tool)?.execute("call-1", params);
		return answer?.content[0]?.text ?? "";
	};
	return {
		show: call("show_person"),
		raise: call("mesh_wait"),
		/** A minute gone, and then what the pass says having been said. */
		pass: async (lines: number) => {
			await vi.advanceTimersByTimeAsync(60_000);
			await vi.waitFor(() => expect(kept()).toHaveLength(lines));
		},
	};
}

/** Rewrite the one look on the list as having left it some way. */
function left(over: Partial<Look>): void {
	const [look] = looksIn(looks());
	writeFileSync(
		join(looks(), `${look?.id}.json`),
		JSON.stringify({ ...look, ...over }),
	);
}

/** Another look's title and target, for one that stands beside the page's. */
const OTHER = ["The gate's widget", "https://example.com/gate-widget"] as const;

/**
 * A look that stood ten minutes before the session was told of any.
 * A pass opens asks last, after every close and once it has chosen
 * which to open, so this one's line having come says the pass judged
 * everything else: a case that wants nothing said of something else
 * waits for it.
 */
const longStanding = (title = PAGE.title, target = PAGE.target) =>
	pointAt(
		looks(),
		{
			kind: "page",
			target,
			title,
			why: "It showed only the folder there.",
			ask: "Try the bar.",
		},
		POINTER,
		new Date(Date.now() - 10 * 60_000),
	);

/** The steward, having stopped the session, or stopping it no longer. */
function steward(stops: boolean): void {
	createPresences(join(fixture.paths.mesh, "presence")).publish({
		session: "session-s",
		addresses: ["5GV2AH"],
		groups: [],
		worksOn: "",
		owns: [],
		busy: false,
		...(stops
			? { stops: [{ address: "7M6JKG", at: new Date().toISOString() }] }
			: {}),
		at: new Date().toISOString(),
	});
}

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
		await vi.waitFor(() => expect(asksKept()).toEqual([]));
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

	it("is left alone where another cell opened it", async () => {
		stewarded();
		const { pass } = await telling();
		const other = fromElsewhere({
			from: "0THER1",
			to: ["@5GV2AH"],
			text: "For the person, a look: another cell's.",
		});
		keepAsk(join(fixture.paths.mesh, "asks"), {
			of: askOfLook("gone-look"),
			ask: "ask-20261206T0100-aaaa",
			message: other.id,
			from: "0THER1",
			at: new Date().toISOString(),
			said: "0".repeat(32),
		});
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

		expect(keptAsk).toMatchObject({ title: PAGE.title, from: "7M6JKG" });
	});
});
