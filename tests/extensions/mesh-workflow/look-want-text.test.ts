/**
 * A file's look said as a want carries the file's text: the path names
 * a file of the session's machine alone, so the person's launcher on
 * another machine opens the words where it can't open the path.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createEventBus,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	forgetLookTeller,
	raiseLook,
	readableBy,
} from "../../../extensions/mesh-workflow/look-want.ts";
import {
	createWants,
	LOOK_TEXT_CHARS,
	lookFrom,
	onWants,
	type WantEvent,
} from "../../../lib/internal/session/wants.ts";
import type { Look } from "../../../lib/mesh/looks/looks.ts";
import { wantFrom } from "../../../lib/mesh/want.ts";

let folder = "";

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "look-want-text-"));
});

afterEach(() => {
	vi.unstubAllEnvs();
	forgetLookTeller();
	rmSync(folder, { recursive: true, force: true });
});

/** A look at a file holding `content`, with what it says set by `over`. */
function lookAtFile(content: string, over: Partial<Look> = {}): Look {
	const target = join(folder, "report.md");
	writeFileSync(target, content);
	return {
		v: 1,
		id: "look-report",
		at: "2026-12-10T09:00:00.000Z",
		session: "s1",
		kind: "file",
		target,
		title: "The room's report",
		why: "",
		state: "waiting",
		happened: "The room wrote its report.",
		matters: "It asks for your yes.",
		choices: [
			{ value: "yes", label: "Yes" },
			{ value: "no", label: "No" },
		],
		...over,
	};
}

/**
 * What the bus last said of the look raised on fresh wants, by a
 * session whose fence lets it read what `mayRead` says it may.
 */
function raised(
	look: Look,
	mayRead: (path: string) => boolean = () => true,
): WantEvent | undefined {
	const bus = createEventBus();
	const heard: WantEvent[] = [];
	onWants(bus, (want) => heard.push(want));
	const wants = createWants();
	wants.bind(bus);
	raiseLook(look, () => undefined, wants, mayRead);
	return heard.at(-1);
}

describe("the text a file's look carries as a want", () => {
	it("is said on the want and read back from presence as the file holds it", () => {
		const report = "# The report\n\nTwo texts for your yes.\n";
		const look = lookAtFile(report);

		const said = raised(look);

		expect(wantFrom(said)?.ask?.look, "as presence gives it").toEqual({
			kind: "file",
			target: look.target,
			title: "The room's report",
			text: report,
			bytes: Buffer.byteLength(report),
		});
		expect(wantFrom(said)?.ask?.choices.length, "its choices stand").toBe(2);
	});

	// The read is made in pi's own process, outside the fence its
	// session's commands and file tools are held to.
	it("is not read where the session's own read of the file is refused", () => {
		const look = lookAtFile("What the fence hides from this session.\n");
		const asked: string[] = [];

		const said = raised(look, (path) => {
			asked.push(path);
			return false;
		});

		expect(asked, "the file the look names is the one asked of").toEqual([
			look.target,
		]);
		expect(wantFrom(said)?.ask?.look, "the look crosses bare").toEqual({
			kind: "file",
			target: look.target,
			title: "The room's report",
		});
	});

	it("is not read by a raise that was told nothing of the fence", () => {
		const look = lookAtFile("A report.\n");
		const bus = createEventBus();
		const heard: WantEvent[] = [];
		onWants(bus, (want) => heard.push(want));
		const wants = createWants();
		wants.bind(bus);

		raiseLook(look, () => undefined, wants);

		expect(
			wantFrom(heard.at(-1))?.ask?.look?.text,
			"no text without a yes to reading it",
		).toBe(undefined);
	});

	it("is scrubbed before it is cut, so no secret's head crosses", () => {
		// A secret the bound falls inside: cut first, what is left of it
		// no longer reads as one, and would cross as it stands.
		const token = `ghp_${"Ab3".repeat(12)}`;
		const filler = "x".repeat(LOOK_TEXT_CHARS - 10);
		const look = lookAtFile(`${filler} ${token} and more\n`);

		const carried = wantFrom(raised(look))?.ask?.look;

		expect(carried?.text?.includes("ghp_"), "its head was said").toBe(false);
		expect(
			(carried?.text?.length ?? 0) <= LOOK_TEXT_CHARS,
			`${carried?.text?.length} characters carried`,
		).toBe(true);
		expect(carried?.cut, "said as cut").toBe(true);
	});

	it("is cut at its bound, and says so", () => {
		const look = lookAtFile("word ".repeat(LOOK_TEXT_CHARS));

		const carried = wantFrom(raised(look))?.ask?.look;

		expect(carried?.text?.length, "characters carried").toBe(LOOK_TEXT_CHARS);
		expect(carried?.cut, "said as cut").toBe(true);
	});

	// A node refuses a presence past a mebibyte whole, and a presence
	// says an approval twice, as what it wants and among all it wants.
	it("fits a presence twice over at its widest characters", () => {
		const look = lookAtFile("\u20ac".repeat(LOOK_TEXT_CHARS + 5));

		const said = wantFrom(raised(look));
		const written = JSON.stringify({ wants: said, wanting: [said] });

		expect(said?.ask?.look?.text?.length).toBe(LOOK_TEXT_CHARS);
		expect(
			Buffer.byteLength(written) < 256 * 1024,
			`${Buffer.byteLength(written)} bytes of presence`,
		).toBe(true);
	});

	it("holds its bound once a scrub's mark has lengthened it", () => {
		// A key shorter than the mark that stands for it.
		const token = `AKIA${"A1B2".repeat(4)}`;
		const filler = "x".repeat(LOOK_TEXT_CHARS - token.length - 1);
		const look = lookAtFile(`${filler} ${token}`);

		const carried = wantFrom(raised(look))?.ask?.look;

		expect(carried?.text?.includes(token), "the secret was said").toBe(false);
		expect(
			(carried?.text?.length ?? 0) <= LOOK_TEXT_CHARS,
			`${carried?.text?.length} characters carried`,
		).toBe(true);
		expect(carried?.text?.startsWith("xxxx"), "its head is kept").toBe(true);
		expect(carried?.cut, "said as cut").toBe(true);
	});

	it("is said with any secret in it scrubbed, the look still drawn", () => {
		const token = `ghp_${"Ab3".repeat(12)}`;
		const look = lookAtFile(`The key is ${token}, kept by the room.\n`);

		const said = raised(look);

		expect(JSON.stringify(said), "the secret was said").not.toContain(token);
		expect(
			wantFrom(said)?.ask?.look?.text?.startsWith("The key is "),
			"the rest of the text is carried",
		).toBe(true);
	});

	it("is carried for no look but a file's, and none where no text is read", () => {
		const page = lookAtFile("words", {
			kind: "page",
			target: "https://example.test/report",
		});
		const gone = lookAtFile("words", { target: join(folder, "never-made") });

		expect(wantFrom(raised(page))?.ask?.look, "a page's look").toEqual({
			kind: "page",
			target: "https://example.test/report",
			title: "The room's report",
		});
		expect(wantFrom(raised(gone))?.ask?.look, "a file not there").toEqual({
			kind: "file",
			target: join(folder, "never-made"),
			title: "The room's report",
		});
	});

	it("is read from outside only as words in bounds, the look kept without it", () => {
		const bare = { kind: "file", target: "/room/report.md", title: "T" };

		expect(
			lookFrom({ ...bare, text: "one\n\ttwo\n", cut: true }),
			"a text with line breaks and tabs",
		).toEqual({ ...bare, text: "one\n\ttwo\n", cut: true });
		expect(lookFrom({ ...bare, text: "one", cut: false }), "not cut").toEqual({
			...bare,
			text: "one",
		});
		expect(lookFrom({ ...bare, text: 7 }), "a text not words").toEqual(bare);
		expect(lookFrom({ ...bare, text: "" }), "an empty text").toEqual(bare);
		expect(
			lookFrom({ ...bare, text: "a\u202eb" }),
			"a direction mark in the text",
		).toEqual(bare);
		expect(
			lookFrom({ ...bare, text: "x".repeat(LOOK_TEXT_CHARS + 1) }),
			"a text past its bound",
		).toEqual(bare);
		expect(lookFrom({ ...bare, cut: true }), "cut with no text").toEqual(bare);
		expect(
			lookFrom({
				kind: "page",
				target: "https://x.test",
				title: "T",
				text: "words",
			}),
			"a text on a look that is no file's",
		).toEqual({ kind: "page", target: "https://x.test", title: "T" });
	});
});

describe("what a session may read for a look's text", () => {
	/** A session working in the test's folder; only what the judge asks. */
	const session = () =>
		({
			cwd: folder,
			sessionManager: { getSessionId: () => "s1" },
		}) as unknown as ExtensionContext;

	it("is nothing where there is no session to judge by", () => {
		const look = lookAtFile("A report.\n");

		expect(readableBy(undefined)(look.target), look.target).toBe(false);
	});

	it("is a file its own read tool reads", () => {
		vi.stubEnv("PI_SANDBOX", "");
		const look = lookAtFile("A report.\n");

		expect(readableBy(session())(look.target), look.target).toBe(true);
	});

	it("is not a file its fence keeps from its read tool", () => {
		vi.stubEnv("PI_SANDBOX", "fence");
		const look = lookAtFile("A report.\n");
		const hidden = "/proc/1/environ";

		expect(readableBy(session())(hidden), hidden).toBe(false);
		expect(readableBy(session())(look.target), look.target).toBe(true);
	});
});
