/**
 * Waiting: what a quest has waiting on its person, kept where the
 * desktop's launcher reads it.
 *
 * Each quest keeps one file, `<folder>/<ADDRESS>.json`, so no session
 * writes another's and none waits on its orchestrator to relay it. The
 * launcher (core.nix's Steward.qml) reads every file in the folder for
 * its Waiting on you, and raises a notice for an item that is ready.
 * The shape is the one `mission-wait` wrote by hand from a shell
 * (core.nix, modules/mission/wait.sh): the quest, when it changed, and
 * its items, each with an id, what it is, why it waits, how many
 * minutes it takes, when, the window it is done in, its quest, and
 * whether he can do it now. The file outlives the session that wrote
 * it, so what waits on him is not lost when a session ends. Presence
 * says none of it: the session carries on while he does it, so it is
 * free to answer, and the launcher already shows the file.
 *
 * Each file is written whole under a temporary name beside it and
 * renamed in, so a reader never sees half of one, and a file left with
 * no items is removed.
 *
 * Nobody keeps the list by hand (Joel, 30 October: "shouldn't that be
 * something more automatic"). Each item says how it will be known done,
 * and when ready: a check to run, a signal such as a boot or a switch,
 * or the person saying so where nothing else can tell. A daemon of the
 * desktop's runs the checks and hears the signals, and writes its
 * verdicts to `verdicts.json` in a folder of its own beside this one,
 * `verdicts`, which the fence keeps read-only. The `verdicts.json` it
 * also writes beside that folder is never read, since anything running
 * as the account may write it. From its own folder's file
 * the session's side settles an item done and marks one ready.
 * An item written before this says nothing of how, and is read as the
 * person's to say.
 */

import {
	lstatSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	type Stats,
	writeFileSync,
} from "node:fs";
import { lstat, readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { isRecord } from "../internal/record.ts";
import { questAddress } from "./address.ts";

/** The version of a quest's file this writes. */
export const WAITING_VERSION = 2;

/**
 * How an item will be known done, or ready: a command that succeeds
 * once it is, a signal the desktop hears, or the person saying so.
 */
export type Knowing =
	| { readonly check: string }
	| { readonly signal: string }
	| { readonly by: "person" };

/** Where it is done. */
export interface Where {
	/** The machine, by name. */
	readonly machine?: string;
	/** The window, by its exact title. */
	readonly window?: string;
}

/** The session that raised an item. */
export interface Owner {
	readonly session: string;
	readonly address: string;
	/**
	 * "strict" when the session runs its commands fenced (PI_SANDBOX), so
	 * the desktop's daemon, which runs an item's check as the person,
	 * refuses its check rather than let it out of the fence. "none"
	 * otherwise; left out by sessions from before it was said.
	 */
	readonly sandbox?: "strict" | "none";
	/**
	 * "ended" once the session ended with the item still waiting, so the
	 * launcher says so rather than send the person into a session that's
	 * gone (Joel, 8 November: "so far past what i'm being asked that i
	 * don't know if it is still relevant"). Left out while it runs, and
	 * taken away when it starts again.
	 */
	readonly state?: "ended";
}

/**
 * The signals an item may wait on: a boot, a switch (any, or to a core
 * commit), a sign-in to a service, a device seen, a file written.
 */
const SIGNAL =
	/^(?:boot|switch(?::[0-9a-f]{7,40})?|signin:[a-z0-9-]+|device:[a-z0-9-]+|file:\/\S+)$/;

/** Whether `signal` is one an item may wait on. */
export function isSignal(signal: string): boolean {
	return SIGNAL.test(signal);
}

/** What an item written before items said how is read as. */
const BY_PERSON: Knowing = { by: "person" };

/** One thing a quest has waiting on its person. */
/**
 * How a session is told that what it raised for the person settled
 * (extensions/mesh-workflow/wait.ts): the turn that says so is the
 * session's own work going on, and is known by this opening.
 */
export const SETTLED_OPENS = "No longer waiting on the person: ";

export interface WaitingItem {
	/** Its own name within the quest, so it can be replaced or settled. */
	readonly id: string;
	/** What he is to do, in a few words. */
	readonly title: string;
	/** Why it waits on him rather than on an agent. */
	readonly why: string;
	/** How many minutes it takes him. */
	readonly minutes: number;
	/** When he can do it, in his words ("now", "tonight", "after 08:00"). */
	readonly when?: string;
	/** The window it is done in, by its exact title, or none, for v 1 readers. */
	readonly window: string | null;
	/** The quest it waits for. */
	readonly quest: string;
	/** Whether he can do it now, which raises a notice. */
	readonly ready: boolean;
	/** How it will be known done. */
	readonly doneWhen: Knowing;
	/** How it will be known ready, when it isn't yet. */
	readonly readyWhen?: Knowing;
	/** The time it is for, if it has one. */
	readonly at?: string;
	/** The time it must be done by, if any. */
	readonly deadline?: string;
	readonly where?: Where;
	/** What he does, step by step, in a few words each. */
	readonly steps?: readonly string[];
	readonly owner?: Owner;
	/** When it was first raised. */
	readonly raisedAt?: string;
	/**
	 * When it was last found still true: said again by its session, or
	 * found ready by the desktop's daemon.
	 */
	readonly checkedAt?: string;
	/**
	 * Set while an item only the person settles was ready but no session
	 * runs on its quest, so it waits later rather than now (see
	 * {@link sweptItems}); a session that takes the quest up makes it
	 * ready again.
	 */
	readonly wasReady?: true;
}

/** What the desktop's daemon found of one item. */
export interface Verdict {
	readonly state: "done" | "ready";
	readonly at: string;
}

/** The folder of every quest's file, where the launcher reads them. */
export function waitingFolder(
	env: Readonly<Record<string, string | undefined>> = process.env,
	home = homedir(),
): string {
	// An empty XDG_STATE_HOME means the default, as the spec says.
	return join(
		env.XDG_STATE_HOME || join(home, ".local", "state"),
		"mission",
		"waiting",
	);
}

/**
 * Where the daemon's verdicts are read: `verdicts.json` in its own
 * folder beside the folder of files, which a fence binds read-only.
 * Never the `verdicts.json` beside that folder, which the daemon also
 * writes for the machine's node: a fenced command can write that one,
 * and reading it settled an item on that command's word. Under a
 * daemon that keeps no folder of its own there are no verdicts.
 */
export function verdictsFile(folder: string): string {
	return join(dirname(folder), "verdicts", "verdicts.json");
}

/**
 * Whether a folder and the file in it are the daemon's own: neither a
 * link, which something else put there and which leads where that may
 * write.
 */
function isOwn(folder: Stats, file: Stats): boolean {
	return folder.isDirectory() && file.isFile();
}

/** The daemon's verdicts, by `<quest>:<id>`, or none while it has none. */
export function verdictsIn(path: string): Map<string, Verdict> {
	try {
		if (!isOwn(lstatSync(dirname(path)), lstatSync(path))) return new Map();
		return verdictsOf(readFileSync(path, "utf8"));
	} catch {
		// No daemon, or a file being replaced: no verdicts yet.
		return new Map();
	}
}

/** The daemon's verdicts, as {@link verdictsIn}, read off the thread. */
export async function verdictsOff(path: string): Promise<Map<string, Verdict>> {
	try {
		const [folder, file] = await Promise.all([
			lstat(dirname(path)),
			lstat(path),
		]);
		if (!isOwn(folder, file)) return new Map();
		return verdictsOf(await readFile(path, "utf8"));
	} catch {
		// No daemon, or a file being replaced: no verdicts yet.
		return new Map();
	}
}

/** The verdicts a file's text holds; it throws on a torn one. */
function verdictsOf(text: string): Map<string, Verdict> {
	const found = new Map<string, Verdict>();
	const read: unknown = JSON.parse(text);
	const items =
		typeof read === "object" && read !== null && "items" in read
			? read.items
			: undefined;
	if (typeof items !== "object" || items === null) return found;
	for (const [key, value] of Object.entries(items)) {
		if (isVerdict(value)) found.set(key, value);
	}
	return found;
}

/**
 * Settle what the daemon found done and mark ready what it found ready,
 * in `quest`'s file. Answers what waits now, and whether it changed.
 */
export function applyVerdicts(
	folder: string,
	quest: string,
	verdicts: ReadonlyMap<string, Verdict>,
	now = new Date(),
): { items: WaitingItem[]; changed: boolean } {
	const found = withVerdicts(quest, waitingOf(folder, quest), verdicts);
	if (found.changed) write(folder, quest, found.items, now);
	return found;
}

/**
 * What `held` would be with the daemon's verdicts applied, and whether
 * they change it, writing nothing: what is done goes, what is ready is
 * marked so.
 */
export function withVerdicts(
	quest: string,
	held: readonly WaitingItem[],
	verdicts: ReadonlyMap<string, Verdict>,
): { items: WaitingItem[]; changed: boolean } {
	let changed = false;
	const items = held.flatMap((one): WaitingItem[] => {
		const verdict = verdicts.get(`${quest}:${one.id}`);
		if (verdict?.state === "done") {
			changed = true;
			return [];
		}
		if (verdict?.state === "ready") {
			const checkedAt = laterOf(one.checkedAt, verdict.at);
			if (!one.ready || checkedAt !== one.checkedAt) {
				changed = true;
				return [{ ...one, ready: true, ...(checkedAt ? { checkedAt } : {}) }];
			}
		}
		return [one];
	});
	return { items, changed };
}

/** The later of two ISO times, either of which may be missing. */
function laterOf(
	a: string | undefined,
	b: string | undefined,
): string | undefined {
	if (!b || Number.isNaN(Date.parse(b))) return a;
	if (!a || Number.isNaN(Date.parse(a))) return b;
	return Date.parse(b) > Date.parse(a) ? b : a;
}

/**
 * Say, in `quest`'s file, whether `session` runs for each item it
 * raised: "ended" as it ends, nothing as it starts again. Answers
 * whether anything changed.
 */
export function markOwner(
	folder: string,
	quest: string,
	session: string,
	ended: boolean,
	now = new Date(),
): boolean {
	const held = waitingOf(folder, quest);
	let changed = false;
	const items = held.map((one): WaitingItem => {
		if (one.owner?.session !== session) return one;
		if (ended === (one.owner.state === "ended")) return one;
		changed = true;
		const { state: _was, ...owner } = one.owner;
		return { ...one, owner: ended ? { ...owner, state: "ended" } : owner };
	});
	if (changed) write(folder, quest, items, now);
	return changed;
}

/**
 * Take up, for `owner`, what `quest` has waiting whose session ended or
 * that names none, since a session that takes up a quest carries on its
 * asks: a rollover or a new session on the quest left them reading
 * "session ended" for good (2RCBOJ, 11 November: four of them on For
 * You). An item another running session raised stays that session's.
 * Answers whether anything changed.
 */
export function claimEnded(
	folder: string,
	quest: string,
	owner: Owner,
	now = new Date(),
): boolean {
	const held = waitingOf(folder, quest);
	let changed = false;
	const items = held.map((one): WaitingItem => {
		const taken =
			one.owner && one.owner.state !== "ended"
				? one
				: { ...one, owner: fencedAsEver(one.owner, owner) };
		const readied = readyAgain(taken);
		if (readied !== one) changed = true;
		return readied;
	});
	if (changed) write(folder, quest, items, now);
	return changed;
}

/**
 * `taker` as an item's owner, fenced if the session that raised it was:
 * its check was written inside the fence, and the daemon runs an
 * unfenced owner's check as the person (council 000016, A).
 */
function fencedAsEver(raiser: Owner | undefined, taker: Owner): Owner {
	return raiser?.sandbox === "strict" ? { ...taker, sandbox: "strict" } : taker;
}

/** `one` made ready again, if a sweep put it off for want of a session. */
function readyAgain(one: WaitingItem): WaitingItem {
	if (!one.wasReady) return one;
	const { wasReady: _was, ...rest } = one;
	return { ...rest, ready: true };
}

/** What a sweep knows of a quest's file, beyond the daemon's verdicts. */
export interface SweepJudge {
	/** Whether the quest has concluded or been retired. */
	readonly ended: boolean;
	/** Whether a session that raised an item is gone from the mesh. */
	gone(owner: Owner, raisedAt: string | undefined): boolean;
	/** Whether any session runs on the quest now. */
	readonly carried: boolean;
}

/**
 * What `held`, a quest's items, becomes once swept, writing nothing: an
 * ended quest's go, as do what the daemon found done; what it found
 * ready is marked so; an item whose session is gone says so; and one
 * only the person settles waits later rather than now while no session
 * runs on its quest, since his doing it would reach nobody (Joel, 2
 * December: "we can't have things waiting on me that i can't interact
 * with"). A session on the quest again makes it ready again.
 */
export function sweptItems(
	quest: string,
	held: readonly WaitingItem[],
	verdicts: ReadonlyMap<string, Verdict>,
	judge: SweepJudge,
): { items: WaitingItem[]; changed: boolean } {
	if (judge.ended) return { items: [], changed: held.length > 0 };
	const items = withVerdicts(quest, held, verdicts).items.map((one) =>
		sweptItem(one, judge),
	);
	// Judged by what is left rather than by each step, since a verdict
	// may ready an item the sweep then puts off again as it was stored
	// (council 000016, B): a file nothing changes is never written.
	return { items, changed: JSON.stringify(items) !== JSON.stringify(held) };
}

/** One item as {@link sweptItems} leaves it. */
function sweptItem(one: WaitingItem, judge: SweepJudge): WaitingItem {
	let swept = one;
	const owner = one.owner;
	if (owner && owner.state !== "ended" && judge.gone(owner, one.raisedAt)) {
		swept = { ...swept, owner: { ...owner, state: "ended" } };
	}
	if (judge.carried) return readyAgain(swept);
	if (swept.ready && "by" in swept.doneWhen) {
		swept = { ...swept, ready: false, wasReady: true };
	}
	return swept;
}

/**
 * Sweep `quest`'s file as {@link sweptItems} says, writing it only when
 * that changes it. Answers whether anything changed.
 */
export function sweepWaiting(
	folder: string,
	quest: string,
	verdicts: ReadonlyMap<string, Verdict>,
	judge: SweepJudge,
	now = new Date(),
): boolean {
	const found = sweptItems(quest, waitingOf(folder, quest), verdicts, judge);
	if (found.changed) write(folder, quest, found.items, now);
	return found.changed;
}

/** One quest's file, as {@link everyWaitingOff} reads it. */
interface QuestWaiting {
	readonly quest: string;
	readonly items: readonly WaitingItem[];
}

/**
 * Every quest's file in `folder`, read off the thread, each quest's
 * items oldest first. A file being written, or one torn, is passed
 * over, as are those beginning with a dot, which are a writer's own.
 */
export async function everyWaitingOff(folder: string): Promise<QuestWaiting[]> {
	const names = await readdir(folder).catch((error: unknown) => {
		if (isRecord(error) && error.code === "ENOENT") return [];
		throw error;
	});
	const read = await Promise.all(
		names
			.filter((name) => name.endsWith(".json") && !name.startsWith("."))
			.map(async (name): Promise<QuestWaiting | undefined> => {
				try {
					const text = await readFile(join(folder, name), "utf8");
					const quest = questOf(text);
					return quest ? { quest, items: itemsOf(text) } : undefined;
				} catch {
					// Being replaced, or torn: read again at the next sweep.
					return undefined;
				}
			}),
	);
	return read.filter((one) => one !== undefined);
}

/** The quest a file's text names, if it names one. */
function questOf(text: string): string | undefined {
	const read: unknown = JSON.parse(text);
	return isRecord(read) && typeof read.quest === "string" && read.quest !== ""
		? read.quest
		: undefined;
}

/** Remove what `quest` has waiting, as the quest ends. */
export function clearWaiting(folder: string, quest: string): void {
	rmSync(waitingFile(folder, quest), { force: true });
}

/** A quest's file, as the launcher reads it. */
interface WaitingFile {
	readonly v: typeof WAITING_VERSION;
	readonly updated: string;
	readonly quest: string;
	readonly items: readonly WaitingItem[];
}

/** The file a quest's items are kept in. */
export function waitingFile(folder: string, quest: string): string {
	return join(folder, `${questAddress(quest)}.json`);
}

/** What a quest has waiting now, oldest first. */
export function waitingOf(folder: string, quest: string): WaitingItem[] {
	try {
		return itemsOf(readFileSync(waitingFile(folder, quest), "utf8"));
	} catch {
		// No file, or one being replaced: nothing waits.
		return [];
	}
}

/**
 * What a quest has waiting now, as {@link waitingOf}, read off the
 * thread: a host's settle clock reads it each minute for every
 * conversation that raised something. Only no file means nothing
 * waits; it throws on one it can't read or parse, since a clock told
 * nothing waits would tell its session the person had settled it all.
 */
export async function waitingOff(
	folder: string,
	quest: string,
): Promise<WaitingItem[]> {
	const text = await readFile(waitingFile(folder, quest), "utf8").catch(
		(error: unknown) => {
			if (isRecord(error) && error.code === "ENOENT") return undefined;
			throw error;
		},
	);
	return text === undefined ? [] : itemsOf(text);
}

/** The items a quest's file's text holds; it throws on a torn one. */
function itemsOf(text: string): WaitingItem[] {
	const read: unknown = JSON.parse(text);
	const items =
		typeof read === "object" && read !== null && "items" in read
			? read.items
			: undefined;
	return Array.isArray(items)
		? items.filter(isWaitingItem).map((one) => ({
				...one,
				doneWhen: one.doneWhen ?? BY_PERSON,
			}))
		: [];
}

/**
 * Say an item waits, in place of any with its id, so saying it again
 * with `ready` says it has become ready. Answers what waits now.
 */
export function addWaiting(
	folder: string,
	item: WaitingItem,
	now = new Date(),
): WaitingItem[] {
	const held = waitingOf(folder, item.quest);
	const items = held.some((one) => one.id === item.id)
		? held.map((one) => (one.id === item.id ? item : one))
		: [...held, item];
	write(folder, item.quest, items, now);
	return items;
}

/** Say an item no longer waits. Answers what waits now. */
export function settleWaiting(
	folder: string,
	quest: string,
	id: string,
	now = new Date(),
): WaitingItem[] {
	const items = waitingOf(folder, quest).filter((one) => one.id !== id);
	write(folder, quest, items, now);
	return items;
}

function write(
	folder: string,
	quest: string,
	items: readonly WaitingItem[],
	now: Date,
): void {
	const path = waitingFile(folder, quest);
	if (items.length === 0) {
		rmSync(path, { force: true });
		return;
	}
	mkdirSync(folder, { recursive: true });
	const file: WaitingFile = {
		v: WAITING_VERSION,
		updated: now.toISOString(),
		quest,
		items,
	};
	const temporary = join(
		folder,
		`.${questAddress(quest)}.${process.pid}.${now.getTime()}.tmp`,
	);
	writeFileSync(temporary, JSON.stringify(file, null, 2));
	renameSync(temporary, path);
}

/**
 * An item as a file holds it. One written before items said how they
 * are known done has no `doneWhen`, and {@link waitingOf} supplies it.
 */
function isWaitingItem(
	value: unknown,
): value is Omit<WaitingItem, "doneWhen"> & { doneWhen?: Knowing } {
	if (typeof value !== "object" || value === null) return false;
	const one = value as Record<string, unknown>;
	return (
		typeof one.id === "string" &&
		typeof one.title === "string" &&
		typeof one.why === "string" &&
		typeof one.minutes === "number" &&
		(one.when === undefined || typeof one.when === "string") &&
		(one.window === null || typeof one.window === "string") &&
		typeof one.quest === "string" &&
		typeof one.ready === "boolean" &&
		(one.doneWhen === undefined || isKnowing(one.doneWhen))
	);
}

/** Whether `value` says how an item will be known done or ready. */
export function isKnowing(value: unknown): value is Knowing {
	if (typeof value !== "object" || value === null) return false;
	const keys = Object.keys(value);
	if (keys.length !== 1) return false;
	if ("check" in value) {
		return typeof value.check === "string" && value.check.trim() !== "";
	}
	if ("signal" in value) {
		return typeof value.signal === "string" && isSignal(value.signal);
	}
	return "by" in value && value.by === "person";
}

function isVerdict(value: unknown): value is Verdict {
	return (
		typeof value === "object" &&
		value !== null &&
		"state" in value &&
		(value.state === "done" || value.state === "ready") &&
		"at" in value &&
		typeof value.at === "string"
	);
}
