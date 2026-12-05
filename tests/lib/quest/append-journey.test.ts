import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nowYmd } from "../../../lib/internal/quest/dates.ts";
import { appendJourneyByPath } from "../../../lib/internal/quest/documents/append-journey.ts";
import {
	entryStamp,
	JOURNEY_FILE,
	JOURNEY_FOLDER,
	JOURNEY_POINTER,
	journeyDayFilePath,
	recentJourney,
} from "../../../lib/internal/quest/documents/journey.ts";
import { WRITING } from "../../../lib/internal/write-whole.ts";

let questDir: string;

beforeEach(() => {
	questDir = mkdtempSync(join(tmpdir(), "append-journey-"));
});

afterEach(() => {
	rmSync(questDir, { recursive: true, force: true });
});

const fixedNow = () => new Date("2026-06-03T12:00:00Z");

function readme(): string {
	return readFileSync(join(questDir, "README.md"), "utf8");
}

/** Whose file an entry goes to in these tests, and when. */
const here = { now: fixedNow, machine: "tern" };

/** What an entry written then is stamped with, on this machine's clock. */
const stamp = entryStamp(fixedNow());

function dayFile(): string {
	return readFileSync(
		journeyDayFilePath(questDir, "tern", nowYmd(fixedNow)),
		"utf8",
	);
}

function writeReadme(lines: string[]): void {
	writeFileSync(join(questDir, "README.md"), lines.join("\n"));
}

describe("appendJourneyByPath", () => {
	it("returns false when the README is missing", () => {
		const ok = appendJourneyByPath(questDir, "anything", here);
		expect(ok, "a folder with no README takes no journey entry").toBe(false);
		expect(
			existsSync(join(questDir, JOURNEY_FOLDER)),
			`${join(questDir, JOURNEY_FOLDER)} is not made`,
		).toBe(false);
	});

	it("writes the entry to this machine's file for the day and points the README at the folder", () => {
		writeReadme([
			"---",
			"id: QEST-test",
			"---",
			"",
			"# Title",
			"",
			"Summary.",
			"",
		]);
		const ok = appendJourneyByPath(questDir, "started the work", here);
		expect(ok, "a quest with a README takes a journey entry").toBe(true);
		expect(dayFile()).toBe(
			`# 🌄 Journey\n\n- **${stamp}**: started the work\n`,
		);
		expect(readme()).toMatch(
			/## 🌄 Journey\n\nKept in `attachments\/journey\/`/,
		);
		expect(readme()).not.toContain("started the work");
	});

	it("puts each new entry first", () => {
		writeReadme(["---", "id: QEST-test", "---", "", "# Title", ""]);
		appendJourneyByPath(questDir, "first", here);
		appendJourneyByPath(questDir, "second", here);
		expect(recentJourney(questDir, readme(), 5).map((e) => e.prose)).toEqual([
			"second",
			"first",
		]);
	});

	it("moves a README's old entries into the file below the new one", () => {
		writeReadme([
			"---",
			"id: QEST-test",
			"---",
			"",
			"# Title",
			"",
			"## 🌄 Journey",
			"",
			"- **2026-06-02**: earlier entry",
			"  carried on here",
			"- **2026-06-01**: earliest entry",
			"",
		]);
		appendJourneyByPath(questDir, "newer entry", here);
		expect(dayFile()).toBe(
			[
				"# 🌄 Journey",
				"",
				`- **${stamp}**: newer entry`,
				"- **2026-06-02**: earlier entry",
				"  carried on here",
				"- **2026-06-01**: earliest entry",
				"",
			].join("\n"),
		);
		expect(readme()).toBe(
			`---\nid: QEST-test\n---\n\n# Title\n\n## 🌄 Journey\n\n${JOURNEY_POINTER}\n`,
		);
	});

	// 4 December: every entry rewrote JOURNEY.md whole and stamped the
	// README, so a room and home writing one quest within a look left the
	// node keeping a copy beside each for a hand to fold.
	it("leaves the README and JOURNEY.md as they are, byte for byte", () => {
		const swept = `# Title\n\n## 🌄 Journey\n\nKept in [${JOURNEY_FILE}](${JOURNEY_FILE}), newest first.\n`;
		const whole = "# 🌄 Journey\n\n- **2026-06-02**: Before the files.\n";
		writeFileSync(join(questDir, "README.md"), swept);
		writeFileSync(join(questDir, JOURNEY_FILE), whole);

		appendJourneyByPath(questDir, "after them", here);

		expect(readme()).toBe(swept);
		expect(readFileSync(join(questDir, JOURNEY_FILE), "utf8")).toBe(whole);
		expect(recentJourney(questDir, readme(), 5).map((e) => e.prose)).toEqual([
			"after them",
			"Before the files.",
		]);
	});

	it("reads another machine's file with its own, and never writes it", () => {
		writeReadme(["# Title", "", "## 🌄 Journey", "", JOURNEY_POINTER, ""]);
		const later = entryStamp(new Date(fixedNow().getTime() + 60_000));
		const theirs = journeyDayFilePath(questDir, "wren", nowYmd(fixedNow));
		mkdirSync(join(questDir, JOURNEY_FOLDER), { recursive: true });
		const written = `# 🌄 Journey\n\n- **${later}**: wren, a minute later\n`;
		writeFileSync(theirs, written);

		appendJourneyByPath(questDir, "tern, first", here);

		expect(readFileSync(theirs, "utf8")).toBe(written);
		expect(recentJourney(questDir, readme(), 5).map((e) => e.prose)).toEqual([
			"wren, a minute later",
			"tern, first",
		]);
	});

	it("writes atomically inside the quest lock, leaving nothing behind", () => {
		writeReadme(["# Title", "", "## 🌄 Journey", "", JOURNEY_POINTER, ""]);
		appendJourneyByPath(questDir, "first", here);
		appendJourneyByPath(questDir, "second", here);
		const folder = join(questDir, JOURNEY_FOLDER);
		expect(readdirSync(folder).sort()).toEqual(
			[WRITING, `${nowYmd(fixedNow)}-from-tern.md`].sort(),
		);
		expect(readdirSync(join(folder, WRITING))).toEqual([]);
	});
});
