import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	HEARTBEAT_MS,
	queueFolder,
} from "../../../../lib/internal/priority/folder.ts";
import {
	RECORD_COPY_VARIABLE,
	recordCopy,
} from "../../../../lib/internal/priority/record-copy.ts";
import { WRITING } from "../../../../lib/internal/write-whole.ts";
import {
	dir,
	folder,
	freshFolderEachTest,
	job,
	NOW,
	processes,
	ROOMY,
	record,
	shellSays,
} from "./queue-folder.ts";

freshFolderEachTest();
afterEach(() => vi.unstubAllEnvs());

/** The current test's queue, copying its record to `copy`. */
const copying = (copy?: string) =>
	queueFolder(dir, processes, undefined, undefined, undefined, undefined, copy);

/**
 * A folder beside the queue's for another account to read, and the copy
 * in it: the keeper's alone to write, whatever umask the tests run under.
 */
const shared = () => {
	const beside = join(dir, "..", "shared");
	rmSync(beside, { recursive: true, force: true });
	mkdirSync(beside);
	chmodSync(beside, 0o755);
	return join(beside, "queue.json");
};

const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));

/** The part of the queue's record a reader outside the harness takes. */
const outside = () => {
	const { v, at, heartbeat, machine, room } = record();
	return { v, at, heartbeat, machine, room };
};

describe("the copy of the queue's record for another account", () => {
	it("holds what a reader outside takes, for any account to read", () => {
		// A room's node runs as another account, which can't read the
		// worker's runtime folder: on 5 December every room said it took
		// no build while its queue would start 84.
		const copy = shared();
		const queue = copying(copy);
		queue.ask(job("waiting"));
		shellSays("waiting", 501);
		// A keeper whose umask closes its files to every other account.
		const umask = process.umask(0o077);
		try {
			queue.keep(ROOMY, NOW, () => undefined);
		} finally {
			process.umask(umask);
		}

		expect(record().jobs.map(({ id }) => id)).toEqual(["waiting"]);
		expect(
			read(copy),
			"the jobs name commands, sessions and quests, and stay behind",
		).toEqual(outside());
		expect(
			statSync(copy).mode & 0o777,
			"whatever the keeper's umask leaves its own files",
		).toBe(0o644);
		expect(queue.copyFault()).toBeUndefined();
	});

	it("follows the record at once, not at its heartbeat", () => {
		const copy = shared();
		const queue = copying(copy);
		queue.keep(ROOMY, NOW, () => undefined);
		expect(read(copy).room.waiting).toBe(0);

		// A second later nothing is due, so only the change writes.
		queue.ask(job("waiting", { planning: true }));
		queue.keep(ROOMY, NOW + 1_000, () => undefined);
		expect(read(copy).room.waiting).toBe(1);
		expect(read(copy)).toEqual(outside());
	});

	it("is written again where it is behind the record or gone", () => {
		// A session that copies nowhere, as one started before the machine
		// named a file, writes the record and leaves the copy behind; one
		// taken away is as far behind as it gets.
		const copy = shared();
		folder().keep(ROOMY, NOW, () => undefined);
		expect(existsSync(copy), "no copy is written where none is named").toBe(
			false,
		);

		const queue = copying(copy);
		queue.keep(ROOMY, NOW + 1_000, () => undefined);
		expect(read(copy), "nothing changed and nothing was due").toEqual(
			outside(),
		);

		rmSync(copy);
		queue.keep(ROOMY, NOW + 2_000, () => undefined);
		expect(read(copy)).toEqual(outside());
	});

	it("is due a keep of its own once another session's write leaves it behind", () => {
		// On an idle machine a session keeps only what is due. One that
		// copies nowhere winning each heartbeat left the copy over two
		// minutes old, which its reader takes as nobody keeping the queue.
		const copy = shared();
		const queue = copying(copy);
		queue.keep(ROOMY, NOW, () => undefined);
		expect(queue.isDue(Date.now()), "kept, nothing is due").toBe(false);

		folder().keep(ROOMY, NOW + HEARTBEAT_MS, () => undefined);
		const before = new Date(Date.now() - 60_000);
		utimesSync(copy, before, before);
		expect(read(copy).heartbeat).not.toBe(record().heartbeat);
		expect(
			[folder().isDue(Date.now()), queue.isDue(Date.now())],
			"due for the session that copies, though the record's heartbeat is fresh",
		).toEqual([false, true]);

		// Its keep writes the copy from the record as it stands.
		queue.keep(ROOMY, NOW + HEARTBEAT_MS + 1_000, () => undefined);
		expect(read(copy)).toEqual(outside());
		expect(queue.isDue(Date.now()), "and no longer once it is").toBe(false);
	});

	it("is refused where its folder isn't there, which is never made", () => {
		// A folder made here would take the keeper's umask: closed to the
		// reader under one, refused at the next keep under another.
		const copy = shared();
		rmSync(join(copy, ".."), { recursive: true });
		const queue = copying(copy);
		queue.keep(ROOMY, NOW, () => undefined);
		expect(existsSync(join(copy, "..")), "no folder is made").toBe(false);
		expect(queue.copyFault()).toEqual({
			file: copy,
			why: "its folder isn't there, and is made by whoever names the copy",
		});

		// Made by whoever names it, the next keep writes the copy.
		shared();
		queue.keep(ROOMY, NOW + 1_000, () => undefined);
		expect(read(copy)).toEqual(outside());
		expect(queue.copyFault()).toBeUndefined();
	});

	it.each([
		["its group", 0o775],
		["anyone", 0o757],
	])("is never written or cleared in a folder %s may write", (_who, open) => {
		// Whoever else writes there could put another file under the
		// copy's name, or have the keeper clear files it points elsewhere.
		const copy = shared();
		const staged = join(copy, "..", WRITING);
		mkdirSync(staged);
		writeFileSync(join(staged, "queue.json.1.left"), "{}");
		chmodSync(join(copy, ".."), open);
		const queue = copying(copy);
		queue.keep(ROOMY, Date.now() + 10 * 60_000, () => undefined);
		expect(existsSync(copy), "nothing is written there").toBe(false);
		expect(readdirSync(staged), "and nothing cleared").toEqual([
			"queue.json.1.left",
		]);
		expect(queue.copyFault()).toEqual({
			file: copy,
			why: "its folder can be written by its group or by anyone",
		});
		expect(
			queue.isDue(Date.now()),
			"one that can't be written is due no keep of its own",
		).toBe(false);

		// Closed to them, the next keep writes it.
		chmodSync(join(copy, ".."), 0o755);
		queue.keep(ROOMY, Date.now() + 11 * 60_000, () => undefined);
		expect(read(copy)).toEqual(outside());
		expect(queue.copyFault()).toBeUndefined();
	});

	it("is written nowhere unless a whole path is given", () => {
		// The machine's own word is read where a session keeps its
		// machine's queue, never by a queue made without one, as a test's.
		const copy = shared();
		vi.stubEnv(RECORD_COPY_VARIABLE, copy);
		expect(recordCopy()).toBe(copy);
		const untold = folder();
		untold.keep(ROOMY, NOW, () => undefined);
		expect(existsSync(copy), "a queue told of none copies nowhere").toBe(false);
		expect(untold.copyFault()).toBeUndefined();

		vi.stubEnv(RECORD_COPY_VARIABLE, "");
		expect(recordCopy(), "an empty name is none").toBeUndefined();

		// A name that is no whole path would land wherever each session
		// stands, so it is refused and said rather than written.
		const loose = `queue-record-copy-${process.pid}.json`;
		const queue = copying(loose);
		queue.keep(ROOMY, NOW + 1_000, () => undefined);
		expect(existsSync(loose), "nothing lands where the session stands").toBe(
			false,
		);
		expect(queue.copyFault()).toEqual({
			file: loose,
			why: "it is no whole path",
		});
	});

	it("never stops the queue where it can't be written, and says why", () => {
		// A file where the copy's folder should be: nothing is written
		// there, and the queue's own record and turns still are.
		const blocked = join(dir, "..", "blocked");
		rmSync(blocked, { recursive: true, force: true });
		writeFileSync(blocked, "");
		const copy = join(blocked, "queue.json");
		const queue = copying(copy);
		queue.ask(job("waiting"));
		shellSays("waiting", 501);
		expect(() => queue.keep(ROOMY, NOW, () => undefined)).not.toThrow();
		expect(record().jobs.map(({ id }) => id)).toEqual(["waiting"]);
		expect(queue.hasTurn("waiting"), "its turn is still given").toBe(true);
		expect(queue.copyFault()).toEqual({
			file: copy,
			why: expect.stringMatching(/\S/),
		});

		// Once its folder is there the next keep writes it, due or not,
		// and there is no more to say.
		rmSync(blocked);
		mkdirSync(blocked, { mode: 0o755 });
		queue.keep(ROOMY, NOW + 1_000, () => undefined);
		expect(read(copy)).toEqual(outside());
		expect(queue.copyFault()).toBeUndefined();
	});

	it("clears what a killed keeper left staged beside it", () => {
		// A session killed between the write and the rename leaves its
		// staged file in the other account's folder, where nothing else
		// would ever look.
		const copy = shared();
		const staged = join(copy, "..", WRITING);
		mkdirSync(staged);
		writeFileSync(join(staged, "queue.json.1.left"), "{}");
		copying(copy).keep(ROOMY, Date.now() + 10 * 60_000, () => undefined);
		expect(readdirSync(staged)).toEqual([]);
	});
});
