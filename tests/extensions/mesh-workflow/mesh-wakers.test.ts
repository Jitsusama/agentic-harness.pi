/**
 * What the mesh names as what will wake a session resting on its last
 * line: a question it asked still unanswered, and a peer the line names
 * that can still say a word.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WAKERS_ASK } from "../../../lib/internal/session/wakers.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { until } from "../../support/until.ts";
import {
	fixture,
	fromElsewhere,
	peer,
	session,
	startSession,
} from "./support/mesh.ts";

/** Asks a started session what will wake it, resting on `line`. */
const askerOf =
	(emit: (event: string, data: unknown) => void) => (line: string) => {
		const asked = { session, wakers: [] as string[], line };
		emit(WAKERS_ASK, asked);
		return asked.wakers;
	};

describe("what will wake a resting session", () => {
	it("names a question it asked that is still unanswered as what will wake it", async () => {
		const { emit } = await startSession();
		fromElsewhere({
			to: ["@85PKB2"],
			from: "7M6JKG",
			intent: "question",
			text: "may I merge?",
		});
		const ask = { session, wakers: [] as string[] };

		emit(WAKERS_ASK, ask);
		expect(ask.wakers).toHaveLength(1);
		expect(ask.wakers[0]).toMatch(/^a question \[.+\] awaiting 85PKB2$/);
	});

	// The next word from a peer the resting line names wakes it (hearing.ts).
	it("names a peer here that its resting line names as what will wake it", async () => {
		peer("session-w", ["WCJQSG"], ["#optimus"]);
		const { emit } = await startSession();
		const ask = askerOf(emit);

		expect(ask("WCJQSG's ruling on the merge.")).toEqual([
			"a word from WCJQSG, named in the line it rests on",
		]);
		expect(ask("main going green."), "a line naming nobody here").toEqual([]);
		expect(ask("ZZZZZZ's round."), "a peer not here").toEqual([]);
		const own = createPresences(join(fixture.paths.mesh, "presence")).of(
			session,
		)?.addresses;
		expect(own?.length, "it is here itself").toBeGreaterThan(0);
		expect(ask(`${own?.join(" and ")}'s own word.`), "itself").toEqual([]);
	});

	// A parked, paused or ended peer says nothing until woken, if ever.
	it("never names a peer that can't say a word as what will wake it", async () => {
		const presences = createPresences(join(fixture.paths.mesh, "presence"));
		for (const [one, state] of [
			["PARKED", "parked"],
			["PAUSED", "paused"],
		] as const) {
			presences.publish({
				session: `session-${one}`,
				addresses: [one],
				groups: ["#optimus"],
				worksOn: "",
				owns: [],
				busy: false,
				state,
				at: new Date().toISOString(),
			});
		}
		peer("session-e", ["ENDEDX"], ["#optimus"], true);
		peer("session-w", ["WCJQSG"], ["#optimus"]);
		const { emit } = await startSession();
		const ask = askerOf(emit);

		// The count of who is live lands once the session has listed them.
		await until(
			"an ended peer to stop counting",
			() => ask("ENDEDX's word.").length === 0,
		);
		expect(ask("PARKED's word."), "a parked peer").toEqual([]);
		expect(ask("PAUSED's word."), "a paused peer").toEqual([]);
		expect(ask("WCJQSG's word."), "while one here still counts").toEqual([
			"a word from WCJQSG, named in the line it rests on",
		]);
	});
});
