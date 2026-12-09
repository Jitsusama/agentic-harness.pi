/**
 * A hosted conversation opened from a compacted log holds only what a
 * rollover would keep, through pi's own session manager, while its file,
 * its id and everything that reads the whole log stay as they were.
 *
 * Long because it tests one module, kept-history.ts, and most of its
 * cases share the compacted-log builder and the readers beside it, so
 * splitting it would only move those helpers into a fixture each part
 * imports.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	holdKeptHistory,
	holdsLikePi,
	leftOutOf,
	retakeKeptHistory,
} from "../../../host/engine/kept-history.ts";
import { compactionHistory } from "../../../lib/compaction/history.ts";
import {
	askedBy,
	markEntries,
	answer as recallAnswer,
} from "../../../lib/internal/logs/recall.ts";
import { markedOnDisk } from "../../../lib/internal/logs/recall-on-disk.ts";
import {
	carriedBy,
	type Entry,
	leaveInParentLog,
	messagesOnDisk,
	ROLLOVER_RECORD,
	rolledFrom,
} from "../../../lib/internal/session/rollover.ts";
import {
	SPEND_CARRY,
	spentOnBranch,
} from "../../../lib/internal/spend/session-spend.ts";

/** Ids, in hex, the next random draws answer before any random one. */
const drawn = vi.hoisted((): string[] => []);

vi.mock("node:crypto", async (importOriginal) => {
	const actual = await importOriginal<typeof import("node:crypto")>();
	return {
		...actual,
		randomBytes: (size: number) => {
			const next = drawn.shift();
			return next === undefined
				? actual.randomBytes(size)
				: Buffer.from(next, "hex");
		},
	};
});

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "kept-history-"));
});

afterEach(() => {
	drawn.length = 0;
	rmSync(dir, { recursive: true, force: true });
});

/** A user turn as pi records one. */
function user(text: string) {
	return { role: "user" as const, content: text, timestamp: Date.now() };
}

/** Which model answered a turn. */
interface Model {
	readonly provider: string;
	readonly model: string;
}

/** The model a test log's turns are answered by unless it says otherwise. */
const FAUX: Model = { provider: "faux", model: "faux-1" };

/** An answer as pi records one, costing `cost`. */
function answer(text: string, cost: number, by: Model = FAUX, input = 10) {
	return {
		role: "assistant" as const,
		content: [{ type: "text" as const, text }],
		api: "openai-completions" as const,
		provider: by.provider,
		model: by.model,
		usage: {
			input,
			output: 10,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: input + 10,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: cost },
		},
		stopReason: "stop" as const,
		timestamp: Date.now(),
	};
}

/** One exchange, its answer costing `cost`. */
function exchange(
	sessions: SessionManager,
	text: string,
	cost = 0.5,
	by: Model = FAUX,
	input?: number,
): void {
	sessions.appendMessage(user(text));
	sessions.appendMessage(answer(`answer to ${text}`, cost, by, input));
}

/** How a test log differs from the plain one. */
interface LogShape {
	/** Which entry of "kept one" the compaction keeps from. */
	readonly keepFrom?: "user" | "assistant";
	/** Whether the log was itself rolled over, its record carrying `other`. */
	readonly rolled?: boolean;
	/** Another model answering "early one". */
	readonly earlyBy?: Model;
	/** Whether an abandoned branch, costing 3, hangs off "early one". */
	readonly abandoned?: boolean;
	/** The prompt, in tokens, of the answer to "early one". */
	readonly earlyPrompt?: number;
	/**
	 * What comes right before "kept one": an extension's note, or an
	 * answer costing 0.25 that says "zephyr".
	 */
	readonly before?: "note" | "answer";
	/**
	 * An entry early in the log shaped as one the view holds in place of
	 * what it leaves out: a record naming this log as its parent, counting
	 * -1000 entries dropped, or a usage entry of the view's kind.
	 */
	readonly lookalike?: "record" | "usage";
	/** A custom entry of this type among the early state. */
	readonly state?: string;
}

/** Append `entry` to `sessions` as pi appends its own, whatever its type. */
function appendRaw(
	sessions: SessionManager,
	entry: Record<string, unknown>,
): void {
	const append: unknown = Reflect.get(sessions, "_appendEntry");
	if (typeof append !== "function")
		throw new Error("pi's session manager no longer appends with _appendEntry");
	append.call(sessions, entry);
}

/**
 * A log of early turns and state, a compaction keeping the last two
 * turns, and a turn after it, written by pi; answers with its file.
 */
function compactedLog(shape: LogShape = {}): string {
	const sessions = SessionManager.create(dir, dir);
	if (shape.rolled)
		sessions.appendCustomEntry(ROLLOVER_RECORD, {
			parentSession: join(dir, "gone.jsonl"),
			parentLeaf: "00000000",
			dropped: 3,
			carried: { other: { kept: true }, [SPEND_CARRY]: { spend: 10 } },
		});
	sessions.appendModelChange("faux", "faux-1");
	sessions.appendThinkingLevelChange("high");
	if (shape.lookalike === "record")
		sessions.appendCustomEntry(ROLLOVER_RECORD, {
			parentSession: fileOf(sessions),
			parentLeaf: "00000000",
			dropped: -1000,
			carried: {},
		});
	if (shape.lookalike === "usage")
		appendRaw(sessions, {
			type: "usage",
			id: "feed0001",
			parentId: sessions.getLeafId(),
			timestamp: new Date().toISOString(),
			kind: "kept-history",
			note: "written by another tool",
		});
	exchange(sessions, "early one", 1, shape.earlyBy, shape.earlyPrompt);
	if (shape.abandoned) {
		const fork = sessions.getLeafId() ?? "";
		exchange(sessions, "abandoned", 3);
		sessions.branch(fork);
	}
	sessions.appendCustomEntry("away-state", { away: true });
	if (shape.state) sessions.appendCustomEntry(shape.state, { early: true });
	exchange(sessions, "early two", 2);
	if (shape.before === "answer")
		sessions.appendMessage(answer("zephyr has the last word", 0.25));
	else sessions.appendCustomMessageEntry("peers", "a note", false);
	exchange(sessions, "kept one");
	const kept = sessions
		.getBranch()
		.find(
			(entry) =>
				entry.type === "message" &&
				entry.message.role === "user" &&
				entry.message.content === "kept one",
		);
	const keptAnswer = kept?.id
		? sessions.getBranch().find((entry) => entry.parentId === kept.id)
		: undefined;
	const from = shape.keepFrom === "assistant" ? keptAnswer : kept;
	exchange(sessions, "kept two");
	sessions.appendCompaction("what happened early", from?.id ?? "", 1000);
	exchange(sessions, "after");
	return fileOf(sessions);
}

/** The file pi writes `sessions` to. */
function fileOf(sessions: SessionManager): string {
	const file = sessions.getSessionFile();
	if (!file) throw new Error("pi named no file");
	return file;
}

/** The text of every message a manager holds. */
function texts(entries: readonly unknown[]): string[] {
	return entries.flatMap((entry) => {
		const e = entry as Partial<Entry> & { message?: { content?: unknown } };
		if (e.type !== "message") return [];
		const content = e.message?.content;
		if (typeof content === "string") return [content];
		return Array.isArray(content)
			? content.map((part: { text?: string }) => part.text ?? "")
			: [];
	});
}

/**
 * `file` opened by pi and held, failing here when the view did not go
 * in, so no test of what the view keeps passes on a whole open.
 */
function hold(file: string, report?: (said: unknown) => void): SessionManager {
	const held = holdKeptHistory(SessionManager.open(file), report);
	expect(texts(held.getEntries())).not.toContain("early one");
	expect(Object.hasOwn(held, "getTree"), "the view's getTree is held").toBe(
		true,
	);
	return held;
}

/** The lines `file` gained since it read `before`, parsed. */
function linesAdded(file: string, before: string): Entry[] {
	const after = readFileSync(file, "utf8");
	expect(
		after.startsWith(before),
		`the log after starts with the log before: ${after}`,
	).toBe(true);
	expect(after).not.toContain(ROLLOVER_RECORD);
	return after
		.slice(before.length)
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as Entry);
}

/** The entry of `entries` whose text is `text`. */
function entryAt<E>(entries: readonly E[], text: string): E {
	const found = entries.find((entry) => texts([entry]).includes(text));
	if (!found) throw new Error(`expected an entry reading ${text}`);
	return found;
}

/** What session_recall answers `request` with on `branch`, the log on disk read too. */
function recalled(
	branch: ReturnType<SessionManager["getBranch"]>,
	request: { readonly entryId?: string; readonly query?: string },
) {
	const asked = askedBy(request);
	const disk = markedOnDisk(branch, asked);
	return recallAnswer(
		[...disk.marked, ...markEntries(branch, asked)],
		request,
		asked,
	);
}

describe("a conversation held from a compacted log", () => {
	// A log that lost an entry is known by its branch's first entry
	// naming a parent the log lacks; the view chained its own from
	// nothing, so a start read a torn log as whole (8 December).
	it("still begins at the parent a torn log lost", () => {
		const file = compactedLog();
		const lines = readFileSync(file, "utf8").trimEnd().split("\n");
		const at = lines.findIndex((line) => line.includes('"early one"'));
		const cut = (lines[at] ?? "").slice(0, 40);
		lines.splice(at, 2, `${cut}${lines[at + 1] ?? ""}`);
		writeFileSync(file, `${lines.join("\n")}\n`);
		const lost = SessionManager.open(file).getBranch()[0]?.parentId;

		const held = hold(file);

		expect(lost, "the log is torn").toEqual(expect.stringMatching(/\S/));
		expect(held.getBranch()[0]?.parentId).toBe(lost);
		expect(texts(held.getBranch())).toContain("after");
	});

	it("holds no message from before the kept entry", () => {
		const held = hold(compactedLog());
		expect(texts(held.getEntries())).toEqual([
			"kept one",
			"answer to kept one",
			"kept two",
			"answer to kept two",
			"after",
			"answer to after",
		]);
	});

	it("holds the state written before the kept entry", () => {
		const held = hold(compactedLog());
		const types = held.getEntries().map((entry) => entry.type);
		expect(types).toEqual(
			expect.arrayContaining([
				"model_change",
				"thinking_level_change",
				"custom",
			]),
		);
		expect(
			held
				.getEntries()
				.some(
					(entry) =>
						entry.type === "custom" && entry.customType === "away-state",
				),
			"the away state written before the kept entry is held",
		).toBe(true);
	});

	it("builds the same context the whole log builds", () => {
		const file = compactedLog();
		const whole = SessionManager.open(file).buildSessionContext();
		expect(hold(file).buildSessionContext()).toEqual(whole);
	});

	it("keeps the session id, the file and its leaf", () => {
		const file = compactedLog();
		const whole = SessionManager.open(file);
		const held = hold(file);
		expect(held.getSessionId()).toBe(whole.getSessionId());
		expect(held.getSessionFile()).toBe(file);
		expect(held.getLeafId()).toBe(whole.getLeafId());
	});

	it("appends after the true leaf and leaves every earlier line as it was", () => {
		const file = compactedLog();
		const before = readFileSync(file, "utf8");
		const held = hold(file);
		const leaf = held.getLeafId();
		exchange(held, "later");
		const added = linesAdded(file, before);
		expect(added).toHaveLength(2);
		expect(added[0]?.parentId).toBe(leaf);
	});

	it("comes back whole from disk after a new turn", () => {
		const file = compactedLog();
		exchange(hold(file), "later");
		const reopened = SessionManager.open(file);
		expect(texts(reopened.getEntries())).toContain("early one");
		expect(texts(reopened.getEntries())).toContain("later");
	});

	it("keeps the session's spend, turns left on disk included", () => {
		const file = compactedLog();
		const whole = spentOnBranch(SessionManager.open(file).getBranch());
		expect(spentOnBranch(hold(file).getBranch())).toBeCloseTo(whole);
		expect(whole).toBeCloseTo(4.5);
	});

	it("keeps the session's first prompt, its turn left on disk", () => {
		const file = compactedLog({ earlyPrompt: 40_000 });
		const whole = compactionHistory(SessionManager.open(file).getBranch());
		expect(whole.firstPromptTokens).toBe(40_000);
		expect(compactionHistory(hold(file).getBranch()).firstPromptTokens).toBe(
			40_000,
		);
	});

	it("lets a reader take back only the messages it asks for", () => {
		const file = compactedLog();
		const early = SessionManager.open(file)
			.getBranch()
			.filter((entry) => texts([entry]).some((text) => text.includes("early")))
			.map((entry) => entry.id);
		const answered = early[1];
		if (answered === undefined) throw new Error("no early answer");
		const read = messagesOnDisk(hold(file).getBranch(), new Set([answered]));
		expect(texts(read)).toEqual(["answer to early one"]);
	});

	it("lets session_recall read what it left on disk", () => {
		const file = compactedLog();
		const branch = hold(file).getBranch();
		const held = new Set(branch.map((entry) => entry.id));
		const left = SessionManager.open(file)
			.getBranch()
			.filter((entry) => !held.has(entry.id))
			.filter((entry) =>
				texts([entry]).some(
					(text) => text === "early one" || text === "answer to early two",
				),
			);
		expect(left).toHaveLength(2);
		for (const entry of left) {
			const found = recalled(branch, { entryId: entry.id });
			expect(found.kind === "entry" && found.entry).toEqual({
				id: entry.id,
				text: texts([entry]).join("\n"),
			});
		}
	});

	it.each<[string, LogShape, string]>([
		["an extension's note", {}, "note"],
		["an answer", { before: "answer" }, "zephyr"],
		[
			"an answer, the kept entry an answer too",
			{ before: "answer", keepFrom: "assistant" },
			"zephyr",
		],
	])(
		"reads the entry just before the kept turns as the whole log does, when it is %s",
		(_, shape, word) => {
			const file = compactedLog(shape);
			const whole = SessionManager.open(file).getBranch();
			const before = whole[whole.indexOf(entryAt(whole, "kept one")) - 1];
			if (!before) throw new Error("expected an entry before kept one");
			const report = vi.fn();
			const held = hold(file, report);
			// It hangs off the view's own chain, as the state kept does; a
			// branch to it reads the log back, so only its parent differs.
			expect(held.getEntry(before.id)).toEqual({
				...before,
				parentId: expect.any(String),
			});
			const byId = recalled(held.getBranch(), { entryId: before.id });
			expect(byId.kind).toBe("entry");
			expect(byId).toEqual(recalled(whole, { entryId: before.id }));
			const byWord = recalled(held.getBranch(), { query: word });
			const wholeWord = recalled(whole, { query: word });
			expect(
				byWord.kind === "hits" && byWord.hits.map((hit) => hit.id),
			).toEqual([before.id]);
			expect(
				wholeWord.kind === "hits" && wholeWord.hits.map((hit) => hit.id),
			).toEqual([before.id]);
			expect(report).not.toHaveBeenCalled();
		},
	);

	it("shows the whole tree", () => {
		const file = compactedLog();
		const whole = SessionManager.open(file).getTree();
		expect(hold(file).getTree()).toEqual(whole);
	});

	it("branches to an entry it left on disk", () => {
		const file = compactedLog();
		const whole = SessionManager.open(file);
		const early = whole
			.getBranch()
			.find(
				(entry) =>
					entry.type === "message" && entry.message.role === "assistant",
			);
		if (!early) throw new Error("expected an early answer");
		const held = hold(file);
		held.branch(early.id);
		whole.branch(early.id);
		expect(held.getBranch()).toEqual(whole.getBranch());
	});

	it("forks the true branch", () => {
		const file = compactedLog();
		const expected = texts(SessionManager.open(file).getBranch());
		const held = hold(file);
		const forked = held.createBranchedSession(held.getLeafId() ?? "");
		if (!forked) throw new Error("expected a fork");
		expect(texts(SessionManager.open(forked).getBranch())).toEqual(expected);
	});
});

/** pi's own usage breakdown, the one its /session view reads, by model. */
type Breakdown = (
	entries: readonly unknown[],
) => { key: string; cost: number; tokens: number }[];

/** pi's own `getUsageCostBreakdown`, which its package does not export. */
async function pisBreakdown(): Promise<Breakdown> {
	const file = join(
		process.cwd(),
		"node_modules/@earendil-works/pi-coding-agent/dist/core/usage-totals.js",
	);
	const module = (await import(pathToFileURL(file).href)) as {
		getUsageCostBreakdown: Breakdown;
	};
	return module.getUsageCostBreakdown;
}

/** A breakdown as the test compares it: keys in order, costs rounded. */
function rounded(breakdown: ReturnType<Breakdown>) {
	return breakdown
		.map(({ key, cost, tokens }) => ({
			key,
			cost: Math.round(cost * 1e6),
			tokens,
		}))
		.sort((a, b) => a.key.localeCompare(b.key));
}

/** The entry of `manager`'s branch whose text is `text`. */
function entryReading(manager: SessionManager, text: string) {
	const found = manager
		.getBranch()
		.find((entry) => texts([entry]).includes(text));
	if (!found) throw new Error(`expected an entry reading ${text}`);
	return found;
}

/**
 * Turns after the compaction a held `manager` holds, then a compaction
 * keeping from the second of them, an extension's note just before it,
 * and a turn after it.
 */
function compactsAgain(manager: SessionManager): void {
	exchange(manager, "later one", 0.75);
	manager.appendCustomMessageEntry("peers", "another note", false);
	exchange(manager, "later two", 0.25);
	const kept = entryReading(manager, "later two").id;
	exchange(manager, "later three");
	manager.appendCompaction("what happened since", kept, 2000);
	exchange(manager, "latest");
}

describe("a held conversation that compacts again", () => {
	it("lets go of what its new compaction leaves out", () => {
		const held = hold(compactedLog());
		compactsAgain(held);
		expect(texts(held.getEntries())).toEqual([
			"later two",
			"answer to later two",
			"later three",
			"answer to later three",
			"latest",
			"answer to latest",
		]);
	});

	it("holds what its log held afresh holds, and answers as it does", async () => {
		const breakdown = await pisBreakdown();
		const file = compactedLog({
			rolled: true,
			earlyPrompt: 40_000,
			earlyBy: { provider: "other", model: "other-1" },
			abandoned: true,
		});
		const held = hold(file);
		compactsAgain(held);
		const whole = SessionManager.open(file);
		const fresh = hold(file);
		expect(texts(held.getEntries())).toEqual(texts(fresh.getEntries()));
		expect(held.getLeafId()).toBe(whole.getLeafId());
		expect(held.buildSessionContext()).toEqual(whole.buildSessionContext());
		expect(spentOnBranch(held.getBranch())).toBeCloseTo(
			spentOnBranch(whole.getBranch()),
		);
		expect(spentOnBranch(whole.getBranch())).toBeCloseTo(16.5);
		expect(compactionHistory(held.getBranch()).firstPromptTokens).toBe(40_000);
		expect(carriedBy(held.getBranch(), "other")).toEqual({ kept: true });
		expect(rolledFrom(held.getBranch())?.dropped).toBe(
			rolledFrom(fresh.getBranch())?.dropped,
		);
		expect(rounded(breakdown(held.getEntries()))).toEqual(
			rounded(breakdown(whole.getEntries())),
		);
		expect(carriedBy(held.getBranch(), SPEND_CARRY)).toEqual(
			carriedBy(fresh.getBranch(), SPEND_CARRY),
		);
	});

	it("reads back what its new compaction left out, and says so", () => {
		const file = compactedLog();
		const report = vi.fn();
		const held = hold(file, report);
		compactsAgain(held);
		const after = entryReading(SessionManager.open(file), "after");
		expect(held.getEntry(after.id)).toEqual(after);
		expect(report).toHaveBeenCalledWith(
			expect.stringContaining("whole log back into memory"),
		);
	});

	it("reads back what it appended since it opened and its new compaction left out", () => {
		const file = compactedLog();
		const report = vi.fn();
		const held = hold(file, report);
		compactsAgain(held);
		const later = entryReading(SessionManager.open(file), "later one");
		expect(held.getEntry(later.id)).toEqual(later);
		expect(report).toHaveBeenCalledWith(
			expect.stringContaining("whole log back into memory"),
		);
	});

	it("gives what it holds in their place no id it appended since it opened", () => {
		const file = compactedLog();
		const held = hold(file);
		exchange(held, "later one", 0.75);
		const later = entryReading(held, "later one");
		drawn.push(later.id, later.id);
		exchange(held, "later two", 0.25);
		const kept = entryReading(held, "later two").id;
		held.appendCompaction("what happened since", kept, 2000);
		expect(drawn, "the view drew ids for what it holds").not.toHaveLength(2);
		const ids = held.getEntries().map((entry) => entry.id);
		expect(ids, "a stand-in took the id of an entry left out").not.toContain(
			later.id,
		);
		expect(held.getEntry(later.id)).toEqual(later);
	});

	it("lets session_recall read what each compaction left on disk", () => {
		const file = compactedLog();
		const held = hold(file);
		compactsAgain(held);
		const whole = SessionManager.open(file).getBranch();
		for (const text of ["early one", "after", "answer to later one"]) {
			const { id } = entryAt(whole, text);
			const found = recalled(held.getBranch(), { entryId: id });
			expect(found.kind, `session_recall finds ${text}`).toBe("entry");
			expect(found).toEqual(recalled(whole, { entryId: id }));
		}
	});

	it("gives what it holds in their place no id its log has", () => {
		const file = compactedLog();
		const held = hold(file);
		const after = entryReading(SessionManager.open(file), "after");
		const first = entryReading(SessionManager.open(file), "early one");
		// The ids drawn first are those of entries left out before and now.
		drawn.push(after.id, first.id, after.id, first.id);
		compactsAgain(held);
		expect(drawn, "the view drew ids for what it holds").not.toHaveLength(4);
		// The entry left out before goes first: reading back one left out
		// reads the whole log, which would hide a stand-in holding its id.
		expect(held.getEntry(first.id)).toEqual(first);
		expect(held.getEntry(after.id)).toEqual(after);
	});

	it("appends after its new leaf, every earlier line as it was", () => {
		const file = compactedLog();
		const held = hold(file);
		compactsAgain(held);
		const before = readFileSync(file, "utf8");
		const leaf = held.getLeafId();
		exchange(held, "newest");
		const added = linesAdded(file, before);
		expect(added).toHaveLength(2);
		expect(added[0]?.parentId).toBe(leaf);
		const ids = new Set(
			SessionManager.open(file)
				.getEntries()
				.map((entry) => entry.id),
		);
		expect(ids.size, "no id in the log repeats").toBe(
			SessionManager.open(file).getEntries().length,
		);
	});
});

describe("what a held conversation holds in place of what it leaves out", () => {
	/** The record `held`'s view holds, its id and how many it left out. */
	const recordOf = (held: SessionManager): { id: string; dropped: number } => {
		const entry = held
			.getBranch()
			.find((e) => e.type === "custom" && e.customType === ROLLOVER_RECORD);
		const dropped = rolledFrom(held.getBranch())?.dropped;
		if (!entry || typeof dropped !== "number")
			throw new Error("the view holds no record");
		return { id: entry.id, dropped };
	};

	/** How many entries the record of `file`'s view says it left out. */
	const droppedFrom = (file: string): number => {
		const dropped = rolledFrom(hold(file).getBranch())?.dropped;
		if (typeof dropped !== "number")
			throw new Error("the view holds no record");
		return dropped;
	};

	it("counts a record its log holds as an entry left out, though it names the log", () => {
		const plain = droppedFrom(compactedLog());
		expect(droppedFrom(compactedLog({ lookalike: "record" }))).toBe(plain + 1);
	});

	it("counts a usage entry its log holds as an entry left out, though it has the view's kind", () => {
		const plain = droppedFrom(compactedLog());
		expect(droppedFrom(compactedLog({ lookalike: "usage" }))).toBe(plain + 1);
	});

	it("counts a usage entry appended since it opened as one left out when it compacts again", () => {
		const file = compactedLog();
		const held = hold(file);
		appendRaw(held, {
			type: "usage",
			id: "feed0002",
			parentId: held.getLeafId(),
			timestamp: new Date().toISOString(),
			kind: "kept-history",
			note: "written by another tool",
		});
		compactsAgain(held);
		expect(
			texts(held.getEntries()),
			"it holds the view of its new compaction",
		).not.toContain("after");
		expect(rolledFrom(held.getBranch())?.dropped).toBe(droppedFrom(file));
	});

	it("holds what it held when a new compaction keeps from where the last one did", () => {
		const file = compactedLog();
		const held = hold(file);
		const before = recordOf(held);
		const compaction = SessionManager.open(file)
			.getBranch()
			.find((entry) => entry.type === "compaction");
		if (compaction?.type !== "compaction")
			throw new Error("the log holds no compaction");
		exchange(held, "later one", 0.75);
		held.appendCompaction("the same again", compaction.firstKeptEntryId, 2000);
		const after = recordOf(held);
		expect(after.id, "the view was taken again").toBe(before.id);
		expect(after.dropped).toBe(before.dropped);
	});

	it("gives what it holds in their place no id an earlier view held there", () => {
		const held = hold(compactedLog());
		const earlier = held
			.getBranch()
			.filter(
				(entry) => entry.type === "usage" || entry.id === recordOf(held).id,
			)
			.map((entry) => entry.id);
		// The ids drawn first are those the earlier view held in their place.
		drawn.push(...earlier, ...earlier);
		compactsAgain(held);
		expect(drawn, "the view drew ids for what it holds").not.toHaveLength(
			2 * earlier.length,
		);
		const ids = held.getEntries().map((entry) => entry.id);
		for (const id of earlier)
			expect(ids, `a new stand-in took ${id}`).not.toContain(id);
	});

	it("looks up what an earlier view held in their place without reading its log back", () => {
		const report = vi.fn();
		const held = hold(compactedLog(), report);
		const earlier = held
			.getBranch()
			.filter(
				(entry) => entry.type === "usage" || entry.id === recordOf(held).id,
			)
			.map((entry) => entry.id);
		expect(earlier.length, "the view holds a record and usage").toBeGreaterThan(
			1,
		);
		compactsAgain(held);
		for (const id of earlier)
			expect(held.getEntry(id), `no entry has ${id}`).toBeUndefined();
		expect(Object.hasOwn(held, "getTree"), "the view is still held").toBe(true);
		expect(
			texts(held.getEntries()),
			"what its new compaction left out was read back",
		).not.toContain("after");
	});

	it("keeps no id for what a compaction it couldn't leave out would have held", () => {
		const report = vi.fn();
		const held = hold(compactedLog(), report);
		exchange(held, "later one", 0.75);
		const kept = entryReading(held, "later one").id;
		exchange(held, "later two", 0.25);
		const drawnFor = ["abcd0001", "abcd0002", "abcd0003", "abcd0004"];
		drawn.push(...drawnFor);
		// The view taken again fails to index once, after drawing its ids.
		Reflect.set(held, "_buildIndex", () => {
			Reflect.deleteProperty(held, "_buildIndex");
			throw new Error("no index this once");
		});
		held.appendCompaction("what happened since", kept, 2000);
		expect(drawn, "the view drew ids for what it would hold").not.toHaveLength(
			4,
		);
		expect(report).toHaveBeenCalledWith(
			expect.objectContaining({
				message: expect.stringContaining("couldn't leave out"),
			}),
		);
		for (const id of drawnFor)
			expect(held.getEntry(id), `no entry has ${id}`).toBeUndefined();
		// Looking one up reads nothing back, so the view stands as it was.
		expect(Object.hasOwn(held, "getTree"), "the view is still held").toBe(true);
		expect(
			texts(held.getEntries()),
			"the log was read back whole",
		).not.toContain("early one");
	});
});

describe("a held conversation once its extensions say what stays behind", () => {
	/** The custom types of what `held` holds. */
	const customTypes = (held: SessionManager): string[] =>
		held
			.getEntries()
			.flatMap((entry) => (entry.type === "custom" ? [entry.customType] : []));

	it("leaves out the records they say stay behind, though it opened before", () => {
		const type = "late-record-left";
		const file = compactedLog({ state: type });
		const before = readFileSync(file, "utf8");
		const report = vi.fn();
		const held = hold(file, report);
		expect(customTypes(held), "the view holds it until told").toContain(type);
		const messages = texts(held.getEntries());
		const dropped = rolledFrom(held.getBranch())?.dropped ?? 0;
		leaveInParentLog(type);
		retakeKeptHistory(held);
		expect(customTypes(held)).not.toContain(type);
		expect(customTypes(held)).toContain("away-state");
		expect(rolledFrom(held.getBranch())?.dropped).toBe(dropped + 1);
		expect(texts(held.getEntries())).toEqual(messages);
		expect(readFileSync(file, "utf8")).toBe(before);
		expect(report).not.toHaveBeenCalled();
	});

	it("reads nothing again when none said more stays behind since it opened", () => {
		const held = hold(compactedLog());
		const before = held.getEntries();
		// A view taken again over the same types finds nothing more to leave
		// out, so only whether it read its branch again tells it was taken.
		const read = vi.spyOn(held, "getBranch");
		retakeKeptHistory(held);
		expect(read, "the view was taken again").not.toHaveBeenCalled();
		const after = held.getEntries();
		expect(
			after.filter((entry, at) => entry !== before[at]).map((e) => e.id),
			"what it holds was changed",
		).toEqual([]);
	});

	it("holds what it held when taking it again fails, and says so", () => {
		const type = "late-record-fails";
		const report = vi.fn();
		const held = hold(compactedLog({ state: type }), report);
		const before = held.getEntries().map((entry) => entry.id);
		leaveInParentLog(type);
		// The view taken again fails to index once.
		Reflect.set(held, "_buildIndex", () => {
			Reflect.deleteProperty(held, "_buildIndex");
			throw new Error("no index this once");
		});
		retakeKeptHistory(held);
		expect(report).toHaveBeenCalledWith(
			expect.objectContaining({
				message: expect.stringContaining(
					`kept history couldn't leave out the ${type} records its extensions leave behind, so it holds that until its next compaction or retake:`,
				),
			}),
		);
		expect(
			held.getEntries().map((entry) => entry.id),
			"it holds what it held",
		).toEqual(before);
		expect(customTypes(held)).toContain(type);
		expect(Object.hasOwn(held, "getTree"), "the view is still held").toBe(true);
		// As the report says, the next retake that works leaves them out.
		retakeKeptHistory(held);
		expect(customTypes(held), "the next retake left them out").not.toContain(
			type,
		);
	});

	it("leaves them out again when it compacts again, counted as one opened after they were said", () => {
		const type = "late-record-compacted";
		const told = hold(compactedLog({ state: type }));
		leaveInParentLog(type);
		retakeKeptHistory(told);
		compactsAgain(told);
		const knew = hold(compactedLog({ state: type }));
		compactsAgain(knew);
		const dropped = rolledFrom(knew.getBranch())?.dropped;
		expect(dropped, "the view left nothing out").toBeGreaterThan(0);
		expect(customTypes(told)).not.toContain(type);
		expect(
			rolledFrom(told.getBranch())?.dropped,
			"what it left out before is counted once",
		).toBe(dropped);
	});

	it("leaves a conversation holding its whole log as it is", () => {
		const type = "late-record-whole";
		const whole = SessionManager.open(compactedLog({ state: type }));
		const count = whole.getEntries().length;
		leaveInParentLog(type);
		retakeKeptHistory(whole);
		expect(whole.getEntries()).toHaveLength(count);
	});

	it("leaves one that read its whole log back as it is", () => {
		const type = "late-record-read-back";
		const held = hold(compactedLog({ state: type }));
		held.getTree();
		const count = held.getEntries().length;
		leaveInParentLog(type);
		retakeKeptHistory(held);
		expect(held.getEntries()).toHaveLength(count);
		expect(customTypes(held)).toContain(type);
	});
});

describe("a held conversation and its whole log", () => {
	it("keeps pi's usage totals by model, other models and abandoned branches included", async () => {
		const breakdown = await pisBreakdown();
		const file = compactedLog({
			earlyBy: { provider: "other", model: "other-1" },
			abandoned: true,
		});
		const whole = breakdown(SessionManager.open(file).getEntries());
		const held = breakdown(hold(file).getEntries());
		expect(rounded(held)).toEqual(rounded(whole));
		expect(whole.map((entry) => entry.key).sort()).toEqual([
			"faux/faux-1",
			"other/other-1",
		]);
		const cost = whole.reduce((total, entry) => total + entry.cost, 0);
		expect(cost).toBeCloseTo(7.5);
	});

	it("keeps the spend when the kept entry is itself a costed answer", () => {
		const file = compactedLog({ keepFrom: "assistant" });
		const opened = SessionManager.open(file);
		const whole = spentOnBranch(opened.getBranch());
		const held = hold(file);
		// Its user message is held too, so a fork from it forks as pi's does;
		// the context still starts at the answer.
		expect(texts(held.getEntries())).toContain("kept one");
		expect(texts(held.getEntries())).not.toContain("early one");
		expect(held.buildSessionContext()).toEqual(opened.buildSessionContext());
		expect(spentOnBranch(held.getBranch())).toBeCloseTo(whole);
		expect(whole).toBeCloseTo(4.5);
	});

	// Each shape of kept entry, a costed answer just before the kept turns.
	const COSTED_BEFORE: [string, LogShape][] = [
		["the kept entry a message", { before: "answer" }],
		["the kept entry an answer", { before: "answer", keepFrom: "assistant" }],
	];

	it.each(COSTED_BEFORE)(
		"keeps the spend once when the entry before the kept turns is a costed answer, %s",
		(_, shape) => {
			const file = compactedLog(shape);
			const whole = spentOnBranch(SessionManager.open(file).getBranch());
			expect(spentOnBranch(hold(file).getBranch())).toBeCloseTo(whole);
			expect(whole).toBeCloseTo(4.75);
		},
	);

	it.each(COSTED_BEFORE)(
		"keeps pi's usage totals once when the entry before the kept turns is a costed answer, %s",
		async (_, shape) => {
			const breakdown = await pisBreakdown();
			const file = compactedLog(shape);
			const whole = breakdown(SessionManager.open(file).getEntries());
			const held = breakdown(hold(file).getEntries());
			expect(rounded(held)).toEqual(rounded(whole));
			const cost = whole.reduce((total, entry) => total + entry.cost, 0);
			expect(cost).toBeCloseTo(4.75);
		},
	);

	it("keeps what an earlier rollover record carried", () => {
		const file = compactedLog({ rolled: true });
		const whole = SessionManager.open(file).getBranch();
		const held = hold(file);
		expect(carriedBy(held.getBranch(), "other")).toEqual({ kept: true });
		expect(spentOnBranch(held.getBranch())).toBeCloseTo(spentOnBranch(whole));
		expect(spentOnBranch(whole)).toBeCloseTo(14.5);
	});

	it("branches to a kept entry from before the compaction as the whole log does", () => {
		const file = compactedLog();
		const whole = SessionManager.open(file);
		const target = entryReading(whole, "answer to kept two").id;
		const held = hold(file);
		held.branch(target);
		whole.branch(target);
		expect(held.getBranch()).toEqual(whole.getBranch());
		expect(held.buildSessionContext()).toEqual(whole.buildSessionContext());
	});

	it("branches from the compaction on without reading the log back", () => {
		const file = compactedLog();
		const whole = SessionManager.open(file);
		const target = entryReading(whole, "after").id;
		const report = vi.fn();
		const held = hold(file, report);
		held.branch(target);
		whole.branch(target);
		expect(texts(held.getEntries())).not.toContain("early one");
		expect(held.buildSessionContext()).toEqual(whole.buildSessionContext());
		expect(report).not.toHaveBeenCalled();
	});

	it("looks up an entry it left on disk, and says it read the log back", () => {
		const file = compactedLog();
		const early = entryReading(SessionManager.open(file), "early one");
		const report = vi.fn();
		const held = hold(file, report);
		expect(held.getEntry(early.id)).toEqual(early);
		expect(report).toHaveBeenCalledWith(
			expect.stringContaining("whole log back into memory"),
		);
	});

	it("branches with a summary to an entry it left on disk", () => {
		const file = compactedLog();
		const whole = SessionManager.open(file);
		const target = entryReading(whole, "answer to early one").id;
		const held = hold(file);
		held.branchWithSummary(target, "went back");
		whole.branchWithSummary(target, "went back");
		expect(texts(held.getBranch())).toEqual(texts(whole.getBranch()));
		expect(held.buildSessionContext().messages.length).toBe(
			whole.buildSessionContext().messages.length,
		);
	});

	it("keeps its leaf when it reads the whole log back", () => {
		const held = hold(compactedLog());
		const target = entryReading(held, "after").id;
		held.branch(target);
		held.getTree();
		expect(texts(held.getEntries())).toContain("early one");
		expect(held.getLeafId()).toBe(target);
	});

	it("keeps a reset leaf reset when it reads the whole log back", () => {
		const held = hold(compactedLog());
		held.resetLeaf();
		held.getTree();
		expect(texts(held.getEntries())).toContain("early one");
		expect(held.getLeafId()).toBeNull();
	});

	it("reads the log back once, even when its index was replaced", () => {
		const file = compactedLog();
		const whole = SessionManager.open(file).getTree();
		const held = hold(file);
		const own = held as unknown as { byId: Map<string, unknown> };
		own.byId = new Map(own.byId);
		expect(held.getTree()).toEqual(whole);
		expect(Object.hasOwn(held, "getTree"), "the view's getTree is let go").toBe(
			false,
		);
	});

	it("writes the whole log when pi rewrites its file", () => {
		const file = compactedLog();
		const before = readFileSync(file, "utf8");
		const held = hold(file);
		(held as unknown as { _rewriteFile(): void })._rewriteFile();
		expect(readFileSync(file, "utf8")).toBe(before);
	});

	it("lets go of the view when it switches to another log", () => {
		const other = SessionManager.create(dir, dir);
		exchange(other, "elsewhere");
		const held = hold(compactedLog());
		held.setSessionFile(fileOf(other));
		expect(texts(held.getEntries())).toEqual([
			"elsewhere",
			"answer to elsewhere",
		]);
		expect(Object.hasOwn(held, "getTree"), "the view's getTree is let go").toBe(
			false,
		);
	});

	it("lets go of the view when it starts a new session", () => {
		const held = hold(compactedLog());
		held.newSession();
		expect(held.getEntries()).toEqual([]);
		expect(Object.hasOwn(held, "getTree"), "the view's getTree is let go").toBe(
			false,
		);
		expect(
			Object.hasOwn(held, "getEntry"),
			"the view's getEntry is let go",
		).toBe(false);
	});

	it("stays held and guarded when its log is gone", () => {
		const file = compactedLog();
		const held = hold(file);
		const id = held.getSessionId();
		rmSync(file);
		expect(() => held.getTree()).toThrow(/gone/);
		expect(held.getSessionId()).toBe(id);
		expect(texts(held.getEntries())).not.toContain("early one");
		expect(texts(held.getEntries())).toContain("after");
		expect(Object.hasOwn(held, "getTree"), "the view's getTree is held").toBe(
			true,
		);
	});

	it("stays held and guarded, and leaves the file alone, when its log is emptied", () => {
		const file = compactedLog();
		const held = hold(file);
		const id = held.getSessionId();
		writeFileSync(file, "");
		expect(() => held.getTree()).toThrow(/is empty/);
		expect(readFileSync(file, "utf8")).toBe("");
		expect(held.getSessionId()).toBe(id);
		expect(texts(held.getEntries())).toContain("after");
		expect(Object.hasOwn(held, "getTree"), "the view's getTree is held").toBe(
			true,
		);
	});

	it("stays guarded when its view fails to index again after a refused read-back", () => {
		const file = compactedLog();
		const report = vi.fn();
		const held = hold(file, report);
		const own = held as unknown as { _buildIndex(): void };
		own._buildIndex = () => {
			throw new Error("index broke");
		};
		expect(() => held.getTree()).toThrow(/index broke/);
		expect(report.mock.calls.map(([said]) => String(said))).toEqual([
			"Error: index broke",
		]);
		expect(Object.hasOwn(held, "getTree"), "the view's getTree is held").toBe(
			true,
		);
		expect(
			Object.hasOwn(held, "_rewriteFile"),
			"the view's _rewriteFile guard is held",
		).toBe(true);
	});

	it("stays held, guarded and appending when its file now holds another conversation", () => {
		const file = compactedLog();
		const held = hold(file);
		const id = held.getSessionId();
		const leaf = held.getLeafId();
		const other = SessionManager.create(dir, dir);
		exchange(other, "elsewhere");
		const elsewhere = readFileSync(fileOf(other), "utf8");
		writeFileSync(file, elsewhere);
		expect(() => held.getTree()).toThrow(/now holds conversation/);
		expect(held.getSessionId()).toBe(id);
		expect(held.getSessionFile()).toBe(file);
		expect(held.getLeafId()).toBe(leaf);
		expect(texts(held.getEntries())).not.toContain("elsewhere");
		expect(Object.hasOwn(held, "getTree"), "the view's getTree is held").toBe(
			true,
		);
		exchange(held, "later");
		const added = linesAdded(file, elsewhere);
		expect(added).toHaveLength(2);
		expect(added[0]?.parentId).toBe(leaf);
	});

	it("falls back to pi's whole open, from memory, when the view fails to install", () => {
		const file = compactedLog();
		const leaf = SessionManager.open(file).getLeafId();
		const opened = SessionManager.open(file);
		const own = opened as unknown as { _buildIndex(): void };
		const build = own._buildIndex.bind(opened);
		let failed = false;
		own._buildIndex = () => {
			if (!failed) {
				failed = true;
				// Gone, the log can't be read again, so only what pi opened can put it back.
				rmSync(file);
				throw new Error("index broke");
			}
			build();
		};
		const report = vi.fn();
		const held = holdKeptHistory(opened, report);
		expect(report.mock.calls.map(([said]) => String(said))).toEqual([
			`Error: Kept history couldn't hold conversation ${opened.getSessionId()}'s log, so it holds the whole log: index broke`,
		]);
		expect(texts(held.getEntries())).toContain("early one");
		expect(held.getLeafId()).toBe(leaf);
		expect(Object.hasOwn(held, "getTree"), "no view is laid over the log").toBe(
			false,
		);
	});

	it("reads its log afresh, its leaf where it was, when its own entries fail to index again", () => {
		const file = compactedLog();
		const opened = SessionManager.open(file);
		const target = entryReading(opened, "after").id;
		opened.branch(target);
		const own = opened as unknown as { _buildIndex(): void };
		const build = own._buildIndex.bind(opened);
		let failures = 0;
		own._buildIndex = () => {
			if (failures < 2) {
				failures++;
				throw new Error(`index broke ${failures}`);
			}
			build();
		};
		const report = vi.fn();
		const held = holdKeptHistory(opened, report);
		expect(report.mock.calls.map(([said]) => String(said))).toEqual([
			expect.stringContaining("index broke 1"),
			expect.stringContaining("index broke 2"),
		]);
		expect(texts(held.getEntries())).toContain("early one");
		expect(held.getLeafId()).toBe(target);
		expect(held.getLeafId()).not.toBe(SessionManager.open(file).getLeafId());
		expect(Object.hasOwn(held, "getTree"), "the view's getTree is let go").toBe(
			false,
		);
	});

	it("stays its own conversation when its entries fail to index again and its log is gone", () => {
		const file = compactedLog();
		const opened = SessionManager.open(file);
		const id = opened.getSessionId();
		const own = opened as unknown as { _buildIndex(): void };
		let failures = 0;
		own._buildIndex = () => {
			failures++;
			if (failures === 1) rmSync(file);
			throw new Error(`index broke ${failures}`);
		};
		const report = vi.fn();
		const held = holdKeptHistory(opened, report);
		expect(report.mock.calls.map(([said]) => String(said))).toEqual([
			expect.stringContaining("index broke 1"),
			expect.stringContaining("index broke 2"),
			`Error: ${file} is gone, so its whole log can't be read back`,
			expect.stringContaining("index broke 3"),
		]);
		expect(held.getSessionId()).toBe(id);
		expect(held.getSessionFile()).toBe(file);
		expect(texts(held.getEntries())).toContain("early one");
	});

	it("stays its own conversation when its entries fail to index again and its log holds another", () => {
		const file = compactedLog();
		const opened = SessionManager.open(file);
		const id = opened.getSessionId();
		const leaf = opened.getLeafId();
		const other = SessionManager.create(dir, dir);
		exchange(other, "elsewhere");
		const elsewhere = readFileSync(fileOf(other), "utf8");
		const own = opened as unknown as { _buildIndex(): void };
		const build = own._buildIndex.bind(opened);
		let failures = 0;
		own._buildIndex = () => {
			if (failures < 2) {
				failures++;
				if (failures === 1) writeFileSync(file, elsewhere);
				throw new Error(`index broke ${failures}`);
			}
			build();
		};
		const report = vi.fn();
		const held = holdKeptHistory(opened, report);
		expect(report.mock.calls.map(([said]) => String(said))).toEqual([
			expect.stringContaining("index broke 1"),
			expect.stringContaining("index broke 2"),
			`Error: ${file} now holds conversation ${other.getSessionId()}, not ${id}`,
		]);
		expect(held.getSessionId()).toBe(id);
		expect(held.getLeafId()).toBe(leaf);
		expect(texts(held.getEntries())).toContain("early one");
		expect(texts(held.getEntries())).not.toContain("elsewhere");
		expect(texts(held.getBranch())).toContain("after");
		expect(texts(held.getBranch())).not.toContain("elsewhere");
	});

	it("leaves a manager already holding a view as it stands when held again", () => {
		const file = compactedLog();
		const held = hold(file);
		exchange(held, "later one");
		const kept = entryReading(held, "later one").id;
		exchange(held, "later two");
		held.appendCompaction("what happened since", kept, 1000);
		exchange(held, "latest");
		// The compaction already took the view again.
		expect(texts(held.getEntries())).not.toContain("after");
		const entries = held.getEntries();
		const leaf = held.getLeafId();
		const left = leftOutOf(held);
		const report = vi.fn();
		expect(holdKeptHistory(held, report)).toBe(held);
		expect(held.getEntries()).toEqual(entries);
		expect(leftOutOf(held)).toBe(left);
		expect(held.getLeafId()).toBe(leaf);
		expect(report).not.toHaveBeenCalled();
	});
});

describe("a conversation the view leaves whole", () => {
	it("holds everything when its log has no compaction", () => {
		const sessions = SessionManager.create(dir, dir);
		exchange(sessions, "one");
		exchange(sessions, "two");
		const held = holdKeptHistory(SessionManager.open(fileOf(sessions)));
		expect(texts(held.getEntries())).toEqual([
			"one",
			"answer to one",
			"two",
			"answer to two",
		]);
	});

	it("holds everything when it has no file", () => {
		const sessions = SessionManager.inMemory(dir);
		exchange(sessions, "early one");
		exchange(sessions, "kept one");
		const kept = entryReading(sessions, "kept one");
		sessions.appendCompaction("what happened early", kept.id, 1000);
		const held = holdKeptHistory(sessions);
		expect(texts(held.getEntries())).toContain("early one");
		expect(Object.hasOwn(held, "getTree"), "no view is laid over the log").toBe(
			false,
		);
	});

	it("holds everything when a rollover record sits after the kept entry", () => {
		const sessions = SessionManager.create(dir, dir);
		exchange(sessions, "early one");
		exchange(sessions, "kept one");
		const kept = entryReading(sessions, "kept one");
		sessions.appendCustomEntry(ROLLOVER_RECORD, {
			parentSession: join(dir, "gone.jsonl"),
			parentLeaf: "00000000",
			dropped: 3,
			carried: { [SPEND_CARRY]: { spend: 10 } },
		});
		sessions.appendCompaction("what happened early", kept.id, 1000);
		exchange(sessions, "after");
		const held = holdKeptHistory(SessionManager.open(fileOf(sessions)));
		expect(texts(held.getEntries())).toContain("early one");
		expect(Object.hasOwn(held, "getTree"), "no view is laid over the log").toBe(
			false,
		);
	});

	it("holds everything when a rollover record sits just before the kept turns", () => {
		const sessions = SessionManager.create(dir, dir);
		exchange(sessions, "early one");
		sessions.appendCustomEntry(ROLLOVER_RECORD, {
			parentSession: join(dir, "gone.jsonl"),
			parentLeaf: "00000000",
			dropped: 3,
			carried: { [SPEND_CARRY]: { spend: 10 } },
		});
		exchange(sessions, "kept one");
		const kept = entryReading(sessions, "kept one");
		sessions.appendCompaction("what happened early", kept.id, 1000);
		exchange(sessions, "after");
		const held = holdKeptHistory(SessionManager.open(fileOf(sessions)));
		expect(texts(held.getEntries())).toContain("early one");
		expect(Object.hasOwn(held, "getTree"), "no view is laid over the log").toBe(
			false,
		);
	});

	it("holds everything when its leaf is a label on an entry left on disk", () => {
		const file = compactedLog();
		const sessions = SessionManager.open(file);
		const early = entryReading(sessions, "early one");
		sessions.appendLabelChange(early.id, "start");
		const label = sessions.getLeafId();
		const before = readFileSync(file, "utf8");
		const held = holdKeptHistory(SessionManager.open(file));
		expect(texts(held.getEntries())).toContain("early one");
		exchange(held, "later");
		expect(linesAdded(file, before)[0]?.parentId).toBe(label);
	});
});

describe("a held conversation and pi's writes", () => {
	it("appends only its own lines when nothing kept was answered", () => {
		const sessions = SessionManager.create(dir, dir);
		exchange(sessions, "early one");
		sessions.appendMessage(user("kept one"));
		const kept = entryReading(sessions, "kept one");
		sessions.appendCompaction("what happened early", kept.id, 1000);
		const file = fileOf(sessions);
		const before = readFileSync(file, "utf8");
		const held = hold(file);
		held.appendCustomEntry("away-state", { away: false });
		held.appendMessage(answer("answer to kept one", 0.5));
		expect(linesAdded(file, before)).toHaveLength(2);
	});
});

describe("pi's session manager", () => {
	it("still has every private the view reaches into", () => {
		expect(
			holdsLikePi(SessionManager.inMemory(dir)),
			"pi's session manager still has every private the view reaches into",
		).toBe(true);
	});

	it("writes its file only where the view knows it does", () => {
		// A method new to this list could write the view over the log: guard
		// it in kept-history.ts, or show it only appends once flushed.
		// `_persist` appends once flushed, which only `newSession` and
		// `createBranchedSession` undo, so its callers are not followed.
		const writes =
			/writeFileSync|appendFileSync|writeSync|openSync|fileEntries\s*=/;
		const proto = SessionManager.prototype as unknown as Record<
			string,
			unknown
		>;
		const sources = new Map(
			Object.getOwnPropertyNames(proto).flatMap((name) => {
				const method = Object.getOwnPropertyDescriptor(proto, name)?.value;
				return typeof method === "function"
					? [[name, String(method)] as const]
					: [];
			}),
		);
		const writers = new Set(
			[...sources].filter(([, source]) => writes.test(source)).map(([n]) => n),
		);
		let grew = true;
		while (grew) {
			grew = false;
			for (const [name, source] of sources) {
				if (writers.has(name)) continue;
				const reaches = [...writers].some(
					(writer) =>
						writer !== "_persist" &&
						writer !== "constructor" &&
						source.includes(`this.${writer}(`),
				);
				if (reaches) {
					writers.add(name);
					grew = true;
				}
			}
		}
		expect([...writers].sort()).toEqual(
			[
				"constructor",
				"_setSessionFile",
				"setSessionFile",
				"newSession",
				"_loadEntries",
				"_rewriteFile",
				"_persist",
				"createBranchedSession",
			].sort(),
		);
	});

	it("is said once when it no longer has what the view reads", async () => {
		vi.resetModules();
		const fresh = await import("../../../host/engine/kept-history.ts");
		const report = vi.fn();
		const unlike = { getSessionFile: () => "x" };
		expect(fresh.holdKeptHistory(unlike, report)).toBe(unlike);
		fresh.holdKeptHistory({}, report);
		expect(report).toHaveBeenCalledTimes(1);
		expect(report).toHaveBeenCalledWith(
			expect.stringContaining("Kept history is off"),
		);
	});
});
