/**
 * Nothing is done in the person's name to a change he did not write
 * that no line of his asked for: review_offer's edit, ready, unready,
 * close, reopen, rerun, merge, reviewers and retarget-stack are
 * refused for every author but himself, whatever the list of authors
 * his sessions post on says, since he gave that list for reviewing
 * and a merge or a close is a larger act than a review. Refused before
 * any gate is drawn, in words that send the session to him. What a
 * line of his does ask for is acts-he-typed-for.test.ts's.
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
const answers = (author: string, signedIn = "joel"): ExecAnswers => ({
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

/** review_offer over one change, and the commands that would change it. */
const over = (author: string, more: ExecAnswers = {}) => {
	const stub = activate({ ...answers(author), ...more });
	const offer = async (params: object, ctx: object = HEADLESS) => {
		const answer = (await toolNamed(stub, "review_offer").execute(
			"x",
			{ change: URL, ...params },
			undefined,
			undefined,
			ctx,
		)) as { content: { text: string }[] };
		return answer.content.map((part) => part.text).join("\n");
	};
	const writes = () =>
		stub.commands
			.map((command) => command.join(" "))
			// A graphql query only reads, as where a change stands in a queue.
			.filter((line) => /^gh pr |--method|\bmutation\b|\/reruns?\b/.test(line));
	return { offer, writes };
};

const ANOTHERS =
	/^⊘ morgan wrote this change, and no line the person typed in this session's window asks for this of it, so it isn't done in their name/;

describe("a change the person did not write", () => {
	it.each([
		{ action: "edit", title: "Teach the Widget to Float" },
		{ action: "ready" },
		{ action: "unready" },
		{ action: "close", comment: "Not this way." },
		{ action: "reopen" },
		{ action: "rerun" },
		{ action: "merge" },
		{ action: "reviewers", reviewers: ["robin"] },
		{ action: "retarget-stack" },
	])(
		"is not given a $action, before any gate, and nothing is sent",
		async (act) => {
			const { offer, writes } = over("morgan");

			expect(await offer(act, GATED)).toMatch(ANOTHERS);
			expect(writes()).toEqual([]);
		},
	);

	it("is refused though its author is on the list his sessions post on", async () => {
		mkdirSync(dirname(packageConfigPath()), { recursive: true });
		writeFileSync(
			packageConfigPath(),
			JSON.stringify({
				sections: { review: { posting: { authors: [{ author: "morgan" }] } } },
			}),
		);
		const { offer, writes } = over("morgan");

		const refused = await offer({ action: "close", comment: "Not this way." });

		expect(refused).toMatch(ANOTHERS);
		expect(refused).toContain("mesh_send to: person");
		expect(refused).not.toContain("by hand");
		expect(writes()).toEqual([]);
	});

	it("is refused where its host fails to say who is signed in, with the host's reason", async () => {
		const { offer, writes } = over("joel", {
			"api user": { code: 1, stderr: "gh: Bad credentials (HTTP 401)" },
		});

		const refused = await offer({ action: "close" });

		expect(refused).toMatch(
			/^⊘ This change's host didn't say who is signed in \(.*HTTP 401/,
		);
		// A host's passing fault is no rule: the act is asked again, not
		// left to the person's hands.
		expect(refused).toContain("nothing is done to it here until it does");
		expect(refused).not.toContain("by hand");
		expect(writes()).toEqual([]);
	});
});

describe("the person's own change", () => {
	it("is closed as before, the host naming him in another case", async () => {
		const { offer, writes } = over("Joel");

		expect(await offer({ action: "close", comment: "Superseded." })).toContain(
			"closed",
		);
		expect(writes()).not.toEqual([]);
	});
});
