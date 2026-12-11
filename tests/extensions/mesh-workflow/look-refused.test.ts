/**
 * A look show_person refuses: its answer says first that nothing was
 * added and ends on the call that takes it, and the quest's harness log
 * keeps which refusal it was, with none of the look's words.
 */

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { whichRefusal } from "../../../extensions/mesh-workflow/tools/look-refused.ts";
import { looksIn } from "../../../lib/mesh/looks/looks.ts";
import { OWN_CHANGE_REFUSED } from "../../../lib/mesh/looks/own-changes.ts";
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

/** What the fixture's quest keeps in its harness log, each line past its time. */
function logged(): string[] {
	const kept = join(fixture.paths.quests, QUEST, "harness.log");
	if (!existsSync(kept)) return [];
	return readFileSync(kept, "utf8")
		.trim()
		.split("\n")
		.map((line) => line.replace(/^\S+ /, ""));
}

/**
 * A session on the fixture's quest that keeps looks, and its
 * show_person, whose log's branch holds `branch`.
 */
async function showing(branch: readonly unknown[] = []) {
	onQuest();
	fixture.paths = { ...fixture.paths, looks: join(fixture.root, "looks") };
	const { tools, whoWrote } = await startSession();
	const ctx = { sessionManager: { getBranch: () => branch } };
	const show = async (params: Record<string, unknown>) => {
		const said = await tools
			.get("show_person")
			?.execute("call-s", params, undefined, undefined, ctx);
		return said?.content[0]?.text;
	};
	return Object.assign(show, { whoWrote });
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

		expect(logged()).toEqual([
			"show_person refused: A look's happened is at most 100 characters",
			"show_person refused: A look names a session's address, which the person can't place",
			"show_person refused: A look says what follows each choice",
		]);
		expect(logged().join("\n"), "none of the look's words").not.toMatch(
			/Hidden|WCJQSG/,
		);
	});

	it("keeps a refusal of a change the session proposed", async () => {
		const show = await showing([
			{
				type: "message",
				message: {
					role: "toolResult",
					toolName: "review_offer",
					details: { ok: true, url: pr.target },
				},
			},
		]);

		expect(await show(pr)).toBe(`⊘ Nothing was added. ${OWN_CHANGE_REFUSED}`);

		expect(logged()).toEqual([
			"show_person refused: This session or its quest proposed that change",
		]);
	});

	it("keeps a refusal of a change its host couldn't say the author of", async () => {
		const show = await showing();
		show.whoWrote(() => ({ by: "unknown", why: "its host answered 502" }));

		expect(await show(pr)).toMatch(/^⊘ Nothing was added\. Its host couldn't/);

		expect(logged()).toEqual([
			"show_person refused: Its host couldn't say who wrote that change",
		]);
	});

	it("answers a refusal whose line can't be kept", async () => {
		const show = await showing();
		// A folder where the log's file would be: it can be neither read
		// nor written over.
		mkdirSync(join(fixture.paths.quests, QUEST, "harness.log"));

		expect(await show({ ...pr, target: " " })).toBe(
			"⊘ Nothing was added. A look needs what it opens. Call show_person again with target set to the pull request's URL, beginning https://.",
		);
	});
});

describe("which refusal a look met", () => {
	it.each([
		["A look's happened is at most 100; it is 121.", "at most 100"],
		["A look says what follows each choice: 2, 1.", "each choice"],
		["Its host couldn't say who wrote it (a 502), and", "who wrote it"],
		["A look needs what it opens. Call it again", "what it opens"],
		["No stop ends this one", "ends this one"],
	])("is its first clause: %s", (refused, ends) => {
		const which = whichRefusal(refused);

		expect(`${which}|`).toContain(`${ends}|`);
		expect(refused.slice(0, which.length)).toBe(which);
	});
});
