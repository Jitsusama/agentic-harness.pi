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
import { nowYmd } from "../../../lib/internal/quest/dates.ts";
import { appendJourneyByPath } from "../../../lib/internal/quest/documents/append-journey.ts";
import {
	entryStamp,
	FORMER_JOURNEY_FILE,
	JOURNEY_FILE,
	JOURNEY_FOLDER,
	JOURNEY_POINTER,
	JOURNEY_TITLE,
	journeyDayFilePath,
	readJourneyFile,
	recentJourney,
} from "../../../lib/internal/quest/documents/journey.ts";
import {
	CITATIONS_OPENING,
	planJourneySweep,
	sweepJourney,
} from "../../../lib/internal/quest/documents/journey-sweep.ts";

let questDir: string;

beforeEach(() => {
	questDir = mkdtempSync(join(tmpdir(), "journey-sweep-"));
});

afterEach(() => {
	rmSync(questDir, { recursive: true, force: true });
});

const fixedNow = () => new Date("2026-06-03T12:00:00Z");
const readme = () => readFileSync(join(questDir, "README.md"), "utf8");
const journeyFile = () => readFileSync(join(questDir, JOURNEY_FILE), "utf8");

/** Whose file a sweep writes in these tests, and when. */
const here = { now: fixedNow, machine: "tern" };

/** What an entry written then is stamped with, on this machine's clock. */
const stamp = entryStamp(fixedNow());

const dayFile = () =>
	readFileSync(journeyDayFilePath(questDir, "tern", nowYmd(fixedNow)), "utf8");
/** Where a sweep says what went wrong, when a test does not ask. */

/**
 * What core 0.16.2's appendJourneyByPath does, kept here so the test
 * shows the sweep undoing exactly that: a bullet inserted right after
 * the Journey heading, skipping blank lines.
 */
function coreAppends(prose: string, date: string): void {
	const lines = readme().split("\n");
	const heading = lines.findIndex((l) => /^## .*Journey$/.test(l));
	let at = heading + 1;
	while (at < lines.length && lines[at]?.trim() === "") at++;
	lines.splice(at, 0, `- **${date}**: ${prose}`);
	writeFileSync(join(questDir, "README.md"), lines.join("\n"));
}

describe("sweeping what core appended", () => {
	beforeEach(() => {
		writeFileSync(
			join(questDir, "README.md"),
			"---\nid: QEST-test\n---\n\n# Title\n\n## 🌄 Journey\n\n- **2026-06-01**: Created.\n",
		);
		appendJourneyByPath(questDir, "harness entry", here);
	});

	it("moves core's entries to the head of this machine's file, in order, losing none", () => {
		coreAppends("Linked github-pr:a/b#1.", "2026-06-04");
		coreAppends("Moved from 2 to 1.", "2026-06-05");

		expect(sweepJourney(questDir, here)).toBe(2);

		expect(dayFile()).toBe(
			[
				"# 🌄 Journey",
				"",
				"- **2026-06-05**: Moved from 2 to 1.",
				"- **2026-06-04**: Linked github-pr:a/b#1.",
				`- **${stamp}**: harness entry`,
				"- **2026-06-01**: Created.",
				"",
			].join("\n"),
		);
		expect(readme()).toBe(
			`---\nid: QEST-test\n---\n\n# Title\n\n## 🌄 Journey\n\n${JOURNEY_POINTER}\n`,
		);
	});

	it("reads core's unswept entries first, before a sweep runs", () => {
		coreAppends("Moved from 2 to 1.", "2026-06-05");
		expect(recentJourney(questDir, readme(), 2).map((e) => e.prose)).toEqual([
			"Moved from 2 to 1.",
			"harness entry",
		]);
	});

	it("does nothing a second time", () => {
		const before = { readme: readme(), file: dayFile() };
		expect(sweepJourney(questDir, here)).toBe(0);
		expect({ readme: readme(), file: dayFile() }).toEqual(before);
	});
});

describe("a Journey kept where it was before", () => {
	const earlierPointer = `Kept in [${JOURNEY_FILE}](${JOURNEY_FILE}), newest first.`;
	const formerPointer = `Kept in [${FORMER_JOURNEY_FILE}](${FORMER_JOURNEY_FILE}), newest first.`;
	const former = () => join(questDir, FORMER_JOURNEY_FILE);
	const swept = `# Title\n\n## 🌄 Journey\n\n${earlierPointer}\n`;
	const whole =
		"# 🌄 Journey\n\n- **2026-06-02**: Beside the README.\n- **2026-05-30**: Created.\n";

	beforeEach(() => {
		writeFileSync(join(questDir, "README.md"), swept);
		writeFileSync(join(questDir, JOURNEY_FILE), whole);
	});

	it("is read, the file beside the README and one at the place before it", () => {
		mkdirSync(join(questDir, "attachments"));
		writeFileSync(former(), "# 🌄 Journey\n\n- **2026-06-04**: Old place.\n");

		expect(recentJourney(questDir, readme(), 5).map((e) => e.prose)).toEqual([
			"Old place.",
			"Beside the README.",
			"Created.",
		]);
	});

	// Another machine, on older code, may still write either file, so a
	// sweep here that wrote or removed one would be the second writer.
	it("is never written or removed by a sweep, and the README keeps its pointer as written", () => {
		mkdirSync(join(questDir, "attachments"));
		const old = "# 🌄 Journey\n\n- **2026-06-04**: Old place.\n";
		writeFileSync(former(), old);

		expect(sweepJourney(questDir, here)).toBe(0);

		expect(readme()).toBe(swept);
		expect(journeyFile()).toBe(whole);
		expect(readFileSync(former(), "utf8")).toBe(old);
		expect(
			existsSync(join(questDir, JOURNEY_FOLDER)),
			"no file is made for a sweep that moved nothing",
		).toBe(false);
	});

	it("drops the pointer an older session filed as an entry", () => {
		// An older session took a pointer for an entry, moved it into the
		// former file under its own entry and pointed the README back.
		mkdirSync(join(questDir, "attachments"));
		writeFileSync(
			former(),
			`${JOURNEY_TITLE}\n\n- **2026-06-04**: Stale write.\n${JOURNEY_POINTER}\n${earlierPointer}\n`,
		);
		writeFileSync(
			join(questDir, "README.md"),
			`# Title\n\n## 🌄 Journey\n\n${formerPointer}\n`,
		);

		expect(recentJourney(questDir, readme(), 5).map((e) => e.prose)).toEqual([
			"Stale write.",
			"Beside the README.",
			"Created.",
		]);
		// The entries' reader drops such a line by itself; what is shown
		// whole, and swept, must hold none either.
		expect(
			readJourneyFile(questDir).filter((line) => line.startsWith("Kept in")),
			"no pointer among the Journey's lines",
		).toEqual([]);
	});

	it("is read merged with every machine's files, whichever holds the newest", () => {
		appendJourneyByPath(questDir, "tern, on the day", here);
		mkdirSync(join(questDir, JOURNEY_FOLDER), { recursive: true });
		writeFileSync(
			journeyDayFilePath(questDir, "wren", "2026-06-01"),
			// Noon, a day clear of where any zone ends the bare days on
			// either side of it.
			`${JOURNEY_TITLE}\n\n- **2026-06-01 12:00 +00:00**: wren, that morning.\n  More of it.\n`,
		);

		expect(recentJourney(questDir, readme(), 9).map((e) => e.prose)).toEqual([
			"tern, on the day",
			"Beside the README.",
			"wren, that morning.\nMore of it.",
			"Created.",
		]);
	});
});

// The backup keeps an attachment only where the README or a document
// names it, and the folder named keeps every file in it.
describe("a README pointing where the Journey was before", () => {
	const earlierPointer = `Kept in [${JOURNEY_FILE}](${JOURNEY_FILE}), newest first.`;
	const dated = (updated: string) =>
		`---\nid: QEST-test\nupdated: ${updated}\n---\n\n# Title\n\n## 🌄 Journey\n\n${earlierPointer}\n`;

	it("is pointed at the folder by the day's first entry, which has it written anyway", () => {
		writeFileSync(join(questDir, "README.md"), dated("2026-06-02"));

		appendJourneyByPath(questDir, "the day's first", here);

		expect(readme()).toContain(JOURNEY_POINTER);
		expect(readme()).not.toContain(earlierPointer);
		expect(JOURNEY_POINTER, "names the folder the backup reads").toContain(
			`\`${JOURNEY_FOLDER}/\``,
		);
	});

	it("is left as written by a later entry that day, and by a sweep", () => {
		const today = dated(nowYmd(fixedNow));
		writeFileSync(join(questDir, "README.md"), today);

		appendJourneyByPath(questDir, "the day's second", here);
		sweepJourney(questDir, here);

		expect(readme()).toBe(today);
	});

	it("is left as written by a sweep with no entry, whatever its date", () => {
		writeFileSync(join(questDir, "README.md"), dated("2026-06-02"));

		sweepJourney(questDir, here);

		expect(readme()).toBe(dated("2026-06-02"));
	});
});

describe("planning a sweep", () => {
	it("moves a whole section verbatim, odd lines included", () => {
		const section = [
			"- **2026-09-18 (night)**: a bullet the date parser skips",
			"",
			"Free prose someone left in the Journey.",
			"- **2026-09-17**: a plain one",
			"  continued",
		];
		const plan = planJourneySweep(
			[
				"# T",
				"",
				"## 🌄 Journey",
				"",
				...section,
				"",
				"## 🎯 Milestones",
				"",
				"- [ ] x",
				"",
			].join("\n"),
		);
		expect(plan?.journey).toBe(`# 🌄 Journey\n\n${section.join("\n")}\n`);
		expect(plan?.readme).toBe(
			`# T\n\n## 🌄 Journey\n\n${JOURNEY_POINTER}\n\n## 🎯 Milestones\n\n- [ ] x\n`,
		);
		expect(plan?.moved).toBe(4);
	});

	it("keeps a link definition the README still uses, and copies one the Journey borrows", () => {
		const plan = planJourneySweep(
			[
				"# T",
				"",
				"See [the PR][pr] and [the ask][ask].",
				"",
				"## 🌄 Journey",
				"",
				"- **2026-06-01**: Opened [it][pr], read [the thread][thread].",
				"",
				"[pr]: https://example.com/pr",
				"",
				"## 🏰 Context",
				"",
				"[ask]: https://example.com/ask",
				"[thread]: https://example.com/thread",
				"",
			].join("\n"),
		);
		expect(plan?.readme).toContain(
			`${JOURNEY_POINTER}\n\n[pr]: https://example.com/pr\n\n## 🏰 Context`,
		);
		expect(plan?.readme).toContain("[thread]: https://example.com/thread");
		expect(plan?.journey).toBe(
			[
				"# 🌄 Journey",
				"",
				"- **2026-06-01**: Opened [it][pr], read [the thread][thread].",
				"",
				"[pr]: https://example.com/pr",
				"[thread]: https://example.com/thread",
				"",
			].join("\n"),
		);
	});

	it("adds a pointer section to a README that has none", () => {
		const plan = planJourneySweep("# T\n\nText.\n");
		expect(plan?.readme).toBe(
			`# T\n\nText.\n\n## 🌄 Journey\n\n${JOURNEY_POINTER}\n`,
		);
		expect(plan?.journey).toBe("# 🌄 Journey\n");
	});

	it("keeps a pointer the section was given before, as written", () => {
		const earlier = `Kept in [${JOURNEY_FILE}](${JOURNEY_FILE}), newest first.`;
		const plan = planJourneySweep(
			`# T\n\n## 🌄 Journey\n\n${earlier}\n- **2026-06-01**: x\n`,
		);

		expect(plan?.readme).toBe(`# T\n\n## 🌄 Journey\n\n${earlier}\n`);
		expect(plan?.moved).toBe(1);
	});

	it("leaves a swept quest alone", () => {
		mkdirSync(join(questDir, "attachments"));
		const swept = `# T\n\n## 🌄 Journey\n\n${JOURNEY_POINTER}\n`;
		expect(
			planJourneySweep(swept, {
				journey: "# 🌄 Journey\n\n- **2026-06-01**: x\n",
			}),
		).toBeUndefined();
	});
});

describe("the former citations line", () => {
	const journey = `${JOURNEY_TITLE}\n\n- **2026-06-01**: Wrote attachments/runs/a.md.\n`;

	const withLine = `# T\n\n## Journey\n\n${JOURNEY_POINTER}\n\n${CITATIONS_OPENING} attachments/runs -->\n\n## Context\n\nKept.\n`;
	const without = `# T\n\n## Journey\n\n${JOURNEY_POINTER}\n\n## Context\n\nKept.\n`;

	beforeEach(() => {
		mkdirSync(join(questDir, "attachments/runs"), { recursive: true });
		writeFileSync(join(questDir, "attachments/runs/a.md"), "a\n");
		writeFileSync(join(questDir, "README.md"), withLine);
		writeFileSync(join(questDir, JOURNEY_FILE), journey);
	});

	it("is dropped by a sweep, the Journey left as it was", () => {
		expect(planJourneySweep(withLine, { journey })?.readme).toBe(without);
		sweepJourney(questDir, here);

		expect(readme()).toBe(without);
		expect(journeyFile()).toBe(journey);
	});

	it("is dropped when the next entry is written, and never written again", () => {
		appendJourneyByPath(questDir, "Noted attachments/runs/a.md.", here);

		expect(readme()).toBe(without);
		expect(recentJourney(questDir, readme(), 5)).toHaveLength(2);
	});
});
