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
import {
	answerWant,
	forgetWants,
	onWants,
	sessionWants,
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

/** A started session over morgan's changes, and the rows it raises. */
const over = async (pulls: number[], ctx: object = WINDOW) => {
	const made = session(pulls);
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
	const picks = (value: string) => {
		const standing = row();
		if (standing === undefined) throw new Error("no row stands");
		return answerWant(wantId("approval", standing.since), { value });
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
			said: "Held for your word: merging Shopify/world#51",
			ask: {
				choices: [
					{ value: "yes", label: "Merge Shopify/world#51" },
					{ value: "leave", label: "Leave It" },
				],
			},
		});
	});

	it("is done on the row's yes, which starts the session on it", async () => {
		const { offer, picks, stub, writes } = await over([52]);
		await offer(52, "close");

		expect(picks("yes"), "the pick was taken").toBe(true);

		expect(stub.sent.at(-1)).toMatchObject({
			content: expect.stringMatching(/closing Shopify\/world#52.*do it now/su),
		});
		expect(stub.sentHow.at(-1)).toMatchObject({ triggerTurn: true });
		expect(await offer(52, "close")).not.toContain("wrote this change");
		expect(writes()).not.toEqual([]);
		expect(told.at(-1), "a row's yes was said as a line typed").toBe(
			'Going ahead with review_offer close on Shopify/world#52 on your yes to its row, "Close Shopify/world#52"',
		);
	});

	it("takes the row's yes for that act alone: another act on the change stays held", async () => {
		const { offer, picks, writes } = await over([53]);
		await offer(53, "close");
		picks("yes");

		expect(await offer(53, "merge")).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("stays undone where they leave it, and the session is told so", async () => {
		const { offer, picks, stub, writes } = await over([54]);
		await offer(54, "merge");

		picks("leave");

		expect(stub.sent.at(-1)).toMatchObject({
			content: expect.stringMatching(/merging Shopify\/world#54.*undone/su),
		});
		expect(await offer(54, "merge")).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is a row where the session has no window, and its refusal says so", async () => {
		const { offer, row } = await over([55], HEADLESS);

		const refused = await offer(55, "close");

		expect(refused).toMatch(UNASKED);
		expect(refused).toContain(ON_A_ROW);
		expect(row()?.said).toBe("Held for your word: closing Shopify/world#55");
		expect(told, "a session with no window was told in one").toEqual([]);
	});

	it("is done on the row's yes where the session has no window", async () => {
		const { offer, picks, writes } = await over([56], HEADLESS);
		await offer(56, "close");

		picks("yes");

		expect(await offer(56, "close")).not.toContain("wrote this change");
		expect(writes()).not.toEqual([]);
	});

	it("says in its window's refusal that the row does it too", async () => {
		const { offer } = await over([57]);

		expect(await offer(57, "close")).toContain(ON_A_ROW);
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
