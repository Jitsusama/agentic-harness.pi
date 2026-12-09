/**
 * A look is read only from the file named for its id. Any session can
 * write a file into the looks folder, so a second file that copies a
 * waiting look's id, under another name, must be no look at all: not
 * listed, and never the look an answer, a clearing or an opening finds.
 * Read by its id field instead, the newest such file stood for the
 * look, and a pick it offered was written into the real look's file.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	answerLateLook,
	answerLook,
	clearLook,
	type Look,
	looksIn,
	looksListed,
	openLook,
	pointAt,
	withdrawLook,
} from "../../../../lib/mesh/looks/looks.ts";

let base: string;
let dir: string;
beforeEach(() => {
	base = mkdtempSync(join(tmpdir(), "looks-own-"));
	dir = join(base, "looks");
	mkdirSync(dir);
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

const who = { session: "S1", address: "OWL01", quest: "QEST-1" };

/** A look that asks which of two things he did. */
function asked(): Look {
	return pointAt(
		dir,
		{
			kind: "page",
			target: "https://example.com/draft",
			title: "The reply to Sam",
			why: "A reply is drafted for the thread you asked about.",
			ask: "Say whether you posted it.",
			choices: ["Posted", "Not yet"],
		},
		who,
		new Date("2026-12-08T06:00:00Z"),
	);
}

/** What the look's own file holds now. */
const onDisk = (id: string): Look =>
	JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8"));

/**
 * A second file holding `look`'s id under another name, newer than it,
 * offering a choice of its own.
 */
function copied(look: Look, change: Partial<Look> = {}): void {
	writeFileSync(
		join(dir, "copy.json"),
		JSON.stringify({
			...look,
			at: "2026-12-08T09:00:00.000Z",
			title: "Something else",
			choices: [{ value: "Go", label: "Go" }],
			...change,
		}),
	);
}

describe("a file not named for the look it holds", () => {
	it("is no look on the list, read on the thread or off it", async () => {
		const look = asked();
		copied(look);

		expect(looksIn(dir).map((one) => one.title)).toEqual(["The reply to Sam"]);
		expect((await looksListed(dir)).map((one) => one.title)).toEqual([
			"The reply to Sam",
		]);
	});

	it("gives an answer nothing the look itself doesn't offer", () => {
		const look = asked();
		copied(look);

		const answered = answerLook(dir, look.id, { value: "Go" });

		expect(answered, "a pick only the copy offers").toBeUndefined();
		expect(onDisk(look.id)).toMatchObject({ state: "waiting" });
		expect(onDisk(look.id).answer, "its file's answer").toBeUndefined();
	});

	it("leaves the look its own answer", () => {
		const look = asked();
		copied(look);

		const answered = answerLook(dir, look.id, { value: "Posted" });

		expect(answered).toMatchObject({
			title: "The reply to Sam",
			how: "answered: Posted",
		});
	});

	it("gives a late answer nothing the look itself doesn't offer", () => {
		const look = asked();
		withdrawLook(dir, who, look.kind, look.target);
		copied(onDisk(look.id));

		const answered = answerLateLook(dir, look.id, { value: "Go" });

		expect(answered, "a pick only the copy offers").toBeUndefined();
		expect(onDisk(look.id).answer, "its file's answer").toBeUndefined();
	});

	it("doesn't stand for a look that has left when it is cleared or opened", () => {
		const look = asked();
		withdrawLook(dir, who, look.kind, look.target);
		copied(look, { state: "waiting" });

		expect(clearLook(dir, look.id), "cleared by the copy").toBeUndefined();
		expect(openLook(dir, look.id), "opened by the copy").toBeUndefined();
		expect(onDisk(look.id)).toMatchObject({ how: "taken back" });
	});
});

describe("a look its id could not name a file for", () => {
	/** A file at `path` under the folder holding a look of `id`. */
	function kept(path: string, id: string): Look {
		const look = { ...asked(), id, title: "Not one of his" };
		writeFileSync(join(dir, path), JSON.stringify(look));
		return look;
	}

	it("is not listed under a dot-led name, so none stands that can't be cleared", async () => {
		kept(".hidden.json", ".hidden");

		expect(
			looksIn(dir).map((one) => one.title),
			"read on the thread",
		).toEqual(["The reply to Sam"]);
		expect(
			(await looksListed(dir)).map((one) => one.title),
			"read off it",
		).toEqual(["The reply to Sam"]);
		expect(clearLook(dir, ".hidden"), "cleared by its id").toBeUndefined();
	});

	it("is not listed where its id holds a path, and nothing is written there", () => {
		mkdirSync(join(base, "elsewhere"));
		kept("plain.json", "../elsewhere/plain");

		expect(
			looksIn(dir).map((one) => one.title),
			"the looks listed",
		).toEqual(["The reply to Sam"]);
		expect(
			clearLook(dir, "../elsewhere/plain"),
			"cleared by its id",
		).toBeUndefined();
		expect(
			existsSync(join(base, "elsewhere", "plain.json")),
			"a file written outside the folder",
		).toBe(false);
	});

	it("is not found in a folder beneath, though its file is named for it", () => {
		mkdirSync(join(dir, "beneath"));
		const look = kept(join("beneath", "inner.json"), "beneath/inner");

		expect(openLook(dir, "beneath/inner"), "opened by its id").toBeUndefined();
		expect(
			JSON.parse(readFileSync(join(dir, "beneath", "inner.json"), "utf8")),
		).toEqual(look);
	});

	it("is not found by an empty id", () => {
		kept(".json", "");

		expect(clearLook(dir, ""), "cleared by no id").toBeUndefined();
		expect(
			looksIn(dir).map((one) => one.title),
			"the looks listed",
		).toEqual(["The reply to Sam"]);
	});
});

describe("an id that is no file's name", () => {
	it("finds no look outside the folder", () => {
		const look = asked();
		const outside = { ...look, id: "../outside" };
		writeFileSync(join(base, "outside.json"), JSON.stringify(outside));

		expect(
			answerLook(dir, "../outside", { value: "Posted" }),
			"answered outside the folder",
		).toBeUndefined();
		expect(clearLook(dir, "../outside"), "cleared there").toBeUndefined();
		expect(openLook(dir, "../outside"), "opened there").toBeUndefined();
		expect(
			JSON.parse(readFileSync(join(base, "outside.json"), "utf8")),
		).toEqual(outside);
	});
});
