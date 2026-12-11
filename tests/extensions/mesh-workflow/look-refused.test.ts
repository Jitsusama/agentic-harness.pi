/**
 * A look show_person refuses: its answer says first that nothing was
 * added and ends on the call that takes it, and the quest's harness log
 * keeps which refusal it was, with none of the look's words.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { looksIn } from "../../../lib/mesh/looks/looks.ts";
import { fixture, onQuest, startSession } from "./support/mesh.ts";

/** A look show_person takes whole. */
const pr = {
	kind: "pr",
	target: "https://github.com/Jitsusama/agentic-harness.pi/pull/1378",
	title: "The status bar at narrow widths",
	happened: "Your status bar keeps the model and the cost at 76 columns.",
	matters: "It showed only the folder there.",
	act: "Try the Bar",
	choices: ["Keep It", "Roll It Back"],
	follows: ["It stays as it is.", "I put the old bar back tonight."],
};

/** The fixture's quest, whose harness log a refusal is kept in. */
const QUEST = "QEST-20261021-7M6JKG";

/** A session on the fixture's quest that keeps looks, and its show_person. */
async function showing() {
	onQuest();
	fixture.paths = { ...fixture.paths, looks: join(fixture.root, "looks") };
	const { tools } = await startSession();
	return async (params: Record<string, unknown>) => {
		const said = await tools.get("show_person")?.execute("call-s", params);
		return said?.content[0]?.text;
	};
}

describe("a look show_person refuses", () => {
	it("ends its answer on the call that takes it", async () => {
		const show = await showing();

		const refused = await show({ ...pr, happened: `${"a".repeat(120)}.` });

		expect(refused).toBe(
			"⊘ Nothing was added. A look's happened is at most 100 characters; it is 121. Call show_person again with happened as one sentence of at most 100 characters, and the rest moved to matters.",
		);
		expect(looksIn(join(fixture.root, "looks")), "none was kept").toEqual([]);
	});

	it("keeps which refusal it was in the quest's harness log, without its words", async () => {
		const show = await showing();

		await show({ ...pr, happened: `${"Hidden ".repeat(20)}words.` });
		await show({ ...pr, matters: "WCJQSG wants it read." });
		await show({ ...pr, follows: ["It stays as it is."] });

		const kept = join(fixture.paths.quests, QUEST, "harness.log");
		const log = existsSync(kept) ? readFileSync(kept, "utf8") : "";
		expect(
			log
				.trim()
				.split("\n")
				.map((line) => line.replace(/^\S+ /, "")),
			"each line past its time",
		).toEqual([
			"show_person refused: A look's happened is at most 100 characters",
			"show_person refused: A look names a session's address, which the person can't place",
			"show_person refused: A look says what follows each choice",
		]);
		expect(log, "none of the look's words").not.toMatch(/Hidden|WCJQSG/);
	});
});
