/**
 * Reads the gitlinks an index names, for the guard that keeps pi's git
 * out of a repository a command made inside the one it runs in
 * (`nested-gits.ts`).
 *
 * They are read with git itself, so that nothing here reads an index
 * otherwise than git will, and a sparse index is listed as it stands:
 * a folder it keeps closed is one entry, and git is told to open none
 * (`KEPT_CLOSED`).
 *
 * A listing is kept while the index file stands unchanged and its
 * stamp is past its clock's tick. The stamp is read only once the file
 * is written out, so that no write can pass under it, or names the
 * file's bytes where writing it out isn't known to help (`stampOf`).
 * Listing a large index takes seconds, and pi has one loop: a git pi
 * runs and waits for has them read ahead, off that loop
 * (`keptAhead`), so the look that follows finds them kept.
 */

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	closeSync,
	constants,
	fstatSync,
	fsyncSync,
	lstatSync,
	openSync,
	readdirSync,
	readSync,
	statfsSync,
} from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { errnoOf } from "../files/errno.ts";

/**
 * The paths an index names as gitlinks, for the repository `naming`
 * names to git, or nothing when they couldn't be read. With them, each
 * ending in a slash as no gitlink's path does, come the folders a
 * sparse index keeps closed, and {@link CLOSES} where git may close
 * more at its own read.
 */
export type Gitlinks = (
	naming: readonly string[],
	gitDir: string,
) => readonly string[] | undefined;

/**
 * What git is told where an index keeps folders closed: to leave each
 * closed whatever stands at it in the working tree. Git otherwise
 * opens a closed folder that stands there, reading every tree under
 * every closed folder, and enters a repository a tree names inside it:
 * one put there after the look, where an index a command wrote keeps
 * a folder closed whose tree names a gitlink (lab 15 on git 2.56.1;
 * council 000009 on #2679, F1, F10, F15, F18). The listing is told it
 * too, so what stands in the folder git takes for its working tree,
 * pi's own for a checkout, opens nothing (F7, F17).
 */
export const KEPT_CLOSED = [
	"-c",
	"sparse.expectFilesOutsideOfPatterns=true",
] as const;

/**
 * What a listing names, beside its paths, where the repository's
 * settings allow a sparse index: a name no index entry has. Git then
 * closes folders in memory at each read, by patterns, objects and a
 * part of the index (its `TREE` extension) that no listing shows, and
 * takes a closed folder's tree from that part as written. A command
 * writes it to name a gitlink, moves the patterns aside for pi's
 * look, which then lists no closed folder, and puts them back: `add
 * --all` and `diff-index` ran a filter planted there (lab 18 on git
 * 2.56.1; council 000011 on #2679, F56, F68, F71). So such a
 * repository is taken to keep folders closed whatever its listing
 * shows.
 */
export const CLOSES = "/";

/** How long the reading of an index may take. */
const LISTING_MS = 60_000;

/**
 * One part of a name git would put in an index, as grep reads it: not
 * empty, and none of `.`, `..` and `.git` in any case.
 */
const PART =
	"([^/.][^/]*|\\.[^/.gG][^/]*|\\.\\.[^/]+|\\.[gG]([^/iI][^/]*)?|\\.[gG][iI]([^/tT][^/]*)?|\\.[gG][iI][tT][^/]+)";

/** A name that stays inside the tree: such parts, with a slash between. */
const INSIDE = `${PART}(/${PART})*`;

/**
 * Git's listing of an index, cut before it reaches pi to what isn't a
 * file or a link as git writes one: an index of millions of entries
 * is hundreds of megabytes otherwise. What is left is its gitlinks,
 * its closed folders, and any entry whose mode git doesn't write.
 * Git tells a gitlink by its mode's type bits alone, so one a command
 * wrote as 160755 is entered like any other (lab 16 on git 2.56.1:
 * `status --ignore-submodules=none` ran a planted filter there), and a
 * listing cut to `160000` named none (council 000010 on #2679, F41).
 * Git ends each entry with a NUL and spells its name as it is, so the
 * two are swapped for grep to read an entry as a line, a newline in a
 * name arriving as a NUL, which grep is told to take as text. A git
 * that fails says so on a line no entry can be, since each starts with
 * its mode. Before the entries comes a line saying whether the
 * repository's settings allow a sparse index ({@link CLOSES}).
 *
 * A git that ends well has failed too where it said `error:` or
 * `fatal:`, which it is told to say in its own English whatever
 * language the machine speaks:
 * told to fetch nothing ({@link readingAt}), it says it couldn't read
 * a closed folder's tree the objects lack, lists the rest and ends 0,
 * and the git that runs next, told no such thing, fetches that tree
 * and enters a repository it names (run on git 2.56.1, 9 December;
 * council 000081 on #3109). Its warnings and hints fail nothing. The
 * line is written once that git has ended, after its last entry.
 * What it costs: a tree whose settings open a sparse index over
 * trees its objects lack, as a partial clone's can, is one pi's git
 * is refused in until a plain git has read that index whole. What it
 * gives: no repository is left out of a listing and then entered.
 *
 * A sparse index is listed as it stands, a folder it keeps closed as
 * one entry. Opening them has git read every tree under each, which in
 * a World tree on the desktop, whose trees aren't all on disk, hadn't
 * ended after two minutes where this takes a twentieth of a second
 * (85PKB2's measure, 3 December).
 *
 * A file or a link is cut only where its name is one git itself would
 * put in an index ({@link INSIDE}). Git takes the names of an index it
 * reads as written, and a sandboxed command writes a tree's index: an
 * entry named `../out/s` had `add --all`, `add -u` and `commit -a`
 * copy a file outside the tree into the objects the command reads,
 * `diff` print it, and `checkout -- .` write over it (lab 29 on git
 * 2.56.1; council 000017 on #2690, F16). Such an entry reaches pi,
 * which reads an index holding one as an index it can't read.
 */
const LISTING = `{ test "$(git "$@" config --type=bool --get index.sparse)" != true || printf 'SPARSE\\0'; test "$( { LC_ALL=C git "$@" ls-files --sparse --stage --full-name -z -- :/ 2>&1 >&3 3>&- || echo 'fatal: git failed'; } | LC_ALL=C grep -a -c -E '^(error|fatal):')" = 0 || printf 'FAILED\\0'; } 3>&1 | LC_ALL=C tr '\\0\\n' '\\n\\0' | LC_ALL=C grep -a -v -E '^(100644|100755|120000) [0-9a-f]+ [0-3]\t${INSIDE}$'`;

/**
 * Bytes as the text they spell, or nothing where they spell none.
 * Byte for byte: a byte-order mark at the front is part of the text,
 * as git takes it. Left out, a `.git` file naming a path behind one
 * read as a submodule the fence keeps, and an index name behind one
 * as the name without it (round 000003 on #2703, F1, F2, F8, F19,
 * F20).
 */
export function textOf(bytes: Uint8Array): string | undefined {
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
			bytes,
		);
	} catch {
		return undefined;
	}
}

/**
 * Git's own listing, with this process's environment but told to
 * fetch nothing ({@link readingAt}): the whole index by names from
 * the top, whatever folder pi stands in.
 */
export const listed: Gitlinks = (naming) => {
	const ran = spawnSync("sh", listing(naming), {
		timeout: LISTING_MS,
		stdio: ["ignore", "pipe", "ignore"],
		env: readingAt(undefined),
	});
	return linksOf(ran.status, ran.stdout);
};

/**
 * Git's own listing of the index file in `gitDir` itself, whichever
 * the repository `naming` names keeps as its own: a git given an
 * index to write (`GIT_INDEX_FILE`), as a copy made for it, reads
 * that file, and the repository's own may name other folders since.
 */
export const listedThere: Gitlinks = (naming, gitDir) => {
	const ran = spawnSync("sh", listing(naming), {
		timeout: LISTING_MS,
		stdio: ["ignore", "pipe", "ignore"],
		env: readingAt(join(gitDir, "index")),
	});
	return linksOf(ran.status, ran.stdout);
};

/**
 * The environment a listing's git runs in: this process's, told to
 * fetch no object its repository lacks, and with the index file at
 * `index` named in place of the repository's own where one is given.
 *
 * The listing runs with the repository's own settings, none put
 * aside. Where they say no index is sparse, git reading a sparse one
 * opens each folder it keeps closed, and fetches a tree the objects
 * lack from the remote that promises it, by the transport those
 * settings name: a program a sandboxed command chose, started outside
 * its sandbox (run on git 2.56.1, 9 December; council 000080 on
 * #3109). Told so, git says it couldn't read that tree and lists the
 * rest, which the listing counts as an index it couldn't read. A git
 * older than 2.45 doesn't know the word and fetches as before.
 */
const readingAt = (index: string | undefined): NodeJS.ProcessEnv => ({
	...process.env,
	GIT_NO_LAZY_FETCH: "1",
	...(index === undefined ? {} : { GIT_INDEX_FILE: index }),
});

/** The shell's words for the listing of the repository `naming` names. */
const listing = (naming: readonly string[]) => [
	"-c",
	LISTING,
	"pi-gitlinks",
	"--no-pager",
	"-c",
	"core.fsmonitor=false",
	...KEPT_CLOSED,
	...naming,
];

/**
 * The most a listing made ahead may write: what the synchronous one's
 * buffer holds, so an index naming more gitlinks than that gets the
 * one answer from both, none.
 */
const LISTING_BYTES = 1024 * 1024;

/**
 * The same listing made off pi's loop, or nothing when it couldn't be:
 * it failed, wrote more than {@link LISTING_BYTES}, or ran past
 * {@link LISTING_MS}.
 */
function listedAhead(
	naming: readonly string[],
	index: string | undefined,
): Promise<readonly string[] | undefined> {
	return listingAhead(naming, LISTING_BYTES, index).then((ended) =>
		ended === undefined ? undefined : linksOf(ended.status, ended.stdout),
	);
}

/**
 * The most a listing made behind a git that staged may write: names
 * a command chose, as many as it made repositories.
 */
const STAGED_BYTES = 16 * LISTING_BYTES;

/**
 * The gitlinks the index names as it stands now, each name in the
 * bytes the index spells it with, which needn't be text; or nothing
 * where they couldn't be read. Made off pi's loop and never kept, for
 * the look behind a git that staged (`staged-back.ts`): what such a
 * git put in the index is told from the index alone.
 */
export function gitlinksNow(
	naming: readonly string[],
): Promise<readonly Buffer[] | undefined> {
	return listingAhead(naming, STAGED_BYTES).then((ended) =>
		ended === undefined ? undefined : namesOf(ended.status, ended.stdout),
	);
}

/** The listing's own line where the repository's settings allow a sparse index. */
const SPARSE = Buffer.from("SPARSE");

/** The gitlinks' names a listing that ended with `status` wrote as `stdout`. */
function namesOf(
	status: number | null,
	stdout: Buffer,
): readonly Buffer[] | undefined {
	if (status === 1) return [];
	if (status !== 0) return undefined;
	const names: Buffer[] = [];
	for (let from = 0; from < stdout.length; ) {
		const end = stdout.indexOf(0x0a, from);
		const line = stdout.subarray(from, end < 0 ? stdout.length : end);
		from += line.length + 1;
		if (line.length === 0 || line.equals(SPARSE)) continue;
		const tab = line.indexOf(0x09);
		const mode = line.subarray(0, 7).toString("latin1");
		// A folder kept closed is no gitlink; a failed git's line, or a
		// mode git never writes, leaves the index unread.
		if (tab >= 0 && mode === "040000 ") continue;
		if (tab < 0 || mode !== "160000 ") return undefined;
		// A newline in a name arrived as a NUL.
		const name = Buffer.from(line.subarray(tab + 1));
		for (let at = 0; at < name.length; at++) {
			if (name[at] === 0) name[at] = 0x0a;
		}
		names.push(name);
	}
	return names;
}

/**
 * How a listing made off pi's loop ended, or nothing where it wrote
 * more than `most` or ran past {@link LISTING_MS}. The shell runs in
 * a process group of its own, which is ended whole: its own end would
 * leave git and the filters running and holding the pipe this waits
 * on (council 000006 on #2675, F1, F14, F15, F21). It lists the index
 * file at `index` where one is named ({@link listedThere}).
 */
function listingAhead(
	naming: readonly string[],
	most: number,
	index?: string,
): Promise<{ status: number | null; stdout: Buffer } | undefined> {
	return new Promise((resolve) => {
		const chunks: Buffer[] = [];
		let size = 0;
		const child = spawn("sh", listing(naming), {
			detached: true,
			stdio: ["ignore", "pipe", "ignore"],
			env: readingAt(index),
		});
		const end = (
			ended: { status: number | null; stdout: Buffer } | undefined,
		) => {
			clearTimeout(clock);
			resolve(ended);
		};
		const stop = () => {
			try {
				if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
			} catch {
				// Gone already.
			}
			end(undefined);
		};
		const clock = setTimeout(stop, LISTING_MS);
		// No pipe where the shell couldn't start: `error` says so.
		child.stdout?.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > most) stop();
			else chunks.push(chunk);
		});
		child.on("error", () => end(undefined));
		child.on("close", (status) =>
			end({ status, stdout: Buffer.concat(chunks) }),
		);
	});
}

/**
 * Whether `path`, as an index names it, has a part that leads out of
 * the folder it is in, into a git folder, or names none, which git
 * puts in no index: pi would look for it somewhere else than git does
 * (F44).
 */
const leaves = (path: string) =>
	path
		.replace(/\/$/, "")
		.split("/")
		.some(
			(part) =>
				part === "" ||
				part === "." ||
				part === ".." ||
				part.toLowerCase() === ".git",
		);

/** The gitlinks a listing that ended with `status` wrote as `stdout`. */
function linksOf(
	status: number | null,
	stdout: Uint8Array,
): readonly string[] | undefined {
	// grep answers 1 when no line matched: git ran and named none.
	if (status === 1) return [];
	if (status !== 0) return undefined;
	// A name that isn't text can't be looked for as git will look for it.
	const text = textOf(stdout);
	if (text === undefined) return undefined;
	const paths: string[] = [];
	for (const line of text.split("\n")) {
		if (line === "") continue;
		if (line === "SPARSE") {
			paths.push(CLOSES);
			continue;
		}
		const tab = line.indexOf("\t");
		if (tab < 0) return undefined;
		const path = line.slice(tab + 1).replaceAll("\0", "\n");
		// The mode says which it is, and the slash says it on: an index a
		// command wrote can name a gitlink with one, which git never does,
		// or give an entry a mode git never writes.
		const shut = line.startsWith("040000 ");
		if (!shut && !line.startsWith("160000 ")) return undefined;
		if (shut !== closed(path) || leaves(path)) return undefined;
		paths.push(path);
	}
	return paths;
}

/** How many indexes' gitlinks are kept, the oldest read going first. */
const KEPT = 256;

/** The gitlinks last read from each index, with the index file as it stood. */
const kept = new Map<string, { stamp: string; links: readonly string[] }>();

/**
 * How an index is opened to be stamped: itself, never what a link
 * leads to, never waited for, as a pipe put in its place would be,
 * and never taken as pi's terminal, as a terminal put there would be.
 */
const STAMPED =
	constants.O_RDONLY |
	constants.O_NOFOLLOW |
	constants.O_NONBLOCK |
	constants.O_NOCTTY;

/**
 * The filesystems, by the type `statfs` gives, on which a file written
 * out has its next write through a mapping change its times: ext4 (lab
 * on a cloud room, 3 December) and btrfs, the desktop's. On tmpfs no
 * write-out helps, since nothing is written anywhere: a mapped write
 * there changed no time before or after one (the same lab; council
 * 000007 on #2678, F1, F17). Any other counts as tmpfs does until a
 * lab says otherwise.
 */
const WRITTEN_OUT = new Set([0xef53, 0x9123683e]);

/** Whether writing out the file at `index` has its next write change its times. */
export function writeOutTells(index: string): boolean {
	try {
		return WRITTEN_OUT.has(statfsSync(index).type);
	} catch {
		return false;
	}
}

/**
 * The bytes of the plain file open at `file`, `size` long, as a hash,
 * or nothing where it holds more or fewer by now.
 */
function bytesOf(file: number, size: number): string | undefined {
	const bytes = Buffer.alloc(size + 1);
	let read = 0;
	while (read < bytes.length) {
		const more = readSync(file, bytes, read, bytes.length - read, read);
		if (more === 0) break;
		read += more;
	}
	if (read !== size) return undefined;
	return createHash("sha256").update(bytes.subarray(0, size)).digest("hex");
}

/**
 * The index file as it stands, which a write of any kind changes;
 * `absent` where there is none, and nothing where what stands there
 * isn't a plain file or can't be looked at: git reads an index through
 * a link, and a link's own stamp says nothing of what it leads to.
 *
 * The file is written out to disk first. A write through a shared
 * mapping changes a file's times only when it first dirties a page: a
 * command that dirtied the index's pages before a look could change
 * what they hold afterwards, for as long as the kernel left them
 * unwritten, under the stamp the look had read (lab on ext4, 3
 * December; council 000006 on #2675, F17). Writing the file out has
 * the next write to any page change the times again, so a stamp read
 * after it, whose change time lies before `now`, taken before the
 * call, stands for what the file holds until it changes.
 *
 * That holds only where a write-out is known to tell
 * ({@link WRITTEN_OUT}). Anywhere else the stamp of an index too small
 * to read ahead names its bytes as well, which no write of any kind
 * passes under, and a large one's is `never` kept: its bytes would
 * take as long to read as its listing.
 */
function stampOf(index: string, now: number): Stamp | undefined {
	let file: number;
	try {
		file = openSync(index, STAMPED);
	} catch (error) {
		const code = errnoOf(error);
		return code === "ENOENT" || code === "ENOTDIR"
			? { says: "absent", settled: false }
			: undefined;
	}
	try {
		// Only a plain file is written out or read: what else a command
		// put there is no index, and needn't be asked to do anything.
		if (!fstatSync(file).isFile()) return undefined;
		const tells = writeOutTells(index);
		if (tells) fsyncSync(file);
		const found = fstatSync(file, { bigint: true });
		const times = `${found.dev}:${found.ino}:${found.size}:${found.mtimeNs}:${found.ctimeNs}`;
		const settled =
			BigInt(Math.floor(now)) * 1_000_000n - found.ctimeNs > SETTLED_NS;
		if (tells) return { says: times, settled };
		if (found.size >= LARGE)
			return { says: times, settled: false, never: true };
		const bytes = bytesOf(file, Number(found.size));
		return bytes === undefined
			? { says: times, settled: false }
			: { says: `${times}:${bytes}`, settled };
	} catch {
		return undefined;
	} finally {
		closeSync(file);
	}
}

/**
 * Has the index file written out off pi's loop, which for a large one
 * just written takes as long as the write, so the look's own stamp
 * finds nothing left to write. What stands there is the look's to say.
 */
async function writtenOut(index: string): Promise<void> {
	try {
		const file = await open(index, STAMPED);
		try {
			if ((await file.stat()).isFile()) await file.sync();
		} finally {
			await file.close();
		}
	} catch {
		// Absent, a link or no plain file: `stampOf` says which.
	}
}

/**
 * An index file's stamp, and whether it is old enough to stand for
 * what the file holds: a file written twice inside one tick of its
 * filesystem's clock, in place and to the same size, keeps its stamp.
 * Once the clock has passed the tick a stamp was made in, any later
 * write makes another, so only a stamp older than {@link SETTLED_NS}
 * at the look names one reading (council 000002 on #2670, F9). The
 * change time is the one read, which a command can't set.
 */
interface Stamp {
	readonly says: string;
	readonly settled: boolean;
	/** Set where no stamp of this index is ever kept under. */
	readonly never?: true;
}

/**
 * How old a stamp must be before a reading is kept under it: a tenth
 * of a second. The filesystems pi's repositories live on (ext4, xfs,
 * btrfs, zfs, apfs) tick every hundredth or finer, and a longer wait
 * would have a large index listed twice after each write.
 */
const SETTLED_NS = 100_000_000n;

/**
 * Whether the index in `gitDir` may keep its entries in a file beside
 * it (a split index), which the index file's stamp says nothing of.
 */
function split(gitDir: string): boolean {
	try {
		return readdirSync(gitDir).some((name) => name.startsWith("sharedindex."));
	} catch {
		return true;
	}
}

/** Whether anything stands at `path`, read as nothing only where nothing can. */
export function stands(path: string): boolean {
	try {
		lstatSync(path);
		return true;
	} catch (error) {
		const code = errnoOf(error);
		return code !== "ENOENT" && code !== "ENOTDIR";
	}
}

/** Whether `path` is a folder a sparse index keeps closed, as a listing names one. */
const closed = (path: string) => path.endsWith("/");

/**
 * The gitlinks of the index in `gitDir`, whose working folder is
 * `top`, or nothing when they can't be read.
 *
 * A sparse index keeps a folder closed as one entry, and what git
 * wrote that way holds no gitlink. A command can write an index of its
 * own, though, whose closed folder's tree names one, and git opens a
 * closed folder once it stands in the working tree. So the first
 * closed folder that stands there is answered as `shut`, at each look:
 * what git would find inside can't be read without opening every
 * closed folder, and a git told to leave it closed would pass over
 * what the person changed there. Where none stands, the answer says
 * whether any is `closed`, or may be closed at git's own read
 * ({@link CLOSES}), for git to be told to open none
 * ({@link KEPT_CLOSED}).
 */
export function gitlinksOf(
	top: string,
	gitDir: string,
	naming: readonly string[],
	list: Gitlinks,
	now: number,
):
	| { readonly links: readonly string[]; readonly closed: boolean }
	| { readonly shut: string }
	| undefined {
	const listed = asStands(gitDir, naming, list, now);
	if (listed === undefined) return undefined;
	const named = listed.filter((path) => path !== CLOSES);
	if (named.length === listed.length && !named.some(closed)) {
		return { links: named, closed: false };
	}
	const shut = named.find((path) => closed(path) && stands(join(top, path)));
	if (shut !== undefined) return { shut: shut.slice(0, -1) };
	return { links: named.filter((path) => !closed(path)), closed: true };
}

/**
 * What the index in `gitDir` lists as it stands, read again only when
 * the index file has changed, or nothing when it can't be read.
 */
function asStands(
	gitDir: string,
	naming: readonly string[],
	list: Gitlinks,
	now: number,
): readonly string[] | undefined {
	const index = join(gitDir, "index");
	const stamp = stampOf(index, now);
	if (stamp === undefined) return undefined;
	// No index holds no entry, and git would make one to list it.
	if (stamp.says === "absent") return [];
	if (split(gitDir)) return list(naming, gitDir);
	const last = kept.get(index);
	if (last?.stamp === stamp.says) return last.links;
	const links = list(naming, gitDir);
	if (links === undefined) return undefined;
	kept.delete(index);
	if (stamp.settled) keep(index, stamp.says, links);
	return links;
}

/** Keeps `links` as what the index file at `index` held under `stamp`. */
function keep(index: string, stamp: string, links: readonly string[]): void {
	kept.delete(index);
	kept.set(index, { stamp, links });
	const oldest = kept.keys().next().value;
	if (kept.size > KEPT && oldest !== undefined) kept.delete(oldest);
}

/**
 * The size an index is read ahead from, 4 MiB: the look lists a
 * smaller one in a few milliseconds, less than a reading ahead costs
 * the git that waits for it. World's index on a cloud room is hundreds
 * of megabytes and took over a second; on the desktop it is 1.5 MB
 * (council 000006 on #2675, F4, F13, F19, F23).
 */
const LARGE = 4 * 1024 * 1024;

/** Whether the index file at `index` is large enough to read ahead. */
function large(index: string): boolean {
	try {
		const found = lstatSync(index);
		return found.isFile() && found.size >= LARGE;
	} catch {
		return false;
	}
}

/** The readings ahead under way, by index file, which gits asked together share. */
const reading = new Map<string, Promise<boolean>>();

/**
 * Reads the gitlinks of the index in `gitDir` off pi's loop and keeps
 * them, so a look that follows while the index stands unchanged lists
 * nothing itself. Whether they were kept: where they weren't, since
 * the index is small, split, isn't a plain file or couldn't be listed,
 * the look reads it as it always did. A stamp its clock hasn't ticked
 * past is waited out first, as one is just after pi's own git wrote
 * the index. Gits asked together wait on one reading (F2, F22). With
 * `there`, the index read is the file in `gitDir` itself, as
 * {@link listedThere} reads it for the look.
 */
export function keptAhead(
	gitDir: string,
	naming: readonly string[],
	there = false,
): Promise<boolean> {
	const index = join(gitDir, "index");
	if (!large(index)) return Promise.resolve(false);
	const under = reading.get(index);
	if (under !== undefined) return under;
	const made = readAhead(index, gitDir, naming, there).finally(() =>
		reading.delete(index),
	);
	reading.set(index, made);
	return made;
}

/** The reading {@link keptAhead} makes of one large index. */
async function readAhead(
	index: string,
	gitDir: string,
	naming: readonly string[],
	there: boolean,
): Promise<boolean> {
	await writtenOut(index);
	let stamp = stampOf(index, Date.now());
	if (stamp?.never) return false;
	if (stamp !== undefined && stamp.says !== "absent" && !stamp.settled) {
		await wait(Number(SETTLED_NS / 1_000_000n) + 20);
		stamp = stampOf(index, Date.now());
	}
	if (stamp === undefined || !stamp.settled || split(gitDir)) return false;
	if (kept.get(index)?.stamp === stamp.says) return true;
	const links = await listedAhead(naming, there ? index : undefined);
	if (links === undefined) return false;
	// Kept only where the index still stands as it was stamped: the look
	// would pass over any other, and it would push out one worth keeping.
	if (stampOf(index, Date.now())?.says !== stamp.says) return false;
	keep(index, stamp.says, links);
	return true;
}
