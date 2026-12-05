/**
 * A session's strip, said over pi's bus by whoever keeps it, held in
 * the session's presence for whoever reads presences.
 */

import { describe, expect, it } from "vitest";
import { SESSION_STRIP } from "../../../lib/internal/session/strip.ts";
import { ownPresence, startSession } from "./support/mesh.ts";

const noon = Date.parse("2026-12-05T17:00:00.000Z");

describe("a session's strip on the mesh", () => {
	it("is held in its presence each time it is said, and gone once it says no line", async () => {
		const { emit } = await startSession();
		expect(ownPresence()).not.toHaveProperty("strip");

		emit(SESSION_STRIP, {
			landed: { text: "the fence fix", at: noon },
			now: { text: "the strip", at: noon + 60_000 },
		});
		const said = ownPresence()?.strip;
		emit(SESSION_STRIP, {});

		expect(said).toEqual({
			landed: { text: "the fence fix", at: "2026-12-05T17:00:00.000Z" },
			now: { text: "the strip", at: "2026-12-05T17:01:00.000Z" },
		});
		expect(ownPresence()).not.toHaveProperty("strip");
	});

	it("holds one said before the session's peer was made, as a start says it", async () => {
		await startSession({}, {}, [], undefined, undefined, (early) =>
			early(SESSION_STRIP, {
				waitingOn: { text: "a check run", at: noon },
			}),
		);

		expect(ownPresence()?.strip).toEqual({
			waitingOn: { text: "a check run", at: "2026-12-05T17:00:00.000Z" },
		});
	});

	it("leaves the presence as it was for what is no strip", async () => {
		const { emit } = await startSession();
		emit(SESSION_STRIP, { now: { text: "the strip", at: noon } });

		emit(SESSION_STRIP, "where are we at");

		expect(ownPresence()?.strip).toEqual({
			now: { text: "the strip", at: "2026-12-05T17:00:00.000Z" },
		});
	});
});
