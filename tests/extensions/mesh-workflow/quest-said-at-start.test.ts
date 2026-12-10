/**
 * A session this machine's record puts on no quest as the mesh starts,
 * as one carried here or freshly spawned is until the quest workflow's
 * own start records it: its first turn's note names its orchestrator
 * once its quest is said on the bus, and no later note corrects it.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { advisory } from "../../../extensions/mesh-workflow/delivery.ts";
import { SESSION_QUEST_CHANGED } from "../../../lib/internal/quest/sessions/session-quest.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

const QUEST = "QEST-20261021-7M6JKG";

/** The fixture's quest, under 5GV2AH, which orchestrates it. */
function orchestrated(): void {
	for (const [id, parent, mark] of [
		[QUEST, "QEST-20261021-5GV2AH", ""],
		["QEST-20261021-5GV2AH", "null", "orchestrator: true\n"],
	] as const) {
		mkdirSync(join(fixture.paths.quests, id), { recursive: true });
		writeFileSync(
			join(fixture.paths.quests, id, "README.md"),
			`---\nid: ${id}\nkind: quest\nparent: ${parent}\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\n${mark}---\n# ${id}\n`,
		);
	}
}

/** Where this machine records the fixture's session. */
const record = () => join(fixture.paths.sessions, `${session}.json`);

/** Whom the session's presence says orchestrates it. */
const orchestratedBy = () =>
	createPresences(join(fixture.paths.mesh, "presence")).of(session)
		?.orchestratedBy;

/** The first turn's prompt section and whatever was said beside it. */
async function firstNote(
	fire: (name: string, payload?: unknown) => unknown,
): Promise<{ section: string | undefined; beside: unknown }> {
	const sections: Record<string, string> = {};
	const beside = await fire("before_agent_start", {
		systemPromptOptions: { sections },
	});
	return { section: sections["mesh-advisory"], beside };
}

describe("a session recorded on its quest after the mesh starts", () => {
	it("names its orchestrator in its first turn's note once its quest is said on the bus", async () => {
		orchestrated();
		rmSync(record());
		const { fire, emit } = await startSession();
		writeFileSync(record(), JSON.stringify({ quest: QUEST }));
		expect(orchestratedBy(), "its peer read no quest").toBeUndefined();

		emit(SESSION_QUEST_CHANGED, { quest: QUEST });

		expect(orchestratedBy()).toBe("5GV2AH");
		const note = await firstNote(fire);
		expect(note.section).toBe(
			`[Mesh messages] ${advisory({ address: "5GV2AH", by: "mark" })}`,
		);
		expect(note.beside, "and nothing corrects it").toBeUndefined();
	});
});
