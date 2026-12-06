/**
 * A steer passed over for a parked session its person holds leaves a
 * trace: the watch says which it passed, once each, and its talk, where
 * it opens one, says why no reply is coming yet. Without either, its
 * sender can't tell a held session from an inbox nobody reads.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	PASSED_OVER,
	passedOverLine,
	sayPassedOver,
	watchWakingSteers,
} from "../../../lib/mesh/parked.ts";
import { inboxOf, type Steer } from "../../../lib/mesh/steer.ts";
import { talkEvents } from "../../../lib/mesh/talk.ts";
import { quietFor, until } from "../../support/until.ts";

/** Longer than a steer takes from landing to its look. */
const LOOKED_WITHIN_MS = 100;

let root: string;
let watching: { close(): void } | undefined;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "parked-passed-"));
});
afterEach(() => {
	watching?.close();
	rmSync(root, { recursive: true, force: true });
});

/**
 * Put `steer`, as written, in the inbox of `address`, 85PKB2's unless
 * said, as the `nth` written to the session; answers its file's name.
 */
function put(nth: number, steer: object, address = "85PKB2"): string {
	const inbox = inboxOf(root, address);
	mkdirSync(inbox, { recursive: true });
	const name = `${nth}-0a1b.json`;
	writeFileSync(join(inbox, `${name}.tmp`), JSON.stringify(steer));
	renameSync(join(inbox, `${name}.tmp`), join(inbox, name));
	return name;
}

/** The session's other address, its own beside its quest's. */
const OWN = "8859FF67";

/** Watch the session's two inboxes, held as `held` says each time it is asked. */
function watched(held: () => "person" | "cell" | undefined) {
	const said: string[] = [];
	const passed: { file: string; address: string }[] = [];
	watching = watchWakingSteers({
		root,
		addresses: ["85PKB2", OWN],
		waking: (file) => said.push(file),
		report: () => undefined,
		held: () => Promise.resolve(held()),
		passed: (steer, address) => passed.push({ file: steer.file, address }),
	});
	return { said, passed };
}

describe("a watch passing a steer over for a parked session its person holds", () => {
	it("says another's words and another's resume, each once, with the inbox they wait in", async () => {
		const { said, passed } = watched(() => "person");

		const words = put(1, { text: "look at X", from: "WCJQSG" });
		await until("the words to be said passed over", () => passed.length > 0);
		const resume = put(2, { text: "", act: "resume", from: "WCJQSG" });
		await until("the resume to be said passed over", () => passed.length > 1);
		// A third landing has the inbox looked at again, the two still in it.
		put(3, { text: "", act: "pause", from: "WCJQSG" });
		await quietFor(LOOKED_WITHIN_MS, 3);

		expect(passed).toEqual([
			{ file: words, address: "85PKB2" },
			{ file: resume, address: "85PKB2" },
		]);
		expect(said, "none of them woke it").toEqual([]);
	});

	it("says none passed over where the steer wakes it, or would wake nobody", async () => {
		const { said, passed } = watched(() => "person");

		// A pause wakes no parked session, held or not; their own talk wakes it.
		put(1, { text: "", act: "pause", from: "WCJQSG" });
		const theirs = put(2, { text: "carry on", from: "joel" });

		await until("their own talk to be said", () => said.length > 0);
		expect(said).toEqual([theirs]);
		expect(passed).toEqual([]);
	});

	it("says none passed over behind the person's own Stop, or where a cell holds it", async () => {
		for (const [held, first] of [
			["person", { text: "", act: "stop", from: "joel" }],
			["cell", { text: "", act: "pause", from: "WCJQSG" }],
		] as const) {
			const { said, passed } = watched(() => held);

			put(1, first);
			const words = put(2, { text: "look at X", from: "WCJQSG" });

			await until("the words to be said", () => said.length > 0);
			expect(said).toEqual([words]);
			expect(passed).toEqual([]);
			watching?.close();
			rmSync(root, { recursive: true, force: true });
		}
	});

	it("says none passed over behind the person's own Stop in another of its inboxes", async () => {
		const { said, passed } = watched(() => "person");

		put(1, { text: "", act: "stop", from: "joel" }, OWN);
		const words = put(2, { text: "look at X", from: "WCJQSG" });

		await until("the words to be said", () => said.length > 0);
		expect(said).toEqual([words]);
		expect(passed).toEqual([]);
	});

	it("says one passed over with the inbox it waits in, of the session's two", async () => {
		const { passed } = watched(() => "person");

		const words = put(1, { text: "look at X", from: "WCJQSG" }, OWN);

		await until("the words to be said passed over", () => passed.length > 0);
		expect(passed).toEqual([{ file: words, address: OWN }]);
	});

	it("says words passed over behind a Pause of the person's left since it parked, in whichever inbox", async () => {
		const { said, passed } = watched(() => undefined);

		put(1, { text: "", act: "pause", from: "joel" }, OWN);
		const words = put(2, { text: "look at X", from: "WCJQSG" });

		await until("the words to be said passed over", () => passed.length > 0);
		expect(passed).toEqual([{ file: words, address: "85PKB2" }]);
		expect(said).toEqual([]);
	});

	it("says one it passed over as waking once nobody holds the session", async () => {
		let hold: "person" | undefined = "person";
		const { said, passed } = watched(() => hold);

		const words = put(1, { text: "look at X", from: "WCJQSG" });
		await until("the words to be said passed over", () => passed.length > 0);
		hold = undefined;
		put(2, { text: "", act: "pause", from: "WCJQSG" });

		await until("the words to be said", () => said.length > 0);
		expect(said).toEqual([words]);
		expect(passed.map((one) => one.file)).toEqual([words]);
	});

	it("reports a word for it that can't be said, and still says what wakes", async () => {
		// Both there as the watch starts, so one look finds the two.
		put(1, { text: "look at X", from: "WCJQSG" });
		const theirs = put(2, { text: "carry on", from: "joel" });
		const said: string[] = [];
		const reported: unknown[] = [];
		watching = watchWakingSteers({
			root,
			addresses: ["85PKB2"],
			waking: (file) => said.push(file),
			report: (error) => reported.push(error),
			held: () => Promise.resolve("person"),
			passed: () => {
				throw new Error("no journal to write");
			},
		});

		await until("their own talk to be said", () => said.length > 0);
		expect(said).toEqual([theirs]);
		expect(reported.map(String)).toEqual(["Error: no journal to write"]);
	});
});

describe("the talk of a steer passed over", () => {
	const steer = (over: Partial<Steer> = {}): Steer => ({
		text: "look at X",
		from: "WCJQSG",
		file: "1-0a1b.json",
		...over,
	});

	it("says why no reply is coming yet, once however often it is passed", () => {
		const inbox = inboxOf(root, "85PKB2");

		sayPassedOver(inbox, steer({ id: "talk-1" }));
		sayPassedOver(inbox, steer({ id: "talk-1" }));

		expect(talkEvents(inbox, "talk-1")).toMatchObject([
			{ stage: "failed", why: PASSED_OVER },
		]);
	});

	it("opens no talk for a resume, which brings no words to reply to", () => {
		const inbox = inboxOf(root, "85PKB2");

		sayPassedOver(inbox, steer({ text: "", act: "resume", id: "talk-2" }));

		expect(existsSync(join(inbox, "replies")), "a talk was opened").toBe(false);
	});

	it("opens no talk for a steer that names none", () => {
		const inbox = inboxOf(root, "85PKB2");

		sayPassedOver(inbox, steer());

		expect(existsSync(join(inbox, "replies")), "a talk was opened").toBe(false);
	});
});

describe("the journal's line for a steer passed over", () => {
	it("names the address the steer is signed with", () => {
		expect(passedOverLine({ from: "WCJQSG" })).toBe(
			"words signed WCJQSG wait in its inbox, since its person holds it: nothing starts for them before its next start",
		);
		expect(passedOverLine({ act: "resume", from: "wcjqsg" })).toBe(
			"a resume signed wcjqsg waits in its inbox, since its person holds it: it lifts no pause of theirs",
		);
	});

	it("says nothing of a name that is no address, which its writer chose", () => {
		for (const from of [
			"WCJQSG wait\npi-host: another line",
			"x".repeat(4000),
			"Joel ",
		]) {
			expect(passedOverLine({ from })).toBe(
				"words signed with a name that is no address wait in its inbox, since its person holds it: nothing starts for them before its next start",
			);
		}
	});
});
