/**
 * A folder's files and their parses, kept for synchronous readers and
 * refreshed off the thread.
 *
 * A host runs every conversation on one thread, so a synchronous read of
 * a folder on a stalled disk holds them all: on 16 November six reads of
 * the mesh's folders held the background host's loop for 8 to 17 s each.
 * A mirror answers those readers from what it last read, and reads again
 * through the promise API, once for every caller in the process.
 *
 * It spends only while asked. The first ask in a process reads the folder
 * at once, since an empty answer before the mirror fills would read as
 * nobody there, and so does the first after a spell in which nothing
 * listed it, whose last listing could be an hour old. Between, it keeps
 * up while a synchronous reader has asked within the last minute, and
 * stops once none has. A folder that can't be read keeps the last
 * listing rather than answering that it holds nothing. A refresh
 * already reading is joined, never run beside itself. What the process
 * writes itself is put in at once.
 *
 * While its folder is watched, a change the watch names is read alone,
 * and the whole folder is listed again only every half minute, in case
 * the watch missed one, and at once whenever a new watch replaces one
 * lost or moved away with its folder. Unwatched, it lists the folder
 * each second. Every conversation became a process of its own on 20
 * November, each with its own mirror of the mesh's presence: on 21
 * November seventy idle children listed its 163 files each second, and
 * held the disk in btrfs's directory locks. One such mirror, benched,
 * made 281 stats a second; reading only what changed made 16. The
 * folders mirrored are local state, where a watch hears every writer.
 *
 * Even so, each process read each file a change named: seventy of them
 * made 10,987 opens of that folder a minute. So a kind that something
 * else already follows once for every process, as the mycelium node
 * follows presence, is fed from it instead, and while its feed is ready
 * the mirror neither watches, lists nor reads the folder. One the feed
 * loses reads the folder itself as above, and asks again after half a
 * minute or a little more, so a node's restart doesn't bring every
 * process back at the same moment; one whose folder the feed won't give,
 * never again. A node says nothing on a quiet folder, so silence can't
 * tell a stuck one: instead the mirror asks for a new feed every five
 * minutes or so, keeping the old one until the new has said every file,
 * and a feed that hasn't within ten seconds ends both, so a node that
 * stopped answering sends its mirrors back to the folder.
 */

import { type FSWatcher, readdirSync, statSync, watch } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { readStamped, readStampedOff, type Stamped } from "./stamped-read.ts";

/**
 * How often a mirror looks at its folder while it is asked: unwatched, it
 * lists it each time; watched, it checks the watch still follows it.
 */
const POLL_MS = 1000;

/**
 * How often a watched mirror lists its whole folder again, for a change
 * its watch missed, as some filesystems miss renames.
 */
const BACKSTOP_MS = 30_000;

/**
 * How long a mirror whose feed was lost reads the folder itself before
 * asking its feed again.
 */
const FEED_AGAIN_MS = 30_000;

/**
 * Up to how long a mirror whose feed was lost waits before it lists the
 * folder itself, keeping what the feed last said meanwhile: a node that
 * restarts loses every host's feed at once, and their listings, spread
 * over this, don't all land on the disk in the same second.
 */
const FEED_FALLBACK_MS = 10_000;

/** How long a feed asked has to say every file before it counts as lost. */
const FEED_READY_MS = 10_000;

/**
 * How often a fed mirror asks for a new feed, which replaces the old one
 * once ready: the only word that a node still answers.
 */
const FEED_REFRESH_MS = 300_000;

/** How long a mirror keeps polling after its last synchronous ask. */
const IDLE_MS = 60_000;

/**
 * How many idle spells old a listing may be and still answer a first
 * ask after one: two, so a minute's look that lands a little late still
 * counts.
 */
const STALE_SPELLS = 2;

/**
 * How long after a folder last changed its stamp is trusted to say any
 * later change: a filesystem whose clock is coarser could give a second
 * change in the same tick the same mtime.
 */
const FOLDER_SETTLED_MS = 1000;

/** The files a mirror keeps, and how it parses one. */
export interface MirroredFiles<T> {
	/** The ending of a file the mirror keeps, such as `.json`. */
	readonly suffix: string;
	/** The file at a path, parsed on the thread; none when unreadable. */
	read(path: string): T | undefined;
	/** The file at a path, parsed off the thread; none when unreadable. */
	readOff(path: string): Promise<T | undefined>;
	/**
	 * Follow the folder `dir` through what already follows it once for
	 * every process, telling `events` each file; none when nothing does,
	 * and then none is asked again.
	 */
	feed?(dir: string, events: FeedEvents<T>): Feed | undefined;
}

/** What a feed tells its mirror, as it hears it. */
export interface FeedEvents<T> {
	/** The file of this name holds this, first or changed; none when unreadable. */
	put(name: string, value: T | undefined): void;
	/** The file of this name is gone. */
	gone(name: string): void;
	/** Every file the folder held has been put: changes follow. */
	ready(): void;
	/** The feed ended, to be asked again later. */
	ended(): void;
}

/** A feed, to end once its mirror no longer wants it. */
export interface Feed {
	close(): void;
}

/** How long a mirror waits, for a test that can't wait a minute. */
export interface MirrorTimes {
	readonly pollMs?: number;
	readonly idleMs?: number;
	readonly backstopMs?: number;
	readonly feedAgainMs?: number;
	readonly feedFallbackMs?: number;
	readonly feedReadyMs?: number;
	readonly feedRefreshMs?: number;
}

/** A feed asked, and what it said before its ready. */
interface Following<T> {
	readonly id: number;
	readonly askedAt: number;
	/** The writes counted when it was asked. */
	readonly since: number;
	said: Map<string, T | undefined>;
	feed?: Feed;
}

/** A wait, spread over up to half as long again, so many don't land together. */
function spread(ms: number): number {
	return ms + Math.random() * (ms / 2);
}

/** A folder's files as last read, by path, in the folder's own order. */
export type Mirrored<T> = ReadonlyMap<string, T | undefined>;

/** One folder's files, mirrored or read as asked. */
export interface FolderMirror<T> {
	/** Its files as last read, for a synchronous reader. */
	files(): Mirrored<T>;
	/** One of its files, as `files()` has it. */
	file(path: string): T | undefined;
	/** Its files read again off the thread, joining a read in flight. */
	refresh(): Promise<Mirrored<T>>;
	/** A file this process wrote, as it parses. */
	put(path: string, value: T | undefined): void;
	/** A file this process removed. */
	drop(path: string): void;
}

/**
 * One mirror a folder for files of one kind, made on first ask and kept
 * for the life of the module: a mirror nobody asks stops its poll and
 * its watch, so what it keeps is one listing of small files. Each copy
 * of a module a host loads keeps its own, so a copy a reload left
 * behind, which nobody asks, stops reading within its idle spell.
 */
export function folderMirrors<T>(
	kind: MirroredFiles<T>,
	times: MirrorTimes = {},
): (dir: string) => FolderMirror<T> {
	const mirrors = new Map<string, FolderMirror<T>>();
	return (dir) => {
		let mirror = mirrors.get(dir);
		if (mirror === undefined) {
			mirror = mirrorOf(dir, kind, times);
			mirrors.set(dir, mirror);
		}
		return mirror;
	};
}

/**
 * A folder read as it is asked, each file's parse kept while its stamp
 * holds: for a process with one conversation, whose stalled read holds
 * only itself, and which then spends nothing while nobody asks.
 *
 * The folder is listed again only once its own stamp says a file came,
 * went or was renamed in, or it changed within the last second: a plain
 * pi lists presence for each message it takes, and on 2 December one
 * idle pi spent 4.65 s of its 11.7 s busy in two minutes listing those
 * 580 files. Each file is still stat'd at each ask, so one written in
 * place is read again.
 */
export function folderRead<T>(
	dir: string,
	kind: MirroredFiles<T>,
): FolderMirror<T> {
	const kept = new Map<string, Stamped<T>>();
	// What the folder last listed, answered as kept while it can't be read.
	let last: string[] = [];
	// The folder's stamp at a listing that came once it had settled, while
	// it still says the names that listing read.
	let listedAt: string | undefined;
	const namesNow = (): string[] => {
		const folder = statSync(dir);
		// Its ctime too, which a change of its mode moves and its mtime doesn't.
		const stamp = `${folder.ino}:${folder.mtimeMs}:${folder.ctimeMs}`;
		if (stamp === listedAt) return last;
		const names = readdirSync(dir);
		listedAt =
			Date.now() - folder.mtimeMs >= FOLDER_SETTLED_MS ? stamp : undefined;
		return names;
	};
	const lastRead = (): Mirrored<T> =>
		new Map(
			pathsIn(dir, kind, last).map((path) => [path, kept.get(path)?.value]),
		);
	const listed = (names: string[], values: (T | undefined)[]): Mirrored<T> => {
		last = names;
		const paths = pathsIn(dir, kind, names);
		const found = new Set(paths);
		for (const path of kept.keys()) if (!found.has(path)) kept.delete(path);
		return new Map(paths.map((path, at) => [path, values[at]]));
	};
	return {
		files() {
			let names: string[];
			try {
				names = namesNow();
			} catch (error) {
				listedAt = undefined;
				// Unreadable now: what it last read stands, never "no files".
				if (!isMissing(error)) return lastRead();
				// No folder yet: nothing written there.
				names = [];
			}
			const paths = pathsIn(dir, kind, names);
			return listed(
				names,
				paths.map((path) => readStamped(kept, path, kind.read)),
			);
		},
		file: (path) => readStamped(kept, path, kind.read),
		async refresh() {
			const names = await readdir(dir).catch((error: unknown) => {
				// No folder yet is nothing written there; else unreadable now.
				if (isMissing(error)) return [];
				return undefined;
			});
			if (names === undefined) return lastRead();
			const paths = pathsIn(dir, kind, names);
			const values = await Promise.all(
				paths.map((path) => readStampedOff(kept, path, kind.readOff)),
			);
			// This listing may be older than one files() stamped meanwhile, so
			// no stamp vouches for it and the next ask lists again.
			listedAt = undefined;
			return listed(names, values);
		},
		// The disk is read at each ask, so a write is seen there.
		put: nothing,
		drop: (path) => {
			kept.delete(path);
		},
	};
}

/** The paths of the files of `kind` among a folder's `names`. */
function pathsIn<T>(
	dir: string,
	kind: MirroredFiles<T>,
	names: string[],
): string[] {
	return names
		.filter((name) => name.endsWith(kind.suffix))
		.map((name) => join(dir, name));
}

function mirrorOf<T>(
	dir: string,
	kind: MirroredFiles<T>,
	times: MirrorTimes,
): FolderMirror<T> {
	const pollMs = times.pollMs ?? POLL_MS;
	const idleMs = times.idleMs ?? IDLE_MS;
	const backstopMs = times.backstopMs ?? BACKSTOP_MS;
	const kept = new Map<string, Stamped<T>>();
	let order: string[] | undefined;
	let asked = 0;
	let clock: ReturnType<typeof setInterval> | undefined;
	let watcher: FSWatcher | undefined;
	// The folder the watch follows, by identity, and a look at it under
	// way: a watch keeps following a folder renamed away, hearing nothing
	// new.
	let watched: string | undefined;
	let looking = false;
	// A watch being made.
	let making = false;
	let flight: Promise<Mirrored<T>> | undefined;
	// A watch's word heard while a listing was under way, which may have
	// read the folder before what it heard: the folder is listed once more.
	let more = false;
	// The files a watch named since they were last read, and their read.
	const touched = new Set<string>();
	let naming: Promise<void> | undefined;
	// A write counts up, so a read that began before it keeps what it put
	// or removed, rather than landing what the file was before.
	let writes = 0;
	// The writes counted when the refresh in flight listed the folder.
	let reading: number | undefined;
	// When a listing last landed, and how many the thread has read, so a
	// refresh that listed before the thread read again leaves its newer one.
	let landed = 0;
	let fills = 0;
	const written = new Map<
		string,
		{ at: number; value: T | undefined; gone: boolean }
	>();
	// The kind's feeds of the folder: the one serving, once it has said
	// every file, and one asked and not yet ready, which replaces it. What
	// a feed neither holds says is passed over. None given, it is never
	// asked again; lost, not again for a while.
	const feedAgainMs = times.feedAgainMs ?? FEED_AGAIN_MS;
	const feedFallbackMs = times.feedFallbackMs ?? FEED_FALLBACK_MS;
	const feedReadyMs = times.feedReadyMs ?? FEED_READY_MS;
	const feedRefreshMs = times.feedRefreshMs ?? FEED_REFRESH_MS;
	let serving: Following<T> | undefined;
	let asking: Following<T> | undefined;
	let feedIds = 0;
	let refused = false;
	let feedAgainAt = Number.NEGATIVE_INFINITY;
	// Until when a mirror whose feed was lost keeps what it last said.
	let fallbackAt = Number.NEGATIVE_INFINITY;
	let refreshAt = Number.POSITIVE_INFINITY;
	const fed = (): boolean => serving !== undefined;

	const view = (): Mirrored<T> =>
		new Map((order ?? []).map((path) => [path, kept.get(path)?.value]));
	const settle = (paths: string[], since: number): void => {
		const listed = new Set(paths);
		for (const [path, { at, value, gone }] of written) {
			if (at <= since) written.delete(path);
			else if (gone) listed.delete(path);
			else {
				kept.set(path, { stamp: "", value });
				listed.add(path);
			}
		}
		for (const path of kept.keys()) if (!listed.has(path)) kept.delete(path);
		order = [...listed];
		landed = Date.now();
	};
	const fill = (): void => {
		let names: string[];
		try {
			names = readdirSync(dir);
		} catch (error) {
			// Unreadable now: the last listing stands, or none before any.
			if (!isMissing(error)) {
				order ??= [];
				return;
			}
			names = [];
		}
		const paths = pathsIn(dir, kind, names);
		for (const path of paths) readStamped(kept, path, kind.read);
		// A refresh in flight listed before some writes: they stay kept.
		settle(paths, reading ?? writes);
		fills += 1;
	};
	const readAgain = async (): Promise<Mirrored<T>> => {
		const since = writes;
		const filled = fills;
		reading = since;
		try {
			const names = await readdir(dir).catch((error: unknown) => {
				// No folder yet is nothing written there; else unreadable now.
				if (isMissing(error)) return [];
				return undefined;
			});
			// An unreadable folder leaves the last listing, never "no files".
			if (names === undefined) return view();
			const paths = pathsIn(dir, kind, names);
			// Read beside what is kept, so a read the thread overtook lands none.
			const fresh = new Map(kept);
			await Promise.all(
				paths.map((path) => readStampedOff(fresh, path, kind.readOff)),
			);
			// The thread read the folder since this listed it, or a feed now
			// says it: what they hold is the newer, so it stands.
			if (fills !== filled || fed()) return view();
			for (const path of paths) {
				const one = fresh.get(path);
				if (one === undefined) kept.delete(path);
				else kept.set(path, one);
			}
			settle(paths, since);
			return view();
		} finally {
			reading = undefined;
		}
	};
	const refresh = (): Promise<Mirrored<T>> => {
		// Fed, what the reader said is the folder as it stands.
		if (fed()) return Promise.resolve(view());
		// After the named reads under way, so neither lands over the other.
		flight ??= (naming ?? Promise.resolve()).then(readAgain).finally(() => {
			flight = undefined;
			if (more) {
				more = false;
				void refresh().catch(nothing);
			}
		});
		return flight;
	};
	// What a watch heard, listed after a listing under way rather than
	// joining it, so a change it heard after that listing read is kept.
	const relist = (): void => {
		if (flight === undefined) void refresh().catch(nothing);
		else more = true;
	};
	// The files the watch named, each read alone off the thread.
	const readTouched = async (): Promise<void> => {
		const paths = [...touched];
		touched.clear();
		const filled = fills;
		const fresh = new Map<string, Stamped<T>>();
		for (const path of paths) {
			const was = kept.get(path);
			if (was !== undefined) fresh.set(path, was);
		}
		await Promise.all(
			paths.map((path) => readStampedOff(fresh, path, kind.readOff)),
		);
		// A read that failed, at its stat or after, on a file still there
		// leaves what was kept until the next listing settles it, rather
		// than dropping a live peer on one torn read.
		const gone = new Set<string>();
		for (const path of paths) {
			if (fresh.get(path)?.value !== undefined) continue;
			fresh.delete(path);
			if (await missing(path)) gone.add(path);
		}
		// The thread read the folder meanwhile, or a feed now says it: what
		// they hold is the newer.
		if (fills !== filled || order === undefined || fed()) return;
		for (const path of paths) {
			// This process's own write stands until a listing settles it.
			if (written.has(path)) continue;
			const one = fresh.get(path);
			if (one === undefined && !gone.has(path)) continue;
			if (one === undefined) {
				kept.delete(path);
				order = order.filter((listed) => listed !== path);
			} else {
				kept.set(path, one);
				if (!order.includes(path)) order = [...order, path];
			}
		}
	};
	const readNamed = (path: string): void => {
		touched.add(path);
		if (naming !== undefined) return;
		// After a listing under way, so neither lands over the other.
		naming = (flight ?? Promise.resolve())
			.catch(nothing)
			.then(readTouched)
			.catch(nothing)
			.finally(() => {
				naming = undefined;
				// Named while these were read: read them next.
				const next = touched.values().next();
				if (!next.done) {
					touched.delete(next.value);
					readNamed(next.value);
				}
			});
	};
	const unwatch = (): void => {
		watcher?.close();
		watcher = undefined;
		watched = undefined;
	};
	// The folder is read before its watch is made, off the thread: one
	// moved between the two is then a folder the next look finds changed.
	const rewatch = (): void => {
		if (watcher !== undefined || making) return;
		making = true;
		void stat(dir)
			.then(
				(folder) => watchFolder(identity(folder)),
				() => {
					// No folder yet: the poll alone lists until one is made.
				},
			)
			.catch(() => {
				// No watch on this filesystem: the poll alone lists it.
			})
			.finally(() => {
				making = false;
			});
	};
	const watchFolder = (folder: string): void => {
		// Put down meanwhile, watched already, fed, or lost and not yet at its
		// moment to read the folder, which a new watch would list: none made.
		if (
			clock === undefined ||
			watcher !== undefined ||
			fed() ||
			Date.now() < fallbackAt
		)
			return;
		const made = watch(dir, { persistent: false }, (_kind, name) => {
			// The folder itself named, as libuv names a change to it: on Linux
			// it may have gone, and the watch would hear nothing more, so it is
			// dropped and the next tick makes one and lists.
			if (name === basename(dir)) {
				// A probe on the work Mac heard its watch name the folder for the
				// folder's making just before the watch, its mode and its removal,
				// and then hear a file in a folder made again at its path. There
				// the look drops the watch only if the folder went, and it is listed.
				if (process.platform === "darwin") {
					look();
					relist();
				} else if (watcher === made) unwatch();
				return;
			}
			// A file of its kind is read alone; a staged one is passed over
			// until it is renamed in; an event naming none lists them all.
			if (name === null) relist();
			else if (name.endsWith(kind.suffix) && basename(name) === name)
				readNamed(join(dir, name));
		});
		watcher = made;
		// A watch that fails is made again on the next tick, and lists the
		// folder; one that overflows says nothing, so the backstop lists what
		// it dropped.
		watcher.on("error", unwatch);
		watched = folder;
		void listAfterWatching().catch(nothing);
	};
	// What changed before the watch heard it, since the last listing or
	// the watch lost: one listing begun after it was made, so not one under
	// way, which may have read the folder before.
	const listAfterWatching = async (): Promise<void> => {
		await flight?.catch(nothing);
		await refresh();
	};
	// One stat of the folder a tick, off the thread: one renamed away, or
	// made again, drops the watch, so the next tick follows the new one.
	// A folder made again with its inode back looks the same here, so on
	// Linux the watch's own word that its folder went drops it as well; a
	// Mac's watch, which follows the path, is kept. Birth would
	// tell them apart, but where libuv can't use statx it reports the
	// folder's ctime, which every publish moves.
	const look = (): void => {
		if (looking || watcher === undefined || watched === undefined) return;
		looking = true;
		const following = watched;
		void stat(dir)
			.then(
				(folder) => identity(folder) !== following,
				(error: unknown) => isMissing(error),
			)
			.then((moved) => {
				if (moved && watched === following) unwatch();
			})
			.finally(() => {
				looking = false;
			});
	};
	const unfeed = (): void => {
		serving?.feed?.close();
		serving = undefined;
		asking?.feed?.close();
		asking = undefined;
	};
	// Lost, the feed is asked again later, and a folder it was serving is
	// read again, each mirror at its own moment in the spell; one never fed
	// kept reading its folder meanwhile.
	const fallBack = (wasFed: boolean): void => {
		const now = Date.now();
		if (wasFed) fallbackAt = now + Math.random() * feedFallbackMs;
		feedAgainAt = now + spread(feedAgainMs);
	};
	const feedLost = (): void => {
		const wasFed = fed();
		unfeed();
		fallBack(wasFed);
	};
	// What the feed says puts a file in or takes it out, as a named read
	// would, and stands over this process's own write to it.
	const fedPut = (path: string, value: T | undefined): void => {
		written.delete(path);
		kept.set(path, { stamp: "", value });
		if (!(order ?? []).includes(path)) order = [...(order ?? []), path];
		landed = Date.now();
	};
	const fedGone = (path: string): void => {
		written.delete(path);
		kept.delete(path);
		if (order !== undefined) order = order.filter((one) => one !== path);
		landed = Date.now();
	};
	const askFeed = (): void => {
		if (kind.feed === undefined || refused || asking !== undefined) return;
		feedIds += 1;
		const id = feedIds;
		const one: Following<T> = {
			id,
			askedAt: Date.now(),
			since: writes,
			said: new Map(),
		};
		asking = one;
		const feed = kind.feed(dir, {
			put(name, value) {
				if (!name.endsWith(kind.suffix) || basename(name) !== name) return;
				const path = join(dir, name);
				if (serving?.id === id) fedPut(path, value);
				else if (asking?.id === id) asking.said.set(path, value);
			},
			gone(name) {
				if (basename(name) !== name) return;
				const path = join(dir, name);
				if (serving?.id === id) fedGone(path);
				else if (asking?.id === id) asking.said.delete(path);
			},
			ready() {
				if (asking?.id !== id) return;
				const replaced = serving;
				serving = asking;
				asking = undefined;
				replaced?.feed?.close();
				for (const [path, value] of one.said)
					kept.set(path, { stamp: "", value });
				// Writes since the feed was asked may postdate what it listed.
				settle([...one.said.keys()], one.since);
				one.said = new Map();
				// A listing or named read under way began before: this stands.
				fills += 1;
				refreshAt = Date.now() + spread(feedRefreshMs);
				unwatch();
			},
			ended() {
				// One asked that ends before it is ready is a node not answering, as
				// one that never comes ready is: neither it nor the one it was to
				// replace is trusted, and it is asked again only after a while.
				if (asking?.id === id) {
					feedLost();
					return;
				}
				if (serving?.id !== id) return;
				serving = undefined;
				one.feed?.close();
				// The one asked to replace it may still come ready. Till it does,
				// or should it end too, as it does when the node restarts, the
				// folder is read at this mirror's own moment, as after any loss.
				fallBack(true);
			},
		});
		// Nothing follows this folder: it is read here, and never asked again.
		if (feed === undefined) {
			if (asking === one) asking = undefined;
			refused = true;
			return;
		}
		one.feed = feed;
		// Ended before it was given back: nothing holds it.
		if (asking !== one && serving !== one) feed.close();
	};
	// A feed asked that hasn't said every file in time means a node not
	// answering, so neither it nor the one it was to replace is trusted;
	// one ready is asked again now and then, the only word a node lives.
	const follow = (): void => {
		const now = Date.now();
		if (asking !== undefined) {
			if (now - asking.askedAt > feedReadyMs) feedLost();
		} else if (serving !== undefined) {
			if (now >= refreshAt) askFeed();
		} else if (now >= feedAgainAt) askFeed();
	};
	const tick = (): void => {
		if (Date.now() - asked > idleMs) {
			clearInterval(clock);
			clock = undefined;
			unwatch();
			unfeed();
			return;
		}
		follow();
		// Fed, the reader keeps the folder: nothing here reads it; lost, what
		// it last said stands until this mirror's moment to read it comes.
		if (fed() || Date.now() < fallbackAt) {
			landed = Date.now();
			return;
		}
		rewatch();
		look();
		// Watched, the folder is listed again only at the backstop, for what
		// the watch missed; a new watch lists what the one lost missed.
		if (watcher !== undefined && Date.now() - landed < backstopMs) return;
		void refresh().catch(nothing);
	};
	const ask = (): void => {
		asked = Date.now();
		// The first ask reads the disk at once, and so does the first after
		// a spell in which nothing listed the folder, since a listing that
		// old would start a new peer blind. A host's conversations list it
		// off the thread each minute, so there one landed meanwhile answers
		// while it is read again. One still reading may be on a stalled
		// disk, which the thread would then wait on: the last listing
		// answers until it lands.
		if (clock === undefined) {
			const stale = Date.now() - landed > STALE_SPELLS * idleMs;
			if (order === undefined || (stale && flight === undefined)) fill();
			else void refresh().catch(nothing);
			clock = setInterval(tick, pollMs);
			clock.unref();
			follow();
			rewatch();
		}
	};
	return {
		files() {
			ask();
			return view();
		},
		// Only listed files and this process's writes are kept, so one file
		// is read without listing them all.
		file(path) {
			ask();
			return kept.get(path)?.value;
		},
		refresh,
		put(path, value) {
			writes += 1;
			written.set(path, { at: writes, value, gone: false });
			kept.set(path, { stamp: "", value });
			if (order !== undefined && !order.includes(path))
				order = [...order, path];
		},
		drop(path) {
			writes += 1;
			written.set(path, { at: writes, value: undefined, gone: true });
			kept.delete(path);
			if (order !== undefined) order = order.filter((one) => one !== path);
		},
	};
}

/** Whether a file is gone, rather than unreadable for now. */
async function missing(path: string): Promise<boolean> {
	return stat(path).then(
		() => false,
		(error: unknown) => isMissing(error),
	);
}

/** Which folder a stat found: its device and inode, together. */
function identity(folder: {
	readonly dev: number;
	readonly ino: number;
}): string {
	return `${folder.dev}:${folder.ino}`;
}

/** Whether a failed read found no folder, rather than one unreadable. */
function isMissing(error: unknown): boolean {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Nothing, for a refresh whose failure the next tick reads past. */
function nothing(): void {
	// A folder that can't be read now is read again on the next tick.
}
