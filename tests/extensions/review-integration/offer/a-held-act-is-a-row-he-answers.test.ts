/**
 * An act held for the person's word is a row they can answer.
 *
 * On 11 December Joel was still finding sessions blocked on his word
 * where he could not give it: a refusal was said in the session's own
 * window, which he reads only where he sits at it, and a session with
 * no window was promised nothing at all. "we can't have things waiting
 * on me that i can't interact with." So the act held is also raised as
 * a row of the session's own, which his launcher lists wherever the
 * session runs: its yes names the act and the change, is his word for
 * that one act and no other, and starts the session on it; leaving it
 * leaves it undone. A row nobody of his answered does nothing.
 */

import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	forgetNoPerson,
	learnNoPerson,
} from "../../../../lib/internal/session/no-person.ts";
import { PARK_ASK } from "../../../../lib/internal/session/park.ts";
import {
	answerWant,
	forgetWants,
	onWants,
	sessionWants,
	showWants,
	type WantEvent,
	wantId,
} from "../../../../lib/internal/session/wants.ts";
import { session, told, WINDOW } from "../../support/asked-review.ts";
import { HEADLESS } from "../../support/review-extension.ts";

const UNASKED =
	/^⊘ morgan wrote this change, and no line the person typed in this session's window asks for this of it/;
const ON_A_ROW = "on a row in their launcher";

let home: string;

beforeEach(() => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "held-rows-")));
	vi.stubEnv("HOME", home);
	vi.stubEnv("XDG_STATE_HOME", join(home, ".local", "state"));
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", "");
	forgetWants();
	told.length = 0;
});

afterEach(() => {
	forgetNoPerson();
	forgetWants();
	rmSync(home, { recursive: true, force: true });
});

/**
 * A started session over morgan's changes, and the rows it raises,
 * its wants `shown` to the person as the mesh shows them, or not.
 */
const over = async (pulls: number[], ctx: object = WINDOW, shown = true) => {
	const made = session(pulls);
	if (shown) showWants();
	const heard: WantEvent[] = [];
	const bus = createEventBus();
	onWants(bus, (want) => heard.push(want));
	sessionWants().bind(bus);
	await made.stub.lifecycle.get("session_start")?.(
		{ type: "session_start", reason: "startup" },
		ctx,
	);
	const offer = (pull: number, action: string) =>
		made.call("review_offer", pull, { action }, ctx);
	const row = () => {
		const last = heard.at(-1);
		return last?.kind === "approval" && last.said !== null ? last : undefined;
	};
	const picks = (label: string) => {
		const standing = row();
		const choice = standing?.ask?.choices.find((one) => one.label === label);
		if (standing === undefined || choice === undefined) {
			throw new Error(`no row offers ${label}`);
		}
		return answerWant(wantId("approval", standing.since), {
			value: choice.value,
		});
	};
	const writes = () =>
		made.stub.commands
			.map((command) => command.join(" "))
			.filter((line) =>
				/^gh pr |--method|\bmutation\b|\/reruns?\b|POST/.test(line),
			);
	return { ...made, offer, row, picks, writes };
};

describe("an act on another's change, held for the person's word", () => {
	it("is a row that names the act and the change, in their window or not", async () => {
		const { offer, row } = await over([51]);

		expect(await offer(51, "merge")).toMatch(UNASKED);

		expect(row()).toMatchObject({
			said: "Held for your word: merging Harbour/world#51",
			ask: {
				choices: [
					{ value: expect.any(String), label: "Merge Harbour/world#51" },
					{ value: expect.any(String), label: "Leave It" },
				],
			},
		});
	});

	it("is done on the row's yes, which starts the session on it", async () => {
		const { offer, picks, stub, writes } = await over([52]);
		await offer(52, "close");

		expect(picks("Close Harbour/world#52"), "the pick was taken").toBe(true);

		expect(stub.sent.at(-1)).toMatchObject({
			content: expect.stringMatching(/closing Harbour\/world#52.*do it now/su),
		});
		// Told into the run under way, since the yes runs from the pick.
		expect(stub.sentHow.at(-1)).toEqual({
			triggerTurn: true,
			deliverAs: "steer",
		});
		expect(await offer(52, "close")).not.toContain("wrote this change");
		expect(writes()).not.toEqual([]);
		expect(told.at(-1), "a row's yes was said as a line typed").toBe(
			'Going ahead with review_offer close on Harbour/world#52 on your yes to its row, "Close Harbour/world#52"',
		);
	});

	it("takes the row's yes for that act alone: another act on the change stays held", async () => {
		const { offer, picks, writes } = await over([53]);
		await offer(53, "close");
		picks("Close Harbour/world#53");

		expect(await offer(53, "merge")).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("stays undone where they leave it, and the session is told so", async () => {
		const { offer, picks, stub, writes } = await over([54]);
		await offer(54, "merge");

		picks("Leave It");

		expect(stub.sent.at(-1)).toMatchObject({
			content: expect.stringMatching(/merging Harbour\/world#54.*undone/su),
		});
		const again = await offer(54, "merge");
		expect(again).toMatch(UNASKED);
		expect(again).toContain("left it undone on its row");
		expect(again, "a row was promised for an act left").not.toContain(ON_A_ROW);
		expect(again, "a yes was promised for an act left").not.toContain(
			"a plain yes typed there",
		);
		expect(writes()).toEqual([]);
	});

	it("is a row where the session has no window, and its refusal says so", async () => {
		const { offer, row } = await over([55], HEADLESS);

		const refused = await offer(55, "close");

		expect(refused).toMatch(UNASKED);
		expect(refused).toContain(ON_A_ROW);
		expect(row()?.said).toBe("Held for your word: closing Harbour/world#55");
		expect(told, "a session with no window was told in one").toEqual([]);
	});

	it("is done on the row's yes where the session has no window", async () => {
		const { offer, picks, writes } = await over([56], HEADLESS);
		await offer(56, "close");

		picks("Close Harbour/world#56");

		expect(await offer(56, "close")).not.toContain("wrote this change");
		expect(writes()).not.toEqual([]);
	});

	it("says in its window's refusal that the row does it too", async () => {
		const { offer } = await over([57]);

		expect(await offer(57, "close")).toContain(ON_A_ROW);
	});

	it("promises no row where nothing shows the session's rows to the person", async () => {
		const bare = await over([59], HEADLESS, false);
		expect(await bare.offer(59, "close")).not.toContain(ON_A_ROW);

		const seated = await over([60], WINDOW, false);
		const refused = await seated.offer(60, "close");
		expect(refused).toContain("a plain yes typed there");
		expect(refused).not.toContain(ON_A_ROW);
	});

	it("says what a row's yes covers where the act shares its yes with others", async () => {
		const { offer, picks, row, stub } = await over([61], HEADLESS);

		const refused = await offer(61, "ready");

		expect(refused).toContain(ON_A_ROW);
		expect(refused).not.toContain("this one act");
		expect(refused).toContain("short of a merge, a close or a comment");
		expect(row()?.said).toBe(
			"Held for your word: marking ready Harbour/world#61",
		);
		picks("Mark Ready Harbour/world#61");
		expect(stub.sent.at(-1)).toMatchObject({
			content: expect.stringContaining(
				"short of a merge, a close or a comment",
			),
		});
		expect(JSON.stringify(stub.sent.at(-1))).not.toContain("nothing else");
	});

	it("keeps its session from parking while the row stands", async () => {
		const { offer, picks, stub } = await over([62], HEADLESS);
		const parks = () => {
			const ask = {
				session: HEADLESS.sessionManager.getSessionId(),
				refusals: [] as string[],
			};
			stub.pi.events.emit(PARK_ASK, ask);
			return ask.refusals;
		};
		expect(parks(), "with nothing held").toEqual([]);
		await offer(62, "close");

		expect(parks()).toEqual(["an act waits on a row for the person's word"]);

		picks("Leave It");
		expect(parks(), "once the row was answered").toEqual([]);
	});

	it("promises no row where the session was started with no person", async () => {
		await learnNoPerson(
			{ MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" },
			async () => true,
		);
		const { offer, row } = await over([58], HEADLESS);

		const refused = await offer(58, "close");

		expect(refused).not.toContain(ON_A_ROW);
		expect(row(), "a row was said for nobody").toBeUndefined();
	});
});
