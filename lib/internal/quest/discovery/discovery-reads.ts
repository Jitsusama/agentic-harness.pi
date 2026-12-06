/**
 * What quest discovery reads of the tree, and what it remembers between
 * calls so it reads as little as it can: the tree's signature, each
 * file's content hash under the stat it was taken at, and each README's
 * and document's parsed record under the hash it was parsed from.
 *
 * One memo serves the whole process, however many copies of this module
 * pi has loaded; `discovery.ts` walks the tree through it, and
 * `discovery-seed.ts` fills it from, and leaves it for, the next process.
 */

import { createHash } from "node:crypto";
import {
	type BigIntStats,
	type Dirent,
	lstatSync,
	readdirSync,
	readFileSync,
	statSync,
} from "node:fs";
import { join } from "node:path";
import type { QuestDoc, QuestDocumentDoc } from "../../../quest/types.ts";
import { errnoOf } from "../../files/errno.ts";
import { thisMachine } from "../../machine/machine.ts";
import { isId, prefixOf } from "../creation/id.ts";
import { splitFrontMatter } from "../documents/frontmatter.ts";
import {
	seatKeepsSessions,
	seatSessionsPath,
} from "../sessions/seat-sessions.ts";
import type { JournalMark } from "../write-journal.ts";
import type { DiscoveryResult } from "./discovery.ts";

/**
 * A listed entry as the walk reads it: its name and kind, from a
 * listing here or one a thread sent.
 */
export type Entry = Pick<
	Dirent,
	"name" | "isDirectory" | "isFile" | "isSymbolicLink"
>;

/**
 * What a file's stamp is taken from: its stat, and when that was taken
 * when it wasn't just now, as for a stat a thread took.
 */
export type StatOf = Pick<
	BigIntStats,
	"size" | "mtimeNs" | "ctimeNs" | "ino"
> & {
	readonly at?: bigint;
};

/**
 * What one discovery call has read from disk. The signature pass fills
 * it on the way to a cache miss and the walk reuses it, so a cold call
 * reads each file and lists each directory once rather than twice.
 */
export interface Pass {
	bytes: Map<string, Buffer>;
	listings: Map<string, Entry[] | undefined>;
	/** Each file's content hash, as the signature pass found it. */
	hashes: Map<string, string>;
	/** Files a signing off the thread found missing or unreadable. */
	absent: Set<string>;
	/** Each folder's real path, as a signing off the thread resolved it. */
	reals: Map<string, string | undefined>;
	/**
	 * Each quest folder's stamp with its README's, taken off the thread
	 * before the folder was listed, for a folder the walk finds unready.
	 */
	pending: Map<string, string | undefined>;
	/** Every file the walk parsed or reused, so the memo keeps no others. */
	parsed: Set<string>;
	/** How many files the walk had to parse, reusing no record. */
	parses: number;
}

/** A pass that has read nothing yet. */
export function newPass(): Pass {
	return {
		bytes: new Map(),
		listings: new Map(),
		hashes: new Map(),
		absent: new Set(),
		reals: new Map(),
		pending: new Map(),
		parsed: new Set(),
		parses: 0,
	};
}

/**
 * Maximum directory depth the walk follows. A quest tree
 * with depth past this is almost certainly a symlink loop
 * or accidental nesting; we stop and log an error rather
 * than wedge every quest action.
 */
export const MAX_WALK_DEPTH = 16;

/** The kind subdirectories a quest's documents live in. */
export const CANONICAL_DOCUMENT_DIRS = [
	"plans",
	"research",
	"briefs",
	"reports",
] as const;

/**
 * How a quests root that won't list stands. "gone" when nothing is at
 * it nor along it, as a fresh data folder's root is before its first
 * quest (an empty store); "unreadable" when something is: a dangling
 * link, a file, a folder that can't be listed, a file where a folder
 * above should be, or a folder above that can't be searched (a fault).
 */
export function unlistedRoot(path: string): "gone" | "unreadable" {
	try {
		lstatSync(path);
		return "unreadable";
	} catch (error) {
		return errnoOf(error) === "ENOENT" ? "gone" : "unreadable";
	}
}

/** A directory's listing, read once a pass, or undefined when it has none. */
export function readEntries(path: string, pass: Pass): Entry[] | undefined {
	if (pass.listings.has(path)) return pass.listings.get(path);
	let entries: Entry[] | undefined;
	try {
		entries = readdirSync(path, { withFileTypes: true });
	} catch {
		entries = undefined;
	}
	pass.listings.set(path, entries);
	return entries;
}

/**
 * A quest's kind subdirectory listing, or undefined when the quest has
 * none. Most quests have one or two of the four, so asking the quest's
 * own listing first spares a failed readdir for each one missing.
 */
export function kindEntries(
	questDir: string,
	subdir: string,
	pass: Pass,
): Entry[] | undefined {
	const present = readEntries(questDir, pass)?.some(
		(e) => e.name === subdir && (e.isDirectory() || e.isSymbolicLink()),
	);
	return present ? readEntries(join(questDir, subdir), pass) : undefined;
}

/**
 * A parsed record as the index keeps it: its front matter and title
 * copied out of the file's text, and its body read from the file each
 * time it is asked for.
 *
 * Holding every body kept 45 million characters of quest prose in
 * every pi process, 73 MB of a 73 MB index, and a title or field that
 * V8 had cut out of a file's text kept the whole text alive besides.
 * Only lookups, `find`, `links` and `show` read bodies, never a
 * per-turn path, and reading all 733 READMEs' bodies takes 11 ms, so
 * the index keeps what every call asks for (20 MB, from 73) and leaves
 * prose on disk.
 * A body read later can be newer than the front matter beside it,
 * which the next walk's signature catches.
 *
 * Callers name D: TypeScript 5, which consumers still check this
 * with, can't infer it through Pick and widens it to the union.
 */
export function kept<D extends QuestDoc | QuestDocumentDoc>(
	doc: Pick<D, "frontMatter" | "title">,
	path: string,
): D {
	const copied = structuredClone({
		frontMatter: doc.frontMatter,
		title: doc.title,
	});
	const lean = { frontMatter: copied.frontMatter, title: copied.title };
	Object.defineProperty(lean, "body", {
		enumerable: true,
		get: () => {
			try {
				// Both parsers take the body as the split leaves it, so the
				// front matter need not be parsed again to find it.
				return splitFrontMatter(readFileSync(path, "utf8"))?.body ?? "";
			} catch {
				// Gone since the walk: the next walk drops the record too.
				return "";
			}
		},
	});
	return lean as D;
}

/**
 * A root's last walk, and the signature of the tree it walked, with
 * what a host needs to answer from it without signing again: when the
 * signing began, the writes this process had made by then, and the
 * settled stats of the root and of each quest folder it found with no
 * README, undefined for one changed too lately to vouch. A host reads
 * quests one by one into it between signings, so it keeps what the
 * root listed, to see what a change to the root made or removed, and
 * when each quest read so was read, so a signing begun before then
 * reads that quest again rather than answering an older copy.
 */
export interface CacheSlot {
	signature: string;
	result: DiscoveryResult;
	signedAt: number;
	writes: number;
	rootStamp: string | undefined;
	pending: ReadonlyMap<string, string | undefined>;
	/** Each name the root listed, with its kind (`kindOf`). */
	rootNames: ReadonlyMap<string, string> | undefined;
	/** Each quest folder read on its own since the signing, and when. */
	read: ReadonlyMap<string, number>;
	/**
	 * How far the account's journal of quest writes is read into the
	 * walk (`write-journal.ts`): where it stood as the signing began, then
	 * on from each read since. Undefined where there is no journal.
	 */
	journal: JournalMark | undefined;
}

/** A root entry's kind, as a slot keeps it: link, folder or file. */
export function kindOf(
	entry: Pick<Dirent, "isDirectory" | "isSymbolicLink">,
): string {
	if (entry.isSymbolicLink()) return "l";
	return entry.isDirectory() ? "d" : "f";
}

/** A file's content hash, and the stat it was taken under. */
interface Stamp {
	stat: string;
	hash: string;
}

/** A file's kept record, and the hash of the text it was parsed from. */
export interface Parsed<D> {
	readonly hash: string;
	readonly doc: D;
}

/** What discovery remembers between calls, for the whole process. */
interface Memo {
	cache: Map<string, CacheSlot>;
	stamps: Map<string, Stamp>;
	readmes: Map<string, Parsed<QuestDoc>>;
	documents: Map<string, Parsed<QuestDocumentDoc>>;
	/** The roots this memo has taken a seed for, so each is read once. */
	seeded: Set<string>;
	/** Each root's signing under way off the thread, at most one. */
	signing: Map<string, Promise<SigningEnd | undefined>>;
}

/**
 * How a signing off the thread ended: its walk kept, dropped for a
 * newer one or failed; or, to one ask, given up on while the walk ran
 * on. Undefined from code that says none.
 */
export type SigningEnd = "kept" | "dropped" | "failed" | "gave up";

/**
 * Where the memo lives: on `globalThis`, never in this module's scope.
 *
 * pi loads each extension through its own module graph and never
 * unloads one, so every extension that imports this file has a copy of
 * it, and every reload adds another set. Kept in module scope, each
 * copy built its own index of every quest and document (72 MB here),
 * and a copy from before a reload kept its index for the life of the
 * process: seven of them, 505 MB, in one session after a night of
 * merges. One slot means one index however many copies there are, and
 * a copy that no longer runs holds nothing.
 */
const MEMO = Symbol.for("agentic-harness.quest-discovery");

type GlobalMemo = Record<symbol, Memo | undefined>;

/** The process's memo, made on first use. Read afresh on every call. */
export function memo(): Memo {
	const global = globalThis as GlobalMemo;
	let found = global[MEMO];
	// A conversation still on code from before signings off the thread
	// may have made the memo; it is shared, so the newer code fills in.
	if (found && !found.signing) found.signing = new Map();
	if (!found) {
		found = {
			cache: new Map(),
			stamps: new Map(),
			readmes: new Map(),
			documents: new Map(),
			seeded: new Set(),
			signing: new Map(),
		};
		global[MEMO] = found;
	}
	return found;
}

/** Let go of the process's memo, so no copy of this module keeps it. */
export function forgetMemo(): void {
	delete (globalThis as GlobalMemo)[MEMO];
}

/**
 * How long a file must have sat unwritten before its stat is trusted to
 * stand for its content. A filesystem with coarse timestamps can give
 * two writes inside one tick the same mtime, and a same-size rewrite
 * would then keep its stat; this is git's racy-index rule. Two seconds
 * covers the coarsest clock in use.
 */
const SETTLED_NS = 2_000_000_000n;

/**
 * A content-sensitive fingerprint of the quest tree. For each
 * quest it hashes the README and every document file, so an edit
 * that keeps the byte size identical (a status flip, a same-length
 * reparent, a date-only stamp) still moves the signature. It also
 * folds in the directory listings of the root and each quest dir,
 * so the layout-drift conditions that drive the discovery `errors`
 * (a stray non-quest entry, a misplaced document at a quest root,
 * a nested quest) move it too. A file whose stat still matches the
 * one its hash was taken under keeps that hash without being read,
 * provided it had settled before the hash was taken, so a warm read
 * of an unchanged tree costs a stat per file rather than its bytes.
 * Whatever it reads lands in `pass` for the walk to reuse.
 */
export function discoverySignature(questsRoot: string, pass: Pass): string {
	const parts: string[] = [];
	const stampContent = (path: string): void => {
		try {
			parts.push(`${path}:${contentHash(path, pass)}`);
		} catch {
			// Missing or unreadable file contributes nothing; its
			// absence is itself a change from a signature that had it.
		}
	};
	const layout = (entries: Entry[]): string =>
		entries
			.map((e) => `${e.name}/${e.isDirectory() ? "d" : "f"}`)
			.sort()
			.join(",");
	const rootEntries = readEntries(questsRoot, pass);
	// Gone and unreadable sign apart, so a root that turns from one to the
	// other is walked again rather than answered from the first.
	if (!rootEntries) return `absent:${unlistedRoot(questsRoot)}`;
	parts.push(`root:${layout(rootEntries)}`);
	// Named once: its node's record is read from disk at each asking.
	const machine = seatKeepsSessions() ? thisMachine() : undefined;
	for (const entry of rootEntries) {
		if (!entry.isDirectory()) continue;
		if (!isId(entry.name) || prefixOf(entry.name) !== "QEST") continue;
		const questDir = join(questsRoot, entry.name);
		const questEntries = readEntries(questDir, pass);
		if (questEntries) parts.push(`${entry.name}:${layout(questEntries)}`);
		stampContent(join(questDir, "README.md"));
		// A room's sessions lie beside the README and are read with it.
		if (machine !== undefined) {
			const seat = seatStamp(seatSessionsPath(questDir, machine));
			if (seat !== undefined) parts.push(seat);
		}
		for (const subdir of CANONICAL_DOCUMENT_DIRS) {
			const scanDir = join(questDir, subdir);
			const docEntries = kindEntries(questDir, subdir, pass);
			if (!docEntries) continue;
			for (const doc of docEntries) {
				if (doc.isFile()) stampContent(join(scanDir, doc.name));
			}
		}
	}
	return parts.sort().join("|");
}

/**
 * Hash a quest's README and documents into `pass` as a signing would,
 * so a walk of the quest alone reuses the record of each whose stat
 * still vouches for it rather than reading and parsing it again.
 */
export function vouchQuestFiles(questDir: string, pass: Pass): void {
	const vouch = (path: string): void => {
		try {
			contentHash(path, pass);
		} catch {
			// Missing or unreadable: the walk finds it so and says why.
		}
	};
	vouch(join(questDir, "README.md"));
	for (const subdir of CANONICAL_DOCUMENT_DIRS) {
		for (const doc of kindEntries(questDir, subdir, pass) ?? []) {
			if (doc.isFile()) vouch(join(questDir, subdir, doc.name));
		}
	}
}

/**
 * A file's content hash: as a signing off the thread found it, else
 * from its stamp when the stat still vouches, else from its bytes.
 */
function contentHash(path: string, pass: Pass): string {
	const found = pass.hashes.get(path);
	if (found !== undefined) return found;
	if (pass.absent.has(path)) throw new Error(`${path} is absent`);
	const st = statSync(path, { bigint: true });
	const vouched = vouchedHash(path, st);
	if (vouched !== undefined) {
		pass.hashes.set(path, vouched);
		return vouched;
	}
	return hashRead(path, st, readFileSync(path), pass);
}

/**
 * What a signature holds of a room's sessions file at `path`: its stat
 * alone, taken without following a link or opening anything, since a
 * fenced command can write a quest's attachments and a pipe planted
 * under the name would hold every signing that read it. Nothing where
 * there is none; what is there and is no regular file signs as that.
 */
function seatStamp(path: string): string | undefined {
	try {
		const st = lstatSync(path, { bigint: true });
		return `${path}:${st.isFile() ? statKey(st) : "no file"}`;
	} catch {
		// None kept: its absence is itself a change from a signature that had it.
		return undefined;
	}
}

/** A file's stat as a stamp keeps it. */
function statKey(st: StatOf): string {
	return `${st.size}:${st.mtimeNs}:${st.ctimeNs}:${st.ino}`;
}

/**
 * A file a signing need not read again, as the memo held it when the
 * signing began: the stat its stamp was taken under and the hash that
 * stamp vouches for. `keep`, for a signing that is kept, puts back the
 * record parsed from that hash should a walk have let it go meanwhile,
 * and answers the hash the walk will find the file's record under: that
 * one, or the hash of a record a walk parsed since. Either way the walk
 * after it needn't read the file on the host's thread.
 */
export interface Skipped {
	readonly stat: string;
	readonly hash: string;
	readonly keep: () => string;
}

/**
 * Each file a signing need not read again: one whose stamp vouches for
 * its hash, and, where the walk `parses` it, whose record was parsed
 * from that hash.
 */
export function skippable(
	parses: (path: string) => boolean,
): Map<string, Skipped> {
	const { stamps, readmes, documents } = memo();
	const skip = new Map<string, Skipped>();
	for (const [path, { stat, hash }] of stamps) {
		const keep = !parses(path)
			? () => hash
			: (keeping(readmes, path, hash) ?? keeping(documents, path, hash));
		if (keep) skip.set(path, { stat, hash, keep });
	}
	return skip;
}

/**
 * What puts back `path`'s record in `table` while no other has taken
 * its place, when the one there now was parsed from `hash`, answering
 * the hash of the record there then.
 */
function keeping<D>(
	table: Map<string, Parsed<D>>,
	path: string,
	hash: string,
): (() => string) | undefined {
	const record = table.get(path);
	if (record?.hash !== hash) return undefined;
	return () => {
		const now = table.get(path);
		if (now) return now.hash;
		table.set(path, record);
		return hash;
	};
}

/** The hash a file's stamp vouches for under this stat, if it does. */
function vouchedHash(path: string, st: StatOf): string | undefined {
	const known = memo().stamps.get(path);
	return known && known.stat === statKey(st) ? known.hash : undefined;
}

/**
 * Hash a file's bytes, read under `st`, into the pass, and stamp it
 * once it has settled so the next signing need not read it.
 */
export function hashRead(
	path: string,
	st: StatOf,
	bytes: Buffer,
	pass: Pass,
): string {
	const { stamps } = memo();
	pass.bytes.set(path, bytes);
	const hash = hashOf(bytes);
	pass.hashes.set(path, hash);
	if (settled(st)) stamps.set(path, { stat: statKey(st), hash });
	else stamps.delete(path);
	return hash;
}

/**
 * Whether a stat was old enough, when it was taken, to stand for what
 * it describes.
 */
export function settled(st: StatOf): boolean {
	const at = st.at ?? BigInt(Date.now()) * NS_PER_MS;
	return at - st.mtimeNs > SETTLED_NS;
}

const NS_PER_MS = 1_000_000n;

function hashOf(bytes: Buffer): string {
	return createHash("sha1").update(bytes).digest("hex");
}

/** A file's record, or its text when that would not parse. */
type Reading<D> = { doc: D } | { text: string };

/**
 * A file's kept record, parsed only when its content is new.
 *
 * Any change anywhere in the tree misses the index, and the walk that
 * follows used to reparse every README and document: about 900 ms over
 * 753 quests, paid by each session on its next call after any other
 * session wrote a journal line. A record whose file's hash is the one
 * it was parsed from is reused, so a rebuild reparses only what
 * changed. A miss hashes the bytes it parses rather than trusting the
 * signature's hash, which a stat may have vouched for. A file that will
 * not parse is not kept, so its error is raised on every walk.
 */
export function parsedOnce<D>(
	path: string,
	pass: Pass,
	table: Map<string, Parsed<D>>,
	parse: (text: string) => D | undefined,
): Reading<D> | undefined {
	const known = table.get(path);
	if (known && known.hash === pass.hashes.get(path)) {
		pass.parsed.add(path);
		return { doc: known.doc };
	}
	// Found missing off the thread: read it again here and it holds the
	// thread for a file that isn't there.
	if (pass.absent.has(path)) return undefined;
	let bytes = pass.bytes.get(path);
	if (!bytes) {
		try {
			bytes = readFileSync(path);
		} catch {
			// Gone or unreadable since the signature pass: the caller
			// treats it as missing, and the next signature differs.
			return undefined;
		}
	}
	const text = bytes.toString("utf8");
	if (!text) return undefined;
	pass.parses += 1;
	const doc = parse(text);
	if (!doc) return { text };
	table.set(path, { hash: hashOf(bytes), doc });
	pass.parsed.add(path);
	return { doc };
}

/** Drop every kept record the last walk neither parsed nor reused. */
export function forgetUnparsed(pass: Pass): void {
	const { readmes, documents } = memo();
	for (const table of [readmes, documents]) {
		for (const path of table.keys()) {
			if (!pass.parsed.has(path)) table.delete(path);
		}
	}
}
