/**
 * mesh_sense is found by the words a person asks for it in.
 *
 * The person, 11 December: "i am finding it very hard to tell cells to
 * setup receptors for shit, i am guessing it is my wording, but how can
 * i get them to use receptors to monitor slack and prs and shit?" The
 * tool loads on demand, so a session told to set up a receptor that
 * monitors a PR has only three places to find it by: its line in the
 * index of tools to load, the line mesh_send says of it, and what a
 * search of tools matches, which is its description. Run on the day, a
 * search for "monitor a PR" loaded mesh_sprout and one for "watch pull
 * request" loaded three tools, none of them this one: the words stood
 * in none of the three. The review skill, read by a session handed a
 * PR, named no way to be told of it either.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	loadableIndex,
	namedIn,
} from "../../../extensions/loadout-workflow/loadable.ts";
import { senseRefusal } from "../../../lib/mesh/sense.ts";
import { startSession } from "./support/mesh.ts";
import { cell, holding, record, useCells } from "./support/sense.ts";

useCells();

/** The words the person asks in, each as a search would be typed. */
const ASKED_IN = [
	"receptor",
	"monitor",
	"watch",
	"pull request",
	"PR",
	"Slack thread",
] as const;

/** Whether `text` holds `word` whole, whatever its case. */
const holds = (text: string, word: string) =>
	new RegExp(`\\b${word}s?\\b`, "iu").test(text);

/** A registered tool with the words pi reads of it before it is loaded. */
interface Worded {
	readonly description: string;
	readonly promptSnippet?: string;
	readonly promptGuidelines?: readonly string[];
}

async function sense(): Promise<Worded> {
	const started = await startSession();
	return started.tools.get("mesh_sense") as unknown as Worded;
}

describe("the words mesh_sense is found by", () => {
	it("holds each in its line of the index of tools to load", async () => {
		const tool = await sense();

		const index =
			loadableIndex(
				[
					{
						name: "mesh_sense",
						description: tool.description,
						exposure: "deferred",
					},
				],
				{
					snippets: { mesh_sense: tool.promptSnippet },
					guidelines: { mesh_sense: tool.promptGuidelines ?? [] },
				},
			) ?? "";
		const line = index
			.split("\n")
			.find((one) => one.startsWith("- mesh_sense:"));

		expect(
			ASKED_IN.filter((word) => !holds(line ?? "", word)),
			"the words its line lacks",
		).toEqual([]);
	});

	it("holds each where a search of tools reads first, its opening", async () => {
		const tool = await sense();
		const opening = tool.description.slice(0, 400);

		expect(
			ASKED_IN.filter((word) => !holds(opening, word)),
			"the words its opening lacks",
		).toEqual([]);
	});

	it("is named for them in the line every session reads", async () => {
		const started = await startSession();
		const always = started.tools.get("mesh_send")?.promptSnippet ?? "";

		expect(always).toMatch(
			/mesh_sense sets up a receptor that watches \(monitors\) a pull request \(PR\) or Slack/u,
		);
	});
});

describe("the review skill, read by a session handed a change", () => {
	const skill = readFileSync(
		join(
			import.meta.dirname,
			"..",
			"..",
			"..",
			"skills",
			"review-guide",
			"SKILL.md",
		),
		"utf8",
	);
	const description = (
		/^description: >\n((?: {2}.*\n)+)/mu.exec(skill)?.[1] ?? ""
	).replace(/\s*\n\s*/gu, " ");

	it("says in its description that it covers watching one", () => {
		expect(description).toMatch(/watch or monitor a PR/u);
	});

	// What loads a tool as a skill is read is the loadout's own reading
	// of the skill's text.
	it("names mesh_sense as the loadout reads a name, so reading it loads the tool", () => {
		expect(
			namedIn(skill, [
				{ name: "mesh_sense", description: "", exposure: "deferred" },
			]),
		).toEqual(["mesh_sense"]);
	});

	it("shows a want the grammar takes, and sends checks to the watch that needs no sense", () => {
		const shown = [
			...skill.matchAll(/^mesh_sense want +(changes\/.*)$/gmu),
		].map((found) => found[1] ?? "");

		expect(shown).toEqual([
			"changes/HOST/OWNER/NAME/NUMBER on=review,threads,state",
		]);
		expect(shown.map(senseRefusal)).toEqual([undefined]);
		expect(skill.replace(/\s*\n\s*/gu, " ")).toContain(
			"For its checks alone, `review_see checks` with `watch` is the one call",
		);
	});
});

describe("a Slack want the node refuses", () => {
	/** What a refused Slack want ends on, whatever the node's reason. */
	const ENDS_ON =
		"The node senses nothing for this want, so tell whoever asked, in one line, that it isn't being watched, and read the thread with the Slack tools when its news is needed.";

	// The line says no cause: a node that does sense Slack refuses a
	// workspace it doesn't know, and the reason is the node's to give.
	it.each(["no Slack here", "no such workspace"])(
		"says in one line that it isn't watched and what to do, refused for %s",
		async (why) => {
			const { call } = cell(
				{ read: holding(record({ state: "refused", told: [], why })) },
				{},
				45,
			);

			const said = await call({
				action: "want",
				said: "slack/acme/channels/C0123ABCD/1796497200.000200",
			});

			expect(said).toMatch(/^⊘ Not taken: /u);
			expect(said).toContain(why);
			expect(said.endsWith(ENDS_ON), said).toBe(true);
			expect(said).not.toContain("senses no Slack");
		},
	);

	it("says no such line of a change", async () => {
		const { call } = cell(
			{
				read: holding(
					record({ state: "refused", told: [], why: "no such host" }),
				),
			},
			{},
			45,
		);

		const said = await call({
			action: "want",
			said: "changes/git.example/jsama/tern/12",
		});

		expect(said).not.toContain("Slack");
	});
});
