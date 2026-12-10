/**
 * What a failed provider command reports.
 *
 * The two streams carry different halves of one answer, and the useful half
 * was being discarded. `gh api` writes its own summary to stderr and the
 * server's response body to stdout, so preferring stderr turned a 422 that
 * named the exact offending field into `gh: Unprocessable Entity (HTTP 422)`:
 * a complete sentence about nothing.
 */

import { describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import { run } from "../../../lib/core/exec/index.ts";

/** An exec that fails with whatever the two streams should say. */
function failingWith(stderr: string, stdout: string): Exec {
	return async () => ({ code: 1, stdout, stderr });
}

describe("reporting a failed provider command", () => {
	it("keeps the field name the server sent, not only the summary", async () => {
		const exec = failingWith(
			"gh: Unprocessable Entity (HTTP 422)",
			'{"message":"Validation Failed","errors":[{"resource":"PullRequestReviewComment","field":"position","code":"missing_field"}]}',
		);

		await expect(run(exec, "gh", ["api"], "posting a review")).rejects.toThrow(
			/position/,
		);
	});

	it("keeps the summary too, since it names the status", async () => {
		const exec = failingWith(
			"gh: Unprocessable Entity (HTTP 422)",
			'{"errors":[{"field":"position"}]}',
		);

		await expect(run(exec, "gh", ["api"], "posting a review")).rejects.toThrow(
			/HTTP 422/,
		);
	});

	it("says what was being attempted", async () => {
		const exec = failingWith("boom", "");

		await expect(
			run(exec, "gh", ["api"], "posting a review on pull request 7"),
		).rejects.toThrow(/posting a review on pull request 7 failed/);
	});

	it("does not say the same words twice when both streams agree", async () => {
		const exec = failingWith("the same thing", "the same thing");

		const caught = await run(exec, "gh", ["api"], "asking")
			.then(() => undefined)
			.catch((error: Error) => error.message);

		expect(caught?.match(/the same thing/g)).toHaveLength(1);
	});

	it("still says something when both streams are empty", async () => {
		const exec = failingWith("", "");

		await expect(run(exec, "gs", ["pr", "view"], "reading")).rejects.toThrow(
			/gs exited nonzero/,
		);
	});

	it("says the host answered with nothing where gh could not read it", async () => {
		// What gh says of an answer with no body: on 10 December a host that
		// failed for five minutes read as this tool failing three merges.
		const exec = failingWith("unexpected end of JSON input", "");

		const caught = await run(exec, "gh", ["api"], "merging pull request 7")
			.then(() => undefined)
			.catch((error: Error) => error.message);

		expect(caught).toContain("unexpected end of JSON input");
		expect(caught).toMatch(/host's answer.*held nothing/);
		expect(caught).toMatch(/read it back before asking again/);
	});

	it("says it on the failure's first line, which some callers keep alone", async () => {
		const exec = failingWith("unexpected end of JSON input", "");

		const caught = await run(exec, "gh", ["api"], "listing the commits")
			.then(() => undefined)
			.catch((error: Error) => error.message);

		expect(caught?.split("\n")[0]).toMatch(/host's answer.*held nothing/);
	});

	it("says a change may have been made only of a call that was to make one", async () => {
		// Most of gh's calls here are reads, where nothing can have taken
		// effect: the sentence holds for a read and a write alike.
		const exec = failingWith("unexpected end of JSON input", "");

		const caught = await run(exec, "gh", ["api"], "reading pull request 7")
			.then(() => undefined)
			.catch((error: Error) => error.message);

		expect(caught).toMatch(/If this was to change something there/);
		expect(caught).not.toMatch(/Whether it took effect is unknown/);
	});

	it("adds nothing of a host where only the host's body holds the words", async () => {
		// On a failure stdout is the host's body, or a diff: what a
		// commenter wrote there is not gh saying it read nothing.
		const exec = failingWith(
			"gh: Not Found (HTTP 404)",
			'{"message":"unexpected end of JSON input"}',
		);

		const caught = await run(exec, "gh", ["api"], "reading a comment")
			.then(() => undefined)
			.catch((error: Error) => error.message);

		expect(caught).not.toMatch(/host's answer/);
	});

	it("adds nothing of a host to another command's words", async () => {
		const exec = failingWith("unexpected end of JSON input", "");

		const caught = await run(exec, "jq", ["."], "reading a file")
			.then(() => undefined)
			.catch((error: Error) => error.message);

		expect(caught).toBe("reading a file failed: unexpected end of JSON input");
	});

	it("caps a stream that carries real output rather than an error", async () => {
		// A command can fail after writing a whole diff, and a message nobody
		// will read to the end is its own kind of silence.
		const exec = failingWith("failed late", "x".repeat(9000));

		const caught = await run(exec, "git", ["diff"], "diffing")
			.then(() => undefined)
			.catch((error: Error) => error.message);

		expect(caught?.length).toBeLessThan(3000);
		expect(caught).toContain("failed late");
		expect(caught).toContain("\u2026");
	});
});
