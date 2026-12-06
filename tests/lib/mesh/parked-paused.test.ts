/**
 * A parked session that parked paused: no message wakes it, since a
 * paused session takes a message with no turn, so a wake would start
 * a process to do nothing. A steer that wakes a parked session still
 * wakes it, or nothing could lift its pause.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Message } from "../../../lib/mesh/message.ts";
import { wakeParked, wakeSteered, wakes } from "../../../lib/mesh/parked.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";
import { giveSteer } from "../../../lib/mesh/steer.ts";

const parked: Presence = {
	session: "s-parked",
	addresses: ["85PKB2", "8859FF67"],
	groups: ["#quest/wcjqsg"],
	worksOn: "The Harness, Part of the Machine",
	owns: ["agentic-harness.pi"],
	busy: false,
	state: "parked",
	at: "2026-11-06T16:00:00.000Z",
};

function message(over: Partial<Message> = {}): Message {
	return {
		v: 1,
		id: "2-80ECO2-1-aaaa",
		at: "2026-11-06T16:05:00.000Z",
		from: "80ECO2",
		to: ["@85PKB2"],
		text: "by when can you land it?",
		intent: "question",
		pid: 7,
		...over,
	};
}

const nothing = () => undefined;

/** The sessions a message has woken, of `everyone`, all still parked. */
function wokenBy(one: Message, everyone: readonly Presence[]): string[] {
	const asked: string[] = [];
	wakeParked(
		one,
		everyone,
		nothing,
		() => true,
		(session) => asked.push(session),
	);
	return asked;
}

describe("a parked session that parked paused", () => {
	const byPerson: Presence = { ...parked, paused: true };
	const byCell: Presence = { ...parked, paused: true, pausedBy: "WCJQSG" };

	it("is woken by no message, whoever paused it, though the same message wakes one that parked unpaused", () => {
		for (const one of [
			message(),
			message({ intent: "hold" }),
			message({ intent: "pivot", to: ["#quest/wcjqsg"] }),
		]) {
			expect(wakes(one, parked, nothing), `${one.intent}, unpaused`).toBe(true);
			expect(wakes(one, byPerson, nothing), `${one.intent}, his pause`).toBe(
				false,
			);
			expect(wakes(one, byCell, nothing), `${one.intent}, a cell's`).toBe(
				false,
			);
		}
	});

	it("has its holder asked for no wake, beside one that parked unpaused", () => {
		const other: Presence = {
			...parked,
			session: "s-other",
			addresses: ["80ECO2"],
		};
		const awake: Presence = { ...parked, session: "s-unpaused" };
		const paused: Presence = { ...byPerson, session: "s-paused" };

		expect(wokenBy(message(), [other, awake, paused])).toEqual(["s-unpaused"]);
	});

	it("is still woken by a Resume or a talk left in its steer inbox, whoever paused it", async () => {
		for (const steer of [
			{ text: "", act: "resume", from: "joel" },
			{ text: "carry on", from: "joel" },
		] as const) {
			for (const one of [byPerson, byCell]) {
				const root = mkdtempSync(join(tmpdir(), "parked-paused-"));
				try {
					giveSteer(root, "85PKB2", steer);
					const asked: string[] = [];
					await wakeSteered(
						[one],
						root,
						() => true,
						(session) => asked.push(session),
					);
					expect(asked, JSON.stringify([steer, one.pausedBy])).toEqual([
						"s-parked",
					]);
				} finally {
					rmSync(root, { recursive: true, force: true });
				}
			}
		}
	});
});
