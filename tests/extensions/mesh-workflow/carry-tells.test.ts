/**
 * How what an ordered carry says reaches who it is said to: the
 * session, in its own conversation, and the peer that ordered it, in
 * one message the session notes as its own.
 */

import { describe, expect, it } from "vitest";
import { carryTells } from "../../../extensions/mesh-workflow/peer/carry-tells.ts";
import type { Message } from "../../../lib/mesh/message.ts";

type Surroundings = Parameters<typeof carryTells>[1];

/** A session on the mesh, keeping what it is asked to send and to say. */
function seat() {
	const sent: object[] = [];
	const noted: unknown[][] = [];
	const seen = new Set<string>();
	const pi = {
		sendMessage: (...said: unknown[]) => {
			noted.push(said);
		},
	} as unknown as Parameters<typeof carryTells>[0];
	const m = {
		peer: {
			signature: "WORK01",
			session: "019b0000-1111-7222-8333-44440a1b2c3d",
			addresses: ["WORK01"],
		},
		transport: {
			send: (draft: object) => {
				sent.push(draft);
				return { id: `m${sent.length}`, ...draft } as unknown as Message;
			},
		},
		presences: { all: () => [] },
		seen,
	} as unknown as Surroundings;
	return { pi, m, sent, noted, seen };
}

const ordered = { by: "ORCH01", to: "penelope", why: "to ease this machine" };

describe("what an ordered carry's tellings reach", () => {
	it("writes its note into the session's conversation, starting no turn", () => {
		const { pi, m, noted, sent } = seat();

		carryTells(pi, m, ordered).note("These stay.");

		expect(noted).toEqual([
			[
				{
					customType: "mesh-carry-note",
					content: "These stay.",
					display: true,
				},
				{ triggerTurn: false },
			],
		]);
		expect(sent).toEqual([]);
	});

	it("tells the peer that ordered it, and notes the message as the session's own", () => {
		const { pi, m, sent, seen, noted } = seat();

		carryTells(pi, m, ordered).orderer("These stay.");

		expect(sent).toEqual([
			expect.objectContaining({
				from: "WORK01",
				to: ["@ORCH01"],
				intent: "fyi",
				text: expect.stringContaining("These stay."),
			}),
		]);
		expect([...seen]).toEqual(["m1"]);
		expect(noted).toEqual([]);
	});

	it("notes nothing as its own where the carry is one it asked of itself", () => {
		const { pi, m, sent, seen } = seat();

		carryTells(pi, m, { ...ordered, by: "WORK01", itself: true }).orderer(
			"These stay.",
		);

		expect(sent).toEqual([]);
		expect([...seen]).toEqual([]);
	});
});
