/**
 * A message is never lost and never handed over twice: through a
 * session switched out, a watcher that never reports it, an old copy
 * written back, a message caught half written, and what retention
 * lets go of.
 *
 * Long because every case drives the same hoisted watcher and session
 * fixture toward one promise, never lost and never twice, and the
 * catch-up's cases need the live ones beside them to show both hold.
 */

import { execFileSync, spawn } from "node:child_process";
import {
	chmodSync,
	closeSync,
	constants,
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
	CATCH_UP_FAILED,
	type Delivered,
} from "../../../extensions/mesh-workflow/delivery.ts";
import { ASK_AGAIN_MS } from "../../../lib/mesh/owed.ts";
import { SWEPT_STAMP } from "../../../lib/mesh/retention.ts";
import {
	dayOf,
	folderTransport,
	stampedAt,
} from "../../../lib/mesh/transport.ts";
import {
	fixture,
	fromElsewhere,
	judging,
	notYours,
	type Sent,
	session,
	startSession,
} from "./support/mesh.ts";

// The folder's watcher, as a test can have it: deaf, as one is when the
// kernel drops its events, and with a message landing as it is armed;
// and how often one was armed on a messages folder through this fake.
const watching = vi.hoisted(() => ({
	deaf: false,
	armed: undefined as (() => void) | undefined,
	messages: 0,
}));
// The folders listed, on the thread and off it, while a test keeps a
// list of them.
const listing = vi.hoisted(() => ({
	dirs: undefined as string[] | undefined,
	off: undefined as string[] | undefined,
	// When each of those off the thread was listed, by the clock that
	// never runs back.
	at: undefined as number[] | undefined,
}));
// The files opened to be read, on the thread and off it, while a test
// keeps a list of them.
const reading = vi.hoisted(() => ({
	files: undefined as string[] | undefined,
	off: undefined as string[] | undefined,
	// A file whose open off the thread fails with this code while set, and
	// on the thread too when onThread says so.
	failing: undefined as
		| { name: string; code: string; onThread?: boolean }
		| undefined,
	// The files read off the thread that have been closed again.
	closed: undefined as string[] | undefined,
	// A file whose next read on the thread is followed by this, as it is
	// closed: what another process does to it just after it is read.
	closing: undefined as { name: string; after: () => void } | undefined,
	// The descriptor that file was opened as, while it is read.
	closingAs: undefined as number | undefined,
	// A file that can't be asked after, by name, while set.
	untold: undefined as string | undefined,
	// A file whose first open on the thread holds the thread this long,
	// and when that ended, by the clock that never runs back.
	slow: undefined as
		| { name: string; ms: number; ended: number | undefined }
		| undefined,
}));
// A read off the thread held until a test lets it on: the first open of
// the file at this path, which says so as it is held, and, let on, says
// so again once that read has closed its file, whoever else reads it.
const holding = vi.hoisted(() => ({
	path: undefined as string | undefined,
	held: () => {},
	read: () => {},
	open: Promise.resolve(),
	dir: undefined as string | undefined,
	listed: () => {},
	listOpen: Promise.resolve(),
	closed: () => {},
	names: undefined as string | undefined,
	named: () => {},
	namesOpen: Promise.resolve(),
}));
// A group whose joining throws, as a presence that can't be written does:
// an invite to it throws as it is taken.
const { THROWS_JOINING } = vi.hoisted(() => ({
	THROWS_JOINING: "#throws-joining",
}));
vi.mock("../../../lib/mesh/group.ts", async (importOriginal) => {
	const group =
		await importOriginal<typeof import("../../../lib/mesh/group.ts")>();
	return {
		...group,
		isJoinable: (name: string) => {
			if (name === THROWS_JOINING) throw new Error("no room to join");
			return group.isJoinable(name);
		},
	};
});
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return {
		...fs,
		readdirSync: ((...args: Parameters<typeof fs.readdirSync>) => {
			listing.dirs?.push(String(args[0]));
			return fs.readdirSync(...args);
		}) as typeof fs.readdirSync,
		openSync: ((...args: Parameters<typeof fs.openSync>) => {
			const path = String(args[0]);
			reading.files?.push(path);
			const failing = reading.failing;
			if (failing?.onThread && path.endsWith(failing.name)) {
				throw Object.assign(new Error(`${failing.code}: ${path}`), {
					code: failing.code,
				});
			}
			const slow = reading.slow;
			if (slow?.ended === undefined && slow && path.endsWith(slow.name)) {
				const until = performance.now() + slow.ms;
				// Spun rather than slept: only a thread held shows what a look
				// that holds it past its clock's tick is followed by.
				let now = performance.now();
				while (now < until) now = performance.now();
				slow.ended = now;
			}
			const opened = fs.openSync(...args);
			if (reading.closing && path.endsWith(reading.closing.name)) {
				reading.closingAs = opened;
			}
			return opened;
		}) as typeof fs.openSync,
		statSync: ((...args: Parameters<typeof fs.statSync>) => {
			const path = String(args[0]);
			if (reading.untold !== undefined && path.endsWith(reading.untold)) {
				throw Object.assign(new Error(`EACCES: ${path}`), { code: "EACCES" });
			}
			return fs.statSync(...args);
		}) as typeof fs.statSync,
		closeSync: ((...args: Parameters<typeof fs.closeSync>) => {
			fs.closeSync(...args);
			const closing = reading.closing;
			if (!closing || args[0] !== reading.closingAs) return;
			reading.closing = undefined;
			reading.closingAs = undefined;
			closing.after();
		}) as typeof fs.closeSync,
		watch: ((...args: Parameters<typeof fs.watch>) => {
			if (basename(String(args[0])) === "messages") watching.messages += 1;
			watching.armed?.();
			return watching.deaf ? { close() {} } : fs.watch(...args);
		}) as typeof fs.watch,
	};
});
vi.mock("node:fs/promises", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...fs,
		opendir: (async (...args: Parameters<typeof fs.opendir>) => {
			listing.off?.push(String(args[0]));
			listing.at?.push(performance.now());
			if (!holding.dir || String(args[0]) !== holding.dir) {
				return fs.opendir(...args);
			}
			holding.dir = undefined;
			const closed = holding.closed;
			holding.listed();
			await holding.listOpen;
			const folder = await fs.opendir(...args);
			const close = folder.close.bind(folder);
			// Said once the listing let on has ended, as its folder is closed.
			folder.close = (async () => {
				try {
					await close();
				} finally {
					closed();
				}
			}) as typeof folder.close;
			return folder;
		}) as typeof fs.opendir,
		readdir: (async (...args: Parameters<typeof fs.readdir>) => {
			if (holding.names && String(args[0]) === holding.names) {
				holding.names = undefined;
				holding.named();
				await holding.namesOpen;
			}
			return fs.readdir(...args);
		}) as typeof fs.readdir,
		open: (async (...args: Parameters<typeof fs.open>) => {
			const path = String(args[0]);
			reading.off?.push(path);
			if (reading.failing && path.endsWith(reading.failing.name)) {
				throw Object.assign(new Error(`${reading.failing.code}: ${path}`), {
					code: reading.failing.code,
				});
			}
			const held = holding.path !== undefined && path === holding.path;
			if (held) {
				holding.path = undefined;
				holding.held();
				await holding.open;
			}
			const opened = await fs.open(...args);
			const closed = reading.closed;
			if (closed) {
				const close = opened.close.bind(opened);
				opened.close = (async () => {
					try {
						await close();
					} finally {
						closed.push(path);
					}
				}) as typeof opened.close;
			}
			if (held) {
				const read = holding.read;
				const close = opened.close.bind(opened);
				// Said once it has been read, as its file is closed.
				opened.close = (async () => {
					try {
						await close();
					} finally {
						read();
					}
				}) as typeof opened.close;
			}
			return opened;
		}) as typeof fs.open,
	};
});

/**
 * Hold the first read off the thread of this message's file, at the top
 * or in its day's folder, until `release`; `read` settles once that read,
 * let go, has read it.
 */
function holdRead(id: string): {
	held: Promise<void>;
	read: Promise<void>;
	release: () => void;
} {
	let release = () => {};
	holding.open = new Promise((resolve) => {
		release = resolve;
	});
	const held = new Promise<void>((resolve) => {
		holding.held = resolve;
	});
	const read = new Promise<void>((resolve) => {
		holding.read = resolve;
	});
	const messages = join(fixture.paths.mesh, "messages");
	const top = join(messages, `${id}.json`);
	holding.path = existsSync(top)
		? top
		: join(messages, dayOf(id) ?? "", `${id}.json`);
	return { held, read, release };
}

/**
 * Lets go a read a pipe holds in its open: opened to be written, without
 * waiting, and closed, it reads as ended. A pipe no reader holds can't
 * be opened so, and needs nothing.
 */
function unblock(pipe: string): void {
	try {
		closeSync(openSync(pipe, constants.O_WRONLY | constants.O_NONBLOCK));
	} catch {
		// No read waits on it.
	}
}

/**
 * Hold the first read of this folder's names off the thread until
 * `release`, as a look lists who is present; `held` says it is held.
 */
function holdNames(dir: string): { held: Promise<void>; release: () => void } {
	let release = () => {};
	holding.namesOpen = new Promise((resolve) => {
		release = resolve;
	});
	const held = new Promise<void>((resolve) => {
		holding.named = resolve;
	});
	holding.names = dir;
	return { held, release };
}

/**
 * Hold the first listing off the thread of this folder until `release`;
 * `closed` settles once, let go, it has listed the folder to its end.
 */
function holdListing(dir: string): {
	held: Promise<void>;
	closed: Promise<void>;
	release: () => void;
} {
	let release = () => {};
	holding.listOpen = new Promise((resolve) => {
		release = resolve;
	});
	const held = new Promise<void>((resolve) => {
		holding.listed = resolve;
	});
	const closed = new Promise<void>((resolve) => {
		holding.closed = resolve;
	});
	holding.dir = dir;
	return { held, closed, release };
}

beforeEach(() => {
	holding.dir = undefined;
	watching.deaf = false;
	watching.armed = undefined;
	watching.messages = 0;
	listing.dirs = undefined;
	listing.off = undefined;
	listing.at = undefined;
	reading.files = undefined;
	reading.off = undefined;
	reading.failing = undefined;
	reading.closed = undefined;
	reading.closing = undefined;
	reading.closingAs = undefined;
	reading.untold = undefined;
	reading.slow = undefined;
	holding.names = undefined;
	holding.path = undefined;
});

// A deaf watcher the mesh never armed through this fake proves nothing:
// the real one heard the message instead. That happens where the mesh's
// transport loaded before this file's fake, as a setup file loading it
// makes it (tests/lib/internal/sandbox/loads-no-mesh-transport.test.ts).
// Checked once the test is done, after every afterEach, so a failure
// here never skips the sessions' shutdown or the fixture's removal.
function deafen(): void {
	watching.deaf = true;
	onTestFinished(() => {
		expect(
			watching.messages,
			"the mesh armed its messages folder's watcher through this file's fake of node:fs; none means the transport loaded before the fake, or never watched",
		).toBeGreaterThan(0);
	});
}

/** Every message text handed over in full, once per handing. */
const handed = (sent: Sent[]) =>
	sent.flatMap(
		({ message }) =>
			(message.details as Delivered | undefined)?.messages.map(
				(one) => one.text,
			) ?? [],
	);

/**
 * The message files opened to be read, on the thread or off it, by a
 * look asked for as a run ends, by name: a message `landing` lands for
 * it with the watcher deaf, and the look is over once that is handed
 * over, since it reads every id before it hands any.
 */
async function readByALook(
	{ sent, fire }: Awaited<ReturnType<typeof startSession>>,
	landing: string,
): Promise<string[]> {
	reading.files = [];
	reading.off = [];
	fromElsewhere({ to: ["@7M6JKG"], intent: "question", text: landing });
	await fire("agent_end");
	await vi.waitFor(() => expect(handed(sent)).toContain(landing));
	const read = [...reading.files, ...reading.off].map((file) => basename(file));
	reading.files = undefined;
	reading.off = undefined;
	return read;
}

describe("a session switched out", () => {
	it("lets go of a message still being judged, never reading the old session's context", async () => {
		// On 29 October a rollover switched a session out while its mesh
		// was mid-way through work; that work then read the old context,
		// which pi had made stale, and the throw cost the session its ears.
		let answer: (value: unknown) => void = () => {};
		let judged = false;
		let stale = false;
		let staleReads = 0;
		const read = <T>(value: T): T => {
			if (stale) staleReads += 1;
			return value;
		};
		const first = await startSession(
			{},
			{
				modelRegistry: {
					getAvailableOfType: async () => [
						{ provider: "typesafe", id: "jev-latest" },
					],
					classify: () =>
						new Promise((resolve) => {
							judged = true;
							answer = resolve;
						}),
				},
				isIdle: () => read(true),
				sessionManager: {
					getSessionId: () => read(session),
					getSessionFile: () => read(join(fixture.root, `${session}.jsonl`)),
					getBranch: () => read([]),
					getSessionName: () => read(undefined),
					getCwd: () => read(fixture.root),
				},
			},
		);
		fromElsewhere({ text: "merging core.nix#330 now" });
		await vi.waitFor(() =>
			expect(judged, "the message reached the classifier").toBe(true),
		);

		await first.fire("session_shutdown", { reason: "resume" });
		stale = true;
		answer({ stopReason: "stop", answers: { about: notYours } });
		// A real pause: the test is that the late verdict reads and sends nothing.
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(staleReads).toBe(0);
		expect(first.sent).toEqual([]);
	});
});

describe("a message never lost", () => {
	const slow = { settleMs: 400, spreadMs: 0 };
	const day = 24 * 60 * 60 * 1000;

	/**
	 * The messages folder, with 7M6JKG's read marker two days before
	 * `now` as `floor`, and how to read the marker as it stands.
	 */
	const markedTwoDaysBack = (now: number) => {
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		const floor = `${now - 2 * day}-X-1-bbbbbbbb`;
		writeFileSync(join(dir, ".read-7M6JKG"), floor);
		return {
			dir,
			floor,
			marker: () => folderTransport(dir).lastRead(["7M6JKG"]),
		};
	};

	/** The day's folder a message stamped at this time settles into. */
	const dayFolder = (at: number) =>
		join(
			fixture.paths.mesh,
			"messages",
			new Date(at).toISOString().slice(0, 10),
		);

	/** A question to this peer, or `to`, stamped at this time, kept in its day's folder. */
	const settled = (
		at: number,
		text: string,
		to = ["@7M6JKG"],
		over: Record<string, unknown> = {},
	): string => {
		const id = `${at}-WCJQSG-7-dddddddd`;
		mkdirSync(dayFolder(at), { recursive: true });
		writeFileSync(
			join(dayFolder(at), `${id}.json`),
			JSON.stringify({
				v: 1,
				id,
				at: new Date(at).toISOString(),
				from: "WCJQSG",
				to,
				intent: "question",
				text,
				pid: 7,
				...over,
			}),
		);
		return id;
	};

	it("is caught up on without listing the days before the peer last read", async () => {
		// Listing every day's folder at each start took 325 ms of a wake on
		// 15 November, for ids it then passed by as read.
		const now = Date.now();
		settled(now - 4 * day, "7M6JKG: read days ago?");
		const dir = join(fixture.paths.mesh, "messages");
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		settled(now - 2 * day + 1000, "7M6JKG: since you read?");
		settled(now - day, "7M6JKG: yesterday?");
		// Swept this hour already, as a busy machine is, so what is listed
		// is the catch-up's alone.
		writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
		listing.dirs = [];
		listing.off = [];

		const { sent } = await startSession();
		await vi.waitFor(() => expect(handed(sent)).toHaveLength(2));
		const listed = [...listing.dirs, ...listing.off];
		listing.dirs = undefined;
		listing.off = undefined;

		expect(handed(sent).sort()).toEqual([
			"7M6JKG: since you read?",
			"7M6JKG: yesterday?",
		]);
		expect(listed).toContain(dayFolder(now - day));
		expect(listed, "a day all read before the peer last read").not.toContain(
			dayFolder(now - 4 * day),
		);
	});

	it("is caught up on without listing or reading its folders on the thread", async () => {
		// On 26 November one start's catch-up held its host's thread for
		// 32 s, reading each message since its peer last read, one file at
		// a time, while every conversation in the host waited.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const yesterday = settled(now - day, "7M6JKG: yesterday?");
		const lately = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: lately?",
		});
		writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
		listing.dirs = [];
		listing.off = [];
		reading.files = [];
		reading.off = [];

		const { sent } = await startSession();
		await vi.waitFor(() => expect(handed(sent)).toHaveLength(2));
		const listed = listing.dirs;
		const listedOff = listing.off;
		const read = reading.files;
		const readOff = reading.off;
		listing.dirs = undefined;
		listing.off = undefined;
		reading.files = undefined;
		reading.off = undefined;

		expect(handed(sent).sort()).toEqual([
			"7M6JKG: lately?",
			"7M6JKG: yesterday?",
		]);
		expect(
			read.filter(
				(file) =>
					file.endsWith(`${yesterday}.json`) ||
					file.endsWith(`${lately.id}.json`),
			),
			"the messages caught up on, read on the thread",
		).toEqual([]);
		expect(
			listed.filter(
				(folder) => folder === dir || folder === dayFolder(now - day),
			),
			"the folders caught up from, listed on the thread",
		).toEqual([]);
		// What wasn't done on the thread was done off it, so the absences
		// above count only while these fakes are the ones the catch-up uses.
		expect(
			readOff.some((file) => file.endsWith(`${yesterday}.json`)),
			"the message caught up on, read off the thread",
		).toBe(true);
		expect(
			listedOff,
			"the folders caught up from, listed off the thread",
		).toEqual(expect.arrayContaining([dir, dayFolder(now - day)]));
	});

	it("lists the top folder once as it catches up", async () => {
		// Listed once for what it marks seen and again for what it catches
		// up on, both at once, the top was a start's slowest listing.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const yesterday = settled(now - day, "7M6JKG: yesterday?");
		const read = holdRead(yesterday);
		listing.off = [];

		const { sent } = await startSession();
		await read.held;
		const listed = listing.off;
		listing.off = undefined;
		read.release();

		expect(
			listed.filter((folder) => folder === dir),
			"the top, listed by the catch-up",
		).toEqual([dir]);
		await vi.waitFor(() =>
			expect(handed(sent)).toEqual(["7M6JKG: yesterday?"]),
		);
	});

	it("is heard as it lands while the catch-up reads, the marker kept behind what is read", async () => {
		// Handed over before the catch-up had taken its own, a message
		// carried the marker past one still being read, which a restart
		// then lost; held until the catch-up ended, it left the peer deaf.
		const now = Date.now();
		const { floor, marker } = markedTwoDaysBack(now);
		const yesterday = settled(now - day, "7M6JKG: yesterday?");
		const read = holdRead(yesterday);

		const { sent } = await startSession({}, { isIdle: () => true });
		await read.held;
		const lately = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: lately?",
		});

		await vi.waitFor(() =>
			expect(handed(sent), "heard while the catch-up read").toEqual([
				"7M6JKG: lately?",
			]),
		);
		expect(marker(), "the marker, while yesterday's is read").toBe(floor);
		read.release();
		await vi.waitFor(() => expect(handed(sent)).toHaveLength(2));
		await vi.waitFor(() => expect(marker()).toBe(lately.id));
	});

	it("is heard as it lands while the catch-up lists, the marker kept behind the backlog", async () => {
		// Listed off the thread, the catch-up had claimed nothing yet, so a
		// message handed over meanwhile carried the marker past the backlog,
		// which a restart then never caught up on.
		const now = Date.now();
		const { dir, floor, marker } = markedTwoDaysBack(now);
		// Swept just now, so the listing held is the catch-up's, not a sweep's.
		writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
		settled(now - day, "7M6JKG: yesterday?");
		const listed = holdListing(dir);

		const { sent } = await startSession({}, { isIdle: () => true });
		await listed.held;
		const lately = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: lately?",
		});

		await vi.waitFor(() =>
			expect(handed(sent), "heard while the catch-up listed").toEqual([
				"7M6JKG: lately?",
			]),
		);
		expect(marker(), "the marker, while the backlog is listed").toBe(floor);
		listed.release();
		await vi.waitFor(() => expect(handed(sent)).toHaveLength(2));
		await vi.waitFor(() => expect(marker()).toBe(lately.id));
	});

	// Read as no message, one whose file failed for want of a free file
	// descriptor was let go, so the marker passed it and no start had it;
	// one the disk failed to give back once was lost for good the same way.
	it.each(["EMFILE", "EIO"])(
		"holds the marker behind a message whose file failed with %s, for the next start",
		async (code) => {
			const now = Date.now();
			const { floor, marker } = markedTwoDaysBack(now);
			const yesterday = settled(now - day, "7M6JKG: yesterday?");
			const lately = fromElsewhere({
				to: ["@7M6JKG"],
				intent: "question",
				text: "7M6JKG: lately?",
			});
			reading.failing = { name: `${yesterday}.json`, code };
			const first = await startSession({}, { isIdle: () => true });

			await vi.waitFor(() =>
				expect(handed(first.sent)).toEqual(["7M6JKG: lately?"]),
			);
			expect(marker(), "the marker, behind the message unread").toBe(floor);
			reading.failing = undefined;
			await first.fire("session_shutdown");

			const again = await startSession({}, { isIdle: () => true });
			await vi.waitFor(() =>
				expect(handed(again.sent), "read by the next start").toContain(
					"7M6JKG: yesterday?",
				),
			);
			await vi.waitFor(() => expect(marker()).toBe(lately.id));
		},
	);

	it("hands over a settled message it couldn't read now at the next look", async () => {
		// Held from its day's folder, which no look lists, it was never read
		// again, so the marker stayed behind it until the next start.
		const now = Date.now();
		const { marker } = markedTwoDaysBack(now);
		const yesterday = settled(now - day, "7M6JKG: yesterday?");
		const lately = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: lately?",
		});
		reading.failing = { name: `${yesterday}.json`, code: "EMFILE" };
		const { sent, fire } = await startSession({}, { isIdle: () => true });

		await vi.waitFor(() => expect(handed(sent)).toEqual(["7M6JKG: lately?"]));
		reading.failing = undefined;
		await fire("agent_end");

		await vi.waitFor(() => expect(marker()).toBe(lately.id));
		expect(handed(sent), "each handed over once").toEqual([
			"7M6JKG: lately?",
			"7M6JKG: yesterday?",
		]);
	});

	it("hands over no message held unread whose withdrawal came while it couldn't be read", async () => {
		// The withdrawal couldn't read what it named, so it withdrew nothing,
		// and the look that read the message at last handed it over after it.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const asked = settled(now - day, "7M6JKG: still yours?");
		const withdrawal = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: not yours after all?",
			pid: 7,
			supersedes: asked,
		});
		const marker = () => folderTransport(dir).lastRead(["7M6JKG"]);
		reading.failing = { name: `${asked}.json`, code: "EMFILE", onThread: true };
		const { sent, fire } = await startSession({}, { isIdle: () => true });

		await vi.waitFor(() =>
			expect(handed(sent)).toEqual(["7M6JKG: not yours after all?"]),
		);
		reading.failing = undefined;
		await fire("agent_end");

		await vi.waitFor(() => expect(marker()).toBe(withdrawal.id));
		expect(handed(sent), "the question withdrawn").toEqual([
			"7M6JKG: not yours after all?",
		]);
	});

	it("hands over a message held unread that another sender tried to withdraw meanwhile", async () => {
		// Only the sender may withdraw a message, held unread or not; a
		// stranger's withdrawal kept ahead must not drop it when read.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const asked = settled(now - day, "7M6JKG: still yours?");
		fromElsewhere({
			from: "QQ1QQ1",
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: not yours after all?",
			pid: 99,
			supersedes: asked,
		});
		reading.failing = { name: `${asked}.json`, code: "EMFILE", onThread: true };
		const { sent, fire } = await startSession({}, { isIdle: () => true });

		await vi.waitFor(() =>
			expect(handed(sent)).toEqual(["7M6JKG: not yours after all?"]),
		);
		reading.failing = undefined;
		await fire("agent_end");

		await vi.waitFor(() =>
			expect(
				handed(sent),
				"the question, not the stranger's to withdraw",
			).toEqual(["7M6JKG: not yours after all?", "7M6JKG: still yours?"]),
		);
	});

	it("hands over no message withdrawn while it couldn't be read, across a start in the same runtime", async () => {
		// Begun afresh at each start, the withdrawals kept ahead forgot one
		// already handed over, which the next start found seen and never read
		// again, so the message it withdrew was handed over after it.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const asked = settled(now - day, "7M6JKG: still yours?");
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: not yours after all?",
			pid: 7,
			supersedes: asked,
		});
		const marker = () => folderTransport(dir).lastRead(["7M6JKG"]);
		const branch: unknown[] = [];
		reading.failing = { name: `${asked}.json`, code: "EMFILE", onThread: true };
		const { sent, fire, restart } = await startSession(
			{},
			{ isIdle: () => true },
			branch,
		);
		await vi.waitFor(() =>
			expect(handed(sent)).toEqual(["7M6JKG: not yours after all?"]),
		);
		await fire("session_shutdown");

		// What it handed over, in its branch as pi keeps it, and the message
		// read at last by the start after, with one landed between the two,
		// which the start after hands over once it has caught up.
		for (const { message } of sent) {
			branch.push({
				type: "custom_message",
				customType: message.customType,
				details: message.details,
			});
		}
		const lately = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: lately?",
		});
		reading.failing = undefined;
		await restart();

		await vi.waitFor(() => expect(marker()).toBe(lately.id));
		expect(handed(sent), "the question withdrawn").toEqual([
			"7M6JKG: not yours after all?",
			"7M6JKG: lately?",
		]);
	});

	it("lets go a message it couldn't read now once a look finds it another's", async () => {
		// Held on the front while unread, one a look later read as another
		// peer's was never let go, so the marker stayed behind it for the
		// rest of the session.
		const now = Date.now();
		const { floor, marker } = markedTwoDaysBack(now);
		const others = fromElsewhere({ to: ["@QQ1QQ1"], text: "not yours" });
		const lately = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: lately?",
		});
		reading.failing = { name: `${others.id}.json`, code: "EMFILE" };
		const { sent, fire } = await startSession({}, { isIdle: () => true });

		await vi.waitFor(() => expect(handed(sent)).toEqual(["7M6JKG: lately?"]));
		expect(marker(), "the marker, behind the message unread").toBe(floor);
		reading.failing = undefined;
		await fire("agent_end");

		await vi.waitFor(() => expect(marker()).toBe(lately.id));
		expect(handed(sent), "the other's, never handed over").toEqual([
			"7M6JKG: lately?",
		]);
	});

	it("hands over the rest of what it caught up on when taking one throws", async () => {
		// A throw taking one message threw out the whole catch-up, so every
		// message in it waited for the next start, said only on a screen.
		const now = Date.now();
		const { marker } = markedTwoDaysBack(now);
		const first = settled(now - day, "7M6JKG: first?");
		const throwing = settled(now - day + 1, "7M6JKG: join us?", ["@7M6JKG"], {
			invite: THROWS_JOINING,
		});
		settled(now - day + 2, "7M6JKG: last?");

		const { sent, entries } = await startSession({}, { isIdle: () => true });

		await vi.waitFor(() =>
			expect(handed(sent)).toEqual(["7M6JKG: first?", "7M6JKG: last?"]),
		);
		expect(
			entries.filter(({ type }) => type === CATCH_UP_FAILED),
			"what couldn't be taken, said in the session's log by id",
		).toEqual([
			{
				type: CATCH_UP_FAILED,
				data: { id: throwing, why: "no room to join" },
			},
		]);
		expect(marker(), "the marker, behind the one held").toBe(first);
	});

	it("hands over the rest of what a look finds when taking one throws", async () => {
		// A throw taking one message threw the whole look out: what it took
		// before was marked seen but never routed, said nowhere.
		deafen();
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: ready?",
		});
		const { sent, fire, entries } = await startSession(
			{},
			{ isIdle: () => true },
		);
		// Caught up, so what follows is the look's alone.
		await vi.waitFor(() => expect(handed(sent)).toEqual(["7M6JKG: ready?"]));
		const first = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: first?",
		});
		const throwing = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "fyi",
			text: "7M6JKG: join us?",
			invite: THROWS_JOINING,
		});
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: last?",
		});

		await fire("agent_end");

		await vi.waitFor(() =>
			expect(handed(sent)).toEqual([
				"7M6JKG: ready?",
				"7M6JKG: first?",
				"7M6JKG: last?",
			]),
		);
		expect(
			entries.filter(({ type }) => type === CATCH_UP_FAILED),
			"what couldn't be taken, said in the session's log by id",
		).toEqual([
			{
				type: CATCH_UP_FAILED,
				data: { id: throwing.id, why: "no room to join" },
			},
		]);
		const dir = join(fixture.paths.mesh, "messages");
		expect(
			folderTransport(dir).lastRead(["7M6JKG"]),
			"the marker, behind the one held for the next start",
		).toBe(first.id);
	});

	it("hands over what it hears after one whose taking throws as it lands", async () => {
		// The watcher's take had no catch: a throw as one landed went into
		// the watcher, said nowhere, the message never held for a start.
		const { sent, entries } = await startSession({}, { isIdle: () => true });
		const ready = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: ready?",
		});
		await vi.waitFor(() => expect(handed(sent)).toEqual(["7M6JKG: ready?"]));
		const throwing = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "fyi",
			text: "7M6JKG: join us?",
			invite: THROWS_JOINING,
		});
		await vi.waitFor(() =>
			expect(
				entries.filter(({ type }) => type === CATCH_UP_FAILED),
				"what couldn't be taken, said in the session's log by id",
			).toEqual([
				{
					type: CATCH_UP_FAILED,
					data: { id: throwing.id, why: "no room to join" },
				},
			]),
		);
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: last?",
		});

		await vi.waitFor(() =>
			expect(handed(sent)).toEqual(["7M6JKG: ready?", "7M6JKG: last?"]),
		);
		const dir = join(fixture.paths.mesh, "messages");
		expect(
			folderTransport(dir).lastRead(["7M6JKG"]),
			"the marker, behind the one held for the next start",
		).toBe(ready.id);
	});

	it("is caught up on at the next start when handing what it caught up on over throws", async () => {
		// Let go on a throw, what was caught up on, already seen here, was
		// passed by the marker, so no later start had it either.
		const now = Date.now();
		const { dir, floor, marker } = markedTwoDaysBack(now);
		writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
		settled(now - day, "7M6JKG: yesterday?");
		const listed = holdListing(dir);
		const first = await startSession({}, { isIdle: () => true });
		await listed.held;
		// Handing over throws once, as the catch-up is handed, then as any
		// session's: armed while it lists, before it has anything to hand.
		let refused = 0;
		const push = first.sent.push.bind(first.sent);
		first.sent.push = (...items) => {
			refused += 1;
			if (refused === 1) throw new Error("no turn to tell");
			return push(...items);
		};
		listed.release();
		await vi.waitFor(() =>
			expect(refused, "handing the catch-up over threw").toBe(1),
		);
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: lately?",
		});
		await vi.waitFor(() =>
			expect(handed(first.sent)).toContain("7M6JKG: lately?"),
		);
		expect(handed(first.sent), "handed over though it threw").toEqual([
			"7M6JKG: lately?",
		]);
		expect(
			first.entries.filter(({ type }) => type === CATCH_UP_FAILED),
			"the throw, said in the session's log though it has no screen",
		).toEqual([{ type: CATCH_UP_FAILED, data: { why: "no turn to tell" } }]);
		expect(marker(), "the marker, past what the throw left unshown").toBe(
			floor,
		);
		await first.fire("session_shutdown");

		const again = await startSession({}, { isIdle: () => true });
		await vi.waitFor(() =>
			expect(handed(again.sent), "caught up on by the next start").toContain(
				"7M6JKG: yesterday?",
			),
		);
	});

	it("hands over no message a withdrawal heard while the catch-up read replaced", async () => {
		// Read off the thread, the backlog's question was handed over in full
		// after the withdrawal heard meanwhile, as if it still stood.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const asked = settled(now - day, "7M6JKG: still yours?");
		const read = holdRead(asked);
		const { sent } = await startSession({}, { isIdle: () => true });
		await read.held;
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: not yours after all?",
			pid: 7,
			supersedes: asked,
		});
		await vi.waitFor(() =>
			expect(handed(sent)).toContain("7M6JKG: not yours after all?"),
		);

		read.release();
		// Once its read is back and the thread has turned, the catch-up has
		// handed over what it would, however slow the machine.
		await read.read;
		await new Promise((resolve) => setImmediate(resolve));
		expect(handed(sent), "the question withdrawn").toEqual([
			"7M6JKG: not yours after all?",
		]);
	});

	/** A classifier's answer that a message is about this peer's own work. */
	const yours = {
		type: "choice",
		choice: "receiver",
		probabilities: { receiver: 0.93, other: 0.05, machine: 0.02 },
	};

	/** A classifier each of whose verdicts waits until the test gives it. */
	const heldVerdicts = () => {
		const asked: ((value: unknown) => void)[] = [];
		return {
			asked,
			ctx: {
				isIdle: () => true,
				modelRegistry: {
					getAvailableOfType: async () => [
						{ provider: "typesafe", id: "jev-latest" },
					],
					classify: () =>
						new Promise((resolve) => {
							asked.push(resolve);
						}),
				},
			},
			/** Give the verdict asked for at this turn: not this peer's work, unless said. */
			answer: (at: number, about: unknown = notYours) =>
				asked[at]?.({ stopReason: "stop", answers: { about } }),
		};
	};

	/** What this peer is asked again, as a while has passed unanswered. */
	const askedAgain = async (fire: (event: string) => unknown, sent: Sent[]) => {
		const later = Date.now() + ASK_AGAIN_MS + 1;
		const clock = vi.spyOn(Date, "now").mockReturnValue(later);
		try {
			const before = sent.length;
			await fire("agent_end");
			return handedIn(sent.slice(before));
		} finally {
			clock.mockRestore();
		}
	};

	/** Every message text handed over again with a turn asking for it. */
	const handedIn = (sent: Sent[]) =>
		sent
			.filter(({ message }) => String(message.content).includes("Asked again"))
			.flatMap(
				({ message }) =>
					(message.details as Delivered | undefined)?.messages.map(
						(one) => one.text,
					) ?? [],
			);

	it("hands over no message whose withdrawal was still judged as the catch-up read it", async () => {
		// Withdrawn only once its withdrawal was judged, a question the
		// catch-up read meanwhile was handed over after it had been withdrawn.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const asked = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: still yours?",
			pid: 7,
		});
		const read = holdRead(asked.id);
		const verdicts = heldVerdicts();
		const { sent, fire } = await startSession({}, verdicts.ctx);
		await read.held;
		fromElsewhere({
			text: "never mind that question",
			pid: 7,
			supersedes: asked.id,
		});
		await vi.waitFor(() =>
			expect(verdicts.asked, "the withdrawal judged").toHaveLength(1),
		);

		read.release();
		// Once its read is back and the thread has turned, the catch-up has
		// routed what it read, however slow the machine.
		await read.read;
		await new Promise((resolve) => setImmediate(resolve));
		verdicts.answer(0);
		await vi.waitFor(() =>
			expect(handed(sent)).toContain("never mind that question"),
		);

		expect(handed(sent), "the question withdrawn").toEqual([
			"never mind that question",
		]);
		expect(
			await askedAgain(fire, sent),
			"owed for the question withdrawn",
		).toEqual([]);
	});

	it("hands over no message withdrawn while it was judged", async () => {
		// Routed once judged, a message whose withdrawal was taken while it
		// was judged was handed over as if it still stood.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const original = fromElsewhere({
			text: "merging core.nix#330 now",
			pid: 7,
		});
		const verdicts = heldVerdicts();
		const { sent } = await startSession({}, verdicts.ctx);
		await vi.waitFor(() =>
			expect(verdicts.asked, "the catch-up judged").toHaveLength(1),
		);
		fromElsewhere({
			text: "not merging core.nix#330 after all",
			pid: 7,
			supersedes: original.id,
		});
		await vi.waitFor(() =>
			expect(verdicts.asked, "the withdrawal judged").toHaveLength(2),
		);

		// Its own work, so it would be handed over in full, not glanced at.
		verdicts.answer(0, yours);
		verdicts.answer(1);
		await vi.waitFor(() =>
			expect(handed(sent)).toContain("not merging core.nix#330 after all"),
		);

		expect(handed(sent), "the message withdrawn").toEqual([
			"not merging core.nix#330 after all",
		]);
	});

	// How many messages the catch-up reads at once (READING_AT_ONCE).
	const FIRST_BATCH = 32;

	it("reads no further once its session has ended", async () => {
		// Only a start in the same runtime stopped it, so a session closed
		// or reloaded mid catch-up read its whole backlog to the end.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		// More than one batch of reads at once.
		const ids = Array.from({ length: 40 }, (_, at) =>
			settled(now - day + at, `7M6JKG: number ${at}?`),
		);
		const read = holdRead(ids[0] ?? "");
		reading.off = [];
		reading.closed = [];
		const { fire } = await startSession({}, { isIdle: () => true });
		await read.held;
		await fire("session_shutdown");

		read.release();
		// Once every read of the first batch has closed and the thread has
		// turned, a catch-up reading on would have opened the next batch.
		const batch = ids.slice(0, FIRST_BATCH);
		await vi.waitFor(() =>
			expect(
				batch.filter((id) =>
					reading.closed?.some((file) => file.endsWith(`${id}.json`)),
				),
			).toEqual(batch),
		);
		await new Promise((resolve) => setImmediate(resolve));
		const next = ids[FIRST_BATCH] ?? "";
		expect(
			reading.off.some((file) => file.endsWith(`${next}.json`)),
			"read the backlog's next batch after the session ended",
		).toBe(false);
	});

	/**
	 * A file under this id whose message says its id is the empty one,
	 * the catch-up's listing's, as anyone on the account can write one.
	 */
	const forged = (id: string, over: Record<string, unknown> = {}) => {
		writeFileSync(
			join(fixture.paths.mesh, "messages", `${id}.json`),
			JSON.stringify({
				v: 1,
				id: "",
				at: new Date(stampedAt(id) ?? Date.now()).toISOString(),
				from: "QQQQQQ",
				to: ["@7M6JKG"],
				intent: "question",
				text: "7M6JKG: forged?",
				pid: 1,
				...over,
			}),
		);
	};

	it("hands over no file whose message names another id, the marker kept behind the backlog", async () => {
		// The front is held by file and handed by envelope, so an envelope
		// naming another id let go a hold it never took, the catch-up's
		// listing among them, whose id is the empty one.
		const now = Date.now();
		const { dir, floor, marker } = markedTwoDaysBack(now);
		// Swept just now, so the listing held is the catch-up's, not a sweep's.
		writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
		settled(now - day, "7M6JKG: yesterday?");
		const listed = holdListing(dir);
		const { sent } = await startSession({}, { isIdle: () => true });
		await listed.held;
		forged(`${now}-QQQQQQ-1-eeeeeeee`);
		const after = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: after?",
		});

		await vi.waitFor(() => expect(handed(sent)).toContain("7M6JKG: after?"));
		expect(handed(sent), "the file whose message names another id").toEqual([
			"7M6JKG: after?",
		]);
		expect(marker(), "the marker, while the backlog is listed").toBe(floor);
		listed.release();
		await vi.waitFor(() =>
			expect(handed(sent)).toEqual(["7M6JKG: after?", "7M6JKG: yesterday?"]),
		);
		await vi.waitFor(() => expect(marker()).toBe(after.id));
	});

	it("keeps the marker behind the backlog when what a withdrawal names says it is another message", async () => {
		// Replaced as the message its file was named for, an original whose
		// envelope said its id was the empty one was handed over under that
		// id, which let go the catch-up's listing, so the marker passed the
		// backlog not yet read.
		const now = Date.now();
		const { dir, floor, marker } = markedTwoDaysBack(now);
		// Swept just now, so the listing held is the catch-up's, not a sweep's.
		writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
		settled(now - day, "7M6JKG: yesterday?");
		const listed = holdListing(dir);
		const { sent } = await startSession({}, { isIdle: () => true });
		await listed.held;
		const original = `${now}-WCJQSG-7-eeeeeeee`;
		forged(original, { from: "WCJQSG", pid: 7 });
		const withdrawal = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: never mind?",
			pid: 7,
			supersedes: original,
		});

		await vi.waitFor(() =>
			expect(handed(sent)).toEqual(["7M6JKG: never mind?"]),
		);
		expect(marker(), "the marker, while the backlog is listed").toBe(floor);
		listed.release();
		await vi.waitFor(() =>
			expect(handed(sent)).toEqual([
				"7M6JKG: never mind?",
				"7M6JKG: yesterday?",
			]),
		);
		await vi.waitFor(() => expect(marker()).toBe(withdrawal.id));
	});

	// The catch-up's listing passed a pipe by, but its read opened the top
	// first: one under a day's message's name held that read until written
	// to, and every message behind it with it.
	it.skipIf(process.platform === "win32")(
		"is caught up on from its day's folder though a pipe at the top bears its name",
		async () => {
			const now = Date.now();
			const dir = join(fixture.paths.mesh, "messages");
			mkdirSync(dir, { recursive: true });
			writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
			// Swept just now, so the pipe is met by the catch-up, not a sweep.
			writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
			const yesterday = settled(now - day, "7M6JKG: yesterday?");
			const pipe = join(dir, `${yesterday}.json`);
			execFileSync("mkfifo", [pipe]);
			onTestFinished(() => unblock(pipe));

			const { sent } = await startSession({}, { isIdle: () => true });

			await vi.waitFor(() =>
				expect(handed(sent)).toEqual(["7M6JKG: yesterday?"]),
			);
		},
	);

	// The watcher reads what lands on the thread, so a pipe landing under a
	// message's name held it, and every conversation in a host, until
	// something wrote to the pipe. How long a pipe holds it here, at most:
	// past any wait for a message heard, short of the test's own timeout.
	const HELD_MS = 3000;
	it.skipIf(process.platform === "win32")(
		"hears what lands after a pipe lands at the top under a message's name",
		async () => {
			const dir = join(fixture.paths.mesh, "messages");
			mkdirSync(dir, { recursive: true });
			const { sent } = await startSession({}, { isIdle: () => true });
			const pipe = join(dir, `${Date.now()}-QQQQQQ-1-ffffffff.json`);
			const from = Date.now();
			execFileSync("mkfifo", [pipe]);
			// A thread held by the pipe runs nothing here, so another process
			// lets it go once HELD_MS have passed: opened both ways, a pipe never
			// waits, and closed, it reads as ended. So a held thread fails the
			// test rather than hanging it.
			const letGo = spawn(
				"sh",
				["-c", `sleep ${HELD_MS / 1000}; exec 3<>"$0"`, pipe],
				{ stdio: "ignore" },
			);
			onTestFinished(() => {
				letGo.kill();
			});
			fromElsewhere({ to: ["@7M6JKG"], text: "after the pipe" });

			await vi.waitFor(() => expect(handed(sent)).toEqual(["after the pipe"]));
			expect(
				Date.now() - from,
				"heard only once another process let go the pipe holding the thread",
			).toBeLessThan(HELD_MS);
		},
	);

	it("counts the start caught up only once what it caught up on is routed", async () => {
		// Routing went unawaited, so the start counted as caught up while
		// its catch-up was still judged, and a look meanwhile ran beside it.
		// Its looks a minute apart, as by default, so only a look asked for
		// is one: the one owed once caught up is then the only look after.
		deafen();
		const asked: ((value: unknown) => void)[] = [];
		fromElsewhere({ text: "merging core.nix#330 now" });
		const { fire } = await startSession(
			{},
			{
				isIdle: () => true,
				modelRegistry: {
					getAvailableOfType: async () => [
						{ provider: "typesafe", id: "jev-latest" },
					],
					classify: () =>
						new Promise((resolve) => {
							asked.push(resolve);
						}),
				},
			},
		);
		await vi.waitFor(() =>
			expect(asked, "the catch-up judged").toHaveLength(1),
		);
		fromElsewhere({ text: "merging core.nix#331 now" });
		// A look asked for as a run ends, while the catch-up is still judged.
		// A look that reads lists the folder as it is asked for, before it
		// waits on anything, so what it listed is known once the thread turns.
		listing.off = [];
		await fire("agent_end");
		await new Promise((resolve) => setImmediate(resolve));
		const listed = listing.off;
		listing.off = undefined;
		expect(
			listed,
			"the messages listed by a look while the catch-up was judged",
		).not.toContain(join(fixture.paths.mesh, "messages"));
		expect(asked, "judged by a look while the catch-up was").toHaveLength(1);

		for (const answer of asked)
			answer({ stopReason: "stop", answers: { about: notYours } });
		await vi.waitFor(() =>
			expect(asked, "judged by the look owed once caught up").toHaveLength(2),
		);
		for (const answer of asked)
			answer({ stopReason: "stop", answers: { about: notYours } });
	});

	it("moves the marker past what was heard meanwhile once the catch-up lets go what isn't its", async () => {
		// Letting go of one read for another peer only forgot it, so one
		// handed over behind it held the marker back until the next landed.
		const now = Date.now();
		const { floor, marker } = markedTwoDaysBack(now);
		const another = settled(now - day, "ZZZZZZ: yours?", ["@ZZZZZZ"]);
		const read = holdRead(another);

		const { sent } = await startSession({}, { isIdle: () => true });
		await read.held;
		const lately = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: lately?",
		});
		await vi.waitFor(() => expect(handed(sent)).toEqual(["7M6JKG: lately?"]));
		expect(marker(), "the marker, while another's is read").toBe(floor);

		read.release();
		await vi.waitFor(() =>
			expect(marker(), "the marker once another's was let go").toBe(lately.id),
		);
	});

	it("reads a message of its floor's day written back at the top, though it hands it over never", async () => {
		// Only the top's ids are marked seen at start: marking every id listed
		// would hold the floor's whole day in memory in each conversation, and
		// one written back at the top would go unread, its answers and ends
		// never counted.
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		const floorAt = now - 2000;
		writeFileSync(join(dir, ".read-7M6JKG"), `${floorAt}-X-1-bbbbbbbb`);
		writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
		const read = settled(floorAt - 1000, "7M6JKG: read already?");
		const { sent } = await startSession({}, { isIdle: () => true });
		fromElsewhere({ to: ["@7M6JKG"], text: "news" });
		await vi.waitFor(() => expect(handed(sent)).toEqual(["news"]));
		reading.files = [];

		writeFileSync(
			join(dir, `${read}.json`),
			readFileSync(join(dayFolder(floorAt - 1000), `${read}.json`)),
		);
		fromElsewhere({ to: ["@7M6JKG"], text: "after" });
		await vi.waitFor(() => expect(handed(sent)).toEqual(["news", "after"]));
		const opened = reading.files;
		reading.files = undefined;

		expect(
			opened.some((file) => file.endsWith(`${read}.json`)),
			"the copy written back, read for what it answers and ends",
		).toBe(true);
	});

	it("is caught up on once, by the start that overtook a catch-up still reading", async () => {
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const yesterday = settled(now - day, "7M6JKG: yesterday?");
		const read = holdRead(yesterday);
		const { sent, fire, restart } = await startSession(
			{},
			{ isIdle: () => true },
		);
		await read.held;
		await fire("session_shutdown");

		// The same runtime starting again, while the first read is still held.
		await restart();
		await vi.waitFor(() =>
			expect(handed(sent)).toEqual(["7M6JKG: yesterday?"]),
		);
		read.release();
		// Once its read is back and the thread has turned, the first start's
		// catch-up has ended, however slow the machine.
		await read.read;
		await new Promise((resolve) => setImmediate(resolve));

		expect(handed(sent), "handed over once, by the start that stands").toEqual([
			"7M6JKG: yesterday?",
		]);
		// And on the turn after, should the first start's catch-up route late.
		await new Promise((resolve) => setImmediate(resolve));
		expect(handed(sent), "handed over once, a turn later").toEqual([
			"7M6JKG: yesterday?",
		]);
	});

	it("is caught up on once, by the start that overtook a catch-up still listing", async () => {
		// Let on once overtaken, a catch-up still listing claimed the backlog
		// as seen, then, no longer standing, handed none of it over, so the
		// start that overtook it found all of it seen already.
		const now = Date.now();
		const { dir, marker } = markedTwoDaysBack(now);
		// Swept just now, so the listings held are the catch-ups', not a sweep's.
		writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
		// At the top, so a catch-up lists that one folder alone.
		const backlog = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: before you started?",
		});
		const first = holdListing(dir);
		const { sent, fire, restart } = await startSession(
			{},
			{ isIdle: () => true },
		);
		await first.held;
		await fire("session_shutdown");

		// The same runtime starting again, its own listing held in turn, so
		// the first catch-up is let on before the start that overtook it lists.
		const second = holdListing(dir);
		await restart();
		await second.held;
		first.release();
		// Once its folder is closed and the thread has turned, the first
		// start's catch-up has ended, however slow the machine.
		await first.closed;
		await new Promise((resolve) => setImmediate(resolve));
		expect(handed(sent), "handed over by the catch-up overtaken").toEqual([]);

		second.release();
		await vi.waitFor(() =>
			expect(
				handed(sent),
				"handed over once, by the start that stands",
			).toEqual(["7M6JKG: before you started?"]),
		);
		await vi.waitFor(() => expect(marker()).toBe(backlog.id));
	});

	it("is heard once across a restart, whichever folder it rests in", async () => {
		const now = Date.now();
		settled(now - 4 * day, "7M6JKG: read days ago?");
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 3 * day}-X-1-bbbbbbbb`);
		const first = await startSession({}, { isIdle: () => true });
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: before?",
		});
		await vi.waitFor(() => expect(handed(first.sent)).toHaveLength(1));
		await first.fire("session_shutdown");
		// While it was gone: one message settled into its day's folder with
		// the one it was handed, and one still at the top.
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: settled?",
		});
		folderTransport(dir).settle(Date.now() + 1000);
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: at the top?",
		});

		const again = await startSession({}, { isIdle: () => true });

		await vi.waitFor(() => expect(handed(again.sent)).toHaveLength(2));
		fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "7M6JKG: after?",
		});
		await vi.waitFor(() => expect(handed(again.sent)).toHaveLength(3));
		// A real pause: the test is that nothing is handed over twice in it.
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(handed(again.sent).sort()).toEqual([
			"7M6JKG: after?",
			"7M6JKG: at the top?",
			"7M6JKG: settled?",
		]);
	});

	it("is handed over at the next start when it was waiting to act as the session went", async () => {
		// Marked read as it arrived, it was lost with the process that held it.
		const first = await startSession({}, { isIdle: () => true }, [], slow);
		fromElsewhere({ intent: "question", text: "7M6JKG: your bug?" });
		// Shorter than the slow settling, so it still waits to act as the session goes.
		await new Promise((resolve) => setTimeout(resolve, 100));
		await first.fire("session_shutdown");
		expect(first.sent).toEqual([]);

		const again = await startSession();

		await vi.waitFor(() => expect(again.sent).toHaveLength(1));
		expect(again.sent[0]?.message.content).toContain("your bug");
	});

	it("is handed over once, even when it was handed over while another waited", async () => {
		const first = await startSession({}, { isIdle: () => true }, [], slow);
		fromElsewhere({ intent: "question", text: "7M6JKG: your bug?" });
		// Shorter than the slow settling, so the question still waits.
		await new Promise((resolve) => setTimeout(resolve, 20));
		fromElsewhere({ to: ["@7M6JKG"], text: "done here" });
		await vi.waitFor(() => expect(first.sent).toHaveLength(1));
		await first.fire("session_shutdown");
		const branch = first.sent.map(({ message }) => ({
			type: "custom_message",
			...message,
		}));

		const again = await startSession({}, {}, branch);

		await vi.waitFor(() => expect(again.sent).toHaveLength(1));
		// A real pause: the test is that nothing is handed over twice in it.
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(again.sent).toHaveLength(1);
		expect(again.sent[0]?.message.content).toContain("your bug");
		expect(again.sent[0]?.message.content).not.toContain("done here");
	});

	it("is read once glanced at, or taken by a run something else started", async () => {
		const first = await startSession(
			{},
			{ ...judging(notYours), isIdle: () => true },
			[],
			slow,
		);
		fromElsewhere({ text: "merging core.nix#330 now" });
		await vi.waitFor(() => expect(first.entries).toHaveLength(1));
		fromElsewhere({ intent: "question", text: "7M6JKG: your bug?" });
		// Shorter than the slow settling, so the question still waits for the run.
		await new Promise((resolve) => setTimeout(resolve, 100));
		await first.fire("before_agent_start");
		await first.fire("session_shutdown");

		const again = await startSession();

		// A real pause: the test is that nothing is handed over again in it.
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(again.sent).toEqual([]);
		expect(again.entries).toEqual([]);
	});

	it("is heard when it lands as the peer starts watching", async () => {
		// Watching only after the catch-up lost what landed between the two.
		deafen();
		watching.armed = () => {
			watching.armed = undefined;
			fromElsewhere({ to: ["@7M6JKG"], text: "just in time" });
		};

		const { sent } = await startSession();

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.message.content).toContain("just in time");
	});

	it("is looked for again when the watcher never reports it", async () => {
		deafen();
		const { sent } = await startSession(
			{},
			{},
			[],
			undefined,
			undefined,
			undefined,
			20,
		);

		fromElsewhere({ to: ["@7M6JKG"], text: "dropped by the kernel" });

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.message.content).toContain("dropped by the kernel");
	});

	it("is looked for once the catch-up is done, when a look was asked for while it read", async () => {
		// A look waits while the start catches up, so one asked for then is
		// owed; passed over for good, what the watcher missed waited for the
		// next minute's.
		deafen();
		const now = Date.now();
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, ".read-7M6JKG"), `${now - 2 * day}-X-1-bbbbbbbb`);
		const yesterday = settled(now - day, "7M6JKG: yesterday?");
		// Swept just now, so the listing held below is a look's, not a sweep's.
		writeFileSync(join(fixture.paths.mesh, SWEPT_STAMP), `${now}`);
		const read = holdRead(yesterday);

		const { sent, fire } = await startSession();
		await read.held;
		fromElsewhere({ to: ["@7M6JKG"], text: "dropped by the kernel" });
		// The catch-up has listed the top, so the next listing of it is a
		// look's, which lists it before it waits on anything.
		const look = holdListing(dir);
		let looked = false;
		void look.held.then(() => {
			looked = true;
		});
		// Who is present, as the look passed over lists it, held, so that look
		// is still under way once the catch-up ends: the look owed must come
		// after it, since one asked for while it runs only joins it.
		const present = holdNames(join(fixture.paths.mesh, "presence"));
		await fire("agent_end");
		await present.held;
		await new Promise((resolve) => setImmediate(resolve));
		expect(looked, "a look listed the top while the catch-up read").toBe(false);
		expect(handed(sent), "nothing, while the catch-up reads").toEqual([]);

		read.release();
		// Once its read is back and the thread has turned, the catch-up has
		// ended, so the look owed is asked for, however slow the machine.
		await read.read;
		await new Promise((resolve) => setImmediate(resolve));
		expect(handed(sent), "the catch-up, handed before the look owed").toEqual([
			"7M6JKG: yesterday?",
		]);
		expect(looked, "the look owed, before the one passed over ended").toBe(
			false,
		);
		present.release();
		await look.held;
		look.release();
		await vi.waitFor(() =>
			expect(handed(sent).sort()).toEqual([
				"7M6JKG: yesterday?",
				expect.stringContaining("dropped by the kernel"),
			]),
		);
	});

	it("is looked for without reading again a file that held no message", async () => {
		// One read as no message was unseen again, so every look read it
		// again for as long as it lay at the top: on 7 December a host's
		// sessions read 12,300 such files in 20 s, against 31 new ones.
		deafen();
		fromElsewhere({ to: ["@7M6JKG"], intent: "question", text: "ready?" });
		const started = await startSession({}, { isIdle: () => true });
		// Caught up, so what follows is the looks' alone.
		await vi.waitFor(() => expect(handed(started.sent)).toEqual(["ready?"]));
		const dir = join(fixture.paths.mesh, "messages");
		const at = Date.now() - 1000;
		const torn = `${at}-TESTER-1-c0ffee00`;
		writeFileSync(join(dir, `${torn}.json`), '{"v":1,"id":');
		const crossing = `${at}-TESTER-1-c0ffee01`;
		writeFileSync(
			join(dir, `${crossing}.json`),
			JSON.stringify({
				v: 1,
				id: crossing,
				at: new Date(at).toISOString(),
				from: "TESTER",
				to: ["@7M6JKG"],
				intent: "fyi",
				text: "waiting to cross",
				pid: 7,
				forRealm: "work",
			}),
		);
		const files = [`${torn}.json`, `${crossing}.json`];
		const first = await readByALook(started, "first look?");

		const second = await readByALook(started, "second look?");

		expect(
			files.filter((file) => first.includes(file)),
			"each read by the look that found it",
		).toEqual(files);
		expect(
			second.filter((file) => files.includes(file)),
			"read again by the next look, their files as they were",
		).toEqual([]);
	});

	it("lets go one held unread once a look finds its file gone, reading for it no more", async () => {
		// Held by the catch-up as couldn't be read now, one whose file went
		// since was read for at every look, and kept the marker behind it,
		// for the rest of the session.
		deafen();
		const now = Date.now();
		const { floor, marker } = markedTwoDaysBack(now);
		const yesterday = settled(now - day, "7M6JKG: yesterday?");
		fromElsewhere({ to: ["@7M6JKG"], intent: "question", text: "lately?" });
		reading.failing = { name: `${yesterday}.json`, code: "EMFILE" };
		const started = await startSession({}, { isIdle: () => true });
		await vi.waitFor(() => expect(handed(started.sent)).toEqual(["lately?"]));
		reading.failing = undefined;
		rmSync(join(dayFolder(now - day), `${yesterday}.json`));
		const first = await readByALook(started, "first look?");

		const second = await readByALook(started, "second look?");

		expect(first, "read for by the look that found it gone").toContain(
			`${yesterday}.json`,
		);
		expect(second, "read for again by the next look, still gone").not.toContain(
			`${yesterday}.json`,
		);
		await vi.waitFor(() =>
			expect(marker(), "the marker, behind the one gone no longer").not.toBe(
				floor,
			),
		);
	});

	it("is read again at the next look when how its file is filed couldn't be told", async () => {
		// Kept as no message with nothing to tell its file by, one could
		// never be seen to change.
		deafen();
		fromElsewhere({ to: ["@7M6JKG"], intent: "question", text: "ready?" });
		const started = await startSession({}, { isIdle: () => true });
		await vi.waitFor(() => expect(handed(started.sent)).toEqual(["ready?"]));
		const torn = `${Date.now() - 1000}-TESTER-1-c0ffee00.json`;
		writeFileSync(join(fixture.paths.mesh, "messages", torn), '{"v":1,"id":');
		reading.untold = torn;
		const first = await readByALook(started, "first look?");
		reading.untold = undefined;

		const second = await readByALook(started, "second look?");
		const third = await readByALook(started, "third look?");

		expect(
			[first, second, third].map((read) => read.includes(torn)),
			"read by each look, until one could tell how it was filed",
		).toEqual([true, true, false]);
	});

	it("is read by the next look once a change of its mode alone lets it be read", async () => {
		// Refused as it was opened, one reads as no message, and a change
		// of mode moves neither its inode, its mtime nor its size: kept by
		// those alone, it was passed by at every look after.
		deafen();
		fromElsewhere({ to: ["@7M6JKG"], intent: "question", text: "ready?" });
		const started = await startSession({}, { isIdle: () => true });
		await vi.waitFor(() => expect(handed(started.sent)).toEqual(["ready?"]));
		const refused = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "let in yet?",
		});
		reading.failing = {
			name: `${refused.id}.json`,
			code: "EACCES",
			onThread: true,
		};
		await readByALook(started, "first look?");
		reading.failing = undefined;
		// The kernel stamps a change by its clock's tick, 4 ms at its
		// coarsest: one made within the tick the file was written in would
		// read as none, which no writer here does and a test might.
		await new Promise((go) => setTimeout(go, 20));
		chmodSync(
			join(fixture.paths.mesh, "messages", `${refused.id}.json`),
			0o644,
		);

		await started.fire("agent_end");

		await vi.waitFor(() =>
			expect(handed(started.sent)).toContain("let in yet?"),
		);
	});

	it("is not looked for again at once by a tick the look before it ran through", async () => {
		// A tick that came due while a look held the thread was met the
		// moment that look ended, so a look taking longer than its minute
		// began the next as it ended, and the thread was never let go.
		deafen();
		const every = 200;
		fromElsewhere({ to: ["@7M6JKG"], intent: "question", text: "ready?" });
		const started = await startSession(
			{},
			{ isIdle: () => true },
			[],
			undefined,
			undefined,
			undefined,
			every,
		);
		await vi.waitFor(() => expect(handed(started.sent)).toEqual(["ready?"]));
		const dir = join(fixture.paths.mesh, "messages");
		const id = `${Date.now() - 1000}-TESTER-1-c0ffee00`;
		reading.slow = { name: `${id}.json`, ms: every * 1.5, ended: undefined };
		listing.off = [];
		listing.at = [];
		writeFileSync(join(dir, `${id}.json`), '{"v":1,"id":');
		const ended = await vi.waitFor(() => {
			if (reading.slow?.ended === undefined) throw new Error("not read yet");
			return reading.slow.ended;
		});

		const next = await vi.waitFor(
			() => {
				const at = listing.at?.find(
					(when, n) => when > ended && listing.off?.[n] === dir,
				);
				if (at === undefined) throw new Error("not looked for again yet");
				return at;
			},
			{ timeout: 3000 },
		);

		expect(
			next - ended,
			"how long after the look that ran through a tick the next began, in ms",
		).toBeGreaterThanOrEqual(every / 2);
	});

	it("is read again at the next look when its file couldn't be read now", async () => {
		// A read that failed for a passing reason says nothing of the file:
		// kept as no message, it would be passed by for good, never heard.
		deafen();
		fromElsewhere({ to: ["@7M6JKG"], intent: "question", text: "ready?" });
		const started = await startSession({}, { isIdle: () => true });
		await vi.waitFor(() => expect(handed(started.sent)).toEqual(["ready?"]));
		const unread = fromElsewhere({
			to: ["@7M6JKG"],
			intent: "question",
			text: "still there?",
		});
		reading.failing = {
			name: `${unread.id}.json`,
			code: "EMFILE",
			onThread: true,
		};
		await readByALook(started, "first look?");
		expect(handed(started.sent), "unread, it is not handed over").not.toContain(
			"still there?",
		);
		reading.failing = undefined;

		await started.fire("agent_end");

		await vi.waitFor(() =>
			expect(handed(started.sent)).toContain("still there?"),
		);
	});

	it("is looked for again as a run ends", async () => {
		deafen();
		const { sent, fire } = await startSession();
		fromElsewhere({ to: ["@7M6JKG"], text: "dropped by the kernel" });

		await fire("agent_end");

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.message.content).toContain("dropped by the kernel");
	});
});

describe("an old copy written back", () => {
	/** Write a message stamped long before this peer last read, as a link to another machine writes one back. */
	const writtenBack = (text: string): string => {
		const dir = join(fixture.paths.mesh, "messages");
		const sent = Date.now() - 7 * 24 * 60 * 60 * 1000;
		const id = `${sent}-WCJQSG-7-cccccccc`;
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, `${id}.json`),
			JSON.stringify({
				v: 1,
				id,
				at: new Date(sent).toISOString(),
				from: "WCJQSG",
				to: ["@7M6JKG"],
				intent: "question",
				text,
				pid: 7,
			}),
		);
		return id;
	};

	it("is passed by unread, as it lands or when looked for again", async () => {
		// A week written back at once, about 48,000 files on 14 November,
		// would have every session read and parse each in one burst.
		const { sent, fire } = await startSession(
			{},
			{ isIdle: () => true },
			[],
			undefined,
			undefined,
			undefined,
			20,
		);
		reading.files = [];

		const old = writtenBack("7M6JKG: still on your bug from last week?");
		// A real pause of several looks again, any of which could read the old copy.
		await new Promise((resolve) => setTimeout(resolve, 100));
		await fire("agent_end");
		const news = fromElsewhere({ to: ["@7M6JKG"], text: "news from now" });

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		const read = reading.files;
		reading.files = undefined;
		expect(
			read.filter((file) => file.endsWith(`${news.id}.json`)),
			"the message from now, read as it was handed over",
		).not.toEqual([]);
		expect(
			read.filter((file) => file.endsWith(`${old}.json`)),
			"a copy from a day before the catch-up began",
		).toEqual([]);
	});

	it("is never handed over, as it lands or when looked for again", async () => {
		// Seen live on 14 November: a move to another machine wrote a week
		// of expired messages back at the top, and every session took each
		// as new, its questions with a turn.
		deafen();
		const { sent, entries, fire } = await startSession(
			{},
			{ isIdle: () => true },
			[],
			undefined,
			undefined,
			undefined,
			20,
		);

		writtenBack("7M6JKG: still on your bug from last week?");
		// A real pause of several looks again, any of which could take the old copy.
		await new Promise((resolve) => setTimeout(resolve, 100));
		await fire("agent_end");
		fromElsewhere({ to: ["@7M6JKG"], text: "news from now" });

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.message.content).toContain("news from now");
		expect(sent[0]?.message.content).not.toContain("last week");
		expect(entries, "no glance at the old copy either").toEqual([]);
	});

	it("is never handed over as it lands while the peer watches", async () => {
		const { sent, entries } = await startSession({}, { isIdle: () => true });

		writtenBack("7M6JKG: still on your bug from last week?");
		fromElsewhere({ to: ["@7M6JKG"], text: "news from now" });

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		// A real pause: the test is that the old copy isn't handed over in it.
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(sent).toHaveLength(1);
		expect(sent[0]?.message.content).not.toContain("last week");
		expect(entries, "no glance at the old copy either").toEqual([]);
	});
});

describe("a message caught half written", () => {
	it("is taken once it reads, not lost", async () => {
		const { sent } = await startSession(
			{},
			{},
			[],
			undefined,
			undefined,
			undefined,
			20,
		);
		const dir = join(fixture.paths.mesh, "messages");
		const id = `${Date.now()}-TESTER-1-c0ffee00`;
		writeFileSync(join(dir, `${id}.json`), "");
		// A real pause of several looks again while the message is still empty.
		await new Promise((done) => setTimeout(done, 60));
		writeFileSync(
			join(dir, `${id}.json`),
			JSON.stringify({
				v: 1,
				id,
				at: new Date().toISOString(),
				from: "TESTER",
				to: ["@7M6JKG"],
				intent: "fyi",
				text: "written at last",
				pid: process.pid + 1,
			}),
		);

		await vi.waitFor(() =>
			expect(sent.map((one) => one.message.content).join()).toContain(
				"written at last",
			),
		);
	});
	it("is taken by the next look once it reads, when the watcher never reports it", async () => {
		deafen();
		fromElsewhere({ to: ["@7M6JKG"], intent: "question", text: "ready?" });
		const started = await startSession({}, { isIdle: () => true });
		// Caught up, so what follows is the looks' alone.
		await vi.waitFor(() => expect(handed(started.sent)).toEqual(["ready?"]));
		const dir = join(fixture.paths.mesh, "messages");
		const id = `${Date.now() - 1000}-TESTER-1-c0ffee00`;
		const whole = JSON.stringify({
			v: 1,
			id,
			at: new Date().toISOString(),
			from: "TESTER",
			to: ["@7M6JKG"],
			intent: "question",
			text: "written at last",
			pid: process.pid + 1,
		});
		writeFileSync(join(dir, `${id}.json`), whole.slice(0, 20));
		const first = await readByALook(started, "first look?");
		writeFileSync(join(dir, `${id}.json`), whole);

		await started.fire("agent_end");

		await vi.waitFor(() =>
			expect(handed(started.sent)).toContain("written at last"),
		);
		expect(first, "read while half written, by the look before").toContain(
			`${id}.json`,
		);
	});

	it("is taken by the next look when it is made whole just as a look has read it", async () => {
		// Kept by how it was filed once read, rather than just before, one
		// made whole between the two would be kept as no message by the
		// whole file's stamp, and passed by at every look after.
		deafen();
		fromElsewhere({ to: ["@7M6JKG"], intent: "question", text: "ready?" });
		const started = await startSession({}, { isIdle: () => true });
		await vi.waitFor(() => expect(handed(started.sent)).toEqual(["ready?"]));
		const dir = join(fixture.paths.mesh, "messages");
		const id = `${Date.now() - 1000}-TESTER-1-c0ffee00`;
		const whole = JSON.stringify({
			v: 1,
			id,
			at: new Date().toISOString(),
			from: "TESTER",
			to: ["@7M6JKG"],
			intent: "question",
			text: "whole as it was read",
			pid: process.pid + 1,
		});
		writeFileSync(join(dir, `${id}.json`), whole.slice(0, 20));
		reading.closing = {
			name: `${id}.json`,
			after: () => writeFileSync(join(dir, `${id}.json`), whole),
		};
		await readByALook(started, "first look?");
		expect(handed(started.sent), "read half written").not.toContain(
			"whole as it was read",
		);

		await started.fire("agent_end");

		await vi.waitFor(() =>
			expect(handed(started.sent)).toContain("whole as it was read"),
		);
	});
});

describe("retention", () => {
	it("lets go of what is past its time as a session starts", async () => {
		const dir = join(fixture.paths.mesh, "messages");
		mkdirSync(dir, { recursive: true });
		const old = `${Date.now() - 8 * 24 * 60 * 60 * 1000}-WCJQSG-1-aaaa`;
		writeFileSync(join(dir, `${old}.json`), "{}");

		await startSession();
		// A real pause, for the start to let go of what is past its time.
		await new Promise((done) => setTimeout(done, 20));

		const stale = join(dir, `${old}.json`);
		expect(existsSync(stale), `${stale} is removed`).toBe(false);
	});
});
