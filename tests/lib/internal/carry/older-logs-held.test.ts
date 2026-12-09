/**
 * An older log held against the one that came before it is renamed,
 * and the log the one that came is placed over held against it before
 * it is written: past one chunk of each, where a side can't be read,
 * and what the session that arrived is told of the second.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	keptBefore,
	NOT_COMPARED,
	olderLogsAside,
	RAN_SINCE,
	tellLeft,
} from "../../../../lib/internal/carry/older-logs.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../../lib/mesh/steer.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-held";
const NAME = `2026-11-07_${SESSION}.jsonl`;
const NOW = Date.parse("2026-12-08T13:21:00.431Z");
/** What a log put aside at `NOW` is named with, after its own name. */
const ASIDE = ".aside-20261208T132100431Z";

/** The header of a log of the session that ran in `cwd`. */
const header = (cwd: string) =>
	JSON.stringify({ type: "session", id: SESSION, cwd });

/** A log of the session in the store's folder `under`, holding `text` whole. */
function logOf(store: string, under: string, text: string): string {
	mkdirSync(join(store, under), { recursive: true });
	const path = join(store, under, NAME);
	writeFileSync(path, text);
	return path;
}

// Real logs run to megabytes and are compared a chunk at a time, under
// headers of different lengths: each chunk is read from where the last
// one ended, in both.
describe("an older log held against the one that came, four bytes at a time", () => {
	const asked = { ranSince: () => true, compared: 4 };

	it("is left where they differ only past the chunks first compared", () => {
		const store = folder(made, "store");
		const placed = logOf(
			store,
			"--scratch--",
			`${header("/scratch")}\naaaabbbbcXccdddd\n`,
		);
		const ran = logOf(
			store,
			"--home-src-app--",
			`${header("/home/src/app")}\naaaabbbbccccdddd\n`,
		);

		expect(olderLogsAside(SESSION, placed, store, NOW, asked)).toEqual({
			aside: [],
			kept: [`${ran}: ${RAN_SINCE}`],
			unseen: [],
		});
	});

	it("is put aside where the one that came begins with all its chunks, and goes on", () => {
		const store = folder(made, "store");
		const placed = logOf(
			store,
			"--scratch--",
			`${header("/scratch")}\naaaabbbbccccdd\nmore\n`,
		);
		const copy = logOf(
			store,
			"--home-src-app--",
			`${header("/home/src/app")}\naaaabbbbccccdd\n`,
		);

		expect(olderLogsAside(SESSION, placed, store, NOW, asked)).toEqual({
			aside: [`${copy}${ASIDE}`],
			kept: [],
			unseen: [],
		});
	});

	it("is left where it holds more than the one that came, however they begin", () => {
		const store = folder(made, "store");
		const placed = logOf(store, "--scratch--", `${header("/scratch")}\naaaa\n`);
		const ran = logOf(
			store,
			"--home-src-app--",
			`${header("/home/src/app")}\naaaa\nbbbb\n`,
		);

		expect(olderLogsAside(SESSION, placed, store, NOW, asked).kept).toEqual([
			`${ran}: ${RAN_SINCE}`,
		]);
	});
});

// A comparison that couldn't be made found no difference: the log is
// left all the same, and the word doesn't say it holds lines the other
// lacks.
describe("an older log that couldn't be held against the one that came", () => {
	it.each([
		["its own header", "older"],
		["the header of the one that came", "came"],
	] as const)("is left, saying so, where %s has no whole line", (_, which) => {
		const store = folder(made, "store");
		const whole = (cwd: string) => `${header(cwd)}\none\n`;
		const placed = logOf(
			store,
			"--scratch--",
			which === "came" ? header("/scratch") : whole("/scratch"),
		);
		const left = logOf(
			store,
			"--home-src-app--",
			which === "older" ? header("/home/src/app") : whole("/home/src/app"),
		);

		expect(
			olderLogsAside(SESSION, placed, store, NOW, { ranSince: () => true }),
		).toEqual({
			aside: [],
			kept: [`${left}: ${NOT_COMPARED}`],
			unseen: [],
		});
	});

	// Root reads any file, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"is left, saying so, where it can't be read by the time it is compared",
		() => {
			const store = folder(made, "store");
			const placed = logOf(store, "--scratch--", `${header("/scratch")}\n`);
			const shut = logOf(
				store,
				"--home-src-app--",
				`${header("/home/src/app")}\none\n`,
			);

			try {
				const older = olderLogsAside(SESSION, placed, store, NOW, {
					ranSince: (log) => {
						chmodSync(log, 0o000);
						return true;
					},
				});

				expect(older.aside).toEqual([]);
				expect(older.kept).toEqual([`${shut}: ${NOT_COMPARED}`]);
			} finally {
				chmodSync(shut, 0o600);
			}
		},
	);
});

// A session that comes back to the folder it ran in is placed under
// the name its log there has. What that log took here meanwhile would
// be gone with the write, where every other log is only renamed.
describe("the log the one that came is about to be placed over", () => {
	it("is renamed first where it holds lines the one coming doesn't begin with", () => {
		const store = folder(made, "store");
		const coming = logOf(store, "handover", `${header("/there")}\none\ntwo\n`);
		const stood = logOf(
			store,
			"--home-src-app--",
			`${header("/home/src/app")}\none\ntyped here\n`,
		);

		const kept = keptBefore(stood, coming, NOW);

		expect(kept).toBe(`${stood}${ASIDE}`);
		expect(existsSync(stood), "it stands under its name").toBe(false);
		expect(readFileSync(`${stood}${ASIDE}`, "utf8")).toContain("typed here");
	});

	it("is left to be written over where the one coming begins with all it holds", () => {
		const store = folder(made, "store");
		const coming = logOf(store, "handover", `${header("/there")}\none\ntwo\n`);
		const stood = logOf(
			store,
			"--home-src-app--",
			`${header("/home/src/app")}\none\n`,
		);

		expect(keptBefore(stood, coming, NOW, 4)).toBeUndefined();
		expect(existsSync(stood), "it stands under its name").toBe(true);
	});

	// What it may hold is in no other copy.
	it("is renamed too where it can't be held against the one coming", () => {
		const store = folder(made, "store");
		const coming = logOf(store, "handover", `${header("/there")}\none\n`);
		const stood = logOf(store, "--home-src-app--", "no header's line");

		expect(keptBefore(stood, coming, NOW)).toBe(`${stood}${ASIDE}`);
		expect(readFileSync(`${stood}${ASIDE}`, "utf8")).toBe("no header's line");
	});

	it("takes the first name that is free where one was put aside in the same tick", () => {
		const store = folder(made, "store");
		const coming = logOf(store, "handover", `${header("/there")}\none\n`);
		const stood = logOf(store, "--home-src-app--", `${header("/x")}\nother\n`);
		writeFileSync(`${stood}${ASIDE}`, "an earlier one");

		expect(keptBefore(stood, coming, NOW)).toBe(`${stood}${ASIDE}-2`);
		expect(readFileSync(`${stood}${ASIDE}`, "utf8")).toBe("an earlier one");
	});

	it("is nothing where no log stands there, or what stands there is no plain file", () => {
		const store = folder(made, "store");
		const coming = logOf(store, "handover", `${header("/there")}\none\n`);
		const under = join(store, "--home-src-app--");
		mkdirSync(join(under, "a-folder"), { recursive: true });
		symlinkSync(coming, join(under, "a-link"));

		expect(keptBefore(join(under, NAME), coming, NOW)).toBeUndefined();
		expect(keptBefore(join(under, "a-folder"), coming, NOW)).toBeUndefined();
		expect(keptBefore(join(under, "a-link"), coming, NOW)).toBeUndefined();
		expect(existsSync(join(under, "a-folder")), "the folder stands").toBe(true);
		expect(existsSync(join(under, "a-link")), "the link stands").toBe(true);
	});
});

describe("the session told of the log the one that came was placed over", () => {
	/** What the session has been told under `root`, in the order written. */
	const told = (root: string) =>
		takeSteers(inboxOf(root, sessionAddress(SESSION)), "1").steers.map(
			(steer) => steer.text,
		);
	const OVER =
		"the log of it that stood where this one was placed held lines this one doesn't begin with, so it was renamed before this one was written: /a/one.jsonl.aside-1. What it took here while this session was away is there to read and in no other copy; pi lists it under no session.";
	const ON =
		"Carry on where you left off, and say so to the person where it matters to what they do next.";

	it("is told where it lies now, and that its lines are in no other copy", () => {
		const root = folder(made, "steer");

		tellLeft(root, SESSION, [], { before: "/a/one.jsonl.aside-1" });

		expect(told(root)).toEqual([
			`This session arrived here, and ${OVER} ${ON}`,
		]);
	});

	it("is told of it beside the older logs left", () => {
		const root = folder(made, "steer");

		tellLeft(root, SESSION, ["/b/two.jsonl: a pi here runs it"], {
			before: "/a/one.jsonl.aside-1",
		});

		const [text, ...more] = told(root);
		expect(more).toEqual([]);
		expect(text).toMatch(
			/^This session arrived here, and 1 older log of it on this machine was left where it was: \/b\/two\.jsonl: a pi here runs it\. .* Beside that, the log of it that stood where this one was placed held lines /u,
		);
		expect(text?.slice(-`${OVER} ${ON}`.length)).toBe(`${OVER} ${ON}`);
	});

	it("is told nothing of it where a copy of it here answers, or its arrival didn't end whole", () => {
		const root = folder(made, "steer");
		const before = "/a/one.jsonl.aside-1";

		expect(
			tellLeft(root, SESSION, [], { before, answered: true }),
		).toBeUndefined();
		expect(
			tellLeft(root, SESSION, [], { before, whole: false }),
		).toBeUndefined();
		expect(told(root)).toEqual([]);
	});
});
