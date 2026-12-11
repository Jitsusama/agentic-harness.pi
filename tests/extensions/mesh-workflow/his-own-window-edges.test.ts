/**
 * The edges of the person's own window (his-own-window.test.ts holds
 * the rule): a seat whose log rolled over, a pi a program drives, a
 * context gone stale, the turn of an answer it waits on that a pause
 * held, a question owed from before the window was his, and what a
 * sender is told where the plain line would be wrong.
 */

import {
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NOTED } from "../../../extensions/mesh-workflow/delivery.ts";
import type { MeshState } from "../../../extensions/mesh-workflow/peer/mesh.ts";
import { ownWindowNow } from "../../../extensions/mesh-workflow/peer/own-window.ts";
import {
	automatedText,
	START_WORDS_REASON,
} from "../../../lib/internal/automated.ts";
import { SESSION_WOKEN } from "../../../lib/internal/session/park.ts";
import {
	ROLLOVER_CARRY,
	ROLLOVER_RECORD,
} from "../../../lib/internal/session/rollover.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { MESH_CARRY } from "../../../lib/mesh/own-window.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { quietFor, until } from "../../support/until.ts";
import {
	fixture,
	fromElsewhere,
	peer,
	type Sent,
	session,
	startSession,
} from "./support/mesh.ts";

/** A log entry holding words a user said. */
const user = (content: string, id = "e1") => ({
	type: "message",
	id,
	message: { role: "user", content },
});

/** The record a roll leaves, carrying `mesh` under the mesh's name. */
const rolled = (mesh: unknown) => ({
	type: "custom",
	id: "r1",
	customType: ROLLOVER_RECORD,
	data: {
		parentSession: "/logs/before.jsonl",
		parentLeaf: "e0",
		dropped: 12,
		carried: { [MESH_CARRY]: mesh },
	},
});

/** A screen that answers every call it takes with nothing. */
const ui = new Proxy({}, { get: () => () => undefined });

/** A pi of its own with a window, idle. */
const window = { hasUI: true, mode: "tui", ui, isIdle: () => true };

/** A window the person opened and has typed in. */
const hisOwn = () => startSession({}, window, [user("fix the lock")]);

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

const text = "are you still on the lock?";

describe("a seat whose log rolled over", () => {
	it("stays an agent's seat where a start's words opened the old log", async () => {
		const { sent } = await startSession({}, window, [
			user("how far along is it?"),
			rolled({ session, started: true }),
		]);

		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: true });
	});

	it("stays his own window where no start's words opened the old log", async () => {
		const { sent } = await startSession({}, window, [
			user("and the queue?"),
			rolled({ session, started: false }),
		]);

		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: false });
	});

	it.each([
		[
			"a start opened it",
			[
				user(automatedText(START_WORDS_REASON, "mend the queue")),
				user("how far along is it?", "e2"),
			],
			true,
		],
		["a person opened it", [user("fix the lock")], false],
		[
			"an earlier roll said a start opened it",
			[user("and now?"), rolled({ session, started: true })],
			true,
		],
	] as const)(
		"says across its next roll that %s",
		async (_what, branch, started) => {
			const { emit } = await startSession({}, window, [...branch]);
			const carry = { carried: {} as Record<string, unknown> };

			emit(ROLLOVER_CARRY, carry);

			expect(carry.carried[MESH_CARRY]).toMatchObject({ started });
		},
	);

	// Joel, 11 December: his steward's seat rolled over and read
	// undriven. A rolled log holds none of his words, and a hosted
	// conversation's presence is gone by the fresh log's start, so the
	// roll's record says it.
	it.each([
		["he typed in it", [user("fix the lock")], true],
		["nobody typed in it", [], false],
		[
			"an earlier roll said he typed in it",
			[rolled({ session, started: false, driven: true })],
			true,
		],
	] as const)(
		"says across its next roll whether he drove it, where %s",
		async (_what, branch, driven) => {
			const { emit } = await startSession({}, window, [...branch]);
			const carry = { carried: {} as Record<string, unknown> };

			emit(ROLLOVER_CARRY, carry);

			const said = carry.carried[MESH_CARRY] as { driven?: unknown };
			expect(said.driven === true, "the roll says he drove it").toBe(driven);
		},
	);

	it("is driven from its start by its roll's word, no presence of the old log left", async () => {
		const { sent } = await startSession({}, window, [
			rolled({ session: "a-log-long-gone", started: false, driven: true }),
		]);

		const presences = createPresences(join(fixture.paths.mesh, "presence"));
		expect(presences.of(session)?.driven, "said in its presence").toBe(true);
		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });
		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: false });
	});

	it("is nobody's from its start where its roll says nothing of him", async () => {
		await startSession({}, window, [
			rolled({ session: "a-log-long-gone", started: false }),
		]);

		const presences = createPresences(join(fixture.paths.mesh, "presence"));
		expect(presences.of(session)?.driven, "said in its presence").toBe(false);
	});
});

describe("a pi that is no window of the person's", () => {
	it("takes its turn where a program drives it, with dialogs and no terminal", async () => {
		const { sent } = await startSession({}, { ...window, mode: "rpc" }, [
			user("fix the lock"),
		]);

		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		await until("it is handed over", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: true });
	});
});

describe("a context gone stale", () => {
	it("leaves what was last said standing, and throws nothing", () => {
		const said: boolean[] = [];
		const stale = {
			get hasUI(): boolean {
				throw new Error("this context is stale");
			},
		};
		const m = {
			env: {},
			ctx: stale,
			peer: {
				driven: true,
				ownWindow: true,
				orchestrates: undefined,
				stewards: undefined,
				setOwnWindow: (own: boolean) => said.push(own),
			},
		} as unknown as MeshState;

		expect(ownWindowNow(m), "what it last said").toBe(true);
		expect(said).toEqual([]);
	});
});

/** The session's steer inbox, named in the fixture's paths. */
function itsInbox(): string {
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	return inboxOf(steer, sessionAddress(session));
}

/** Steers left in the session's inbox before it starts, in this order. */
function left(...steers: Record<string, string>[]): void {
	const inbox = itsInbox();
	mkdirSync(inbox, { recursive: true });
	const from = Date.now() - 60 * 1000;
	steers.forEach((body, at) => {
		const name = join(inbox, `${from + at}-0a1${at}.json`);
		const said = { at: new Date(from + at).toISOString(), ...body };
		writeFileSync(`${name}.tmp`, JSON.stringify(said));
		renameSync(`${name}.tmp`, name);
	});
}

/** Takes back the Pause left for the session, and waits out its look. */
async function pauseTakenBack(): Promise<void> {
	const inbox = itsInbox();
	for (const name of readdirSync(inbox)) rmSync(join(inbox, name));
	left({ act: "stop", from: "WCJQSG" });
	await until(
		"the first look",
		() => !readdirSync(inbox).some((name) => name.endsWith("-0a10.json")),
		10_000,
	);
}

describe("a turn the mesh asks later, in his own window", () => {
	it("is still asked for an answer it waits on, once the pause that held it is gone", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		const asked = fromElsewhere({
			from: "7M6JKG",
			intent: "question",
			to: ["@WCJQSG"],
			text: "who has qemu?",
			pid: process.pid,
		});
		const answer = "I do, until 03:00.";
		fromElsewhere({ re: asked.id, to: ["@7M6JKG"], text: answer });
		const { sent } = await hisOwn();
		await until("it is handed over", () => handed(sent, answer).length === 1);
		expect(handed(sent, answer)[0]?.options).toEqual({ triggerTurn: false });

		await pauseTakenBack();

		await until(
			"the turn it was held from",
			() => handed(sent, "No pause holds this session").length === 1,
			5_000,
		);
		expect(turned(sent), "the answer's turn").toBe(true);
	});

	it("is not asked for an agent's question a pause held, once the pause is gone", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });
		const { sent } = await hisOwn();
		await until("it is handed over", () => handed(sent, text).length === 1);

		await pauseTakenBack();

		await quietFor(60);
		expect(turned(sent), "a turn started in his window").toBe(false);
	});

	it("is not asked of a window woken from parking by an agent's question", async () => {
		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });

		const { sent } = await startSession(
			{},
			window,
			[user("fix the lock")],
			undefined,
			undefined,
			(emit) => emit(SESSION_WOKEN, { session }),
		);

		await until("it is handed over", () => handed(sent, text).length === 1);
		await quietFor(60);
		expect(turned(sent), "a turn started in his window").toBe(false);
	});
});

describe("a question owed from before the window was his", () => {
	afterEach(() => vi.useRealTimers());

	it("is not asked again there, to be answered now", async () => {
		const { sent, fire } = await startSession(
			{},
			window,
			[],
			undefined,
			undefined,
			undefined,
			20,
		);
		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text });
		await until("it took its turn", () => handed(sent, text).length === 1);
		expect(handed(sent, text)[0]?.options).toEqual({ triggerTurn: true });
		await fire("input", { text: "fix the lock", source: "interactive" });

		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
		// Eight of the looks that ask again, each 20 ms apart.
		await quietFor(20, 8);

		expect(handed(sent, "Asked again")).toEqual([]);
	});

	it("tells an asker waiting on such a window that it reads with their next line", async () => {
		createPresences(join(fixture.paths.mesh, "presence")).publish({
			session: "session-p",
			addresses: ["85PKB2"],
			groups: [],
			worksOn: "",
			owns: [],
			busy: false,
			ownWindow: true,
			at: new Date().toISOString(),
		});
		const { sent, tools } = await startSession(
			{},
			{ isIdle: () => true },
			[],
			undefined,
			undefined,
			undefined,
			20,
		);
		await tools.get("mesh_send")?.execute("call-1", {
			to: "85PKB2",
			intent: "question",
			text: "which lock?",
		});

		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);

		await vi.waitFor(() =>
			expect(handed(sent, "has had no answer from 85PKB2")).toHaveLength(1),
		);
		const said = handed(sent, "has had no answer")[0]?.message.content ?? "";
		expect(said).toContain(
			"85PKB2 is the person's own window, which reads it with their next line",
		);
		expect(said).not.toContain("put to them again");
	});
});

describe("a sender to the person's own window, where the plain line is wrong", () => {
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
	/** What the sender is told of a question it sends 85PKB2. */
	const asks = async (re?: string) => {
		const { tools } = await startSession();
		const answer = await tools.get("mesh_send")?.execute("call-1", {
			to: "85PKB2",
			intent: "question",
			text: "which lock?",
			...(re === undefined ? {} : { re }),
		});
		return answer?.content[0]?.text ?? "";
	};

	it("is told where its question answers news that window sent", async () => {
		theirs();
		const news = fromElsewhere({
			from: "85PKB2",
			to: ["@7M6JKG"],
			text: "the lock is free",
		});

		expect(await asks(news.id)).toContain("is the person's own window");
	});

	it("is told nothing where it answers a question that window asked", async () => {
		theirs();
		const asked = fromElsewhere({
			from: "85PKB2",
			intent: "question",
			to: ["@7M6JKG"],
			text: "who has the lock?",
		});

		expect(await asks(asked.id)).not.toContain("own window");
	});

	it("is not sent to itself where it is that window's orchestrator", async () => {
		theirs({ orchestratedBy: "7M6JKG", stewardedBy: "WCJQSG" });

		const answer = await asks();

		expect(answer).toContain(
			"85PKB2 is the person's own window: this starts no turn there and is read with their next line; for an answer now send it to: person (WCJQSG).",
		);
		expect(answer).not.toContain("7M6JKG (its quest's orchestrator)");
	});

	it("is told only that it waits where it is the person's steward itself", async () => {
		theirs({ stewardedBy: "7M6JKG" });

		const answer = await asks();

		expect(answer).toContain(
			"85PKB2 is the person's own window: this starts no turn there and is read with their next line.",
		);
		expect(answer).not.toContain("send it");
	});

	it("is told nothing where that presence says it orchestrates, so takes turns", async () => {
		peer("session-q", ["5GV2AH"], []);
		theirs({ orchestrates: "85PKB2" });

		expect(await asks()).not.toContain("own window");
	});
});
