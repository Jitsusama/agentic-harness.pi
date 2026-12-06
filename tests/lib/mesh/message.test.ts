/**
 * A message's envelope, read leniently, and who it reaches.
 */
import { describe, expect, it } from "vitest";
import { installHost } from "../../../lib/core/session/host.ts";
import { takePidNamespaceAs } from "../../../lib/internal/process/pid-namespace.ts";
import { ALL } from "../../../lib/mesh/group.ts";
import {
	asksEach,
	clock,
	isHomeTo,
	isPutTo,
	type Message,
	messageFrom,
	ownPid,
	PUT_TO_MOST,
	reaches,
	senderIdentity,
} from "../../../lib/mesh/message.ts";

const message = (over: Partial<Message> = {}): Message => ({
	v: 1,
	id: "1-WCJQSG-1-aaaa",
	at: "2026-10-21T22:00:00.000Z",
	from: "WCJQSG",
	to: [ALL],
	intent: "hold",
	text: "hold heavy builds",
	pid: 1,
	...over,
});

describe("an envelope", () => {
	it("reads what this version wrote", () => {
		expect(messageFrom(message())).toEqual(message());
	});

	it("ignores what it does not know, so a newer peer's message still reads", () => {
		const newer = { ...message(), v: 2, mood: "calm", thread: { x: 1 } };
		expect(messageFrom(newer)).toEqual({ ...message(), v: 2 });
	});

	it("keeps the message it answers and the one it replaces", () => {
		const threaded = {
			...message(),
			re: "0-X-1-bbbb",
			supersedes: "0-X-1-cccc",
		};
		expect(messageFrom(threaded)).toEqual(threaded);
		expect(messageFrom({ ...message(), re: 7, supersedes: null })).toEqual(
			message(),
		);
	});

	it("keeps an end on the person's word only beside the hold it answers", () => {
		const ending = { ...message(), re: "0-X-1-bbbb", endsHold: true };
		expect(messageFrom(ending)).toEqual(ending);
		expect(messageFrom({ ...message(), endsHold: true })).toEqual(message());
		expect(
			messageFrom({ ...message(), re: "0-X-1-bbbb", endsHold: "yes" }),
		).toEqual({ ...message(), re: "0-X-1-bbbb" });
	});

	it("keeps a proposed answer only beside the ask it answers", () => {
		const proposing = { ...message(), re: "0-X-1-bbbb", proposes: true };
		expect(messageFrom(proposing)).toEqual(proposing);
		expect(messageFrom({ ...message(), proposes: true })).toEqual(message());
		expect(
			messageFrom({ ...message(), re: "0-X-1-bbbb", proposes: "yes" }),
		).toEqual({ ...message(), re: "0-X-1-bbbb" });
	});

	it("reads an intent it does not know as an fyi", () => {
		expect(messageFrom({ ...message(), intent: "gossip" })?.intent).toBe("fyi");
		const { intent: _, ...none } = message();
		expect(messageFrom(none)?.intent).toBe("fyi");
	});

	it("is nothing when what it must have is missing", () => {
		const { text: _, ...textless } = message();
		expect(messageFrom(textless)).toBeUndefined();
		expect(messageFrom({ ...message(), to: [1] })).toBeUndefined();
		expect(messageFrom(null)).toBeUndefined();
	});
});

describe("who a message reaches", () => {
	const listener = { addresses: ["7M6JKG", "24B025FE"], groups: ["#harness"] };

	it("is every peer, for the machine's group", () => {
		expect(
			reaches(message(), listener, 2),
			"the machine's group reaches every peer",
		).toBe(true);
	});

	// A mycelium node carries another machine's sessions here; a hold
	// before this machine restarts is none of theirs.
	it("is never a session on another machine, for the machine's group", () => {
		const elsewhere = { ...listener, machine: "equilibrius" };
		expect(
			reaches(message(), elsewhere, 2),
			"the machine's group does not reach another machine's session",
		).toBe(false);
		expect(
			reaches(message({ to: [ALL, "@7M6JKG"] }), elsewhere, 2),
			"its home group reaches a session on another machine",
		).toBe(true);
		expect(
			reaches(message({ to: ["#harness"] }), elsewhere, 2),
			"a named group reaches a member on another machine",
		).toBe(true);
	});

	// The peer stopped signing with its quest's address when a node it
	// can't see said another session answers to it; where that is so, the
	// other session's lines must still reach it.
	it("is a peer that answers to the sender's address and stopped signing with it, for a line sent since", () => {
		const unsigned = {
			addresses: ["24B025FE", "7M6JKG"],
			groups: [],
			unsigned: { "7M6JKG": "2026-10-21T22:00:00.000Z" },
		};
		const line = (at: string) =>
			reaches(message({ from: "7M6JKG", to: ["@24B025FE"], at }), unsigned, 2);

		expect(line("2026-10-21T22:00:00.001Z"), "sent since: another's").toBe(
			true,
		);
		expect(
			line("2026-10-21T22:00:00.000Z"),
			"sent as it stopped: its own",
		).toBe(false);
		expect(line("2026-10-21T21:59:59.000Z"), "sent before: its own").toBe(
			false,
		);
		expect(line("no time"), "a time that can't be read: its own").toBe(false);
		expect(
			reaches(
				message({
					from: "24B025FE",
					to: ["@24B025FE"],
					at: "2026-10-21T23:00:00.000Z",
				}),
				unsigned,
				2,
			),
			"what it signs with now is its own whenever sent",
		).toBe(false);
	});

	it("is a peer, through any of its home groups", () => {
		expect(
			reaches(message({ to: ["@24B025FE"] }), listener, 2),
			"@24B025FE, a home group of the peer's, reaches it",
		).toBe(true);
		expect(
			reaches(message({ to: ["@OVAE1I"] }), listener, 2),
			"another peer's home group does not reach it",
		).toBe(false);
		expect(
			isHomeTo(message({ to: ["@7M6JKG"] }), listener.addresses),
			"@7M6JKG is the peer's home group",
		).toBe(true);
	});

	it("is put to a peer it names among a few addresses, groups beside or not", () => {
		const others = ["@A", "@B", "@C", "@D", "@E"];
		const put = (to: string[]) => isPutTo(message({ to }), listener.addresses);

		expect(put(["@7M6JKG"]), "alone").toBe(true);
		expect(
			put(["@7M6JKG", ...others.slice(0, PUT_TO_MOST - 1), "#harness", ALL]),
			"among five addresses, whatever groups it went to too",
		).toBe(true);
		expect(put(["@7M6JKG", ...others]), "among six").toBe(false);
		expect(put(["@OVAE1I"]), "another peer's address").toBe(false);
		expect(put(["#harness"]), "a group it is in").toBe(false);
	});

	it("is the members of a group it went to", () => {
		expect(
			reaches(message({ to: ["#harness"] }), listener, 2),
			"#harness reaches its member",
		).toBe(true);
		expect(
			reaches(message({ to: ["#skynet"] }), listener, 2),
			"#skynet does not reach a peer outside it",
		).toBe(false);
	});

	// On 2026-10-25 a question to a group gave each member its own part,
	// and the first member's answer silenced the rest.
	it("asks each peer it was sent to, or each member of a named group", () => {
		const question = (to: string[]) => message({ intent: "question", to });
		expect(
			asksEach(question(["@7M6JKG", "@OVAE1I"]), listener),
			"a question to the peer's home group asks it",
		).toBe(true);
		expect(
			asksEach(question(["#harness"]), listener),
			"a question to #harness asks each member",
		).toBe(true);
		expect(
			asksEach(question(["#harness/mesh"]), listener),
			"a question to #harness/mesh does not ask a member of #harness only",
		).toBe(false);
		expect(
			asksEach(question(["#quest"]), { ...listener, groups: ["#quest/x"] }),
			"a question to #quest asks a member of #quest/x",
		).toBe(true);
	});

	it("asks nobody in particular on the machine's group, or past a followed peer", () => {
		const question = (to: string[]) => message({ intent: "question", to });
		expect(
			asksEach(question([ALL]), listener),
			"a question to the machine's group asks nobody in particular",
		).toBe(false);
		expect(
			asksEach(question([ALL, "@7M6JKG"]), listener),
			"a question to the machine's group and the peer asks nobody in particular",
		).toBe(false);
		// Following another peer's home group hears its questions, not asked them.
		expect(
			asksEach(question(["@OVAE1I"]), { ...listener, groups: ["@OVAE1I"] }),
			"a question to a followed peer's home group does not ask the follower",
		).toBe(false);
		expect(
			asksEach(message({ to: ["#harness"] }), listener),
			"a hold is no question, so it asks nobody",
		).toBe(false);
	});

	it("is never its own sender, by address or by process", () => {
		expect(
			reaches(message({ from: "7M6JKG" }), listener, 2),
			"a message from the peer's own address does not reach it",
		).toBe(false);
		expect(
			reaches(message({ from: "CA6H2X", pid: 2 }), listener, 2),
			"a message from the peer's own process does not reach it",
		).toBe(false);
	});

	it("reaches a peer first in its own pid namespace from another such peer, as fenced lanes on a room are", () => {
		expect(
			reaches(message({ from: "CA6H2X", pid: 1 }), listener, 1),
			"another lane, pid 1 in a namespace of its own, is heard",
		).toBe(true);
		expect(
			reaches(message({ from: "CA6H2X", pid: 2 }), listener, 2),
			"a plain peer still knows its own process",
		).toBe(false);
		expect(
			reaches(message({ from: "7M6JKG", pid: 1 }), listener, 1),
			"its own address still keeps its own message from it",
		).toBe(false);
	});
});

// On 4 December every room's pi was pid 2 under its launcher's reaper,
// each in a pid namespace of its own, and none heard another's line.
describe("a process in a pid namespace of its own", () => {
	const listener = { addresses: ["7M6JKG"], groups: [] };

	it("says the pid that names no one, and one in the machine's own says its own", () => {
		expect(senderIdentity(true)).toEqual({ pid: 1 });
		expect(senderIdentity(false)).toEqual({ pid: process.pid });
	});

	// What started it recorded its real pid, so a holder's record is
	// never compared with the pid its messages carry (council 000010).
	it("still knows its real pid, for whatever holds it by that", () => {
		takePidNamespaceAs(true);

		expect(senderIdentity()).toEqual({ pid: 1 });
		expect(ownPid()).toBe(process.pid);
	});

	it("signs as its host does when it is a host's conversation, whose owner's pid is the host's own", () => {
		takePidNamespaceAs(true);
		const uninstall = installHost({
			kind: "pi-durable",
			key: "a-host-on-a-room",
			owner: { pid: 101, startedAt: 1000, bootId: "boot", startTicks: 10 },
			holds: () => "idle",
			env: () => {
				throw new Error("No case here reads the host's environment");
			},
			hints: () => ({}),
			close: () => {},
			stamp: () => {},
		});
		try {
			expect(senderIdentity()).toEqual({ pid: 101, hosted: true });
			expect(ownPid()).toBe(101);
		} finally {
			uninstall();
		}
	});

	it("hears another room's pi, whose line carries the pid it has itself", () => {
		const fromAnotherRoom = message({
			from: "KP0L6A",
			to: ["@7M6JKG"],
			pid: 2,
		});

		expect(
			reaches(fromAnotherRoom, listener, 2),
			"as it was: taken for its own",
		).toBe(false);
		expect(
			reaches(fromAnotherRoom, listener, senderIdentity(true).pid),
			"heard, by a listener that says the pid naming no one",
		).toBe(true);
	});

	it("is heard by a room still on the older install, which compares its own pid 2", () => {
		const mended = message({
			from: "KP0L6A",
			to: ["@7M6JKG"],
			...senderIdentity(true),
		});

		expect(reaches(mended, listener, 2), "pid 1 against the listener's 2").toBe(
			true,
		);
	});

	it("still never hears what it sent under its own address", () => {
		const own = message({ from: "7M6JKG", to: ["@7M6JKG"], pid: 2 });

		expect(
			reaches(own, listener, senderIdentity(true).pid),
			"its own address keeps it out",
		).toBe(false);
	});
});

describe("when a message was sent", () => {
	it("says the time of day for today, and the date as well for any other day", () => {
		// Built from local parts, so it reads the same in any time zone.
		const sent = new Date(2026, 9, 21, 9, 5);
		const at = { at: sent.toISOString() };

		expect(clock(at, new Date(2026, 9, 21, 23, 0))).toBe("09:05");
		expect(clock(at, new Date(2026, 9, 22, 8, 0))).toBe("2026-10-21 09:05");
	});
});
