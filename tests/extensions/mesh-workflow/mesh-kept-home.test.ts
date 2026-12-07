/**
 * What the mesh tells of a session on a quest that keeps its documents
 * home: a change it merged goes to its repository's network by its
 * reference alone, and the mark is read as the session's quest
 * changes, not at the next minute's look around.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SESSION_QUEST_CHANGED } from "../../../lib/internal/quest/sessions/session-quest.ts";
import { SESSION_LANDED } from "../../../lib/internal/session/landings.ts";
import { fixture, onQuest, sentOut, startSession } from "./support/mesh.ts";

const QUEST = "QEST-20261021-7M6JKG";
const PAGE = "https://github.com/Jitsusama/notes/pull/12";

/** Mark the fixture's quest as one that keeps its documents home. */
function keptHome(): void {
	const readme = join(fixture.paths.quests, QUEST, "README.md");
	writeFileSync(
		readme,
		readFileSync(readme, "utf8").replace("\nkind:", "\ndocuments: home\nkind:"),
	);
}

/** A change merged now, said in the session's own words. */
function merged() {
	return {
		at: new Date().toISOString(),
		ref: "notes#12",
		what: "Why Robin Goes Sooner",
		person: "Robin's errand is filed.",
		url: PAGE,
	};
}

describe("a session on a quest that keeps its documents home", () => {
	it("tells the repository's network of a change it merged by its reference alone", async () => {
		onQuest();
		keptHome();
		const { emit } = await startSession();

		emit(SESSION_LANDED, merged());

		const told = sentOut();
		expect(told, "one note, to the repository's network").toHaveLength(1);
		expect(told[0]?.text).toBe(
			`${told[0]?.from} landed notes#12. ${PAGE} Said by the mesh; feedback to ${told[0]?.from}.`,
		);
	});

	it("reads the mark as its quest changes, before the next thing it says", async () => {
		onQuest();
		const { emit } = await startSession();
		keptHome();

		emit(SESSION_QUEST_CHANGED, { quest: QUEST });
		emit(SESSION_LANDED, merged());

		const told = sentOut();
		expect(told, "one note, to the repository's network").toHaveLength(1);
		expect(told[0]?.text).toBe(
			`${told[0]?.from} landed notes#12. ${PAGE} Said by the mesh; feedback to ${told[0]?.from}.`,
		);
	});
});
