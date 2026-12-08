/**
 * The person's words from outside the window, sent to a session that
 * takes nothing here, as one being carried does (carrying.ts): handed
 * on as a user's message they would come to nothing unsaid, their talk
 * standing at delivered and their answer said as taken.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { MeshState } from "../../../extensions/mesh-workflow/peer/mesh.ts";
import { createSteerer } from "../../../extensions/mesh-workflow/peer/steerer.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import {
	letIn,
	turnAway,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import { giveSteer, inboxOf } from "../../../lib/mesh/steer.ts";
import { talkEvents } from "../../../lib/mesh/talk.ts";

const ADDRESS = "A1B2C3";
const SESSION = "s-steered-away";
const LINE = "This session is being carried to penelope.";

let roots: string[] = [];
afterEach(() => {
	letIn(SESSION);
	for (const root of roots) rmSync(root, { recursive: true, force: true });
	roots = [];
});

/** An idle session's state with what the steerer reaches, and what reached it. */
function sessionTaking() {
	const sent: string[] = [];
	const emitted: string[] = [];
	const turned: [string | undefined, string][] = [];
	const told: string[] = [];
	const lives = new Map<string, ((event: unknown) => void)[]>();
	const state = {
		peer: { addresses: [ADDRESS], session: SESSION },
		paths: {},
		pausing: {
			act: () => undefined,
			talked: () => undefined,
			ahead: () => undefined,
			paused: false,
		},
		moving: { cancel: () => undefined },
		talks: {
			opened: () => undefined,
			turned: (id: string | undefined, why: string) => turned.push([id, why]),
		},
		ctx: {
			isIdle: () => true,
			hasUI: true,
			ui: { notify: (text: string) => told.push(text) },
		},
		pi: {
			sendUserMessage: (text: string) => sent.push(text),
			on: (name: string, handler: (event: unknown) => void) =>
				lives.set(name, [...(lives.get(name) ?? []), handler]),
			events: {
				emit: (name: string) => emitted.push(name),
				on: () => () => undefined,
			},
		},
		steering: undefined,
		steerRoot: undefined,
	};
	// The steerer is wired against the whole peer state; these are the
	// parts a talk and an answer reach.
	const m = state as unknown as MeshState;
	const start = () => {
		for (const handler of lives.get("session_start") ?? []) handler({});
	};
	return { m, sent, emitted, turned, told, start };
}

/** Hands the session a talk from the person through its inbox. */
async function talkedTo(one: ReturnType<typeof sessionTaking>) {
	const root = mkdtempSync(join(tmpdir(), "steerer-away-"));
	roots.push(root);
	giveSteer(root, ADDRESS, { text: "look at X", from: "joel", id: "t1" });
	createSteerer(one.m).steer(root);
	one.start();
	await one.m.steering?.look();
	one.m.steering?.stop();
	return root;
}

describe("a talk sent to a session that takes nothing here", () => {
	it("is said to have failed, with what the session says of itself, and handed on as nothing", async () => {
		const one = sessionTaking();
		turnAway(SESSION, LINE, "open");

		await talkedTo(one);

		expect(one.turned).toEqual([["t1", LINE]]);
		expect(one.sent, "sent as a user's message").toEqual([]);
		expect(one.emitted, "counted as the person talking").not.toContain(
			PERSON_TALKED,
		);
	});

	// Its carry's mark asks at each look whether its node said the carry
	// failed, so a steer finds the session let in just as a prompt does,
	// whichever of the two comes first.
	it("is handed on once the mark its carry left has lifted, and the mark is gone", async () => {
		const one = sessionTaking();
		turnAway(SESSION, LINE, { until: () => true });

		await talkedTo(one);

		expect(one.turned).toEqual([]);
		expect(one.sent).toHaveLength(1);
		expect(turnedAway(SESSION)).toBeUndefined();
	});

	it("is turned away while that mark stands", async () => {
		const one = sessionTaking();
		turnAway(SESSION, LINE, { until: () => false });

		await talkedTo(one);

		expect(one.turned).toEqual([["t1", LINE]]);
		expect(one.sent).toEqual([]);
	});

	it("is handed on as ever to a session nothing turned away", async () => {
		const one = sessionTaking();

		await talkedTo(one);

		expect(one.turned).toEqual([]);
		expect(one.sent).toHaveLength(1);
		expect(one.emitted).toContain(PERSON_TALKED);
	});
});

describe("an answer given from away to a session that takes nothing here", () => {
	it("is taken by nothing, said so under its talk, and the window says why", () => {
		const one = sessionTaking();
		const root = mkdtempSync(join(tmpdir(), "steerer-away-"));
		roots.push(root);
		turnAway(SESSION, LINE, "open");

		createSteerer(one.m).answerFromAway(
			{
				text: "",
				act: "answer",
				from: "joel",
				look: "L1",
				given: { value: "Posted" },
				file: "f",
				id: "a1",
			},
			inboxOf(root, ADDRESS),
		);

		expect(one.told).toEqual([LINE]);
		expect(one.sent).toEqual([]);
		expect(
			talkEvents(inboxOf(root, ADDRESS), "a1").map(({ stage }) => stage),
			"what the person's list reads of the answer",
		).toEqual(["failed"]);
	});
});
