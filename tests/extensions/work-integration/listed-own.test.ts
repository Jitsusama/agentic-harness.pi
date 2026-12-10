/**
 * Whose a listed tree is said to be. A listing marks the trees an
 * earlier session left, as those may hold work this session knows
 * nothing of. A tree this session holds though its process cut none,
 * as one resumed after a restart or carried to another machine does,
 * is its own and is listed as its own.
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forgetTreeBroker } from "../../../extensions/work-integration/broker.ts";
import { treeRecordDir } from "../../../lib/internal/work-records.ts";
import { HEADLESS } from "../support/review-extension.ts";
import { cut, work } from "./worked.ts";

/** What a listing adds to a tree it takes for another session's. */
const EARLIER = "from an earlier session";

/** The one tree record there is, as a file. */
function onlyRecord(): string {
	const names = readdirSync(treeRecordDir());
	expect(names, "not one tree record, so this case tests nothing").toHaveLength(
		1,
	);
	return join(treeRecordDir(), names[0] ?? "");
}

/** What the one record says of who holds its tree. */
interface Holders {
	owners?: { pid: number; startedAt: string }[];
	sessions?: string[];
}

/**
 * Have the one record say `holders` of who holds its tree, in place
 * of the process that cut it.
 */
function heldBy(holders: Holders): void {
	const file = onlyRecord();
	const {
		owners,
		sessions: _,
		...rest
	} = JSON.parse(readFileSync(file, "utf8")) as Holders;
	expect(
		owners?.map((one) => one.pid),
		"the record names no process, so this case tests nothing",
	).toEqual([process.pid]);
	writeFileSync(file, JSON.stringify({ ...rest, ...holders }));
}

/** The session the tool is called in. */
const session = (): string => HEADLESS.sessionManager.getSessionId();

describe("whose a listed tree is said to be", () => {
	it("says nothing of one this process cut", async () => {
		const { key } = await cut();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(key);
		expect(listed.text).not.toContain(EARLIER);
	});

	it("says nothing of one its record gives this session, though this process cut none", async () => {
		const { key } = await cut();
		// A broker that cut nothing, as a session in a new process has.
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(key);
		expect(listed.text).not.toContain(EARLIER);
	});

	it("says nothing of one whose record names this session and no process, as an arrival files one", async () => {
		const { key } = await cut();
		heldBy({ sessions: [session()] });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(key);
		expect(listed.text).not.toContain(EARLIER);
	});

	it("still marks one whose record names another session and no process", async () => {
		const { key } = await cut();
		heldBy({ sessions: ["another-session"] });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});

	it("still marks one another process holds whose record names this session too, as a helper's tree does", async () => {
		const { key } = await cut();
		heldBy({
			owners: [{ pid: process.pid, startedAt: "another process's start" }],
			sessions: ["a-helper's-session", session()],
		});
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});

	it("still marks one whose record gives it to another process", async () => {
		const { key } = await cut();
		heldBy({
			owners: [{ pid: process.pid, startedAt: "another process's start" }],
		});
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});
});
