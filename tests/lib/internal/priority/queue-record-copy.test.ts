import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	HEARTBEAT_MS,
	queueFolder,
	RECORD_COPY_VARIABLE,
} from "../../../../lib/internal/priority/folder.ts";
import {
	dir,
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

describe("the copy of the queue's record for another account", () => {
	it("is written whole with each record, where the machine names one", () => {
		// A room's node runs as another account, which can't read the
		// worker's runtime folder: on 5 December every room said it took
		// no build while its queue would start 84.
		const copy = join(dir, "..", "shared", "queue.json");
		mkdirSync(join(dir, "..", "shared"));
		vi.stubEnv(RECORD_COPY_VARIABLE, copy);
		const queue = copying();
		queue.keep(ROOMY, NOW, () => undefined);
		expect(JSON.parse(readFileSync(copy, "utf8"))).toEqual(record());

		queue.ask(job("waiting"));
		shellSays("waiting", 501);
		queue.keep(ROOMY, NOW + HEARTBEAT_MS, () => undefined);
		expect(
			JSON.parse(readFileSync(copy, "utf8")),
			"the copy follows the record",
		).toEqual(record());
		expect(record().jobs.map(({ id }) => id)).toEqual(["waiting"]);
	});

	it("is left out where the machine names none", () => {
		vi.stubEnv(RECORD_COPY_VARIABLE, "");
		const copy = join(dir, "..", "shared", "queue.json");
		mkdirSync(join(dir, "..", "shared"));
		copying().keep(ROOMY, NOW, () => undefined);
		expect(() => readFileSync(copy)).toThrow();
		expect(record().v).toBe(1);
	});

	it("never stops the queue where it can't be written", () => {
		// A file where the copy's folder should be: nothing is written
		// there, and the queue's own record still is.
		const blocked = join(dir, "..", "blocked");
		writeFileSync(blocked, "");
		const queue = copying(join(blocked, "queue.json"));
		queue.ask(job("waiting"));
		expect(() => queue.keep(ROOMY, NOW, () => undefined)).not.toThrow();
		expect(record().jobs.map(({ id }) => id)).toEqual(["waiting"]);
	});
});
