/**
 * What a worker's session sends: held in memory and relayed, never
 * written by the session, and read back until the folder holds the
 * node's file of it.
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Message, messageFrom } from "../../../lib/mesh/message.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import { keptIn } from "../../../lib/mesh/worker-link.ts";
import { createWorkerSends } from "../../../lib/mesh/worker-sends.ts";
import { until } from "../../support/until.ts";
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

describe("sending through the link", () => {
	const DRAFT = {
		from: "W0RK3R",
		to: ["KP0L6A"],
		intent: "fyi",
		text: "hello",
		pid: 42,
	} as const;

	/** The message files the folder at `messages` holds. */
	const filed = (messages: string) =>
		existsSync(messages)
			? readdirSync(messages).filter((name) => name.endsWith(".json"))
			: [];

	/** A session's sends over a link that relays to nobody. */
	const sending = (local = folderTransport(join(dir, "messages"))) => {
		const sends = createWorkerSends(local);
		const relayed: Message[] = [];
		const transport = sends.over({ relay: (one) => relayed.push(one) });
		return { sends, transport, relayed, local };
	};

	it("writes no file of what it sends: the node's write is the only one", () => {
		const { transport, relayed } = sending();

		const sent = transport.send(DRAFT);

		expect(relayed, "relayed as stamped").toEqual([sent]);
		expect(
			filed(join(dir, "messages")),
			"the folder holds nothing of it",
		).toEqual([]);
	});

	it("reads its own send back, and lists it in its place, until the node answers for it", async () => {
		const messages = join(dir, "messages");
		const { sends, transport, local } = sending();
		const earlier = stamped(60_000);
		const later = stamped(-60_000);
		keptIn(messages)(heardAs(message(earlier)));
		keptIn(messages)(heardAs(message(later)));

		const sent = transport.send(DRAFT);

		expect(transport.read(sent.id)).toEqual(sent);
		expect(await transport.readOff(sent.id)).toEqual(sent);
		expect(await transport.readOffNow(sent.id)).toEqual(sent);
		expect(transport.readNow(sent.id)).toEqual(sent);
		for (const listed of [
			transport.ids(),
			transport.recentIds(),
			transport.idsFromDayOf(earlier),
			await transport.listIds(),
			await transport.listAllIds(),
			(await transport.listFromDayOf(earlier)).top,
			(await transport.listFromDayOf(earlier)).ids,
		]) {
			expect(listed, "between what the folder holds").toEqual([
				earlier,
				sent.id,
				later,
			]);
		}
		expect(local.read(sent.id), "another reader of the folder").toBeUndefined();

		sends.went(sent, false);

		expect(transport.read(sent.id), "once refused").toBeUndefined();
		expect(transport.recentIds()).toEqual([earlier, later]);
	});

	it("reads the node's file of a send once it lies in the folder, and lists it once", () => {
		const messages = join(dir, "messages");
		const { transport } = sending();
		const sent = transport.send(DRAFT);
		// The node writes what it rebuilt: its own pid for the sender's.
		keptIn(messages)({ ...sent, pid: 4242 });

		expect(transport.read(sent.id)?.pid).toBe(4242);
		expect(transport.recentIds()).toEqual([sent.id]);
	});

	it("holds a taken send no longer once the folder holds the node's file", () => {
		const messages = join(dir, "messages");
		const { sends, transport } = sending();
		const sent = transport.send(DRAFT);
		keptIn(messages)({ ...sent, pid: 4242 });

		sends.went(sent, true);

		expect(sends.held()).toEqual([]);
		expect(transport.read(sent.id)?.pid, "the node's file stands").toBe(4242);
	});

	it("never writes a taken send's file, and reads it from memory while the folder lacks it", () => {
		const messages = join(dir, "messages");
		const { sends, transport } = sending();
		const sent = transport.send(DRAFT);

		sends.went(sent, true);

		expect(filed(messages), "nothing is written for it").toEqual([]);
		expect(transport.read(sent.id)).toEqual(sent);
		expect(transport.recentIds()).toEqual([sent.id]);
	});

	it("holds a refused send no longer, and writes nothing of it", () => {
		const { sends, transport } = sending();
		const sent = transport.send(DRAFT);

		sends.went(sent, false);

		expect(
			transport.read(sent.id),
			"gone from the sender's reads",
		).toBeUndefined();
		expect(filed(join(dir, "messages"))).toEqual([]);
	});

	it("finds a send the node answers for while the folder is being listed or read", async () => {
		const messages = join(dir, "messages");
		const folder = folderTransport(messages);
		let listedAndRead = () => {};
		const waited = new Promise<void>((done) => {
			listedAndRead = done;
		});
		// A folder that has been looked in, and answers only later.
		const { sends, transport } = sending({
			...folder,
			async listIds() {
				const ids = await folder.listIds();
				await waited;
				return ids;
			},
			async readOff(id) {
				const read = await folder.readOff(id);
				await waited;
				return read;
			},
		});
		const sent = transport.send(DRAFT);

		const listing = transport.listIds();
		const reading = transport.readOff(sent.id);
		keptIn(messages)({ ...sent, pid: 4242 });
		sends.went(sent, true);
		listedAndRead();

		expect(await listing).toEqual([sent.id]);
		expect(await reading).toEqual(sent);
		expect(sends.held(), "and holds it no longer").toEqual([]);
	});

	it("holds every send not answered for, and at most 512 taken ones the folder never gains", () => {
		const { sends, transport } = sending();
		const taken = Array.from({ length: 600 }, () => transport.send(DRAFT));
		for (const one of taken) sends.went(one, true);
		const waiting = Array.from({ length: 5 }, () => transport.send(DRAFT));

		expect(sends.held()).toHaveLength(517);
		expect(sends.held()[0], "the oldest taken went first").toBe(taken[88]?.id);
		expect(sends.held().slice(-5)).toEqual(waiting.map((one) => one.id));
	});

	it("carries a send through a real link: held until the node answers, then the node's file or nothing", async () => {
		const messages = join(dir, "messages");
		const sends = createWorkerSends(folderTransport(messages));
		// A room's node: it writes what it takes before it answers.
		await node((asked, on) => {
			const send = asked.Send;
			const sent =
				typeof send === "object" && send !== null && "message" in send
					? messageFrom(send.message)
					: undefined;
			if (sent?.to.includes("#beyond")) {
				return ['{"Err":"#beyond is beyond a worker\'s reach"}'];
			}
			if (sent) keptIn(messages)({ ...sent, pid: 4242 });
			return agreed()(asked, on);
		});
		const session = linked(undefined, undefined, undefined, sends.went);
		if (link === undefined) throw new Error("no link was opened");
		const transport = sends.over(link);
		link.present(presence());

		const taken = transport.send(DRAFT);
		const refused = transport.send({ ...DRAFT, to: ["#beyond"] });
		expect(transport.read(refused.id), "read back before the answer").toEqual(
			refused,
		);
		await until("both are answered for", () => session.went.length === 2);

		expect(sends.held()).toEqual([]);
		expect(transport.read(taken.id)?.pid, "the node's file").toBe(4242);
		expect(transport.read(refused.id)).toBeUndefined();
		expect(filed(messages)).toEqual([`${taken.id}.json`]);
		expect(session.refused).toEqual([
			{
				what: "send",
				id: refused.id,
				why: "#beyond is beyond a worker's reach",
			},
		]);
	});
});
