/**
 * A room's hand laying what it would say for the session it works for
 * to say: what is laid, what is taken, and what is never said.
 */

import { execFileSync } from "node:child_process";
import {
	closeSync,
	constants,
	existsSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readdirSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
	writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	HAND_LINE_LASTS_MS,
	HAND_LINE_MOST_BYTES,
	HAND_LINES_A_TAKE,
	layLine,
	takeLines,
} from "../../../lib/mesh/hand-lines.ts";

let dir: string;

beforeEach(() => {
	dir = join(mkdtempSync(join(tmpdir(), "hand-lines-")), "hand-lines");
});

afterEach(() => {
	rmSync(join(dir, ".."), { recursive: true, force: true });
});

// The clock the files' own times are on, which a sweep reads.
const now = Date.now();
const hand = "session-1.hand.run-1.lens";
const line = {
	to: ["@OTHERS"],
	text: "PARENT builds too: say which goes first.",
};

/** The line files in the folder, the folder's own left out. */
const files = () => readdirSync(dir).filter((name) => name.endsWith(".json"));

/** A file as some lane might plant it, under a name a hand's would have. */
function planted(laid: unknown, name = "session-1_hand_run-1_lens.1-x.json") {
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, name), JSON.stringify(laid));
}

describe("a line a hand lays", () => {
	it("is taken once by the session it works for, in the order laid", () => {
		layLine(dir, hand, line, now);
		layLine(dir, hand, { ...line, text: "And tests." }, now + 1);

		expect(takeLines(dir, "session-1", now + 2)).toEqual([
			{ hand, to: "@OTHERS", text: line.text },
			{ hand, to: "@OTHERS", text: "And tests." },
		]);
		expect(takeLines(dir, "session-1", now + 2)).toEqual([]);
		expect(files()).toEqual([]);
	});

	it("is taken oldest first across a session's hands", () => {
		layLine(dir, "session-1.hand.run-1.b", { ...line, text: "First." }, now);
		layLine(
			dir,
			"session-1.hand.run-1.a",
			{ ...line, text: "Second." },
			now + 1,
		);

		expect(takeLines(dir, "session-1", now + 2).map((one) => one.text)).toEqual(
			["First.", "Second."],
		);
	});

	it("is left for its own session, whatever another takes", () => {
		layLine(dir, hand, line, now);
		layLine(dir, "session-10.hand.run-1.lens", line, now);

		expect(takeLines(dir, "session-2", now)).toEqual([]);
		expect(takeLines(dir, "session-1", now)).toHaveLength(1);
		expect(files(), "the other session's stays").toHaveLength(1);
	});

	it("is removed by whoever reads the folder once nobody took it within its hour", () => {
		layLine(dir, "session-2.hand.run-1.lens", line, now);
		const [name] = files();
		const laid = (now - HAND_LINE_LASTS_MS) / 1000;

		utimesSync(join(dir, name ?? ""), laid + 1, laid + 1);
		takeLines(dir, "session-1", now);
		expect(files(), "within its hour it is its session's still").toHaveLength(
			1,
		);

		utimesSync(join(dir, name ?? ""), laid, laid);
		takeLines(dir, "session-1", now);
		expect(files()).toEqual([]);
	});

	it("is laid only for one place", () => {
		layLine(dir, hand, { ...line, to: [] }, now);
		layLine(dir, hand, { ...line, to: ["@OTHERS", "@THIRDS"] }, now);

		expect(existsSync(dir) ? files() : [], "nothing is laid").toEqual([]);
		expect(takeLines(dir, "session-1", now)).toEqual([]);
	});

	it("is read as none where no hand has laid one", () => {
		expect(takeLines(dir, "session-1", now)).toEqual([]);
	});
});

describe("what a session never says for a hand", () => {
	const laid = {
		hand,
		to: "@OTHERS",
		text: line.text,
		at: new Date(now).toISOString(),
	};

	it("is a line past its hour", () => {
		layLine(dir, hand, line, now);
		layLine(dir, hand, line, now + 1);

		expect(takeLines(dir, "session-1", now + HAND_LINE_LASTS_MS)).toEqual([
			{ hand, to: "@OTHERS", text: line.text },
		]);
		expect(files(), "the old one is removed unsaid").toEqual([]);
	});

	it.each([
		["for a group", { ...laid, to: "#harness" }],
		["for the machine", { ...laid, to: "#all" }],
		["for no address", { ...laid, to: "@not an address" }],
		["for several", { ...laid, to: ["@OTHERS"] }],
		["saying nothing", { ...laid, text: " " }],
		[
			"saying too much",
			{ ...laid, text: "a".repeat(HAND_LINE_MOST_BYTES + 1) },
		],
		[
			"of another session's hand",
			{ ...laid, hand: "session-2.hand.run-1.lens" },
		],
		["of the session itself", { ...laid, hand: "session-1" }],
		["with no time", { ...laid, at: undefined }],
		["with a time that is none", { ...laid, at: "lately" }],
		[
			"from an hour ahead",
			{ ...laid, at: new Date(now + HAND_LINE_LASTS_MS).toISOString() },
		],
		["for the person", { ...laid, to: "@PERSON" }],
		["for the machine", { ...laid, to: "@MACHINE" }],
		[
			"saying too much in bytes, though not in letters",
			{ ...laid, text: "\u00e9".repeat(HAND_LINE_MOST_BYTES / 2 + 1) },
		],
		["no record", "a line"],
	])("is one %s, removed unsaid", (_, unfit) => {
		planted(unfit);

		expect(takeLines(dir, "session-1", now)).toEqual([]);
		expect(files()).toEqual([]);
	});

	// The folder is every lane's on the room: what lies under a hand's
	// name may be anything, and reading it runs in a watch's listener,
	// where a throw ends the process.
	it("is a folder, a link or a pipe under a hand's name, each removed with no throw and no wait", () => {
		mkdirSync(join(dir, "session-1_hand_run-1_lens.1-a.json"), {
			recursive: true,
		});
		writeFileSync(join(dir, "elsewhere"), JSON.stringify(laid));
		symlinkSync(
			join(dir, "elsewhere"),
			join(dir, "session-1_hand_run-1_lens.2-b.json"),
		);
		execFileSync("mkfifo", [join(dir, "session-1_hand_run-1_lens.3-c.json")]);
		planted(laid, "session-1_hand_run-1_lens.4-d.json");

		expect(takeLines(dir, "session-1", now)).toEqual([
			{ hand, to: "@OTHERS", text: line.text },
		]);
		expect(readdirSync(dir).sort(), "the link's file stays").toEqual([
			"elsewhere",
		]);
	});

	it("is a folder that holds something, left where it is and read as nothing by each take", () => {
		const folder = "session-1_hand_run-1_lens.1-a.json";
		mkdirSync(join(dir, folder, "in"), { recursive: true });
		planted(laid, "session-1_hand_run-1_lens.2-b.json");

		expect(takeLines(dir, "session-1", now)).toEqual([
			{ hand, to: "@OTHERS", text: line.text },
		]);
		expect(takeLines(dir, "session-1", now)).toEqual([]);
		expect(readdirSync(dir)).toEqual([folder]);
	});

	it("is a pipe that holds a whole line, which only a plain file may say", () => {
		mkdirSync(dir, { recursive: true });
		const pipe = join(dir, "session-1_hand_run-1_lens.1-x.json");
		execFileSync("mkfifo", [pipe]);
		const writer = openSync(pipe, constants.O_RDWR | constants.O_NONBLOCK);
		try {
			writeSync(writer, JSON.stringify(laid));

			expect(takeLines(dir, "session-1", now)).toEqual([]);
		} finally {
			closeSync(writer);
		}
		expect(files()).toEqual([]);
	});

	it("is a file past what a line can be, never read whole", () => {
		planted({ ...laid, pad: "a".repeat(4 * HAND_LINE_MOST_BYTES) });

		expect(takeLines(dir, "session-1", now)).toEqual([]);
		expect(files()).toEqual([]);
	});

	it("is any past the eight a take answers, removed unsaid", () => {
		for (let at = 0; at < HAND_LINES_A_TAKE + 2; at++) {
			layLine(dir, hand, { ...line, text: `Line ${at}.` }, now + at);
		}

		expect(
			takeLines(dir, "session-1", now + 20).map((one) => one.text),
		).toEqual(
			Array.from({ length: HAND_LINES_A_TAKE }, (_, at) => `Line ${at}.`),
		);
		expect(files()).toEqual([]);
	});

	it("is a torn file, removed unsaid, while one whole beside it is said", () => {
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "session-1_hand_run-1_lens.0-x.json"), "{");
		planted({ ...laid, text: "a".repeat(HAND_LINE_MOST_BYTES) });

		expect(takeLines(dir, "session-1", now)).toHaveLength(1);
		expect(files()).toEqual([]);
	});
});
