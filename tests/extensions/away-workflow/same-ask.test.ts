/**
 * A run that ends again on an ask already said and unanswered says
 * nothing anew. On 9 December a seat ended eleven runs in seventeen
 * minutes on one `Needs you:` line, each started by a peer's message,
 * and each end said the want again with that reply's own words, so
 * the one ask was raised to its person eleven times.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hereWants } from "../../../extensions/away-workflow/here.ts";
import {
	keptWants,
	readKept,
	writeKept,
} from "../../../extensions/away-workflow/kept-wants.ts";
import type { OwnWants } from "../../../lib/internal/session/wants.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "same-ask-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** A session its person can read, with each say and settle listed. */
function session() {
	const said: unknown[][] = [];
	const inner: OwnWants = {
		say: (kind, line, _now, asked) => said.push([kind, line, asked]),
		settle: (kind) => said.push([kind, null]),
	};
	const wants = keptWants(inner, {
		session: () => "sess-1",
		load: (id) => readKept(id, dir) ?? [],
		save: (id, all) => writeKept(id, all, dir),
	});
	const ctx = { sessionManager: { getSessionId: () => "sess-1" } };
	const here = hereWants(wants);
	return {
		said,
		here,
		/** A run ends on `text`. */
		ends: (text: string) => here.settled(ctx as never, text),
	};
}

const ASK = "Needs you: pick 5 or 7 PRs; I recommend 7";

describe("a run that ends again on the ask it last said", () => {
	it("says the ask once, however many runs end on it", () => {
		const { said, ends } = session();

		ends(`The seven are listed above.\n\n${ASK}`);
		for (let run = 2; run <= 11; run++) {
			ends(`A peer wrote (run ${run}); nothing changes.\n\n${ASK}`);
		}

		expect(said).toEqual([
			["question", ASK.slice("Needs you: ".length), expect.any(String)],
		]);
	});

	it("keeps the words it was first said with", () => {
		const { said, ends } = session();
		const first = `The seven are listed above.\n\n${ASK}`;

		ends(first);
		ends(`A peer wrote; nothing changes.\n\n${ASK}`);

		expect(said.at(-1)?.[2]).toContain("The seven are listed above.");
	});

	it("says a Blocked: line once too", () => {
		const { said, ends } = session();

		ends("Blocked: the login needs his hands");
		ends("A peer wrote.\n\nBlocked: the login needs his hands");

		expect(said).toHaveLength(1);
	});
});

describe("a run that ends on another ask, or on one he answered", () => {
	it("says an ask whose line changed", () => {
		const { said, ends } = session();

		ends(`The seven are listed above.\n\n${ASK}`);
		ends("Two more came in.\n\nNeeds you: pick 5, 7 or 9 PRs");

		expect(said.map((one) => one[1])).toEqual([
			"pick 5 or 7 PRs; I recommend 7",
			"pick 5, 7 or 9 PRs",
		]);
	});

	it("says the same ask again once he has written since", () => {
		const { said, here, ends } = session();

		ends(`The seven are listed above.\n\n${ASK}`);
		here.wrote(Date.now() + 1_000);
		ends(`That was no answer I can use.\n\n${ASK}`);

		expect(said.filter((one) => one[1] !== null)).toHaveLength(2);
	});

	it("says a Blocked: line whose words changed", () => {
		const { said, ends } = session();

		ends("Blocked: the login needs his hands");
		ends("Blocked: the token expired, and only he can renew it");

		expect(said).toHaveLength(2);
	});
});
