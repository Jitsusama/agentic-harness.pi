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
import { CARRIED, treeRecordDir } from "../../../lib/internal/work-records.ts";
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

/**
 * What the one record says of who holds its tree and how it came. A
 * record is a file anybody can edit, so each may be said as anything.
 */
interface Holders {
	owners?: unknown;
	sessions?: unknown;
	arrived?: unknown;
	/** What cut the tree, where the case says another than the one that did. */
	providerId?: unknown;
}

/** What an arrival says of the tree it made, on the record it files. */
const ARRIVED = { stood: "a-folder", carries: ["a-carry"] };

/** A process that is not this one: its number, started at another time. */
const ANOTHER = { pid: process.pid, startedAt: 1 };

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
	} = JSON.parse(readFileSync(file, "utf8")) as {
		owners?: { pid: number }[];
		sessions?: unknown;
	};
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

	it("says nothing of one an arrival filed, naming this session and no process", async () => {
		const { key } = await cut();
		heldBy({ sessions: [session()], arrived: ARRIVED });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(key);
		expect(listed.text).not.toContain(EARLIER);
	});

	// A record that says how its tree arrived is read as it always was:
	// a second arrival at the place joins it, and both hold the tree.
	it("says nothing of one an arrival filed that names another session beside this one", async () => {
		const { key } = await cut();
		heldBy({ sessions: ["another-session", session()], arrived: ARRIVED });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(key);
		expect(listed.text).not.toContain(EARLIER);
	});

	it("says nothing of one an arrival filed whose record says its processes as none", async () => {
		const { key } = await cut();
		heldBy({ owners: [], sessions: [session()], arrived: ARRIVED });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(key);
		expect(listed.text).not.toContain(EARLIER);
	});

	// An arrival filed its trees before arrivals wrote down how each
	// arrived, and such a record never gains that word by itself. It is
	// a carry's own by its provider, which only an arrival files under.
	it("says nothing of one filed as a carry's own before arrivals said how a tree arrived", async () => {
		const { key } = await cut();
		heldBy({ providerId: CARRIED, sessions: [session()] });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(key);
		expect(listed.text, "the provider its record names").toContain(
			`· ${CARRIED}`,
		);
		expect(listed.text).not.toContain(EARLIER);
	});

	it.each<[string, () => Holders]>([
		["names another session", () => ({ sessions: ["another-session"] })],
		// A second arrival at the place joins the record that stands, and
		// the folder is then whichever of the two made it last.
		[
			"names another session beside this one",
			() => ({ sessions: ["another-session", session()] }),
		],
		[
			"names this session first and another after it",
			() => ({ sessions: [session(), "another-session"] }),
		],
		[
			"a process holds by now",
			() => ({ owners: [ANOTHER], sessions: [session()] }),
		],
		// Shaped as a list of one that holds this session, and no list.
		[
			"says its sessions as no list",
			() => ({ sessions: { 0: session(), length: 1 } }),
		],
	])(
		"still marks one filed as a carry's own that %s",
		async (_what, holders) => {
			const { key } = await cut();
			heldBy({ ...holders(), providerId: CARRIED });
			forgetTreeBroker();

			const listed = await work({ action: "trees" });

			expect(listed.text, "the provider its record names").toContain(
				`· ${CARRIED}`,
			);
			expect(listed.text).toContain(`${key} · ${EARLIER}`);
		},
	);

	it("still marks one an arrival filed for another session", async () => {
		const { key } = await cut();
		heldBy({ sessions: ["another-session"], arrived: ARRIVED });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});

	it("still marks one no arrival filed, though its record names this session and no process", async () => {
		// A helper's tree is filed so, naming the session that runs it
		// too, on a machine that won't say when its process started.
		const { key } = await cut();
		heldBy({ sessions: ["a-helper's-session", session()] });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});

	it("still marks one no arrival filed, though its record names this session alone and no process", async () => {
		// Naming one session is what a carry's own record is asked for, so
		// only the provider it is filed under tells this one apart.
		const { key } = await cut();
		heldBy({ sessions: [session()] });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});

	it("still marks one another process holds whose record names this session too, as a helper's tree does", async () => {
		const { key } = await cut();
		heldBy({
			owners: [ANOTHER],
			sessions: ["a-helper's-session", session()],
		});
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});

	it("still marks one an arrival filed that a process holds by now", async () => {
		const { key } = await cut();
		heldBy({ owners: [ANOTHER], sessions: [session()], arrived: ARRIVED });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});

	it("still marks one whose record gives it to another process", async () => {
		const { key } = await cut();
		heldBy({ owners: [ANOTHER] });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});

	it.each([
		["a number", 7],
		["an object", {}],
		["text that holds this session's name", `x-${session()}-y`],
	])(
		"lists and marks one whose record says its sessions as %s",
		async (_, sessions) => {
			const { key } = await cut();
			heldBy({ sessions, arrived: ARRIVED });
			forgetTreeBroker();

			const listed = await work({ action: "trees" });

			expect(listed.text).toContain(`${key} · ${EARLIER}`);
		},
	);

	it("marks one whose record says its processes as something that is no list", async () => {
		const { key } = await cut();
		heldBy({ owners: {}, sessions: [session()], arrived: ARRIVED });
		forgetTreeBroker();

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain(`${key} · ${EARLIER}`);
	});
});
