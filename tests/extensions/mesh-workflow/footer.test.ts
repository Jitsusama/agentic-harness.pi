/**
 * A session's footer, said over pi's bus by whoever draws it, held in
 * the session's presence for a window that frames the session.
 */

import { describe, expect, it } from "vitest";
import { SESSION_FOOTER } from "../../../lib/internal/session/footer.ts";
import { ownPresence, session, startSession } from "./support/mesh.ts";

const footer = {
	drawn: true,
	left: [{ text: "~/work", rank: 0 }],
	right: [{ text: "main", rank: 80 }],
};

/** A footer said for `whose` session, as the status line says one. */
const said = (parts: object = footer, whose = session) => ({
	session: whose,
	footer: parts,
});

describe("a session's footer on the mesh", () => {
	it("is held in its presence each time it is said", async () => {
		const { emit } = await startSession();
		expect(ownPresence()).not.toHaveProperty("footer");

		emit(SESSION_FOOTER, said());
		const first = ownPresence()?.footer;
		emit(SESSION_FOOTER, said({ ...footer, right: [] }));

		expect(first).toEqual(footer);
		expect(ownPresence()?.footer).toEqual({ ...footer, right: [] });
	});

	it("holds one said before the session's peer was made, as a start says it", async () => {
		await startSession({}, {}, [], undefined, undefined, (early) =>
			early(SESSION_FOOTER, said()),
		);

		expect(ownPresence()?.footer).toEqual(footer);
	});

	it("leaves the presence as it was for what is no footer", async () => {
		const { emit } = await startSession();
		emit(SESSION_FOOTER, said());

		emit(SESSION_FOOTER, "~/work  main");
		emit(SESSION_FOOTER, footer);
		emit(SESSION_FOOTER, said({ left: [], right: [] }));

		expect(ownPresence()?.footer).toEqual(footer);
	});

	// A session started again in the same process is another status
	// line saying on the same bus: its parts are not this session's.
	it("takes no footer said for another session, running or before its peer was made", async () => {
		const another = said(
			{ ...footer, left: [{ text: "~/other", rank: 0 }] },
			"x",
		);
		const { emit } = await startSession(
			{},
			{},
			[],
			undefined,
			undefined,
			(early) => early(SESSION_FOOTER, another),
		);
		const atStart = ownPresence();
		emit(SESSION_FOOTER, said());
		emit(SESSION_FOOTER, another);

		expect(atStart).not.toHaveProperty("footer");
		expect(ownPresence()?.footer).toEqual(footer);
	});

	// The status line says a footer once and not again while it stands,
	// so one lost at the start would be missing until a field moved.
	it("holds its own said before its peer was made, whoever else's was said after it", async () => {
		const another = said(
			{ ...footer, left: [{ text: "~/other", rank: 0 }] },
			"x",
		);
		await startSession({}, {}, [], undefined, undefined, (early) => {
			early(SESSION_FOOTER, said());
			early(SESSION_FOOTER, another);
		});

		expect(ownPresence()?.footer).toEqual(footer);
	});
});
