/**
 * A look show_person refuses: its answer says first that nothing was
 * added and ends on the call that takes it, and the quest's harness log
 * keeps which refusal it was, with none of the look's words, once the
 * run that met it ends.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmdirSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	refusalsMet,
	whichRefusal,
} from "../../../extensions/mesh-workflow/tools/look-refused.ts";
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
 * show_person, whose log's branch holds `branch`; `runEnds` ends the
 * run its calls were made in.
 */
async function showing(branch: readonly unknown[] = []) {
	onQuest();
	fixture.paths = { ...fixture.paths, looks: join(fixture.root, "looks") };
	const { tools, whoWrote, fire } = await startSession();
	const runEnds = () => fire("agent_end");
	const tool = tools.get("show_person") as
		| { parameters?: { properties?: Record<string, unknown> } }
		| undefined;
	/** The parts show_person takes a look by, as it registers them. */
	const takes = Object.keys(tool?.parameters?.properties ?? {});
	const ctx = { sessionManager: { getBranch: () => branch } };
	const show = async (params: Record<string, unknown>) => {
		const said = await tools
			.get("show_person")
			?.execute("call-s", params, undefined, undefined, ctx);
		return said?.content[0]?.text;
	};
	return Object.assign(show, { whoWrote, runEnds, takes });
}

/** What a refusal's last sentence opens with, before the part to change. */
const AGAIN = "Call show_person again with ";

/**
 * Every part a look is said by, in either of its forms, as a call
 * could name one; its `words` aside, which a sentence says of itself.
 */
const PARTS = [
	"kind",
	"target",
	"title",
	"why",
	"ask",
	"happened",
	"matters",
	"act",
	"choices",
	"follows",
	"thread",
];

/** Five choices, one more than a look offers. */
const FIVE = ["Keep It", "Roll It Back", "Ask Later", "Drop It", "Wait"];

/**
 * A look short or wrong in a part, and the parts the call that mends
 * it names, for the refusals that name a call.
 */
const SHORT: readonly (readonly [Record<string, unknown>, string])[] = [
	[{ target: " " }, "target"],
	[{ target: "Jitsusama/agentic-harness.pi#1070" }, "target"],
	[{ title: " " }, "title"],
	[{ happened: " " }, "happened"],
	[{ matters: "" }, "matters"],
	[{ act: "" }, "act"],
	[{ happened: `${"a".repeat(120)}.` }, "happened matters"],
	[{ happened: "Done. It works." }, "happened matters"],
	[{ matters: `${"a".repeat(200)}.` }, "matters"],
	[{ act: "try it" }, "act"],
	[{ choices: ["Keep it", "Roll It Back"] }, "choices"],
	[{ follows: ["It stays as it is."] }, "choices follows"],
	[{ follows: ["It stays.", " "] }, "follows"],
	[{ title: "What WCJQSG asked for" }, "title"],
	[{ matters: "WCJQSG wants it read.", act: "Ask WCJQSG" }, "act matters"],
	[{ matters: "The design is in ~/src/design.md." }, "matters"],
	[
		{
			follows: ["It stays.", "It goes.", "I ask.", "It ends."],
			choices: FIVE,
		},
		"choices follows",
	],
	[
		{
			follows: ["It stays.", "It goes.", "I ask.", "It ends.", "It waits."],
			choices: FIVE,
		},
		"choices follows",
	],
	[{ choices: ["Keep It", " "] }, "choices follows"],
	[{ choices: ["Keep It", "Keep It"] }, "choices follows"],
	[{ choices: ["Keep It as It Is Now", "Roll It Back"] }, "choices"],
	[{ choices: ["Ask WCJQSG", "Drop It"] }, "choices"],
];

/** The whole of a look's happened that runs long, as it is kept. */
const LONG = "show_person refused: A look's happened is at most 100 characters";

describe("a look show_person refuses", () => {
	it("ends its answer on the call that takes it", async () => {
		const show = await showing();

		const refused = await show({ ...pr, happened: `${"a".repeat(120)}.` });

		expect(refused).toBe(
			"⊘ Nothing was added. A look's happened is at most 100 characters; it is 121. Call show_person again with happened as one sentence, which has no . ! or ? before a space or a line break, in at most 100 characters, and the rest moved to matters, which runs to at most 200 characters.",
		);
		expect(looksIn(join(fixture.root, "looks")), "none was kept").toEqual([]);
	});

	// The words are fixed text, and the tool's parts are registered
	// elsewhere: a part renamed there would leave a call nobody can send.
	it.each(SHORT)(
		"names in its call the parts to change, each one show_person takes: %j",
		async (short, parts) => {
			const show = await showing();

			const refused = await show({ ...pr, ...short });

			const call = refused?.split(AGAIN)[1] ?? "";
			const named = call
				.split(/[^a-z]+/)
				.filter((word) => PARTS.includes(word));
			expect([...new Set(named)].sort().join(" "), refused).toBe(parts);
			expect(show.takes, refused).toEqual(
				expect.arrayContaining(parts.split(" ")),
			);
		},
	);

	it("keeps which refusal it was in the quest's harness log, without its words", async () => {
		const show = await showing();

		await show({ ...pr, happened: `${"Hidden ".repeat(20)}words.` });
		await show({ ...pr, matters: "WCJQSG wants it read." });
		await show({ ...pr, follows: ["It stays as it is."] });
		expect(logged(), "nothing is written while the run answers").toEqual([]);
		await show.runEnds();

		expect(logged()).toEqual([
			LONG,
			"show_person refused: A look names a session's address, which the person can't place",
			"show_person refused: A look says what follows each choice",
		]);
	});

	it("keeps one line for a refusal met again in a run, with how often", async () => {
		const show = await showing();
		const long = { ...pr, happened: `${"a".repeat(120)}.` };

		await show(long);
		await show(long);
		await show(long);
		await show.runEnds();
		await show(long);
		await show.runEnds();
		await show.runEnds();

		expect(logged()).toEqual([`${LONG} (3 times in one run)`, LONG]);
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
		await show.runEnds();

		expect(logged()).toEqual([
			"show_person refused: This session or its quest proposed that change",
		]);
	});

	it("keeps a refusal of a change its host couldn't say the author of", async () => {
		const show = await showing();
		show.whoWrote(() => ({ by: "unknown", why: "its host answered 502" }));

		expect(await show(pr)).toMatch(/^⊘ Nothing was added\. Its host couldn't/);
		await show.runEnds();

		expect(logged()).toEqual([
			"show_person refused: Its host couldn't say who wrote that change",
		]);
	});

	it("keeps a refusal of the person's own account's change without its name", async () => {
		const show = await showing();
		show.whoWrote(() => ({ by: "signed-in", author: "Some.One" }));

		expect(await show(pr)).toMatch(
			/^⊘ Nothing was added\. The account every one of the person's sessions proposes under wrote that change \(Some\.One\)\. /,
		);
		await show.runEnds();

		expect(logged()).toEqual([
			"show_person refused: The account every one of the person's sessions proposes under wrote that change",
		]);
	});

	it("answers a refusal whose line can't be kept, ends its run and counts it no more", async () => {
		const show = await showing();
		// A folder where the log's file would be: it can be neither read
		// nor written over.
		const inTheWay = join(fixture.paths.quests, QUEST, "harness.log");
		mkdirSync(inTheWay);

		expect(await show({ ...pr, target: " " })).toBe(
			"⊘ Nothing was added. A look needs what it opens. Call show_person again with target set to the pull request's URL, beginning https://.",
		);
		// The run's end is not failed by the keeping: this would reject.
		await show.runEnds();
		rmdirSync(inTheWay);
		await show({ ...pr, target: " " });
		await show.runEnds();

		expect(
			logged(),
			"the run whose line was lost is not counted again",
		).toEqual(["show_person refused: A look needs what it opens"]);
	});
});

describe("where a refusal's line is kept", () => {
	/** A folder beside the quests that holds a README, as a quest's does. */
	function folderBeside(name: string): string {
		const dir = join(fixture.root, name);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "README.md"), "# Not a quest\n");
		return dir;
	}

	it("is only a quest's own folder, by its id's shape", () => {
		const beside = folderBeside("elsewhere");
		const quests = join(fixture.root, "quests");
		mkdirSync(quests, { recursive: true });

		const refusals = refusalsMet();
		refusals.answer("A look needs what it opens.", quests, "../elsewhere");
		refusals.keep();

		expect(
			existsSync(join(beside, "harness.log")),
			"a quest named as a path writes outside the quests",
		).toBe(false);
	});

	it("is tried once for a quest whose log can't be written, and still kept for another", () => {
		const quests = join(fixture.root, "quests");
		const [heldId, freeId] = ["QEST-20261021-AAAAAA", "QEST-20261021-BBBBBB"];
		const held = join(quests, heldId);
		const free = join(quests, freeId);
		const tried: string[] = [];
		const refusals = refusalsMet((dir, line) => {
			tried.push(`${dir === held ? "held" : "free"}: ${line}`);
			if (dir === held) throw new Error("its lock is held");
		});

		refusals.answer("A look needs what it opens.", quests, heldId);
		refusals.answer("A look needs what it is.", quests, heldId);
		refusals.answer("A look needs its act.", quests, freeId);
		refusals.keep();

		expect(free, "the two are told apart").not.toBe(held);
		expect(tried, "a held lock is waited on once a quest").toEqual([
			"held: show_person refused: A look needs what it opens",
			"free: show_person refused: A look needs its act",
		]);
	});

	it("is nowhere for a session on no quest", () => {
		const quests = folderBeside("quests");

		const refusals = refusalsMet();
		refusals.answer("A look needs what it opens.", quests, undefined);
		refusals.keep();

		expect(existsSync(join(quests, "harness.log")), "no line").toBe(false);
	});
});

describe("a look show_person can neither keep nor take back", () => {
	it("says who to tell where this pi keeps no look list", async () => {
		onQuest();
		const { tools } = await startSession();

		const said = await tools.get("show_person")?.execute("call-s", pr);

		expect(said?.content[0]?.text).toBe(
			"Nothing was kept: this pi keeps no folder for the person's look list. No call puts a look up from this session, and the folder isn't the person's to make: tell your orchestrator, as a finding, that this pi keeps no look list, by calling mesh_send with intent finding, to orchestrator.",
		);
	});

	it("says the call that takes back a look put up another way", async () => {
		const show = await showing();

		expect(
			await show({ kind: pr.kind, target: pr.target, withdraw: true }),
		).toBe(
			"Nothing to take back: neither this session nor its quest has a look standing at that. One already taken back or answered owes nothing more, and one another quest put up isn't this session's to take back: tell your orchestrator, as a finding, which look should go. One of this quest's put up under another kind or target is taken back by those: call show_person again with withdraw set to true and that kind and target.",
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
