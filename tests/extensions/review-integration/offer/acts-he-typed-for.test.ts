/**
 * An act the person typed for is done, whoever wrote the change.
 *
 * On 7 December Joel typed, in a session's own window, that it make
 * the edits on a change one of his agents' accounts wrote, and
 * `review_offer edit` refused it as "the person's to do by hand". "you
 * are NOT allowed to block me from valid work. How is this helping me
 * at all?" The guard on his name exists to stop a session acting with
 * no word from him, and the line he typed is that word. So an act a
 * line of his asks for goes, on that line, with no showing and no
 * second word, and he is told which line it went on; a change one of
 * the accounts he calls his own wrote is his own; and only what no
 * line of his asked for is refused, in words that send the session to
 * him, never to his hands.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../../lib/guardian/report.ts";
import { automatedText } from "../../../../lib/internal/automated.ts";
import { packageConfigPath } from "../../../../lib/internal/paths.ts";
import {
	activate,
	type ExecAnswers,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const URL = "https://github.com/Shopify/world/pull/31";
const OTHER = "https://github.com/Shopify/world/pull/32";

/** Two open changes, the first by `author` and the second by `other`, read by joel. */
const answers = (author: string, other = author): ExecAnswers => ({
	"Shopify/world/pulls/32": {
		stdout: JSON.stringify({
			number: 32,
			title: "Teach the widget to dive",
			body: "It floats today.",
			state: "open",
			draft: false,
			merged_at: null,
			user: { login: other },
			base: { ref: "main" },
			head: { ref: "other", sha: "def5678" },
			html_url: OTHER,
			created_at: "2026-08-01T00:00:00Z",
			updated_at: "2026-08-02T00:00:00Z",
		}),
	},
	// The request for a review answers with whom the change now lists.
	"pulls/31/requested_reviewers": {
		stdout: JSON.stringify({
			requested_reviewers: [{ login: "robin" }],
			requested_teams: [],
		}),
	},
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
	"api user": { stdout: JSON.stringify({ login: "joel", name: "Joel" }) },
});

/** What the person was told in their own window. */
const told: string[] = [];

/** The session's own window, where a person types and is told things. */
const WINDOW = {
	...HEADLESS,
	hasUI: true,
	ui: { notify: (line: string) => void told.push(line) },
};

/** The tools over two changes, by `author` and by `other`, and what a person types there. */
const over = (author: string, other = author) => {
	const stub = activate(answers(author, other));
	const hears = (text: string, source = "interactive", ctx: object = WINDOW) =>
		stub.lifecycle.get("input")?.({ type: "input", text, source }, ctx);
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
	const offer = (params: object, ctx?: object) =>
		call("review_offer", params, ctx);
	const writes = () =>
		stub.commands
			.map((command) => command.join(" "))
			// A graphql query only reads, as where a change stands in a queue.
			.filter((line) =>
				/^gh pr |--method|\bmutation\b|\/reruns?\b|POST/.test(line),
			);
	return { hears, call, offer, writes };
};

const UNASKED =
	/^⊘ morgan wrote this change, and no line the person typed in this session's window asks for this of it/;

const started = process.argv;

beforeEach(() => {
	// What a session heard is kept for the process, and so is whether
	// its first input has passed: each case starts as a pi just started
	// with no words on its command line.
	for (const kept of [
		"pi:review-shown-and-typed",
		"pi:held-for-the-persons-word",
		"pi:review-asked:2",
		"agentic-harness.pi/first-prompt",
	]) {
		delete (globalThis as Record<symbol, unknown>)[Symbol.for(kept)];
	}
	process.argv = started.slice(0, 2);
	told.length = 0;
});
afterEach(() => {
	vi.useRealTimers();
	process.argv = started;
	setGuardReportSink(undefined);
	rmSync(packageConfigPath(), { force: true });
});

describe("an act on another's change that the person typed for", () => {
	it.each([
		["make the edits on it yourself", { action: "edit", title: "Teach It" }],
		["take it out of draft", { action: "ready" }],
		["put it back in draft", { action: "unready" }],
		["close it, we went another way", { action: "close" }],
		["ask robin to review it", { action: "reviewers", reviewers: ["robin"] }],
	])("is done on the line %j, with nothing more asked", async (line, act) => {
		const { hears, offer, writes } = over("morgan");
		hears(line);

		// What its host then makes of it is the host's: the guard let it by.
		expect(await offer(act)).not.toContain("wrote this change");
		expect(writes()).not.toEqual([]);
	});

	it("is done where the line names the change and says no act", async () => {
		const { hears, offer, writes } = over("morgan");
		hears(`get ${URL} into shape for me`);

		expect(
			await offer({ action: "edit", title: "Teach the Widget to Float" }),
		).not.toMatch(/^⊘/);
		expect(writes()).not.toEqual([]);
	});

	it("tells them in their window which line it went on, and is counted as let through", async () => {
		const reports: GuardReport[] = [];
		setGuardReportSink((report) => void reports.push(report));
		const { hears, offer } = over("morgan");
		hears("close it, we went another way");

		await offer({ action: "close" }, WINDOW);

		expect(told).toEqual([
			'Going ahead with review_offer close on Shopify/world#31 because you typed: "close it, we went another way"',
		]);
		expect(reports).toContainEqual(
			expect.objectContaining({
				kind: "waved",
				title:
					"review_offer close on Shopify/world#31 on the person's typed line",
				body: "close it, we went another way",
			}),
		);
	});

	it("is done on one change where the line spoke of one, and says which on the next", async () => {
		const { hears, offer } = over("morgan");
		hears("close it, we went another way");

		expect(await offer({ action: "close" })).not.toContain("wrote this change");
		expect(
			await offer({ action: "close" }),
			"the same change, asked again",
		).not.toContain("wrote this change");
		expect(await offer({ action: "close", change: OTHER })).toMatch(
			/^⊘ morgan wrote this change, and the line the person typed \("close it, we went another way"\) spoke of one change and went on Shopify\/world#31/,
		);
	});

	it("is not used up by their own change, which needed no line", async () => {
		const { hears, offer } = over("joel", "morgan");
		hears("close it, we went another way");

		expect(await offer({ action: "close" }), "their own").toContain("closed");
		expect(
			await offer({ action: "close", change: OTHER }),
			"the first of another's it is asked of",
		).not.toContain("wrote this change");
	});

	it("is done on each change where the line spoke of several", async () => {
		const { hears, offer } = over("morgan");
		hears("close them both");

		expect(await offer({ action: "close" })).not.toContain("wrote this change");
		expect(await offer({ action: "close", change: OTHER })).not.toContain(
			"wrote this change",
		);
	});

	it("is a comment too, said outside any draft", async () => {
		const { hears, call, writes } = over("morgan");
		hears("reply on it and say we will split the change");

		expect(
			await call("review_say", {
				action: "comment",
				body: "We will split this.",
			}),
		).not.toMatch(/^⊘/);
		expect(writes()).toHaveLength(1);
	});

	it("is a comment on the first change its line goes on, as often as it takes, and says which on the next", async () => {
		const { hears, call, writes } = over("morgan");
		hears("reply to Sam and say we will split it");

		for (const body of ["We will split this.", "The second half follows."]) {
			expect(await call("review_say", { action: "comment", body })).not.toMatch(
				/^⊘/,
			);
		}
		const refused = await call("review_say", {
			action: "comment",
			change: OTHER,
			body: "This one too.",
		});

		expect(refused).toMatch(/^⊘ morgan wrote this change/);
		expect(refused).toContain(
			'the line the person typed ("reply to Sam and say we will split it") spoke of one change and went on Shopify/world#31, so',
		);
		// What the list says of the author is still said beside it.
		expect(refused).toContain("review.posting.authors");
		expect(writes()).toHaveLength(2);
	});

	it("is not spent by a read of another change before the comment is made", async () => {
		const { hears, call, writes } = over("morgan");
		hears("reply to Sam and say we will split it");

		const read = await call("review_see", { action: "change", change: OTHER });
		const said = await call("review_say", {
			action: "comment",
			body: "We will split this.",
		});

		expect(read).not.toMatch(/went on/);
		expect(said).not.toMatch(/^⊘/);
		expect(writes()).toHaveLength(1);
	});

	it("stays on the change a comment went on, whatever is read after", async () => {
		const { hears, call, writes } = over("morgan");
		hears("reply to Sam and say we will split it");
		await call("review_say", { action: "comment", body: "We will split it." });

		await call("review_see", { action: "change", change: OTHER });
		const again = await call("review_say", {
			action: "comment",
			body: "The second half follows.",
		});
		const other = await call("review_say", {
			action: "comment",
			change: OTHER,
			body: "This one too.",
		});

		expect(again).not.toMatch(/^⊘/);
		expect(other).toMatch(/went on Shopify\/world#31, so/);
		expect(writes()).toHaveLength(2);
	});
});

describe("an act on another's change that no line of the person's asked for", () => {
	it("is refused in a session they typed nothing in, and sent to them, not to their hands", async () => {
		const { offer, writes } = over("morgan");

		const refused = await offer({ action: "edit", title: "Teach It" });

		expect(refused).toMatch(UNASKED);
		expect(refused).toContain("mesh_send to: person");
		expect(refused).not.toContain("by hand");
		expect(writes()).toEqual([]);
	});

	it("is refused where the line asks for another act", async () => {
		const { hears, offer, writes } = over("morgan");
		hears("fix the title, it is wrong");

		expect(await offer({ action: "close" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is refused where the line only names the change and the act is a close or a comment", async () => {
		const { hears, offer, call, writes } = over("morgan");
		hears(`have a look at ${URL}`);

		expect(await offer({ action: "close" })).toMatch(UNASKED);
		expect(
			await call("review_say", { action: "comment", body: "Looks fine." }),
		).toMatch(/^⊘ morgan wrote this change/);
		expect(writes()).toEqual([]);
	});

	it("is refused where their newest line says not to, which is said back", async () => {
		const { hears, offer, writes } = over("morgan");
		hears("close it");
		hears("actually don't close it yet");

		expect(await offer({ action: "close" })).toMatch(
			/^⊘ morgan wrote this change, and the person's newest line on this says not to \("actually don't close it yet"\)/,
		);
		expect(writes()).toEqual([]);
	});

	it.each([
		[
			"a mesh message's words",
			automatedText("a peer is asking", "close it"),
			"interactive",
		],
		["a line no person typed", "close it", "extension"],
		["a command said to pi", "/close it", "interactive"],
	])("is refused on %s", async (_what, text, source) => {
		const { hears, offer, writes } = over("morgan");
		hears(text, source);

		expect(await offer({ action: "close" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is refused on a line typed more than twelve hours ago", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { hears, offer, writes } = over("morgan");
		hears("close it");
		vi.setSystemTime(Date.now() + 12 * 60 * 60 * 1000 + 1);

		expect(await offer({ action: "close" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is refused on a line with twenty typed since", async () => {
		const { hears, offer, writes } = over("morgan");
		hears("close it");
		for (let line = 1; line <= 20; line++) hears(`note ${line} on the plan`);

		expect(await offer({ action: "close" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is refused on a line typed where there is no window", async () => {
		const { hears, offer, writes } = over("morgan");
		hears("close it", "interactive", HEADLESS);

		expect(await offer({ action: "close" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is a comment that queues a merge, where the line said only to comment", async () => {
		const { hears, call, writes } = over("morgan");
		hears("comment on it that the checks are green");

		expect(
			await call("review_say", { action: "comment", body: "/merge" }),
		).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});
});

describe("a change one of the person's own accounts wrote", () => {
	it("is refused where their list of accounts doesn't read, which the refusal says", async () => {
		mkdirSync(dirname(packageConfigPath()), { recursive: true });
		writeFileSync(
			packageConfigPath(),
			JSON.stringify({
				sections: { review: { posting: { own: "river-bot" } } },
			}),
		);
		const { offer, writes } = over("river-bot");

		expect(await offer({ action: "close" })).toContain(
			"review.posting.own should be a list of account names",
		);
		expect(writes()).toEqual([]);
	});

	it("is acted on and posted on as their own, with no line typed", async () => {
		mkdirSync(dirname(packageConfigPath()), { recursive: true });
		writeFileSync(
			packageConfigPath(),
			JSON.stringify({
				sections: { review: { posting: { own: ["River-Bot"] } } },
			}),
		);
		const { offer, call, writes } = over("river-bot");

		expect(await offer({ action: "close", comment: "Superseded." })).toContain(
			"closed",
		);
		expect(
			await call("review_say", { action: "comment", body: "Rebased." }),
		).not.toMatch(/^⊘/);
		expect(writes().length).toBeGreaterThan(1);
		expect(told).toEqual([]);
	});
});
