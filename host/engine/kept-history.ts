/**
 * A hosted conversation holds in memory only what a rollover would keep
 * of its log: the entries from its last compaction's first kept entry on,
 * and the state from before it (rollover.ts's `keptView`). Its file and
 * session id stay as they are; everything else stays on disk.
 *
 * pi holds every entry of a log for as long as its session runs, so a
 * child with a 98.6 MB log held 142 MB of heap where the view holds 30
 * (126 MB against 14 over a bare session's): the model never sees the
 * rest again. Rollover gives that back by moving to a fresh log, but a
 * fresh log is a new session id, and a child's id names its roster
 * entry, socket, store, parking marks and mesh address. So the child
 * keeps its log and holds the rollover's view of it instead, never
 * writing that view.
 *
 * pi forks from a user message by opening the file afresh at its parent,
 * so the view also holds any user messages right before the first kept
 * entry, and the entry before them as it stands, unless the state kept
 * already holds it: each user message held keeps its own parent. Before
 * those, the view holds a rollover record that is never written, under
 * an id of its own, so session_recall and every lookup still find the
 * entry before, not the record; like the state, it hangs off a parent
 * of the view's, and a branch to it reads the log back. The record names this same file as the parent,
 * so session_recall reads exactly what the view left out (recall-on-disk),
 * and it carries the spend of the turns left out, so spend-workflow's
 * total reads as before. Usage entries, also never written, carry the
 * tokens and cost of every entry left out, so pi's footer and /session
 * totals read as before. The messages left out are counted too, and the
 * full text of every user message in the log, for /session's counts and
 * /fork's list (kept-history-session.ts), so neither reads the log again;
 * that text measured 241 KB for a 360 MB log. Every id in the file stays
 * taken, so pi never gives a new entry an id an older one has. A manager
 * already holding a view is left as it stands.
 *
 * Whatever needs the whole tree has the whole log read back first:
 * /tree, a lookup or branch to an entry from before the last compaction
 * (so /fork from one reads the log here, then again in pi's own open of
 * it), a branch into a new file, and any rewrite of the file, which would
 * otherwise write the view over it. Each such read is reported, since the memory comes back
 * with it until the next open. A conversation that switches to another
 * log, or starts a new one, lets go of the view. Any failure leaves pi's
 * own full open as it was.
 *
 * Each compaction a held conversation appends takes the view again, over
 * what it holds rather than its log read again, so what the compaction
 * leaves out goes back to disk too; without this a conversation that ran
 * a day after it opened held a day's turns. The record and usage entries
 * the view held fall into what is left out, so their carried spend,
 * first prompt and usage carry on into the new ones, and what was left
 * out before is still counted and listed. A failure leaves it holding
 * what it held, said each time.
 *
 * A host holds a log before the conversation's extensions load, and a
 * record type one names as staying behind (rollover.ts's
 * `leaveInParentLog`) is known only once it has: `retakeKeptHistory`
 * takes the view again then, the same way, when a load named one the
 * view was taken without.
 *
 * Long because the view, the guards that answer in its place and its
 * retake at each compaction all reach into the same privates of pi's
 * manager and share the ids it keeps taken, so splitting them would
 * export what only the view should touch.
 */

import { randomBytes } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import {
	compactionHistory,
	FIRST_PROMPT_CARRY,
} from "../../lib/compaction/history.ts";
import { isRecord } from "../../lib/internal/record.ts";
import {
	type Entry,
	keptView,
	pointedAt,
	ROLLOVER_RECORD,
	type RolloverRecord,
	recordIndex,
	rolledFrom,
	typesLeftInParentLog,
} from "../../lib/internal/session/rollover.ts";
import {
	SPEND_CARRY,
	spentOnBranch,
} from "../../lib/internal/spend/session-spend.ts";
import { contentText } from "./hosted-agent/messages.ts";

/** pi's session manager as the view reads and replaces it, privates included. */
export interface HeldManager {
	fileEntries: unknown[];
	byId: Map<string, unknown>;
	leafId: string | null;
	sessionId: string;
	sessionFile: string | undefined;
	flushed: boolean;
	_buildIndex(): void;
	_rewriteFile(): void;
	getBranch(): unknown[];
	getEntry(id: string): unknown;
	getSessionId(): string;
	getSessionFile(): string | undefined;
	setSessionFile(path: string): void;
	getTree(): unknown;
	branch(id: string): void;
	branchWithSummary(id: string | null, ...rest: unknown[]): unknown;
	createBranchedSession(leafId: string): unknown;
	newSession(...rest: unknown[]): unknown;
	appendCompaction(...rest: unknown[]): unknown;
}

/** The methods a held view answers itself, to read the whole log back first. */
const GUARDED = [
	"getEntry",
	"getTree",
	"branch",
	"branchWithSummary",
	"createBranchedSession",
	"_rewriteFile",
	"setSessionFile",
	"newSession",
	"appendCompaction",
] as const;

/** Whether `manager` still has every private the view reaches into. */
export function holdsLikePi(manager: unknown): manager is HeldManager {
	if (typeof manager !== "object" || manager === null) return false;
	const m = manager as Record<string, unknown>;
	return (
		Array.isArray(m.fileEntries) &&
		m.byId instanceof Map &&
		"leafId" in m &&
		typeof m.sessionId === "string" &&
		"sessionFile" in m &&
		typeof m.flushed === "boolean" &&
		typeof m._buildIndex === "function" &&
		typeof m._rewriteFile === "function" &&
		typeof m.getBranch === "function" &&
		typeof m.getSessionId === "function" &&
		typeof m.getSessionFile === "function" &&
		GUARDED.every((name) => typeof m[name] === "function")
	);
}

/** A user message pi offers to fork from. */
export interface ForkPoint {
	readonly entryId: string;
	readonly text: string;
}

/** The messages a held manager left on disk, as pi's /session counts them. */
export interface LeftOut {
	readonly userMessages: number;
	readonly assistantMessages: number;
	readonly toolCalls: number;
	readonly toolResults: number;
	readonly totalMessages: number;
	/**
	 * Every user message with text its log held when it took the view, in
	 * the log's order, as pi's /fork lists them from a whole open: only the
	 * text, never the images or anything else those messages hold.
	 */
	readonly forks: readonly ForkPoint[];
}

/** What each manager holding a view left out, gone once it lets go. */
const leftOutBy = new WeakMap<object, LeftOut>();

/** Each held manager's retake when more is said to stay behind, gone once it lets go. */
const retakes = new WeakMap<
	object,
	(leftBehind: ReadonlySet<string>) => void
>();

/**
 * The messages `manager` left on disk while it holds the kept view, or
 * undefined when it holds its whole log.
 */
export function leftOutOf(manager: unknown): LeftOut | undefined {
	return typeof manager === "object" && manager !== null
		? leftOutBy.get(manager)
		: undefined;
}

/** Whether this process has said that pi's session manager changed shape. */
let toldUnlikePi = false;

/** Says what to say, or the error that stopped something. */
type Report = (said: unknown) => void;

/**
 * Have `manager`, just opened by pi, hold only its log's kept view, and
 * answer it. It holds everything, as pi opened it, when its log has no
 * compaction to start from, when pi's privates are not what this reads
 * (said once a process), or when building the view fails (said each time).
 * Each entry the view holds goes through `whole` first, which answers it
 * as its line has it when `manager` was opened with entries made lighter
 * (light-open.ts).
 */
export function holdKeptHistory<M>(
	manager: M,
	report: Report = () => {},
	whole: Whole = (entries) => [...entries],
): M {
	if (!holdsLikePi(manager)) {
		if (!toldUnlikePi && typeof manager === "object" && manager !== null) {
			toldUnlikePi = true;
			report(
				"Kept history is off: pi's session manager no longer has the parts it reads, so every conversation holds its whole log",
			);
		}
		return manager;
	}
	// A manager already holding a view is left as it stands: every caller
	// holds a manager pi has just opened, so this only keeps a second hold
	// from counting the first view's entries as the whole log.
	if (leftOutOf(manager)) return manager;
	const file = manager.getSessionFile();
	// Only a log already on disk: until then pi's first write is the whole log.
	if (!file || !manager.flushed) return manager;
	let held: Held | undefined;
	try {
		held = heldEntries(manager, file, whole);
	} catch (error) {
		// Nothing was changed yet: pi's full open stands.
		report(heldWhole(manager, error));
		return manager;
	}
	if (!held) return manager;
	const original = manager.fileEntries;
	const leaf = manager.leafId;
	try {
		install(manager, file, held, report);
	} catch (error) {
		report(heldWhole(manager, error));
		restore(manager, original, leaf, file, report);
	}
	return manager;
}

/**
 * Have `manager`'s view taken again, over what it holds, when a load
 * since it was taken said more custom types stay in the parent log
 * (rollover.ts's `leaveInParentLog`). A host opens a conversation's log
 * before that conversation's extensions load, and in a fresh process
 * nothing has said them yet, so without this its first conversations
 * held those records until they next compacted. Nothing happens while
 * it holds its whole log or nothing more was said; a failure leaves it
 * holding what it held, said as its open said things.
 */
export function retakeKeptHistory(manager: unknown): void {
	if (typeof manager !== "object" || manager === null) return;
	retakes.get(manager)?.(typesLeftInParentLog());
}

/** What the journal says when `error` left `manager` holding its whole log. */
function heldWhole(manager: HeldManager, error: unknown): Error {
	const why = error instanceof Error ? error.message : String(error);
	return new Error(
		`Kept history couldn't hold conversation ${manager.sessionId}'s log, so it holds the whole log: ${why}`,
		{ cause: error },
	);
}

/** The entries given, each as its line in the log has it. */
type Whole = (entries: readonly Entry[]) => Entry[];

/** What a manager holds once it holds the kept view. */
interface Held {
	/** Its entries, header first. */
	readonly entries: unknown[];
	/** The ids held that need the whole log to branch to or from. */
	readonly dated: ReadonlySet<string>;
	/** The messages left on disk. */
	readonly left: LeftOut;
	/** The ids of the record and usage entries held in their place. */
	readonly standIns: ReadonlySet<string>;
	/** The id of the record. */
	readonly recordId: string;
	/** How many entries of the log the record says are left out. */
	readonly dropped: number;
	/** The custom types it left in the parent log, as said when it was taken. */
	readonly leftBehind: ReadonlySet<string>;
}

/**
 * The entries `manager` holds once it holds the kept view, or undefined
 * when its log has nothing to leave out, or a rollover record the view
 * would hide. The ids it gives the record and usage entries are clear of
 * every id in `taken`, which is left as it was, so a view that fails
 * keeps none of them, and of those `prior` held in their place. A manager
 * already holding a view takes it again over what it holds, `prior`,
 * adding to what that left out.
 */
function heldEntries(
	manager: HeldManager,
	file: string,
	whole: Whole,
	taken: ReadonlySet<string> = new Set(manager.byId.keys()),
	prior?: Held,
): Held | undefined {
	const branch = manager.getBranch() as Entry[];
	const leftBehind = typesLeftInParentLog();
	const view = keptView(branch, leftBehind);
	if (!view || view.from === 0) return undefined;
	// A rolled log's own record after the first kept entry would be read
	// in place of this one, its carried spend short of what lies between.
	if (recordIndex(branch) >= view.from) return undefined;
	const header = manager.fileEntries[0];
	if (!isHeader(header)) return undefined;
	const firstKept = branch[view.from];
	if (!firstKept) return undefined;
	// pi forks from a user message by opening the file afresh at its
	// parent, so the user messages just before the first kept entry are
	// held as they stand, with the entry before them unless the state kept
	// already holds it: every user message held keeps its own parent.
	let start = view.from;
	while (start > 0 && isUserMessage(branch[start - 1])) start--;
	const before = branch[start - 1];
	// A record held after this one would be read in its place.
	if (!before || isRolloverRecord(before)) return undefined;
	const viewIds = new Set(view.entries.map((entry) => entry.id));
	const beforeHeld = viewIds.has(before.id);
	const run = branch.slice(beforeHeld ? start : start - 1, view.from);
	const runIds = new Set(run.map((entry) => entry.id));
	const at = view.entries.findIndex((entry) => entry.id === firstKept.id);
	if (at === -1) return undefined;
	const state = view.entries.slice(0, at);
	// With labels and edits of the entries held beside them, as the view
	// holds those of everything it keeps.
	const kept = branch.slice(view.from).filter((entry) => {
		const target = pointedAt(entry);
		return (
			viewIds.has(entry.id) || (target !== undefined && runIds.has(target))
		);
	});
	const keptIds = new Set([...state, ...run, ...kept].map((entry) => entry.id));
	const left = branch.filter((entry) => !keptIds.has(entry.id));
	// With only those left out, or only what a view held in their place,
	// the view would save nothing. Those are known by their ids, never by
	// their shape, since the log may hold entries shaped as they are.
	const standsIn = (entry: Entry): boolean =>
		prior?.standIns.has(entry.id) ?? false;
	if (left.every(standsIn)) return undefined;
	// A leaf the view leaves out, such as a label on an entry left on disk,
	// would have the next turn hang off the entry before it, forking the log.
	const leaf = branch[branch.length - 1];
	if (leaf === undefined || !keptIds.has(leaf.id)) return undefined;

	// The turn that paid the session's first prompt may be left on disk, so
	// the trigger reads that prompt from here.
	const { firstPromptTokens } = compactionHistory(left);
	// What its record left out, and every other entry but those held in
	// their place.
	let dropped = 0;
	for (const entry of left) {
		if (!standsIn(entry)) dropped++;
		else if (entry.id === prior?.recordId) dropped += prior.dropped;
	}
	const minted = new Set<string>();
	// What the record carries is read from the latest record on the branch,
	// a lookalike included, as a whole open of the log reads it, so the view
	// and the whole log carry the same spend and values.
	const record: RolloverRecord = {
		parentSession: file,
		parentLeaf: before.id,
		dropped,
		carried: {
			...rolledFrom(left)?.carried,
			[SPEND_CARRY]: { spend: spentOnBranch(left) },
			...(firstPromptTokens === null
				? {}
				: { [FIRST_PROMPT_CARRY]: { firstPromptTokens } }),
		},
	};
	const usage = usageLeftOut(manager.fileEntries, keptIds).map(
		(spent): Entry => ({
			type: "usage",
			id: freshId(taken, minted, prior?.standIns),
			parentId: null,
			timestamp: before.timestamp,
			kind: "kept-history",
			...spent,
			note: "turns this conversation keeps on disk",
		}),
	);
	const recordEntry: Entry = {
		type: "custom",
		id: freshId(taken, minted, prior?.standIns),
		parentId: null,
		timestamp: before.timestamp,
		customType: ROLLOVER_RECORD,
		data: record,
	};
	const standIns = [...usage, recordEntry];
	// When the state kept ends with the entry before the run, the record
	// goes first, so that entry stays the run's parent.
	const ordered = whole(
		beforeHeld
			? [...standIns, ...state, ...run, ...kept]
			: [...state, ...standIns, ...run, ...kept],
	);
	const chained: Entry[] = [];
	// A branch that ends at a parent the log lost says so by its first
	// entry, and the view's first says the same, so whatever reads a
	// torn log by that still does (rollover-workflow's broken-chain.ts).
	const lost = branch[0]?.parentId;
	let parentId: string | null = typeof lost === "string" ? lost : null;
	for (const entry of ordered) {
		chained.push(entry.parentId === parentId ? entry : { ...entry, parentId });
		parentId = entry.id;
	}
	// Past the first kept entry the view drops what points at entries left
	// out; a fork writes labels afresh, but anything else dropped between a
	// user message and its parent would be missing from a fork from it.
	const onBranch = new Map(branch.map((entry) => [entry.id, entry]));
	for (const entry of chained) {
		if (!isUserMessage(entry)) continue;
		let parent = onBranch.get(entry.id)?.parentId ?? null;
		while (parent !== entry.parentId) {
			const between = parent === null ? undefined : onBranch.get(parent);
			if (between?.type !== "label")
				throw new Error(
					`a ${between?.type ?? "missing"} entry it would leave out sits before kept message ${entry.id}, so a fork from that message would lose it`,
				);
			parent = between.parentId;
		}
	}

	// The context of an entry from before the last compaction starts at the
	// root, and the state before the first kept entry hangs off a false
	// parent: only from the compaction on does the view build what the
	// whole log builds.
	let compaction = branch.length - 1;
	while (compaction >= 0 && branch[compaction]?.type !== "compaction")
		compaction--;
	const live = new Set(branch.slice(compaction).map((entry) => entry.id));
	const dated = new Set(
		chained.map((entry) => entry.id).filter((id) => !live.has(id)),
	);
	const onDisk = messagesLeftOut(manager.fileEntries, keptIds);
	return {
		entries: [header, ...chained],
		dated,
		left: prior ? leftAgain(prior.left, onDisk) : onDisk,
		standIns: minted,
		recordId: recordEntry.id,
		dropped,
		leftBehind,
	};
}

/**
 * What a view taken again leaves on disk: what it left before, `prior`,
 * with the messages it held and now leaves out, `now`, counted too, and
 * every user message `prior` did not list, those it held since, after
 * them in the log's order.
 */
function leftAgain(prior: LeftOut, now: LeftOut): LeftOut {
	const listed = new Set(prior.forks.map((point) => point.entryId));
	return {
		userMessages: prior.userMessages + now.userMessages,
		assistantMessages: prior.assistantMessages + now.assistantMessages,
		toolCalls: prior.toolCalls + now.toolCalls,
		toolResults: prior.toolResults + now.toolResults,
		totalMessages: prior.totalMessages + now.totalMessages,
		forks: [
			...prior.forks,
			...now.forks.filter((point) => !listed.has(point.entryId)),
		],
	};
}

/** Whether `entry` is a rollover record. */
function isRolloverRecord(entry: Entry): boolean {
	return entry.type === "custom" && entry.customType === ROLLOVER_RECORD;
}

/**
 * The messages of `entries` not in `kept`, on any branch, counted as pi's
 * `getSessionStats` counts them, and every user message with text of the
 * log, as pi's `getUserMessagesForForking` lists them from a whole open.
 */
function messagesLeftOut(
	entries: readonly unknown[],
	kept: ReadonlySet<string>,
): LeftOut {
	const forks: ForkPoint[] = [];
	const left = {
		userMessages: 0,
		assistantMessages: 0,
		toolCalls: 0,
		toolResults: 0,
		totalMessages: 0,
		forks,
	};
	for (const entry of entries) {
		if (!isRecord(entry) || entry.type !== "message") continue;
		if (typeof entry.id !== "string") continue;
		const point = forkPointOf(entry.id, entry.message);
		if (point) forks.push(point);
		if (kept.has(entry.id)) continue;
		left.totalMessages++;
		const message = isRecord(entry.message) ? entry.message : {};
		if (message.role === "user") left.userMessages++;
		else if (message.role === "toolResult") left.toolResults++;
		else if (message.role === "assistant") {
			left.assistantMessages++;
			if (Array.isArray(message.content))
				left.toolCalls += message.content.filter(
					(part) => isRecord(part) && part.type === "toolCall",
				).length;
		}
	}
	return left;
}

/** The fork point entry `id` is, when its message is a user's with text. */
function forkPointOf(id: string, message: unknown): ForkPoint | undefined {
	if (!isRecord(message) || message.role !== "user") return;
	const text = contentText(message.content);
	return text ? { entryId: id, text } : undefined;
}

/**
 * Have `manager` hold `held`, every id its file holds still taken. What
 * the view holds in place of what it leaves out is never written, so its
 * ids are held rather than taken: once a later view leaves them out, no
 * entry has them, and looking one up reads nothing.
 */
function install(
	manager: HeldManager,
	file: string,
	held: Held,
	report: Report,
): void {
	const taken = new Set(manager.byId.keys());
	for (const entry of held.entries) {
		const id = (entry as { id?: unknown }).id;
		if (typeof id === "string" && !held.standIns.has(id)) taken.add(id);
	}
	manager.fileEntries = held.entries;
	manager._buildIndex();
	manager.byId = new TakenIds(manager.byId, taken);
	guard(manager, file, held, taken, report);
}

/**
 * Put back pi's own full open after the view failed to install: the
 * `entries` it opened with, or when those fail to index, the file read
 * whole again.
 */
function restore(
	manager: HeldManager,
	entries: unknown[],
	leaf: string | null,
	file: string,
	report: Report,
): void {
	release(manager);
	try {
		manager.fileEntries = entries;
		manager._buildIndex();
		manager.leafId = leaf;
		return;
	} catch (error) {
		report(error);
	}
	try {
		readBack(manager, file, (path) => manager.setSessionFile(path));
		// pi's open leaves its leaf on the file's last entry; one moved
		// elsewhere stays where it was moved.
		if (leaf === null || manager.byId.has(leaf)) manager.leafId = leaf;
	} catch (reread) {
		// The log is gone, now another conversation's, or fails pi's own open
		// as it would have failed pi's: the conversation goes on as itself,
		// with the entries pi opened it with, indexed again over whatever
		// the read put in their place.
		report(reread);
		manager.fileEntries = entries;
		try {
			manager._buildIndex();
		} catch (again) {
			report(again);
		}
		manager.leafId = leaf;
	}
}

/**
 * Read `file` whole into `manager` through pi's `open` of it, refusing a
 * file that is gone, emptied or now holds another conversation, where
 * pi's open would start a new conversation, write a new one's header
 * into the file, or take on the other. A refused or failed read leaves
 * `manager` naming its own conversation and file.
 */
function readBack(
	manager: HeldManager,
	file: string,
	open: (file: string) => void,
): void {
	const { sessionId, sessionFile, flushed } = manager;
	try {
		if (!existsSync(file))
			throw new Error(`${file} is gone, so its whole log can't be read back`);
		if (statSync(file).size === 0)
			throw new Error(`${file} is empty, so its whole log can't be read back`);
		open(file);
		const now = manager.getSessionId();
		if (now !== sessionId)
			throw new Error(
				`${file} now holds conversation ${now}, not ${sessionId}`,
			);
	} catch (error) {
		Object.assign(manager, { sessionId, sessionFile, flushed });
		throw error;
	}
}

/**
 * The held entries by id, answering every id the file holds as taken, so
 * pi's id choice never repeats one; reads and walks see only what is held.
 */
class TakenIds<V> extends Map<string, V> {
	private readonly taken: Set<string>;
	constructor(held: Map<string, V>, taken: Set<string>) {
		super(held);
		this.taken = taken;
	}
	override has(id: string): boolean {
		return super.has(id) || this.taken.has(id);
	}
}

/** Answer the methods that need the whole log with the whole log. */
function guard(
	manager: HeldManager,
	file: string,
	held: Held,
	taken: Set<string>,
	report: Report,
): void {
	// What it holds now, taken again at each compaction it appends.
	let current = held;
	leftOutBy.set(manager, current.left);
	const own = manager as unknown as Record<string, unknown>;
	// pi's own, taken before the view answers in their place, so no guard
	// ever reaches itself, whatever has become of the view by then.
	const pi = {
		getEntry: manager.getEntry,
		getTree: manager.getTree,
		branch: manager.branch,
		branchWithSummary: manager.branchWithSummary,
		createBranchedSession: manager.createBranchedSession,
		_rewriteFile: manager._rewriteFile,
		setSessionFile: manager.setSessionFile,
		newSession: manager.newSession,
		appendCompaction: manager.appendCompaction,
	};
	/** Whether the view itself holds `id`, apart from the ids only taken. */
	const holds = (id: string): boolean =>
		Map.prototype.has.call(manager.byId, id);
	/** Whether the view answers for `id` as the whole log would. */
	const answers = (id: string | null): boolean =>
		id === null || (holds(id) && !current.dated.has(id));
	let holding = true;
	const whole = (why: string): void => {
		if (!holding) return;
		const leaf = manager.leafId;
		const entries = manager.fileEntries;
		const { sessionId } = manager;
		holding = false;
		release(manager);
		try {
			readBack(manager, file, (path) => pi.setSessionFile.call(manager, path));
		} catch (error) {
			manager.fileEntries = entries;
			try {
				manager._buildIndex();
			} catch (again) {
				// The guard goes back on regardless, so no rewrite puts the
				// view over the log; what failed is said.
				report(again);
			}
			manager.byId = new TakenIds(manager.byId, taken);
			manager.leafId = leaf;
			guard(manager, file, current, taken, report);
			throw error;
		}
		// pi's open leaves its leaf on the file's last entry; a reset leaf
		// stays reset and a moved one stays where it was moved.
		if (leaf === null || manager.byId.has(leaf)) manager.leafId = leaf;
		report(
			`Read conversation ${sessionId}'s whole log back into memory to ${why}; it holds it all until it next opens`,
		);
	};
	const letGo = (): void => {
		holding = false;
		release(manager);
	};
	// The view taken again over what it holds, leaving out what the
	// compaction pi just appended does, or what is now said to stay
	// behind, `what`; held as it was when that fails.
	const retake = (what: string): void => {
		const entries = manager.fileEntries;
		const leaf = manager.leafId;
		// pi indexes what it appends without taking its id, so what was
		// appended since the open stays taken once the view leaves it out;
		// what the view held in place of what it left out was never written,
		// so it is not.
		for (const id of manager.byId.keys())
			if (!current.standIns.has(id)) taken.add(id);
		try {
			const next = heldEntries(
				manager,
				file,
				(held) => [...held],
				taken,
				current,
			);
			if (!next) return;
			manager.fileEntries = next.entries;
			manager._buildIndex();
			manager.byId = new TakenIds(manager.byId, taken);
			manager.leafId = leaf;
			current = next;
			leftOutBy.set(manager, next.left);
		} catch (error) {
			const why = error instanceof Error ? error.message : String(error);
			report(
				new Error(
					`Conversation ${manager.sessionId}'s kept history couldn't leave out ${what}, so it holds that until its next compaction or retake: ${why}`,
					{ cause: error },
				),
			);
			manager.fileEntries = entries;
			try {
				manager._buildIndex();
			} catch (again) {
				// What it held is held again regardless; what failed is said.
				report(again);
			}
			manager.byId = new TakenIds(manager.byId, taken);
			manager.leafId = leaf;
		}
	};
	own.appendCompaction = (...rest: unknown[]) => {
		const id = pi.appendCompaction.call(manager, ...rest);
		if (holding) retake("what its new compaction did");
		return id;
	};
	// Letting go deletes this, so it runs only while the view is held.
	retakes.set(manager, (leftBehind) => {
		const more = [...leftBehind].filter(
			(type) => !current.leftBehind.has(type),
		);
		if (more.length > 0)
			retake(`the ${more.join(", ")} records its extensions leave behind`);
	});
	own.getEntry = (id: string) => {
		const entry = manager.byId.get(id);
		if (entry !== undefined || !taken.has(id)) return entry;
		whole(`look up entry ${id}`);
		return pi.getEntry.call(manager, id);
	};
	own.getTree = () => {
		whole("show its tree");
		return pi.getTree.call(manager);
	};
	own.branch = (id: string) => {
		if (!answers(id)) whole(`branch to entry ${id}`);
		return pi.branch.call(manager, id);
	};
	own.branchWithSummary = (id: string | null, ...rest: unknown[]) => {
		if (!answers(id)) whole(`branch to entry ${id}`);
		return pi.branchWithSummary.call(manager, id, ...rest);
	};
	own.createBranchedSession = (leafId: string) => {
		whole("fork it");
		return pi.createBranchedSession.call(manager, leafId);
	};
	own._rewriteFile = () => {
		whole("rewrite its file");
		return pi._rewriteFile.call(manager);
	};
	own.setSessionFile = (path: string) => {
		letGo();
		return pi.setSessionFile.call(manager, path);
	};
	own.newSession = (...rest: unknown[]) => {
		letGo();
		return pi.newSession.call(manager, ...rest);
	};
}

/** Let go of the view's methods and taken ids, back to pi's own. */
function release(manager: HeldManager): void {
	leftOutBy.delete(manager);
	retakes.delete(manager);
	const own = manager as unknown as Record<string, unknown>;
	for (const name of GUARDED) delete own[name];
	if (manager.byId instanceof TakenIds) manager.byId = new Map(manager.byId);
}

/** A token and cost count as pi records one; only the fields its totals read. */
interface Usage {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	totalTokens: number;
	cacheWrite1h?: number;
	reasoning?: number;
	cost: {
		input: number;
		output: number;
		cacheRead: number;
		cacheWrite: number;
		total: number;
	};
}

/** The usage of entries left out of the view, under the name pi totals it by. */
interface LeftUsage {
	readonly provider: string;
	readonly model: string;
	readonly usage: Usage;
}

/**
 * The usage of every entry of `entries` not in `kept`, on any branch,
 * summed by the provider and model pi's footer and /session group it
 * under (`usage-totals.js`), tool and summary usage under its own.
 */
function usageLeftOut(
	entries: readonly unknown[],
	kept: ReadonlySet<string>,
): LeftUsage[] {
	const sums = new Map<string, LeftUsage>();
	for (const entry of entries) {
		const e = entry as Partial<Entry> & Record<string, unknown>;
		if (e.type === "session" || typeof e.id !== "string" || kept.has(e.id))
			continue;
		const counted = usageOf(e);
		if (!counted) continue;
		const key = `${counted.provider}/${counted.model}`;
		const sum = sums.get(key);
		if (sum) addUsage(sum.usage, counted.usage);
		else
			sums.set(key, { ...counted, usage: addUsage(noUsage(), counted.usage) });
	}
	return [...sums.values()];
}

/** The usage pi's totals read from `entry`, and whose it is. */
function usageOf(entry: Record<string, unknown>): LeftUsage | undefined {
	const message = entry.message as Record<string, unknown> | undefined;
	if (entry.type === "message" && message?.role === "assistant") {
		const model = message.responseModel ?? message.model;
		return counted(String(message.provider), String(model), message.usage);
	}
	if (entry.type === "usage")
		return counted(String(entry.provider), String(entry.model), entry.usage);
	if (entry.type === "message" && message?.role === "toolResult")
		return counted("Tools", "summaries", message.usage);
	if (entry.type === "branch_summary" || entry.type === "compaction")
		return counted("Tools", "summaries", entry.usage);
	return undefined;
}

/** `usage` under `provider` and `model`, when it is a usage at all. */
function counted(
	provider: string,
	model: string,
	usage: unknown,
): LeftUsage | undefined {
	if (typeof usage !== "object" || usage === null) return undefined;
	return { provider, model, usage: usage as Usage };
}

/** A usage of nothing. */
function noUsage(): Usage {
	return {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 0,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
	};
}

/** Add `more` into `sum`, answering `sum`. */
function addUsage(sum: Usage, more: Partial<Usage>): Usage {
	const n = (value: unknown): number =>
		typeof value === "number" && Number.isFinite(value) ? value : 0;
	sum.input += n(more.input);
	sum.output += n(more.output);
	sum.cacheRead += n(more.cacheRead);
	sum.cacheWrite += n(more.cacheWrite);
	sum.totalTokens += n(more.totalTokens);
	if (more.cacheWrite1h !== undefined)
		sum.cacheWrite1h = n(sum.cacheWrite1h) + n(more.cacheWrite1h);
	if (more.reasoning !== undefined)
		sum.reasoning = n(sum.reasoning) + n(more.reasoning);
	const cost = more.cost;
	sum.cost.input += n(cost?.input);
	sum.cost.output += n(cost?.output);
	sum.cost.cacheRead += n(cost?.cacheRead);
	sum.cost.cacheWrite += n(cost?.cacheWrite);
	sum.cost.total += n(cost?.total);
	return sum;
}

/** Whether `entry` is a user's message, which pi forks from at its parent. */
function isUserMessage(entry: Entry | undefined): boolean {
	return (
		entry?.type === "message" &&
		isRecord(entry.message) &&
		entry.message.role === "user"
	);
}

/** Whether `entry` is a log's header line. */
function isHeader(entry: unknown): boolean {
	return (
		typeof entry === "object" &&
		entry !== null &&
		(entry as { type?: unknown }).type === "session"
	);
}

/**
 * An id in pi's eight-hex form that none of `taken`, `held` and `minted`
 * has, added to `minted`.
 */
function freshId(
	taken: ReadonlySet<string>,
	minted: Set<string>,
	held: ReadonlySet<string> = new Set(),
): string {
	for (;;) {
		const id = randomBytes(4).toString("hex");
		if (!taken.has(id) && !held.has(id) && !minted.has(id)) {
			minted.add(id);
			return id;
		}
	}
}
