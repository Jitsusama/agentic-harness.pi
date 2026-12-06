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
import { packageConfigPath } from "../../../lib/internal/paths.ts";
import { activate, HEADLESS, toolNamed } from "../support/review-extension.ts";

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

/** The tools over one change, and what each call answered as text. */
const over = (author: string, signedIn?: string) => {
	const stub = activate(answers(author, signedIn));
	const call = async (tool: string, params: object) => {
		const answer = (await toolNamed(stub, tool).execute(
			"x",
			{ change: URL, ...params },
			undefined,
			undefined,
			HEADLESS,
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

	it.each(["plan", "publish"])(
		"refuses a draft's %s before any gate, sending nothing and keeping the draft",
		async (action) => {
			const { call, posts } = over("morgan");
			await call("review_draft", {
				action: "verdict",
				verdict: "approve",
				body: "Looks fine overall.",
			});

			const refused = await call("review_draft", { action });

			expect(refused).toMatch(/^⊘ morgan wrote this change/);
			expect(refused).toContain(NOT_POSTED);
			expect(posts()).toBe(0);
			expect(await call("review_draft", { action: "render" })).toContain(
				"Looks fine overall.",
			);
		},
	);

	it("refuses a comment said outright, and a reaction", async () => {
		const { call, posts } = over("morgan");

		const comment = await call("review_say", {
			action: "comment",
			body: "Thanks for this.",
		});
		const batch = await call("review_say", {
			items: [{ action: "comment", body: "Thanks for this." }],
		});

		expect(comment).toMatch(/^⊘ morgan wrote this change/);
		expect(batch).toMatch(/^⊘ morgan wrote this change/);
		expect(posts()).toBe(0);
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

	it("posts the refusal's own words said as a fact, since no words are read to decide it", async () => {
		const { call, posts } = over("joel");

		const said = await call("review_say", {
			action: "comment",
			body: "morgan wrote this change, so nothing is posted here by a session of mine.",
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

describe("a range nothing hosts", () => {
	it("has nowhere to post, so nothing is asked of who wrote it", async () => {
		// Read as it is asked, so the cases above still load without it.
		const { postingFor } = await import(
			"../../../extensions/review-integration/posting.ts"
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

		expect(await postingFor(unhosted as never)).toEqual({ may: true });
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
