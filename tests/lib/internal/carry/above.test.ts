/**
 * The READMEs of the quests above a carried one: gathered where it
 * leaves, read from its done file, and laid where it arrives.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	ABOVE_LARGEST,
	aboveIn,
	layAbove,
	readmesAbove,
	readmesAboveHere,
} from "../../../../lib/internal/carry/above.ts";

const LEAD = "QEST-20260101-LEADQQ";
const HUB = "QEST-20260102-HUBQQQ";
const SEAT = "QEST-20260103-SEATQQ";

/** A quest's README naming `parent`, with whatever else `fields` say. */
function readme(id: string, parent?: string, fields = "", body = ""): string {
	return `---\nid: ${id}\nkind: quest\n${parent ? `parent: ${parent}\n` : ""}status: active\npriority: active\nrank: 1\nstarted: 2026-01-01\nupdated: 2026-01-01\n${fields}---\n\n# ${id}\n${body}`;
}

const reader = (store: Record<string, string>) => (id: string) => store[id];

describe("the READMEs above a quest, gathered for a carry", () => {
	it("takes each parent's README up the chain, the nearest first, each whole", () => {
		const store = {
			[LEAD]: readme(LEAD, undefined, "orchestrator: true\n", "\nRules.\n"),
			[HUB]: readme(HUB, LEAD),
			[SEAT]: readme(SEAT, HUB),
		};

		expect(readmesAbove(SEAT, reader(store))).toEqual([
			{ quest: HUB, readme: store[HUB] },
			{ quest: LEAD, readme: store[LEAD] },
		]);
	});

	it("takes none for a quest with no parent, or whose own README isn't here", () => {
		const store = { [LEAD]: readme(LEAD) };

		expect(readmesAbove(LEAD, reader(store))).toEqual([]);
		expect(readmesAbove(SEAT, reader(store))).toEqual([]);
	});

	it("stops at a quest whose README isn't here", () => {
		const store = { [HUB]: readme(HUB, LEAD), [SEAT]: readme(SEAT, HUB) };

		expect(readmesAbove(SEAT, reader(store))).toEqual([
			{ quest: HUB, readme: store[HUB] },
		]);
	});

	it("takes neither a quest that keeps its documents home nor what is above it", () => {
		const store = {
			[LEAD]: readme(LEAD),
			[HUB]: readme(HUB, LEAD, "documents: home\n"),
			[SEAT]: readme(SEAT, HUB),
		};

		expect(readmesAbove(SEAT, reader(store))).toEqual([]);
	});

	it("stops at a README that names another quest than the one asked for", () => {
		const store = { [HUB]: readme(LEAD), [SEAT]: readme(SEAT, HUB) };

		expect(readmesAbove(SEAT, reader(store))).toEqual([]);
	});

	it("stops at a README longer than a carry takes", () => {
		const store = {
			[HUB]: readme(HUB, undefined, "", "x".repeat(ABOVE_LARGEST)),
			[SEAT]: readme(SEAT, HUB),
		};

		expect(readmesAbove(SEAT, reader(store))).toEqual([]);
	});

	it("takes no quest twice where two name each other", () => {
		const store = { [HUB]: readme(HUB, SEAT), [SEAT]: readme(SEAT, HUB) };

		expect(readmesAbove(SEAT, reader(store))).toEqual([
			{ quest: HUB, readme: store[HUB] },
		]);
	});

	it("takes no more than eight", () => {
		const ids = Array.from(
			{ length: 12 },
			(_, at) => `QEST-20260201-CHAIN${String.fromCharCode(65 + at)}`,
		);
		const store = Object.fromEntries(
			ids.map((id, at) => [id, readme(id, ids[at + 1])]),
		);

		expect(
			readmesAbove(ids[0] ?? "", reader(store)).map((one) => one.quest),
		).toEqual(ids.slice(1, 9));
	});
});

describe("the READMEs above a quest, read on the machine it leaves", () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "carry-above-here-"));
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	/** Writes `text` as the README in `folder`, made first. */
	const put = (folder: string, text: string) => {
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, "README.md"), text);
	};

	it("are the quests root's, each by its folder", () => {
		const quests = join(root, "quests");
		put(join(quests, SEAT), readme(SEAT, HUB));
		put(join(quests, HUB), readme(HUB, LEAD));
		put(join(quests, LEAD), readme(LEAD));

		expect(
			readmesAboveHere(quests, join(root, "scratches"), SEAT).map(
				(one) => one.quest,
			),
		).toEqual([HUB, LEAD]);
	});

	it("are the copies an earlier carry brought here, where it is carried on", () => {
		const quests = join(root, "quests");
		const scratches = join(root, "scratches");
		put(join(quests, SEAT), readme(SEAT, HUB));
		put(join(scratches, ".above", SEAT, HUB), readme(HUB, LEAD));
		put(join(scratches, ".above", SEAT, LEAD), readme(LEAD));

		expect(readmesAboveHere(quests, scratches, SEAT)).toEqual([
			{ quest: HUB, readme: readme(HUB, LEAD) },
			{ quest: LEAD, readme: readme(LEAD) },
		]);
	});
});

describe("the READMEs a done file names", () => {
	it("are each one whose README names the quest it is said for", () => {
		const above = [
			{ quest: HUB, readme: readme(HUB, LEAD) },
			{ quest: LEAD, readme: readme(LEAD) },
		];

		expect(aboveIn(above)).toEqual(above);
	});

	it("are none said, for a done file an older harness wrote", () => {
		expect(aboveIn(undefined)).toBeUndefined();
		expect(aboveIn("QEST-20260101-LEADQQ")).toBeUndefined();
	});

	it("leave out what doesn't hold up, and keep the rest", () => {
		const kept = { quest: LEAD, readme: readme(LEAD) };

		expect(
			aboveIn([
				{ quest: "../../etc", readme: readme(HUB) },
				{ quest: HUB, readme: readme(LEAD) },
				{ quest: HUB, readme: 7 },
				{ quest: HUB },
				"QEST-20260102-HUBQQQ",
				null,
				{ quest: HUB, readme: readme(HUB, undefined, "documents: home\n") },
				{ quest: HUB, readme: "no front matter at all\n" },
				kept,
				{ quest: LEAD, readme: readme(LEAD, HUB) },
			]),
		).toEqual([kept]);
	});

	it("are no more than eight, however many are said", () => {
		const said = Array.from({ length: 30 }, (_, at) => {
			const id = `QEST-20260201-MANY${String(at).padStart(2, "0")}`;
			return { quest: id, readme: readme(id) };
		});

		expect(aboveIn(said)).toEqual(said.slice(0, 8));
	});
});

describe("laying the READMEs a carry brought", () => {
	let workspaces: string;
	beforeEach(() => {
		workspaces = mkdtempSync(join(tmpdir(), "carry-above-"));
		mkdirSync(join(workspaces, SEAT));
	});
	afterEach(() => rmSync(workspaces, { recursive: true, force: true }));

	const laid = (id: string) =>
		join(workspaces, ".above", SEAT, id, "README.md");

	it("lays each beside the scratches, and nothing in the quest's own", () => {
		layAbove(workspaces, SEAT, [
			{ quest: HUB, readme: readme(HUB, LEAD) },
			{ quest: LEAD, readme: readme(LEAD) },
		]);

		expect(readFileSync(laid(HUB), "utf8")).toBe(readme(HUB, LEAD));
		expect(readFileSync(laid(LEAD), "utf8")).toBe(readme(LEAD));
		expect(readdirSync(join(workspaces, SEAT))).toEqual([]);
	});

	it("takes away what an earlier carry laid that this one doesn't name", () => {
		layAbove(workspaces, SEAT, [
			{ quest: HUB, readme: readme(HUB, LEAD) },
			{ quest: LEAD, readme: readme(LEAD) },
		]);

		layAbove(workspaces, SEAT, [{ quest: LEAD, readme: "newer\n" }]);

		expect(existsSync(laid(HUB)), "the quest moved out from under it").toBe(
			false,
		);
		expect(readFileSync(laid(LEAD), "utf8")).toBe("newer\n");
	});

	it("leaves another quest's copies as they are", () => {
		const other = "QEST-20260104-OTHERQ";
		layAbove(workspaces, other, [{ quest: LEAD, readme: readme(LEAD) }]);

		layAbove(workspaces, SEAT, []);

		expect(
			existsSync(join(workspaces, ".above", other, LEAD, "README.md")),
			"the other quest's copy still stands",
		).toBe(true);
	});

	it("lays nothing through a link where its folder should be", () => {
		const elsewhere = mkdtempSync(join(tmpdir(), "carry-above-else-"));
		try {
			mkdirSync(join(workspaces, ".above"));
			symlinkSync(elsewhere, join(workspaces, ".above", SEAT));

			expect(() =>
				layAbove(workspaces, SEAT, [{ quest: LEAD, readme: readme(LEAD) }]),
			).toThrow(/is a link or no folder/);
			expect(readdirSync(elsewhere), "nothing went through it").toEqual([]);
		} finally {
			rmSync(elsewhere, { recursive: true, force: true });
		}
	});

	it("lays nothing for a name that is no quest's id", () => {
		expect(() =>
			layAbove(workspaces, "../elsewhere", [
				{ quest: LEAD, readme: readme(LEAD) },
			]),
		).toThrow(/is no quest's id/);
		expect(existsSync(join(workspaces, ".above")), "nothing was laid").toBe(
			false,
		);
	});
});
