/**
 * A session's strip, said over pi's bus by whoever keeps it, held in
 * the session's presence for whoever reads presences.
 */

import { describe, expect, it } from "vitest";
import { SESSION_STRIP } from "../../../lib/internal/session/strip.ts";
import { ownPresence, session, startSession } from "./support/mesh.ts";

const noon = Date.parse("2026-12-05T17:00:00.000Z");

/** A strip said for `whose` session, as the standing widget says one. */
const strip = (lines: object, whose = session) => ({
	session: whose,
	strip: lines,
});

describe("a session's strip on the mesh", () => {
	it("is held in its presence each time it is said, and gone once it says no line", async () => {
		const { emit } = await startSession();
		expect(ownPresence()).not.toHaveProperty("strip");

		emit(
			SESSION_STRIP,
			strip({
				landed: { text: "the fence fix", at: noon },
				now: { text: "the strip", at: noon + 60_000 },
			}),
		);
		const said = ownPresence()?.strip;
		emit(SESSION_STRIP, strip({}));

		expect(said).toEqual({
			landed: { text: "the fence fix", at: "2026-12-05T17:00:00.000Z" },
			now: { text: "the strip", at: "2026-12-05T17:01:00.000Z" },
		});
		expect(ownPresence()).not.toHaveProperty("strip");
	});

	it("holds one said before the session's peer was made, as a start says it", async () => {
		await startSession({}, {}, [], undefined, undefined, (early) =>
			early(
				SESSION_STRIP,
				strip({ waitingOn: { text: "a check run", at: noon } }),
			),
		);

		expect(ownPresence()?.strip).toEqual({
			waitingOn: { text: "a check run", at: "2026-12-05T17:00:00.000Z" },
		});
	});

	it("leaves the presence as it was for what is no strip", async () => {
		const { emit } = await startSession();
		emit(SESSION_STRIP, strip({ now: { text: "the strip", at: noon } }));

		emit(SESSION_STRIP, "where are we at");
		emit(SESSION_STRIP, { now: { text: "no session's", at: noon } });

		expect(ownPresence()?.strip).toEqual({
			now: { text: "the strip", at: "2026-12-05T17:00:00.000Z" },
		});
	});

	// A session started again in the same process is another widget
	// saying on the same bus: its lines are not this session's (council
	// 000015).
	it("takes no strip said for another session, running or before its peer was made", async () => {
		const another = strip({ now: { text: "another's work", at: noon } }, "x");
		const { emit } = await startSession(
			{},
			{},
			[],
			undefined,
			undefined,
			(early) => early(SESSION_STRIP, another),
		);
		const atStart = ownPresence();
		emit(SESSION_STRIP, strip({ now: { text: "the strip", at: noon } }));

		emit(SESSION_STRIP, another);

		expect(atStart).not.toHaveProperty("strip");
		expect(ownPresence()?.strip).toEqual({
			now: { text: "the strip", at: "2026-12-05T17:00:00.000Z" },
		});
	});
});
