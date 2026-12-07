/**
 * The folder transport: what goes in, what comes out, and how far a
 * peer has read.
 */
import { execFileSync } from "node:child_process";
import {
	appendFileSync,
	chmodSync,
	Dir,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WRITING } from "../../../lib/internal/write-whole.ts";
import { ALL } from "../../../lib/mesh/group.ts";
import type { Draft } from "../../../lib/mesh/message.ts";
import {
	dayOf,
	folderTransport,
	readEachOff,
} from "../../../lib/mesh/transport.ts";

let dir: string;

// The files whose open on the thread fails, by path, with the code each
// fails with, and those that can't be asked after: a full table of open
// files fails whichever place it meets, which no real folder shows.
const refusing = vi.hoisted(() => ({
	opens: new Map<string, string>(),
	stats: new Set<string>(),
}));
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	const failed = (code: string, path: string) =>
		Object.assign(new Error(`${code}: ${path}`), { code });
	return {
		...fs,
		openSync: ((...args: Parameters<typeof fs.openSync>) => {
			const code = refusing.opens.get(String(args[0]));
			if (code !== undefined) throw failed(code, String(args[0]));
			return fs.openSync(...args);
		}) as typeof fs.openSync,
		statSync: ((...args: Parameters<typeof fs.statSync>) => {
			if (refusing.stats.has(String(args[0]))) {
				throw failed("EACCES", String(args[0]));
			}
			return fs.statSync(...args);
		}) as typeof fs.statSync,
	};
});

/** A wall clock that stands still, so every id falls in one millisecond. */
const FROZEN_MS = 1_800_000_000_000;

type Transport = typeof import("../../../lib/mesh/transport.ts");

/** A fresh copy of the module, as pi loads one for each conversation. */
async function loadedAgain(): Promise<Transport> {
	vi.resetModules();
	return import("../../../lib/mesh/transport.ts");
}

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "mesh-transport-"));
	refusing.opens.clear();
	refusing.stats.clear();
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const draft = (over: Partial<Draft> = {}): Draft => ({
	from: "WCJQSG",
	to: [ALL],
	intent: "hold",
	text: "hold heavy builds",
	pid: 1,
	...over,
});

describe("the folder transport", () => {
	it("stamps what it sends and hands it back, oldest first, leaving nothing staged", async () => {
		const transport = folderTransport(join(dir, "messages"));

		const first = transport.send(draft({ text: "one" }));
		const second = transport.send(draft({ text: "two" }));

		expect(first).toMatchObject({ v: 1, from: "WCJQSG", text: "one" });
		expect(Date.parse(first.at)).not.toBeNaN();
		expect(transport.ids()).toEqual([first.id, second.id]);
		expect(transport.read(second.id)).toEqual(second);
		// Staged out of the folder peers watch, and renamed out of that too.
		expect(
			readdirSync(join(dir, "messages")).filter((f) => f.startsWith(".")),
		).toEqual([WRITING]);
		expect(readdirSync(join(dir, "messages", WRITING))).toEqual([]);
	});

	it("writes a message's omni as said, and reads it back", () => {
		const transport = folderTransport(dir);
		const omni = { ask: { id: "ask-1", words: "May I?" } };

		const sent = transport.send(draft({ intent: "question", omni }));

		expect(sent.omni).toEqual(omni);
		expect(transport.read(sent.id)?.omni).toEqual(omni);
		expect(transport.send(draft({})), "none said").not.toHaveProperty("omni");
	});

	// A room's node refuses the message whole, so it is stopped here on
	// every machine rather than sent from home and refused from a room.
	it("sends no message whose omni no node would carry, and writes nothing", () => {
		const transport = folderTransport(dir);

		expect(() =>
			transport.send(draft({ omni: { words: "a".repeat(9000) } })),
		).toThrow(/wasn't sent: its omni is \d+ bytes/);
		expect(() => transport.send(draft({ omni: {} }))).toThrow(
			/its omni holds nothing/,
		);
		expect(transport.ids()).toEqual([]);
	});

	it("reads a kept message's omni only where a node would have carried it", () => {
		const transport = folderTransport(dir);
		const sent = transport.send(draft({ omni: { heard: true } }));
		const file = join(dir, `${sent.id}.json`);
		const written = JSON.parse(readFileSync(file, "utf8"));

		for (const unfit of ["heard", {}, { words: "a".repeat(9000) }]) {
			writeFileSync(file, JSON.stringify({ ...written, omni: unfit }));

			expect(transport.read(sent.id), "still a message").toMatchObject({
				id: sent.id,
			});
			expect(transport.read(sent.id)).not.toHaveProperty("omni");
		}
	});

	it("writes a proposal only beside the ask it answers", () => {
		const transport = folderTransport(dir);

		const beside = transport.send(
			draft({ intent: "fyi", re: "1-X-1-aaaaaaaa", proposes: true }),
		);
		const alone = transport.send(draft({ intent: "fyi", proposes: true }));

		expect(beside).toMatchObject({ proposes: true });
		expect(transport.read(beside.id)).toMatchObject({ proposes: true });
		expect(alone, "as sent").not.toHaveProperty("proposes");
		expect(
			JSON.parse(readFileSync(join(dir, `${alone.id}.json`), "utf8")),
			"as written",
		).not.toHaveProperty("proposes");
	});

	it("stamps each message at the time its id carries, within a millisecond too", () => {
		const transport = folderTransport(dir);

		const sent = Array.from({ length: 20 }, (_, n) =>
			transport.send(draft({ text: `${n}` })),
		);

		for (const one of sent)
			expect(Date.parse(one.at), one.id).toBe(Number(one.id.split("-")[0]));
	});

	it("keeps two messages sent in the same millisecond", () => {
		const transport = folderTransport(dir);

		for (let n = 0; n < 20; n++) transport.send(draft({ text: `${n}` }));

		expect(transport.ids()).toHaveLength(20);
	});

	it("gives what one process sends ids that rise, within a millisecond too", () => {
		const transport = folderTransport(dir);

		const sent = Array.from({ length: 20 }, (_, n) =>
			transport.send(draft({ text: `${n}` })),
		);

		expect(transport.ids()).toEqual(sent.map(({ id }) => id));
	});

	it("gives ids that rise across every copy of itself in one process", async () => {
		// A host loads a fresh copy of this module for each conversation,
		// all in one process, so one copy's burst within a millisecond
		// must not leave the next copy's id sorting before it.
		vi.spyOn(Date, "now").mockReturnValue(FROZEN_MS);
		const first = await loadedAgain();
		const second = await loadedAgain();

		const burst = Array.from({ length: 3 }, () =>
			first.stampId({ from: "AAAAAA", pid: 1 }),
		);
		const after = second.stampId({ from: "BBBBBB", pid: 1 });

		const lastOfBurst = first.stampedAt(burst.at(-1) ?? "") ?? 0;
		expect(second.stampedAt(after)).toBeGreaterThan(lastOfBurst);
		vi.restoreAllMocks();
	});

	it("passes over a file that is not a message", () => {
		const transport = folderTransport(dir);
		writeFileSync(join(dir, "1-X-1.json"), '{"nope":1}', "utf8");
		writeFileSync(join(dir, "2-X-1.json"), "{torn", "utf8");

		expect(transport.read("1-X-1")).toBeUndefined();
		expect(transport.read("2-X-1")).toBeUndefined();
	});

	// Held as couldn't be read now, a file never to be read kept every
	// catching-up peer's marker behind it at each start for a week.
	it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
		"reads a file never to be read, or holding no message, as no message",
		async () => {
			const transport = folderTransport(dir);
			const sent = transport.send(draft());
			chmodSync(join(dir, `${sent.id}.json`), 0);
			writeFileSync(join(dir, "2-X-1.json"), "{torn", "utf8");

			await expect(transport.readOffNow(sent.id)).resolves.toBeUndefined();
			await expect(transport.readOff(sent.id)).resolves.toBeUndefined();
			await expect(transport.readOffNow("2-X-1")).resolves.toBeUndefined();
			await expect(transport.readOffNow("3-X-1")).resolves.toBeUndefined();
			expect(transport.readNow(sent.id), "never to be read").toBeUndefined();
			expect(transport.readNow("2-X-1"), "torn").toBeUndefined();
			expect(transport.readNow("3-X-1"), "not there").toBeUndefined();
		},
	);

	it("reads a message on the thread for a reader that keeps what holds none, at the top or in its day's folder", () => {
		const transport = folderTransport(dir);
		const sent = transport.send(draft());
		const settled = transport.send(draft({ text: "settled" }));
		const day = join(dir, dayOf(settled.id) ?? "");
		mkdirSync(day);
		renameSync(
			join(dir, `${settled.id}.json`),
			join(day, `${settled.id}.json`),
		);

		expect(transport.readNow(sent.id)).toEqual(sent);
		expect(transport.readNow(settled.id)).toEqual(settled);
	});

	it("says why an id couldn't be read now when either of its places couldn't, unless the other holds it", () => {
		const transport = folderTransport(dir);
		const id = "1800000000000-X-1-aaaaaaaa";
		const top = join(dir, `${id}.json`);
		const day = join(dir, dayOf(id) ?? "");
		const settled = join(day, `${id}.json`);
		const whole = { ...transport.send(draft()), id };
		mkdirSync(day);
		const unread = { unreadFor: "EMFILE" };

		refusing.opens.set(top, "EMFILE");
		const atTheTopAlone = transport.readNow(id);
		writeFileSync(settled, JSON.stringify(whole));
		const heldByItsDay = transport.readNow(id);
		refusing.opens.clear();
		refusing.opens.set(settled, "EMFILE");
		const inItsDayAlone = transport.readNow(id);
		writeFileSync(top, "{torn");
		const tornAtTheTop = transport.readNow(id);
		writeFileSync(top, JSON.stringify(whole));
		const heldByTheTop = transport.readNow(id);

		expect(atTheTopAlone, "unread at the top, none in its day").toEqual(unread);
		expect(heldByItsDay, "unread at the top, whole in its day").toEqual(whole);
		expect(inItsDayAlone, "none at the top, unread in its day").toEqual(unread);
		expect(tornAtTheTop, "torn at the top, unread in its day").toEqual(unread);
		expect(heldByTheTop, "whole at the top, unread in its day").toEqual(whole);
		expect(transport.read(id), "a plain read, told nothing of why").toEqual(
			whole,
		);
	});

	it("says an id is filed as it was until its file is written on, replaced or gone", () => {
		const transport = folderTransport(dir);
		const id = "1800000000000-X-1-aaaaaaaa";
		const file = join(dir, `${id}.json`);
		const none = transport.filedAs(id);
		writeFileSync(file, '{"v":1,');
		const torn = transport.filedAs(id);
		const tornAgain = transport.filedAs(id);
		appendFileSync(file, '"id":');
		const writtenOn = transport.filedAs(id);
		writeFileSync(join(dir, "staged"), '{"v":1,"id":');
		renameSync(join(dir, "staged"), file);
		const replaced = transport.filedAs(id);
		rmSync(file);

		expect(none, "with no file, told all the same").toBeDefined();
		expect(tornAgain, "a file as it was").toBe(torn);
		expect(
			new Set([none, torn, writtenOn, replaced]).size,
			"each of no file, a file, it written on, and another of its size in its place",
		).toBe(4);
		expect(transport.filedAs(id), "gone again").toBe(none);
	});

	it("says an id is filed otherwise once its mode changes, or it is written over at its own size", async () => {
		const transport = folderTransport(dir);
		const id = "1800000000000-X-1-aaaaaaaa";
		const file = join(dir, `${id}.json`);
		writeFileSync(file, "{torn", { mode: 0o600 });
		const written = transport.filedAs(id);
		// The kernel stamps a change by its clock's tick, 4 ms at its
		// coarsest: a change within the tick of the one before it leaves the
		// file's ctime where it was.
		const aTick = () => new Promise((go) => setTimeout(go, 20));
		await aTick();
		chmodSync(file, 0o640);
		const letBeRead = transport.filedAs(id);
		await aTick();
		writeFileSync(file, "[torn");
		const writtenOver = transport.filedAs(id);

		expect(
			new Set([written, letBeRead, writtenOver]).size,
			"each of a file, its mode changed, and it written over at its own size",
		).toBe(3);
	});

	it("can't tell how an id is filed when its file can't be asked after", () => {
		const transport = folderTransport(dir);
		const id = "1800000000000-X-1-aaaaaaaa";
		const day = join(dir, dayOf(id) ?? "");
		mkdirSync(day);
		writeFileSync(join(day, `${id}.json`), "{torn");

		refusing.stats.add(join(dir, `${id}.json`));
		const atTheTop = transport.filedAs(id);
		refusing.stats.clear();
		refusing.stats.add(join(day, `${id}.json`));
		const inItsDay = transport.filedAs(id);

		expect([atTheTop, inItsDay]).toEqual([undefined, undefined]);
	});

	it("says an id is filed by its file in its day's folder only with none at the top", () => {
		const transport = folderTransport(dir);
		const id = "1800000000000-X-1-aaaaaaaa";
		const day = join(dir, dayOf(id) ?? "");
		const none = transport.filedAs(id);
		mkdirSync(day);
		writeFileSync(join(day, `${id}.json`), "{torn");
		const settled = transport.filedAs(id);
		writeFileSync(join(dir, `${id}.json`), "{torn at the top");
		const top = transport.filedAs(id);
		appendFileSync(join(day, `${id}.json`), " again");

		expect(settled, "in its day's folder alone").not.toBe(none);
		expect(top, "at the top too").not.toBe(settled);
		expect(transport.filedAs(id), "its day's written on").toBe(top);
		expect(transport.filedAs("no-time"), "an id with no day").toBe(none);
	});

	// A pipe so named held its read off the thread until something wrote
	// to it, and with it a start's catch-up, for the session.
	it.skipIf(process.platform === "win32")(
		"lists no pipe named as a message",
		async () => {
			const transport = folderTransport(dir);
			const sent = transport.send(draft());
			execFileSync("mkfifo", [join(dir, "2000000000000-X-1-aaaaaaaa.json")]);

			expect(await transport.listIds()).toEqual([sent.id]);
		},
	);

	it("answers an empty listing when the folder is not there yet", async () => {
		expect(folderTransport(join(dir, "never")).ids()).toEqual([]);
		await expect(
			folderTransport(join(dir, "never")).listIds(),
		).resolves.toEqual([]);
	});

	it("lists a little at a time what it lists at once, oldest first", async () => {
		const transport = folderTransport(dir);
		// More than one batch, sent in no particular order of file name.
		const sent = Array.from({ length: 600 }, (_, n) =>
			transport.send(draft({ text: `${n}` })),
		);
		writeFileSync(join(dir, "notes.txt"), "not a message", "utf8");

		const listed = await transport.listIds();

		expect(listed).toEqual(sent.map((message) => message.id));
		expect(listed).toEqual(transport.ids());
	});

	it("lets other work run between the batches it lists", async () => {
		const transport = folderTransport(dir);
		for (let n = 0; n < 600; n++) transport.send(draft({ text: `${n}` }));
		let turns = 0;
		let listing = true;
		const turn = (): void => {
			turns += 1;
			if (listing) setImmediate(turn);
		};
		setImmediate(turn);

		const listed = await transport.listIds();
		listing = false;

		expect(listed).toHaveLength(600);
		expect(turns, "other work ran between batches").toBeGreaterThan(1);
	});

	// A batch read synchronously holds the thread for as long as the
	// disk takes: at 09:14 on 16 November a stalled one held a host's,
	// and every conversation on it, 5 to 17 s at a time.
	it("reads no batch with the thread held", async () => {
		const transport = folderTransport(dir);
		for (let n = 0; n < 600; n++) transport.send(draft({ text: `${n}` }));
		const held = vi.spyOn(Dir.prototype, "readSync");

		try {
			expect(await transport.listIds()).toHaveLength(600);
			expect(held, "no entry was read synchronously").not.toHaveBeenCalled();
		} finally {
			held.mockRestore();
		}
	});

	// mesh_read lists every day's messages and reads them on the thread a
	// host answers every conversation on, so a stalled disk held them all.
	it("lists and reads every day's messages as ids() and read() do, with the thread free", async () => {
		const transport = folderTransport(dir);
		const settled = [
			transport.send(draft({ intent: "fyi", text: "one" })),
			transport.send(draft({ intent: "fyi", text: "two" })),
		];
		transport.settle(Date.now() + 1000);
		const top = transport.send(draft({ intent: "fyi", text: "three" }));
		writeFileSync(join(dir, "2-X-1.json"), "{torn", "utf8");
		// A link to another machine can write a settled message back at the
		// top, beside its day's copy: it is listed once.
		const [again] = settled;
		writeFileSync(join(dir, `${again?.id}.json`), JSON.stringify(again));
		const held = vi.spyOn(Dir.prototype, "readSync");
		let turned = false;
		setImmediate(() => {
			turned = true;
		});

		try {
			const listed = await transport.listAllIds();

			expect(turned, "the thread turned while the folders were read").toBe(
				true,
			);
			expect(held, "no entry was read synchronously").not.toHaveBeenCalled();
			expect(listed, "what ids() lists").toEqual(transport.ids());
			expect(new Set(listed).size, "each id once").toBe(listed.length);
			for (const sent of [...settled, top]) {
				let readTurned = false;
				setImmediate(() => {
					readTurned = true;
				});
				const off = await transport.readOff(sent.id);
				expect(readTurned, `the thread turned reading ${sent.text}`).toBe(true);
				expect(off, `${sent.text} reads as read() reads it`).toEqual(
					transport.read(sent.id),
				);
			}
			await expect(
				readEachOff(transport, [top.id, "2-X-1", ...listed]),
				"read in order, a few at a time",
			).resolves.toEqual(
				[top.id, "2-X-1", ...listed].map((id) => transport.read(id)),
			);
			await expect(transport.readOff("2-X-1")).resolves.toBeUndefined();
			await expect(
				folderTransport(join(dir, "never")).listAllIds(),
			).resolves.toEqual([]);
		} finally {
			held.mockRestore();
		}
	});

	it("reads no further batch once its reader is no longer going", async () => {
		// An overtaken catch-up read on through its whole backlog, so a
		// restart read the same week twice at once.
		const ids = Array.from({ length: 70 }, (_, at) => `${at + 1}-X-1`);
		const asked: string[] = [];
		const reader = {
			readOff: (id: string) => {
				asked.push(id);
				return Promise.resolve(undefined);
			},
		};
		const read = await readEachOff(reader, ids, () => asked.length === 0);

		expect(asked, "the first batch alone was read").toEqual(ids.slice(0, 32));
		expect(read, "one answer for each read").toHaveLength(32);
		await expect(
			readEachOff(reader, ids),
			"every batch, when nothing says stop",
		).resolves.toHaveLength(70);
	});

	it("lists from the day an id was stamped on, passing the days before, on the thread or off it", async () => {
		const transport = folderTransport(dir);
		const day = 24 * 60 * 60 * 1000;
		const at = (ms: number, tail: string) =>
			`${FROZEN_MS + ms}-WCJQSG-7-${tail}`;
		const kept = (id: string) => {
			const folder = new Date(Number(id.split("-")[0]))
				.toISOString()
				.slice(0, 10);
			mkdirSync(join(dir, folder), { recursive: true });
			writeFileSync(join(dir, folder, `${id}.json`), "{}", "utf8");
		};
		const before = at(-2 * day, "aaaaaaaa");
		const earlierThatDay = at(0, "bbbbbbbb");
		const later = at(day, "cccccccc");
		for (const id of [before, earlierThatDay, later]) kept(id);
		// The top is listed whatever its age; where its stamp sorts depends
		// on the process's clock, which earlier tests froze.
		const top = transport.send(draft());
		const topLater = transport.send(draft());

		expect(transport.idsFromDayOf(at(1, "dddddddd"))).toEqual(
			[top.id, topLater.id, earlierThatDay, later].sort(),
		);
		expect(transport.ids()).toEqual(
			[top.id, topLater.id, before, earlierThatDay, later].sort(),
		);
		expect(transport.idsFromDayOf("no-time"), "no time, every day").toEqual(
			transport.ids(),
		);
		const listed = await transport.listFromDayOf(at(1, "dddddddd"));
		expect(listed.ids, "off the thread, as on it").toEqual(
			transport.idsFromDayOf(at(1, "dddddddd")),
		);
		// Oldest first, as one process stamps them.
		expect(listed.top, "the top's alone, from the same listing").toEqual([
			top.id,
			topLater.id,
		]);
		expect(
			(await transport.listFromDayOf("no-time")).ids,
			"off the thread, no time, every day",
		).toEqual(transport.ids());
	});

	it("remembers the furthest a peer has read, under any of its addresses", () => {
		const transport = folderTransport(dir);
		transport.markRead("7M6JKG", "200-A-1");
		transport.markRead("01A15F3A", "300-A-1");

		expect(transport.lastRead(["7M6JKG", "01A15F3A"])).toBe("300-A-1");
		expect(transport.lastRead(["NOBODY"])).toBeUndefined();
	});

	it("never winds a marker back", () => {
		// A watcher can report an older message after a newer one, and a
		// marker wound back hands the newer one out again.
		const transport = folderTransport(dir);
		transport.markRead("7M6JKG", "300-A-1");
		transport.markRead("7M6JKG", "200-A-1");

		expect(transport.lastRead(["7M6JKG"])).toBe("300-A-1");
	});

	it("tells a watcher each message that arrives, until it stops", async () => {
		const transport = folderTransport(dir);
		const arrived: string[] = [];
		const stop = transport.watch((id) => arrived.push(id));

		const sent = transport.send(draft());

		await vi.waitFor(() => expect(arrived).toContain(sent.id));
		stop();
	});

	it("tells a watcher nothing of a message moving to its day's folder", async () => {
		const transport = folderTransport(dir);
		const arrived: string[] = [];
		const stop = transport.watch((id) => arrived.push(id));
		const first = transport.send(draft({ intent: "fyi" }));
		await vi.waitFor(() => expect(arrived).toContain(first.id));

		transport.settle(Date.now() + 1000);
		// What the folder says, it says in order: once the next arrival is
		// told, the move before it has been too.
		const next = transport.send(draft());
		await vi.waitFor(() => expect(arrived).toContain(next.id));
		stop();

		expect(
			arrived.filter((id) => id === first.id),
			"the move was told as an arrival",
		).toHaveLength(1);
		expect(transport.read(first.id)).toMatchObject({ id: first.id });
	});
});

describe("the day a message rests in", () => {
	it("is none for a stamp past what a date holds, rather than a throw", () => {
		// Anyone on the account can name a file so, and one throw here
		// stopped every start's catch-up from taking its backlog.
		expect(dayOf("99999999999999999-X-1-aaaaaaaa")).toBeUndefined();
		expect(dayOf("1795790482057-X-1-aaaaaaaa")).toBe("2026-11-27");
	});
});
