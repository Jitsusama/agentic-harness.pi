/**
 * A park asked of a session whose carry carried and never left: the
 * park looks at the session's mark itself before it waits on the
 * carry's hold, so a session nobody prompts isn't kept from parking
 * for the rest of that hold's quarter hour.
 */

import { afterEach, describe, expect, it } from "vitest";
import { PARK_ASK } from "../../../lib/internal/session/park.ts";
import { turnedAway } from "../../../lib/internal/session/turned-away.ts";
import { carriedNeverLeft } from "../../support/carry-never-left.ts";
import { caughtUp, session, startSession } from "./support/mesh.ts";

const left: (() => void)[] = [];

afterEach(() => {
	for (const letGo of left.splice(0)) letGo();
});

describe("a park asked of a session whose carry never left", () => {
	it.each([
		["a park", false],
		["a start again in place", true],
	])("lets %s go, looking at its mark itself", async (_what, restart) => {
		const { emit } = await startSession();
		await caughtUp(emit);
		const carry = carriedNeverLeft(session);
		left.push(carry.letGo);
		const ask = { session, refusals: [] as string[], restart };

		emit(PARK_ASK, ask);

		expect(ask.refusals).toEqual([]);
		expect(carry.looks(), "looks at its mark").toBe(1);
		expect(turnedAway(session), "its mark").toBeUndefined();
	});
});
