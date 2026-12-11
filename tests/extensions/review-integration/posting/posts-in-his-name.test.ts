/**
 * Nothing is posted in the person's name on a change he did not write,
 * unless its author is on the list he keeps. Said at the first read and
 * as a draft opens, so no review is written toward a publish that will
 * be refused, and refused at the tool that would post: review_say, and
 * review_draft's plan and publish. What was drafted is kept and can be
 * rendered for him alone.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { packageConfigPath } from "../../../../lib/internal/paths.ts";
import {
	activate,
	type ExecAnswers,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const URL = "https://github.com/Shopify/world/pull/31";

/** One open change by `author`, read by whoever `signedIn` names. */
const answers = (author: string, signedIn = "joel") => ({
	"Shopify/world/pulls/31": {
		stdout: JSON.stringify({
			number: 31,
			title: "Teach the widget to swim",
			body: "It sinks today.",
			state: "open",
			draft: false,
			merged_at: null,
			user: { login: author },
			base: { ref: "main" },
			head: { ref: "topic", sha: "abc1234" },
			html_url: URL,
			created_at: "2026-08-01T00:00:00Z",
			updated_at: "2026-08-02T00:00:00Z",
		}),
	},
	"api user": { stdout: JSON.stringify({ login: signedIn, name: "Joel" }) },
});

/** Keep `authors` as the person's list in the package config. */
const listing = (authors: unknown) => {
	mkdirSync(dirname(packageConfigPath()), { recursive: true });
	writeFileSync(
		packageConfigPath(),
		JSON.stringify({ sections: { review: { posting: { authors } } } }),
	);
};

afterEach(() => rmSync(packageConfigPath(), { force: true }));

/**
 * A context whose every gate would be drawn, and throws if one is. A
 * notice is no gate: a refusal for want of the person's word tells
 * them what is held.
 */
const GATED = {
	...HEADLESS,
	hasUI: true,
	ui: new Proxy(
		{},
		{
			get: (_ui, key) => {
				if (key === "notify") return () => undefined;
				throw new Error("a gate was drawn");
			},
		},
	),
};

/** The change's diff, as its host answers it. */
const diff = (text: string): ExecAnswers => ({
	"pr diff 31": { stdout: text },
});

/** The tools over one change, and what each call answered as text. */
const over = (author: string, signedIn?: string, more: ExecAnswers = {}) => {
	const stub = activate({ ...answers(author, signedIn), ...more });
	const call = async (tool: string, params: object, ctx: object = HEADLESS) => {
		const answer = (await toolNamed(stub, tool).execute(
			"x",
			{ change: URL, ...params },
			undefined,
			undefined,
			ctx,
		)) as { content: { text: string }[] };
		return answer.content.map((part) => part.text).join("\n");
	};
	const posts = () =>
		stub.commands.filter((command) => command.includes("POST")).length;
	return { call, posts };
};

const NOT_POSTED = "nothing is posted here";

describe("a change the person did not write, by an author not on his list", () => {
	it("says at its first read that it is read and drafted for him, and posted on by nobody", async () => {
		const { call } = over("morgan");

		const seen = await call("review_see", { action: "change" });

		expect(seen).toContain("Teach the widget to swim");
		expect(seen).toContain("morgan wrote this change");
		expect(seen).toContain(NOT_POSTED);
	});

	it("says so as a draft opens, keeps what is drafted and renders it for him", async () => {
		const { call, posts } = over("morgan");

		expect(await call("review_draft", { action: "open" })).toContain(
			NOT_POSTED,
		);
		await call("review_draft", {
			action: "finding",
			path: "a.ts",
			body: "This sinks where the pool is deep.",
		});
		const rendered = await call("review_draft", { action: "render" });

		expect(rendered).toContain("This sinks where the pool is deep.");
		expect(posts()).toBe(0);
	});

	it.each([
		{ first: "finding", pull: "32", path: "a.ts", body: "This sinks." },
		{ first: "verdict", pull: "33", verdict: "approve", body: "Fine." },
	])(
		"says so with a draft's first words, a $first written without opening it, and not with its next",
		async ({ first, pull, ...words }) => {
			// A change of its own, since a draft outlives the case that filled it.
			const { call } = over("morgan", "joel", {
				[`Shopify/world/pulls/${pull}`]:
					answers("morgan")["Shopify/world/pulls/31"],
			});
			const change = URL.replace("/31", `/${pull}`);

			const begun = await call("review_draft", {
				action: first,
				change,
				...words,
			});
			const next = await call("review_draft", {
				action: "finding",
				change,
				path: "b.ts",
				body: "And floats where it is shallow.",
			});

			expect(begun).toContain(NOT_POSTED);
			expect(next).not.toContain(NOT_POSTED);
		},
	);

	it.each(["plan", "publish"])(
		"refuses a draft's %s before any gate is drawn, sending nothing and keeping the draft",
		async (action) => {
			const { call, posts } = over("morgan");
			await call("review_draft", {
				action: "verdict",
				verdict: "approve",
				body: "Looks fine overall.",
			});

			const refused = await call("review_draft", { action }, GATED);

			expect(refused).toMatch(/^⊘ morgan wrote this change/);
			expect(refused).toContain(NOT_POSTED);
			expect(posts()).toBe(0);
			expect(await call("review_draft", { action: "render" })).toContain(
				"Looks fine overall.",
			);
		},
	);

	it.each([
		{ action: "comment", body: "Thanks for this." },
		{ action: "reply", thread: 1, body: "Agreed." },
		{ action: "resolve", thread: 1 },
		{ action: "unresolve", thread: 1 },
		{ action: "react", comment: "C1", reaction: "rocket" },
		{ action: "annotate", path: "a.ts", line: 3, body: "This sinks." },
	])(
		"refuses a $action said outright, before any gate is drawn",
		async (item) => {
			const { call, posts } = over("morgan");

			const alone = await call("review_say", item, GATED);
			const batched = await call("review_say", { items: [item] }, GATED);

			expect(alone).toMatch(/^⊘ morgan wrote this change/);
			expect(batched).toMatch(/^⊘ morgan wrote this change/);
			expect(posts()).toBe(0);
		},
	);

	it("says with the refusal which of the list's entries didn't read, so a dropped one is heard of", async () => {
		listing([{ author: "morgan", repo: ["Shopify/world"] }]);
		const { call } = over("morgan");

		const refused = await call("review_say", {
			action: "comment",
			body: "Thanks for this.",
		});

		expect(refused).toMatch(/^⊘ morgan wrote this change/);
		expect(refused).toContain(
			'The list didn\'t read whole: review.posting.authors[0] has "repo"',
		);
	});
});

describe("a change his sessions may post on", () => {
	it("is his own, read and commented on with nothing said of a list", async () => {
		const { call, posts } = over("Joel");

		const seen = await call("review_see", { action: "change" });
		const said = await call("review_say", {
			action: "comment",
			body: "Rebased onto main.",
		});

		expect(seen).not.toContain(NOT_POSTED);
		expect(said).not.toContain(NOT_POSTED);
		expect(posts()).toBe(1);
	});

	it("is his own, its draft begun with one line and no other said after it", async () => {
		const { call } = over("Joel", "joel", {
			"Shopify/world/pulls/34": answers("Joel")["Shopify/world/pulls/31"],
		});

		const begun = await call("review_draft", {
			action: "finding",
			change: URL.replace("/31", "/34"),
			path: "a.ts",
			body: "This sinks.",
		});

		expect(begun.split("\n")).toHaveLength(1);
		expect(begun).not.toContain("⊘");
	});

	it("posts the refusal's own words said as a fact, since no words are read to decide it", async () => {
		const { call, posts } = over("joel");

		const said = await call("review_say", {
			action: "comment",
			body: "morgan wrote this change, so nothing is posted here by a session of mine.",
		});

		expect(said).not.toMatch(/^⊘/);
		expect(posts()).toBe(1);
	});

	it("posts the command that queues a merge on their own change, as today", async () => {
		const { call, posts } = over("joel");

		const said = await call("review_say", {
			action: "comment",
			body: "/merge",
		});

		expect(said).not.toMatch(/^⊘/);
		expect(posts()).toBe(1);
	});

	it("is one by an author he listed, commented on as today", async () => {
		listing([{ author: "robin" }]);
		const { call, posts } = over("Robin");

		const seen = await call("review_see", { action: "change" });
		await call("review_say", { action: "comment", body: "Thanks for this." });

		expect(seen).not.toContain(NOT_POSTED);
		expect(posts()).toBe(1);
	});
});

describe("a listed author's change, its entry scoped to paths", () => {
	const PROJECT = "areas/platforms/their-project";
	const scoped = () => listing([{ author: "sasha", paths: [PROJECT] }]);
	const comment = { action: "comment", body: "Thanks for this." };

	it("is posted on where the one file it adds lies inside them", async () => {
		scoped();
		const { call, posts } = over(
			"sasha",
			"joel",
			diff(
				[
					`diff --git a/${PROJECT}/y.rb b/${PROJECT}/y.rb`,
					"new file mode 100644",
					"index 0000000..3333333",
					"--- /dev/null",
					`+++ b/${PROJECT}/y.rb`,
					"@@ -0,0 +1 @@",
					"+floats",
					"",
				].join("\n"),
			),
		);

		expect(await call("review_say", comment)).not.toMatch(/^⊘/);
		expect(posts()).toBe(1);
	});

	it("is not where it moves a file in from outside them, which it also touches", async () => {
		scoped();
		const { call, posts } = over(
			"sasha",
			"joel",
			diff(
				[
					`diff --git a/areas/core/x.rb b/${PROJECT}/x.rb`,
					"similarity index 100%",
					"rename from areas/core/x.rb",
					`rename to ${PROJECT}/x.rb`,
					"",
				].join("\n"),
			),
		);

		expect(await call("review_say", comment)).toMatch(
			/^⊘ sasha wrote this change, and their entry .* which this one doesn't/,
		);
		expect(posts()).toBe(0);
	});
});

describe("a host that fails to say who is signed in", () => {
	it("is named with its reason in the refusal, so a passing fault isn't read as the rule", async () => {
		const { call, posts } = over("joel", "joel", {
			"api user": { code: 1, stderr: "gh: Bad credentials (HTTP 401)" },
		});

		const said = await call("review_say", {
			action: "comment",
			body: "Rebased onto main.",
		});

		expect(said).toMatch(
			/^⊘ This change's host didn't say who is signed in \(/,
		);
		expect(said).toContain("HTTP 401");
		expect(posts()).toBe(0);
	});
});

describe("a range nothing hosts", () => {
	it("has nowhere to post, so nothing is asked of who wrote it", async () => {
		// Read as it is asked, so the cases above still load without it.
		const { postingFor } = await import(
			"../../../../extensions/review-integration/posting.ts"
		);
		const unhosted = {
			target: {
				kind: "range",
				repo: { key: "git:/src/x" },
				base: "a",
				head: "b",
			},
			conversation: null,
			proposal: async () => {
				throw new Error("a range has no change to read");
			},
		};

		expect(await postingFor(unhosted as never, HEADLESS as never)).toEqual({
			may: true,
		});
	});
});

describe("a change whose host won't say who is signed in", () => {
	it("is posted on by nobody, since it can't be told from his own", async () => {
		const stub = activate({
			"Shopify/world/pulls/31": answers("joel")["Shopify/world/pulls/31"],
		});

		const call = async (tool: string, params: object) =>
			(
				(await toolNamed(stub, tool).execute(
					"x",
					{ change: URL, ...params },
					undefined,
					undefined,
					HEADLESS,
				)) as { content: { text: string }[] }
			).content[0]?.text;

		const seen = await call("review_see", { action: "change" });
		const said = await call("review_say", {
			action: "comment",
			body: "Rebased onto main.",
		});

		expect(seen).toContain("host didn't say who is signed in");
		expect(said).toMatch(/^⊘ This change's host didn't say who is signed in/);
		expect(stub.commands.filter((command) => command.includes("POST"))).toEqual(
			[],
		);
	});
});

describe("a comment that queues a merge, on a change by an author he listed", () => {
	const MERGES =
		/^⊘ robin wrote this change, and no line the person typed in this session's window asks for this of it/;

	it("is not posted, before any gate, since the list opens reviews and no merge", async () => {
		listing([{ author: "robin" }]);
		const { call, posts } = over("robin");

		const refused = await call(
			"review_say",
			{ action: "comment", body: " /merge\n" },
			GATED,
		);

		expect(refused).toMatch(MERGES);
		expect(posts()).toBe(0);
	});

	it("is not posted in a batch either, and none of the batch is sent", async () => {
		listing([{ author: "robin" }]);
		const { call, posts } = over("robin");

		const refused = await call(
			"review_say",
			{
				items: [
					{ action: "comment", body: "Thanks for this." },
					{ action: "comment", body: "/merge" },
				],
			},
			GATED,
		);

		expect(refused).toMatch(MERGES);
		expect(posts()).toBe(0);
	});

	it("is posted where the command is only spoken of, since only the command itself merges", async () => {
		listing([{ author: "robin" }]);
		const { call, posts } = over("robin");

		const said = await call("review_say", {
			action: "comment",
			body: "Comment /merge once the checks pass and it will queue.",
		});

		expect(said).not.toMatch(/^⊘/);
		expect(posts()).toBe(1);
	});
});
