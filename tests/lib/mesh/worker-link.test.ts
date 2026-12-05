import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createPresences, type Presence } from "../../../lib/mesh/presence.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import {
	FIRST_RECENT,
	keptIn,
	presentedPresences,
	refusalText,
} from "../../../lib/mesh/worker-link.ts";
import {
	eventFrom,
	isBareId,
	replyFrom,
} from "../../../lib/mesh/worker-said.ts";
import { quietFor, until } from "../../support/until.ts";
import {
	agreed,
	dir,
	heardAs,
	link,
	linked,
	message,
	node,
	presence,
	stamped,
	useStandInNode,
} from "../../support/worker-node.ts";

useStandInNode();

describe("a worker's link to its node", () => {
	it("holds its presence, then watches for its session", async () => {
		const held = await node(agreed([message("1-KP0L6A-7-aa")]));
		const session = linked();

		link?.present(presence());
		await until(
			"the watch hands over what the node holds",
			() => session.kept.length === 1,
		);

		expect(held.connections[0]?.said).toEqual([
			{ Presence: { presence: presence() } },
		]);
		expect(
			held.connections[1]?.said,
			"a first watch asks for the latest",
		).toEqual([
			{ Watch: { session: "sess-1", groups: null, recent: FIRST_RECENT } },
		]);
		expect(session.kept.map(({ id }) => id)).toEqual(["1-KP0L6A-7-aa"]);
	});

	it("opens nothing until it has a presence to hold", async () => {
		const held = await node(agreed());
		linked();

		link?.relay(message("1-W0RK3R-42-aa"));
		link?.present(presence());
		await until(
			"the held send goes",
			() => (held.connections[0]?.said.length ?? 0) === 2,
		);

		expect(
			held.connections[0]?.said,
			"the presence goes before the send",
		).toEqual([
			{ Presence: { presence: presence() } },
			{ Send: { message: message("1-W0RK3R-42-aa") } },
		]);
	});

	it("says a presence again on the connection that holds it", async () => {
		const held = await node(agreed());
		const session = linked();
		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);

		link?.present({ ...presence(), busy: true });
		await until(
			"the second presence is said",
			() => (held.connections[0]?.said.length ?? 0) === 2,
		);

		expect(held.connections, "no connection is added for it").toHaveLength(2);
		expect(session.reachedAgain, "nothing was unreachable").toBe(0);
		expect(held.connections[0]?.said[1]).toEqual({
			Presence: { presence: { ...presence(), busy: true } },
		});
	});

	it("keeps each message the watch hears after the first", async () => {
		const held = await node(agreed());
		const session = linked();
		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);

		held.connections[1]?.socket.write(
			`${JSON.stringify({ Message: { message: message("2-KP0L6A-7-bb") } })}\n`,
		);
		await until("the message is kept", () => session.kept.length === 1);

		expect(
			session.kept,
			"kept as hosted, so its pid never makes it this session's",
		).toEqual([heardAs(message("2-KP0L6A-7-bb"))]);
	});

	it("tells the session which send the node refused, and why", async () => {
		await node((asked) =>
			"Send" in asked
				? ['{"Err":"a worker sends no hold"}']
				: agreed()(asked, undefined as never),
		);
		const session = linked();
		link?.present(presence());

		link?.relay(message("3-W0RK3R-42-cc"));
		await until("the refusal is told", () => session.refused.length === 1);

		expect(session.refused).toEqual([
			{ what: "send", id: "3-W0RK3R-42-cc", why: "a worker sends no hold" },
		]);
		expect(session.went, "answered for as refused").toEqual([
			["3-W0RK3R-42-cc", false],
		]);
	});

	it("says a send the node took as gone, and one it already held", async () => {
		await node((asked) => {
			const sent = "Send" in asked ? JSON.stringify(asked.Send) : "";
			return sent.includes("4-W0RK3R-42-dd")
				? [
						'{"Err":"4-W0RK3R-42-dd is said already, and a worker can\'t write over it"}',
					]
				: agreed()(asked, undefined as never);
		});
		const session = linked();
		link?.present(presence());

		link?.relay(message("3-W0RK3R-42-cc"));
		link?.relay(message("4-W0RK3R-42-dd"));
		await until("both are answered for", () => session.went.length === 2);

		expect(session.went).toEqual([
			["3-W0RK3R-42-cc", true],
			["4-W0RK3R-42-dd", true],
		]);
		expect(session.refused).toEqual([]);
	});

	it("tells the session a refused presence and watches nothing", async () => {
		const held = await node(() => ['{"Err":"that session lives elsewhere"}']);
		const session = linked();

		link?.present(presence());
		await until("the refusal is told", () => session.refused.length === 1);

		await quietFor(10, 5);

		expect(session.refused).toEqual([
			{ what: "presence", why: "that session lives elsewhere" },
		]);
		expect(held.connections, "no watch opens").toHaveLength(1);
	});

	it("says a refused presence again, and watches once the node takes it", async () => {
		let refusals = 1;
		const held = await node((asked, on) => {
			if ("Presence" in asked && refusals > 0) {
				refusals -= 1;
				return ['{"Err":"that session lives elsewhere"}'];
			}
			return agreed()(asked, on);
		});
		const session = linked();

		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);

		expect(held.connections[0]?.said, "the same presence, said again").toEqual([
			{ Presence: { presence: presence() } },
			{ Presence: { presence: presence() } },
		]);
		expect(session.refused).toHaveLength(1);
	});

	// 3FF1KI, 4 December: a lane refused as another's after its presence
	// was taken once never said it again, and went mute and deaf.
	it("says a presence again that the node refused after taking an earlier one", async () => {
		let asked = 0;
		const held = await node((one, on) => {
			if ("Presence" in one) {
				asked += 1;
				if (asked === 2) return ['{"Err":"another session holds that name"}'];
			}
			return agreed()(one, on);
		});
		const session = linked();
		const busy = { ...presence(), busy: true };

		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);
		link?.present(busy);
		await until("it is said again and taken", () => asked === 3);
		await quietFor(10, 5);

		expect(
			held.connections[0]?.said,
			"the refused one, said again once",
		).toEqual([
			{ Presence: { presence: presence() } },
			{ Presence: { presence: busy } },
			{ Presence: { presence: busy } },
		]);
		expect(session.refused).toEqual([
			{ what: "presence", why: "another session holds that name" },
		]);
		// The node holds the earlier presence through the refusal and goes
		// on serving its watch, so the link neither ends it nor opens another.
		expect(
			held.connections,
			"the watch it had is the one it keeps",
		).toHaveLength(2);
	});

	it("tells a send never written as unsent when it closes", async () => {
		await node(agreed());
		const session = linked();

		link?.relay(message("8-W0RK3R-42-aa"));
		link?.close();

		expect(session.refused).toEqual([
			{
				what: "unsent",
				id: "8-W0RK3R-42-aa",
				why: "the session's link to the node closed before it went",
			},
		]);
		expect(session.went, "answered for as never gone").toEqual([
			["8-W0RK3R-42-aa", false],
		]);
	});

	it("goes on keeping after one message it couldn't keep", async () => {
		const held = await node(
			agreed([message("1-KP0L6A-7-aa"), message("2-KP0L6A-7-bb")]),
		);
		const session = linked((one) => {
			if (one.id === "1-KP0L6A-7-aa") throw new Error("disk full");
		});

		link?.present(presence());
		await until("the second is kept", () => session.kept.length === 1);

		expect(held.connections, "the watch stays open").toHaveLength(2);
		expect(session.kept.map(({ id }) => id)).toEqual(["2-KP0L6A-7-bb"]);
		expect(session.refused).toEqual([
			{ what: "unkept", id: "1-KP0L6A-7-aa", why: "Error: disk full" },
		]);
	});

	it("asks for the latest when the last read is one of its own sends", async () => {
		const held = await node(agreed());
		linked(undefined, () => stamped(1000, "W0RK3R", "zz"));

		link?.present(presence());
		await until(
			"the watch asks",
			() => (held.connections[1]?.said.length ?? 0) === 1,
		);

		expect(held.connections[1]?.said).toEqual([
			{ Watch: { session: "sess-1", groups: null, recent: FIRST_RECENT } },
		]);
	});

	it("never takes up from what it hears of its own, far ahead or too short", async () => {
		const elsewhere = stamped(60_000);
		let dropped = false;
		const held = await node((asked, on) => {
			if ("Watch" in asked && !dropped) {
				return [
					'{"Ok":"Watching"}',
					JSON.stringify({
						MessagesChanged: {
							messages: [
								message(elsewhere),
								message(stamped(1000, "W0RK3R", "zz")),
								message(stamped(-60 * 60 * 1000, "KP0L6A", "bb")),
								message("9-KP0L6A-7-cc"),
							],
						},
					}),
				];
			}
			return agreed()(asked, on);
		});
		const session = linked();
		link?.present(presence());
		await until("all four are kept", () => session.kept.length === 4);

		dropped = true;
		held.connections[0]?.socket.destroy();
		await until(
			"the watch asks again",
			() => (held.connections[3]?.said.length ?? 0) === 1,
		);

		expect(held.connections[3]?.said).toEqual([
			{ Watch: { session: "sess-1", groups: null, since: elsewhere } },
		]);
	});

	// On a cloud room the folder a session reads is the node's whole
	// store, so its newest line is anyone's: taken up from, it sat past
	// lines put to this session while it wasn't watching (KP0L6A,
	// 5 December). The session's own marker is what it last read.
	it("takes up from the last the session read, with nothing heard on the link yet", async () => {
		const read = stamped(60_000);
		const held = await node(agreed());
		linked(undefined, () => read);
		link?.present(presence());
		await until(
			"the watch asks",
			() => (held.connections[1]?.said.length ?? 0) === 1,
		);

		expect(held.connections[1]?.said).toEqual([
			{ Watch: { session: "sess-1", groups: null, since: read } },
		]);
	});

	it("asks for the latest when the last read is far ahead", async () => {
		const held = await node(agreed());
		linked(undefined, () => stamped(-60 * 60 * 1000));
		link?.present(presence());
		await until(
			"the watch asks",
			() => (held.connections[1]?.said.length ?? 0) === 1,
		);

		expect(held.connections[1]?.said).toEqual([
			{ Watch: { session: "sess-1", groups: null, recent: FIRST_RECENT } },
		]);
	});

	// The node orders since by id as a string, so a short stamp, taken up
	// alone, would sort after every real one and the watch would hear
	// nothing; one padded to now's digits with a zero sorts before every
	// real one, and the node would replay all it holds on each reopen.
	it.each([
		["too short", "9-KP0L6A-7-cc"],
		["padded", `0${Date.now() - 1000}-KP0L6A-7-cc`],
	] as const)(
		"asks for the latest when the last read's stamp is %s",
		async (_, read) => {
			const held = await node(agreed());
			linked(undefined, () => read);
			link?.present(presence());
			await until(
				"the watch asks",
				() => (held.connections[1]?.said.length ?? 0) === 1,
			);

			expect(held.connections[1]?.said).toEqual([
				{ Watch: { session: "sess-1", groups: null, recent: FIRST_RECENT } },
			]);
		},
	);

	it("opens again after a drop, saying its presence and what went unanswered", async () => {
		let dropped = false;
		const held = await node((asked, on) => {
			// The first send's connection hangs up before it answers.
			if ("Send" in asked && !dropped) {
				dropped = true;
				on.socket.destroy();
				return [];
			}
			return agreed()(asked, on);
		});
		const session = linked();
		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);
		const heardId = stamped(1000, "KP0L6A", "dd");
		held.connections[1]?.socket.write(
			`${JSON.stringify({ Message: { message: message(heardId) } })}\n`,
		);
		await until("a message is kept", () => session.kept.length === 1);

		link?.relay(message("5-W0RK3R-42-ee"));
		await until("both open again", () => held.connections.length === 4);
		await until(
			"the send goes again",
			() => (held.connections[2]?.said.length ?? 0) === 2,
		);
		await until(
			"the watch asks again",
			() => (held.connections[3]?.said.length ?? 0) === 1,
		);

		expect(held.connections[2]?.said).toEqual([
			{ Presence: { presence: presence() } },
			{ Send: { message: message("5-W0RK3R-42-ee") } },
		]);
		expect(held.connections[3]?.said, "it takes up from what it kept").toEqual([
			{ Watch: { session: "sess-1", groups: null, since: heardId } },
		]);
		expect(session.refused).toEqual([]);
	});

	// The session's own reads of its folder move its marker, past lines
	// another session's link put there: only what it held at the start
	// says where the node was last heard.
	it("reads the session's marker once, as it starts, under the address it signs with", async () => {
		const first = stamped(60_000);
		const later = [first, stamped(1000)];
		const asked: string[] = [];
		const held = await node(agreed());
		linked(undefined, (address) => {
			asked.push(address);
			return later.shift();
		});
		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);

		// Said again, as at each change of what the session is doing.
		link?.present(presence());
		held.connections[1]?.socket.destroy();
		await until(
			"the watch asks again",
			() => (held.connections[2]?.said.length ?? 0) === 1,
		);

		expect(asked).toEqual(["W0RK3R"]);
		expect(held.connections[2]?.said).toEqual([
			{ Watch: { session: "sess-1", groups: null, since: first } },
		]);
	});

	it("takes up from what the link heard over what the session last read, though that is newer", async () => {
		const heardId = stamped(1000, "KP0L6A", "dd");
		const held = await node(agreed());
		const session = linked(undefined, () => stamped(500));
		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);
		held.connections[1]?.socket.write(
			`${JSON.stringify({ Message: { message: message(heardId) } })}\n`,
		);
		await until("a message is kept", () => session.kept.length === 1);

		held.connections[1]?.socket.destroy();
		await until(
			"the watch asks again",
			() => (held.connections[2]?.said.length ?? 0) === 1,
		);

		expect(held.connections[2]?.said).toEqual([
			{ Watch: { session: "sess-1", groups: null, since: heardId } },
		]);
	});

	it("hangs up for good once closed", async () => {
		const held = await node(agreed());
		const session = linked();
		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);

		link?.close();
		await until("both hang up", () =>
			held.connections.every(({ socket }) => socket.closed),
		);
		link?.relay(message("6-W0RK3R-42-ff"));
		await quietFor(10, 5);

		expect(held.connections, "nothing opens again").toHaveLength(2);
		expect(session.refused, "a send after the close is told").toEqual([
			{
				what: "unsent",
				id: "6-W0RK3R-42-ff",
				why: "the session's link to the node had closed",
			},
		]);
		expect(session.went, "and answered for as never gone").toEqual([
			["6-W0RK3R-42-ff", false],
		]);
	});

	it("tells a send too long for the node's reply as unsent, and asks the node nothing", async () => {
		const held = await node(agreed());
		const session = linked(undefined, undefined, 2048);
		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);

		link?.relay(message("7-W0RK3R-42-aa", "x".repeat(2000)));

		expect(session.refused).toEqual([
			{
				what: "unsent",
				id: "7-W0RK3R-42-aa",
				why: "it runs past the 1024 characters the node's reply to it can carry",
			},
		]);
		expect(session.went).toEqual([["7-W0RK3R-42-aa", false]]);
		expect(
			held.connections[0]?.said.some(
				(asked) =>
					typeof asked === "object" && asked !== null && "Send" in asked,
			),
			"nothing was sent",
		).toBe(false);
	});

	it("tells the session, as of its own send, when noting the node's answer throws", async () => {
		await node(agreed());
		const session = linked(undefined, undefined, undefined, () => {
			throw new Error("no room");
		});
		link?.present(presence());

		link?.relay(message("3-W0RK3R-42-cc"));
		await until("it is told", () => session.refused.length === 1);

		expect(session.refused).toEqual([
			{ what: "unsettled", id: "3-W0RK3R-42-cc", why: "Error: no room" },
		]);
		expect(refusalText(session.refused[0] as never)).toMatch(
			/^Message 3-W0RK3R-42-cc was answered for by the node, but this session couldn't note it/,
		);
	});
});

describe("what the link keeps and says", () => {
	it("keeps a message heard where the session reads it, once", () => {
		const messages = join(dir, "messages");
		const keep = keptIn(messages);
		const heard = message("1-KP0L6A-7-aa");

		keep(heard);
		// A watch begun again hears its last message again.
		keep({ ...heard, text: "said again" });

		expect(folderTransport(messages).read(heard.id)).toEqual(heard);
		expect(
			readdirSync(messages).filter((name) => name.endsWith(".json")),
		).toEqual([`${heard.id}.json`]);
	});

	it("names no file by an id that isn't a bare stamped id", () => {
		const messages = join(dir, "messages");
		const keep = keptIn(messages);

		expect(() => keep(message("1-KP0L6A-7-../../escape"))).toThrow(
			"no id to name a file by",
		);
		expect(
			readdirSync(dir).filter((name) => name !== "messages"),
			"nothing is written beside the folder",
		).toEqual([]);
	});

	it("reads a bare stamped id as one, and a path or a stamp past time as none", () => {
		expect(
			isBareId("1764000000000-KP0L6A-7-0a1b2c3d"),
			"a stamped id reads as one",
		).toBe(true);
		expect(isBareId("1-KP0L6A-7-../x"), "a path reads as none").toBe(false);
		expect(isBareId(".hidden"), "a hidden name reads as none").toBe(false);
		expect(
			isBareId("9999999999999999-KP0L6A-7-aa"),
			"a stamp past time reads as none",
		).toBe(false);
	});

	it("says each presence it publishes to the node too", () => {
		const said: Presence[] = [];
		const presences = presentedPresences(
			createPresences(join(dir, "presence")),
			{ present: (one) => said.push(one) },
		);

		presences.publish(presence());
		presences.settle();

		expect(said).toEqual([presence()]);
		expect(presences.of("sess-1")?.addresses).toEqual(["W0RK3R"]);
	});

	it("names the message a refused send was, and what each refusal costs", () => {
		expect(
			refusalText({ what: "send", id: "7-W0RK3R-42-aa", why: "no hold" }),
		).toBe(
			"The node refused message 7-W0RK3R-42-aa, so nobody has it, on this machine or past it, and nothing keeps it: no hold",
		);
		expect(refusalText({ what: "presence", why: "no" })).toContain(
			"peers elsewhere can't find it",
		);
		expect(refusalText({ what: "watch", why: "no" })).toContain(
			"messages from elsewhere don't reach it",
		);
	});
});

describe("reading the node's lines", () => {
	it("reads an Ok as done and an Err as refused with its words", () => {
		expect(replyFrom('{"Ok":"Present"}')).toEqual({ ok: true });
		expect(replyFrom('{"Err":"no"}')).toEqual({ ok: false, why: "no" });
		expect(
			replyFrom('{"Refused":{"code":"not-yours","why":"no such quest"}}'),
			"as a crossing refuses",
		).toEqual({ ok: false, why: "no such quest" });
		expect(replyFrom("garbled").ok, "a garbled reply is not done").toBe(false);
	});

	it("reads messages from either event, and drops what isn't one", () => {
		const one = message("7-KP0L6A-7-gg");
		expect(eventFrom(JSON.stringify({ Message: { message: one } }))).toEqual({
			kind: "messages",
			messages: [one],
		});
		expect(
			eventFrom(
				JSON.stringify({
					MessagesChanged: {
						messages: [one, { id: "torn" }, message("1-KP0L6A-7-../x")],
					},
				}),
			),
		).toEqual({ kind: "messages", messages: [one] });
		expect(eventFrom('{"Ok":"Watching"}')).toEqual({
			kind: "messages",
			messages: [],
		});
		expect(eventFrom('{"Err":"no presence"}')).toEqual({
			kind: "refused",
			why: "no presence",
		});
	});
});
