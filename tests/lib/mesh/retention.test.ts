/**
 * Retention: the mesh lets go of what is past its time, so its folders
 * hold the machine's present rather than its history.
 */
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ALL } from "../../../lib/mesh/group.ts";
import { createBoard, type Lease } from "../../../lib/mesh/lease.ts";
import { createPresences, type Presence } from "../../../lib/mesh/presence.ts";
import {
	ENDED_MS,
	KEEP_MS,
	RECENT_MS,
	SWEPT_STAMP,
	sweep,
	sweeper,
} from "../../../lib/mesh/retention.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import type { TidyKind } from "../../../lib/mesh/worker-tidies.ts";
import { addressOf } from "../../support/address.ts";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-10-22T06:00:00Z");

let root: string;
let messages: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-retention-"));
	messages = join(root, "messages");
	mkdirSync(messages, { recursive: true });
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A file last touched this long before now. */
function aged(path: string, text: string, ago: number): void {
	writeFileSync(path, text);
	const at = new Date(now - ago);
	utimesSync(path, at, at);
}

/** A message file stamped this long before now. */
function stamped(
	dir: string,
	ago: number,
	tail = "LUQ49E-1-aaaa",
	intent = "fyi",
): string {
	const id = `${now - ago}-${tail}`;
	writeFileSync(
		join(dir, `${id}.json`),
		JSON.stringify({
			v: 1,
			id,
			at: new Date(now - ago).toISOString(),
			from: "LUQ49E",
			to: [ALL],
			intent,
			text: "hi",
			pid: 1,
		}),
	);
	return id;
}

/** A message one peer sent this long before now, answering or ending what `over` says. */
function sentBy(
	dir: string,
	ago: number,
	from: string,
	over: { intent?: string; re?: string; endsHold?: true; pid?: number } = {},
): string {
	// A pid of each sender's own, since a shared one reads as the same sender.
	const pid =
		over.pid ??
		[...from].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7) % 100_000;
	const id = `${now - ago}-${from}-${pid}-${from.toLowerCase()}`;
	writeFileSync(
		join(dir, `${id}.json`),
		JSON.stringify({
			v: 1,
			id,
			at: new Date(now - ago).toISOString(),
			from,
			to: [ALL],
			intent: over.intent ?? "fyi",
			text: "hi",
			pid,
			...(over.re ? { re: over.re } : {}),
			...(over.endsHold ? { endsHold: true } : {}),
		}),
	);
	return id;
}

/** The day folder a message sent this long before now moves to. */
const dayAgo = (ago: number) => new Date(now - ago).toISOString().slice(0, 10);

const presence = (session: string, at: number): Presence => ({
	session,
	addresses: [addressOf(session)],
	groups: [],
	worksOn: "",
	owns: [],
	busy: false,
	at: new Date(at).toISOString(),
});

describe("a folder of messages", () => {
	it("lets go of messages and markers older than it keeps", () => {
		const transport = folderTransport(messages);
		const old = stamped(messages, KEEP_MS + 1000);
		const recent = stamped(messages, KEEP_MS - 1000, "WCJQSG-2-bbbb");
		writeFileSync(join(messages, ".read-GONE"), old);
		writeFileSync(join(messages, ".read-HERE"), recent);
		writeFileSync(join(messages, "notes.json"), "{}");
		aged(join(messages, `.${recent}.json.9.tmp`), "{", KEEP_MS + 1000);

		transport.expire(now - KEEP_MS);

		expect(transport.ids()).toEqual([recent, "notes"]);
		expect(readdirSync(messages).sort()).toEqual([
			".read-HERE",
			`${recent}.json`,
			"notes.json",
		]);
	});

	it("moves messages past their first hours to their day's folder, where reads still find them", () => {
		const transport = folderTransport(messages);
		const older = stamped(messages, RECENT_MS + 1000);
		const hold = stamped(messages, RECENT_MS + 2000, "WCJQSG-2-cccc", "hold");
		const recent = stamped(messages, RECENT_MS - 1000, "WCJQSG-2-bbbb");

		transport.settle(now - RECENT_MS);

		expect(transport.recentIds()).toEqual([hold, recent]);
		expect(transport.ids()).toEqual([hold, older, recent]);
		expect(transport.read(older)).toMatchObject({ id: older, text: "hi" });
		expect(readdirSync(join(messages, "2026-10-21"))).toEqual([
			`${older}.json`,
		]);
	});

	it("keeps a hold and every answer to it at the top while the hold stands", () => {
		const transport = folderTransport(messages);
		const hold = sentBy(messages, RECENT_MS + 3000, "WCJQSG", {
			intent: "hold",
		});
		const parked = sentBy(messages, RECENT_MS + 2000, "16V6F4", { re: hold });
		const other = sentBy(messages, RECENT_MS + 1000, "80ECO2");

		transport.settle(now - RECENT_MS);

		expect(transport.recentIds()).toEqual([hold, parked]);
		expect(transport.read(other)).toMatchObject({ id: other });
	});

	it("moves an ended hold with its thread once its end is old too", () => {
		const transport = folderTransport(messages);
		const hold = sentBy(messages, RECENT_MS + 4000, "WCJQSG", {
			intent: "hold",
		});
		const parked = sentBy(messages, RECENT_MS + 3000, "16V6F4", { re: hold });
		const end = sentBy(messages, RECENT_MS - 1000, "WCJQSG", { re: hold });

		transport.settle(now - RECENT_MS);
		expect(
			transport.recentIds(),
			"a hold whose end is recent stays, with its answers",
		).toEqual([hold, parked, end]);

		transport.settle(now);
		expect(transport.recentIds()).toEqual([]);
		expect(transport.ids()).toEqual([hold, parked, end]);
	});

	it("ends a hold on another peer's word only when it says so", () => {
		const transport = folderTransport(messages);
		const hold = sentBy(messages, RECENT_MS + 4000, "WCJQSG", {
			intent: "hold",
		});
		const answer = sentBy(messages, RECENT_MS + 3000, "16V6F4", { re: hold });
		transport.settle(now - RECENT_MS);
		expect(transport.recentIds(), "an answer is no end").toEqual([
			hold,
			answer,
		]);

		const ended = sentBy(messages, RECENT_MS + 2000, "OSPHT4", {
			re: hold,
			endsHold: true,
		});
		transport.settle(now - RECENT_MS);

		expect(transport.recentIds()).toEqual([]);
		expect(transport.ids()).toEqual([hold, answer, ended]);
	});

	it("moves a hold to join the end an older settle moved away", () => {
		const transport = folderTransport(messages);
		const hold = sentBy(messages, RECENT_MS + 4000, "16V6F4", {
			intent: "hold",
		});
		const day = join(messages, dayAgo(RECENT_MS + 1000));
		mkdirSync(day);
		const end = sentBy(day, RECENT_MS + 1000, "16V6F4", { re: hold });
		const elsewhere = sentBy(day, RECENT_MS + 2000, "16V6F4");

		transport.settle(now - RECENT_MS);

		expect(transport.recentIds()).toEqual([]);
		expect(readdirSync(day).sort()).toEqual(
			[hold, elsewhere, end].map((id) => `${id}.json`).sort(),
		);
	});

	it("lists a message once that a link wrote back at the top beside its day's copy", () => {
		const transport = folderTransport(messages);
		const moved = stamped(messages, RECENT_MS + 1000);
		transport.settle(now - RECENT_MS);
		stamped(messages, RECENT_MS + 1000);

		expect(transport.ids()).toEqual([moved]);
		transport.settle(now - RECENT_MS);
		expect(transport.recentIds()).toEqual([]);
		expect(transport.ids()).toEqual([moved]);
	});

	it("lists only what hasn't moved, a little at a time", async () => {
		const transport = folderTransport(messages);
		stamped(messages, RECENT_MS + 1000);
		const recent = stamped(messages, RECENT_MS - 1000, "WCJQSG-2-bbbb");

		transport.settle(now - RECENT_MS);

		expect(await transport.listIds()).toEqual([recent]);
	});

	it("lets go of a day's messages once older than it keeps, and the day with them", () => {
		const transport = folderTransport(messages);
		const old = stamped(messages, KEEP_MS + 1000);
		const kept = stamped(messages, KEEP_MS - DAY, "WCJQSG-2-bbbb");
		transport.settle(now - RECENT_MS);

		transport.expire(now - KEEP_MS);

		expect(transport.ids()).toEqual([kept]);
		expect(transport.read(old)).toBeUndefined();
		expect(
			readdirSync(messages).filter((name) => !name.startsWith(".")),
		).toEqual(["2026-10-16"]);
	});
});

describe("a folder of messages a node tidies", () => {
	/** One of each kind past its time, and what the folder then holds. */
	const pastItsTime = () => {
		const old = stamped(messages, KEEP_MS + 1000);
		const day = join(messages, dayAgo(KEEP_MS + DAY));
		mkdirSync(day);
		const older = stamped(day, KEEP_MS + DAY);
		writeFileSync(join(messages, ".read-GONE"), old);
		aged(join(messages, ".staged.json.9.tmp"), "{", KEEP_MS + 1000);
		return {
			message: `${old}.json`,
			day: dayAgo(KEEP_MS + DAY),
			dayMessage: `${older}.json`,
			marker: ".read-GONE",
			staged: ".staged.json.9.tmp",
		};
	};
	const left = (...kinds: TidyKind[]) => new Set(kinds);

	it("leaves messages to it, at the top and in their days, and lets go of the rest", () => {
		const old = pastItsTime();

		folderTransport(messages).expire(now - KEEP_MS, left("messages"));

		expect(readdirSync(messages).sort()).toEqual([old.day, old.message].sort());
		expect(readdirSync(join(messages, old.day))).toEqual([old.dayMessage]);
	});

	it("leaves read markers to it, and lets go of the rest", () => {
		const old = pastItsTime();

		folderTransport(messages).expire(now - KEEP_MS, left("markers"));

		expect(readdirSync(messages)).toEqual([old.marker]);
	});

	it("leaves staged writes to it, and lets go of the rest", () => {
		const old = pastItsTime();

		folderTransport(messages).expire(now - KEEP_MS, left("staged"));

		expect(readdirSync(messages)).toEqual([old.staged]);
	});

	it("touches nothing of a folder whose every kind is the node's", () => {
		const old = pastItsTime();

		folderTransport(messages).expire(
			now - KEEP_MS,
			left("messages", "markers", "staged"),
		);

		expect(readdirSync(messages).sort()).toEqual(
			[old.day, old.marker, old.message, old.staged].sort(),
		);
	});

	it("lets go of all of it where nothing is left to a node", () => {
		pastItsTime();

		folderTransport(messages).expire(now - KEEP_MS, left());

		expect(readdirSync(messages)).toEqual([]);
	});
});

describe("the board", () => {
	it("lets go of a peer's file once none of its leases stands", () => {
		const board = createBoard(join(root, "leases"));
		const lease = (until: number): Lease => ({
			kind: "hold",
			subject: "x",
			since: new Date(until - 1000).toISOString(),
			until: new Date(until).toISOString(),
		});
		board.hold({ session: "ended", leases: [lease(now - 1)] });
		board.hold({
			session: "here",
			leases: [lease(now - 1), lease(now + 60_000)],
		});

		board.expire(now);

		expect(board.all().map((one) => one.session)).toEqual(["here"]);
	});
});

describe("the sweep", () => {
	const kept = () => {
		const presences = createPresences(join(root, "presence"));
		return {
			transport: folderTransport(messages),
			presences,
			board: createBoard(join(root, "leases")),
		};
	};

	it("forgets a peer a day after it ended, and never one still there", async () => {
		const at = kept();
		at.presences.publish(presence("ended-long", now - ENDED_MS - 1000));
		at.presences.publish(presence("ended-lately", now - ENDED_MS + 1000));
		at.presences.publish(presence("quiet", now - 30 * DAY));
		const old = stamped(messages, KEEP_MS + 1000);

		await sweep(at, now, async (everyone) => ({
			present: everyone.filter((one) => one.session === "quiet"),
			gone: everyone.filter((one) => one.session !== "quiet"),
			resuming: [],
		}));

		expect(
			at.presences
				.all()
				.map((one) => one.session)
				.sort(),
		).toEqual(["ended-lately", "quiet"]);
		expect(at.transport.ids()).not.toContain(old);
	});

	it("lets go of steer inboxes nobody answers, and never one a present peer does", async () => {
		const inboxes = join(root, "steer");
		/** An inbox made this long ago, holding a file of that age when given one. */
		const inbox = (address: string, ago: number, file?: string) => {
			const dir = join(inboxes, address);
			mkdirSync(join(dir, "replies"), { recursive: true });
			if (file) aged(join(dir, file), "{}", ago);
			const at = new Date(now - ago);
			utimesSync(join(dir, "replies"), at, at);
			utimesSync(dir, at, at);
		};
		inbox("QUIETX", 3 * DAY); // a present peer's, however old
		inbox("QSTADR", 3 * DAY); // its quest's
		inbox("ENDED", 2 * 60 * 60 * 1000); // an ended session's, empty
		inbox("JUSTMADE", 60 * 1000); // made ahead of its presence
		inbox("WAITING", 3 * DAY, "1-steer.json"); // a steer for a session restored later
		inbox("LONGGONE", KEEP_MS + 1000, "replies/talk-1.jsonl");
		const at = { ...kept(), inboxes };
		at.presences.publish({
			...presence("quiet", now),
			addresses: ["QUIETX", "QSTADR"],
		});

		await sweep(at, now, async (everyone) => ({
			present: [...everyone],
			gone: [],
			resuming: [],
		}));

		expect(readdirSync(inboxes).sort()).toEqual([
			"JUSTMADE",
			"QSTADR",
			"QUIETX",
			"WAITING",
		]);
	});

	it("lets go of a day's needs once older than it keeps messages", async () => {
		const needs = join(root, "needs");
		mkdirSync(needs, { recursive: true });
		const day = (ago: number) => `${dayAgo(ago)}.jsonl`;
		writeFileSync(join(needs, day(KEEP_MS + DAY)), "{}\n");
		writeFileSync(join(needs, day(KEEP_MS - DAY)), "{}\n");
		// The day the week's edge falls in has not ended before it, so it
		// stays, though it began before the edge.
		writeFileSync(join(needs, day(KEEP_MS)), "{}\n");
		writeFileSync(join(needs, "notes.txt"), "not a day's needs");
		const at = { ...kept(), needs: root };

		await sweep(at, now, async () => ({ present: [], gone: [], resuming: [] }));

		expect(readdirSync(needs).sort()).toEqual(
			[day(KEEP_MS - DAY), day(KEEP_MS), "notes.txt"].sort(),
		);
	});

	it("keeps an ended peer that stopped another for the week it keeps messages", async () => {
		const at = kept();
		const stopping = (session: string, ago: number): Presence => ({
			...presence(session, now - ago),
			stops: [{ address: "WCJQSG", at: new Date(now - ago).toISOString() }],
		});
		at.presences.publish(stopping("stopped-lately", ENDED_MS + 1000));
		at.presences.publish(stopping("stopped-long", KEEP_MS + 1000));

		await sweep(at, now, async (everyone) => ({
			present: [],
			gone: [...everyone],
			resuming: [],
		}));

		expect(at.presences.all().map((one) => one.session)).toEqual([
			"stopped-lately",
		]);
	});

	it("moves no message to its day where the node tidies messages, and sweeps the rest", async () => {
		const at = { ...kept(), nodeTidies: (): TidyKind[] => ["messages"] };
		const older = stamped(messages, RECENT_MS + 1000);
		const old = stamped(messages, KEEP_MS + 1000, "WCJQSG-2-bbbb");
		writeFileSync(join(messages, ".read-GONE"), old);
		at.presences.publish(presence("ended-long", now - ENDED_MS - 1000));

		await sweep(at, now, async (everyone) => ({
			present: [],
			gone: [...everyone],
			resuming: [],
		}));

		expect(readdirSync(messages).sort(), "its messages stay put").toEqual(
			[`${old}.json`, `${older}.json`].sort(),
		);
		expect(at.presences.all(), "the rest of the sweep goes on").toEqual([]);
	});

	it("still moves messages to their day where the node tidies only the rest", async () => {
		const at = {
			...kept(),
			nodeTidies: (): TidyKind[] => ["markers", "staged"],
		};
		const older = stamped(messages, RECENT_MS + 1000);

		await sweep(at, now, async () => ({ present: [], gone: [], resuming: [] }));

		expect(readdirSync(messages)).toEqual([dayAgo(RECENT_MS + 1000)]);
		expect(at.transport.ids()).toEqual([older]);
	});

	it("asks what the node tidies at each sweep, so a node that went is swept for", async () => {
		let tidies: TidyKind[] = ["messages", "markers", "staged"];
		const at = { ...kept(), nodeTidies: () => tidies };
		const old = stamped(messages, KEEP_MS + 1000);
		const none = async () => ({ present: [], gone: [], resuming: [] });

		await sweep(at, now, none);
		expect(at.transport.ids(), "the node's to let go of").toEqual([old]);

		tidies = [];
		await sweep(at, now, none);
		expect(at.transport.ids()).toEqual([]);
	});

	it("runs at most once an hour in a process", async () => {
		const at = kept();
		let clock = now;
		const tidy = sweeper(at, 60 * 60 * 1000, () => clock);
		const first = stamped(messages, KEEP_MS + 1000);
		await tidy();
		expect(at.transport.ids()).not.toContain(first);

		const second = stamped(messages, KEEP_MS + 2000, "WCJQSG-2-cccc");
		clock += 59 * 60 * 1000;
		await tidy();
		expect(at.transport.ids()).toContain(second);

		clock += 2 * 60 * 1000;
		await tidy();
		expect(at.transport.ids()).not.toContain(second);
	});

	it("runs at most once an hour on the machine, given a stamp", async () => {
		const at = kept();
		const stamp = join(root, SWEPT_STAMP);
		let clock = now;
		const first = stamped(messages, KEEP_MS + 1000);
		await sweeper(at, 60 * 60 * 1000, () => clock, stamp)();
		expect(at.transport.ids()).not.toContain(first);

		// Another conversation's sweeper, made since, finds the hour taken.
		const second = stamped(messages, KEEP_MS + 2000, "WCJQSG-2-cccc");
		clock += 59 * 60 * 1000;
		const another = sweeper(at, 60 * 60 * 1000, () => clock, stamp);
		await another();
		expect(at.transport.ids()).toContain(second);

		clock += 2 * 60 * 1000;
		await another();
		expect(at.transport.ids()).not.toContain(second);
	});

	it("sweeps when its stamp can't be read or says a time to come", async () => {
		const at = kept();
		const stamp = join(root, SWEPT_STAMP);
		writeFileSync(stamp, String(now + 60 * 1000));
		const first = stamped(messages, KEEP_MS + 1000);
		await sweeper(at, 60 * 60 * 1000, () => now, stamp)();
		expect(at.transport.ids()).not.toContain(first);

		writeFileSync(stamp, "torn");
		const second = stamped(messages, KEEP_MS + 2000, "WCJQSG-2-cccc");
		await sweeper(at, 60 * 60 * 1000, () => now, stamp)();
		expect(at.transport.ids()).not.toContain(second);
	});
});
