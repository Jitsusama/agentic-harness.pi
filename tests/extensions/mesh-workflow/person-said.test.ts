/**
 * What the person said of themselves in a session, said over pi's bus
 * by the away workflow, held in the session's presence for their own
 * machine to read.
 */

import { describe, expect, it } from "vitest";
import { SESSION_PERSON_WORD } from "../../../lib/internal/session/person-word.ts";
import { ownPresence, session, startSession } from "./support/mesh.ts";

const LEFT = "2026-12-11T09:00:00.000Z";

/** A word said for `whose` session, as the away workflow says one. */
const said = (word: object, whose = session) => ({ session: whose, word });

describe("the person's word on the mesh", () => {
	it("is held in the session's presence each time it is said", async () => {
		const { emit } = await startSession();
		expect(ownPresence()).not.toHaveProperty("person");

		emit(SESSION_PERSON_WORD, said({ mark: "away", since: LEFT }));
		const left = ownPresence()?.person;
		emit(
			SESSION_PERSON_WORD,
			said({ mark: "here", since: "2026-12-11T09:05:00.000Z" }),
		);

		expect(left).toEqual({ mark: "away", since: LEFT });
		expect(ownPresence()?.person).toEqual({
			mark: "here",
			since: "2026-12-11T09:05:00.000Z",
		});
	});

	it("holds one said before the session's peer was made, as a start says it", async () => {
		await startSession({}, {}, [], undefined, undefined, (early) =>
			early(SESSION_PERSON_WORD, said({ mark: "away", since: LEFT })),
		);

		expect(ownPresence()?.person).toEqual({ mark: "away", since: LEFT });
	});

	it("holds no goal a word carries", async () => {
		const { emit } = await startSession();

		emit(
			SESSION_PERSON_WORD,
			said({ mark: "away", since: LEFT, goal: "carry on" }),
		);

		expect(ownPresence()?.person).toEqual({ mark: "away", since: LEFT });
	});

	it("takes no word said for another session, or one that is none", async () => {
		const { emit } = await startSession(
			{},
			{},
			[],
			undefined,
			undefined,
			(early) =>
				early(SESSION_PERSON_WORD, said({ mark: "away", since: LEFT }, "x")),
		);
		const atStart = ownPresence();

		emit(SESSION_PERSON_WORD, said({ mark: "away", since: LEFT }, "x"));
		emit(SESSION_PERSON_WORD, said({ mark: "gone", since: LEFT }));
		emit(SESSION_PERSON_WORD, "away");

		expect(atStart).not.toHaveProperty("person");
		expect(ownPresence()).not.toHaveProperty("person");
	});
});
