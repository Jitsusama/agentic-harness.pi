/**
 * The person's ask a session was started with: taken as theirs only
 * on its node's word for this very seed, and by one session, once.
 */

import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	askSeatsNode,
	forgetStartedAsk,
	keepStartedAsk,
	keepTypedStart,
	noteStartUnasked,
	type StartedAsk,
	seatAskedByPerson,
	seatsAsk,
	seatsAskSettled,
	startAskedByPerson,
	startUnasked,
	startWords,
	takeStartedAsk,
} from "../../../../lib/internal/session/started-ask.ts";
import { WORKER_SOCKET_VARIABLE } from "../../../../lib/mesh/worker-socket.ts";

const NOW = 1_796_770_000_000;
const HOUR = 60 * 60 * 1000;
const RAW = JSON.stringify({
	v: 1,
	words: "heavily review",
	link: "https://chat.example/p1",
});
const HASH = createHash("sha256")
	.update("heavily review\nhttps://chat.example/p1", "utf8")
	.digest("hex");
const ROOM = { [WORKER_SOCKET_VARIABLE]: "/run/node/worker.sock" };

/** A node that says the person asked, `ago` before now, with `words`. */
const says =
	(ago = HOUR, words = HASH) =>
	async () => ({ at: NOW - ago, words, from: "home" });

describe("whose ask a start was, held to its seed", () => {
	it("is the person's where the node says so of this very seed", async () => {
		expect(await startAskedByPerson(RAW, ROOM, NOW, says())).toEqual({
			at: NOW - HOUR,
			words: HASH,
			from: "home",
		});
	});

	it("asks the worker socket the machine names", async () => {
		const asked: string[] = [];

		await startAskedByPerson(RAW, ROOM, NOW, async (socket) => {
			asked.push(socket);
			return undefined;
		});

		expect(asked).toEqual(["/run/node/worker.sock"]);
	});

	it("is nobody's on a machine with no worker socket, which is asked nothing", async () => {
		let asked = 0;

		const answer = await startAskedByPerson(RAW, {}, NOW, async () => {
			asked += 1;
			return { at: NOW, words: HASH, from: "home" };
		});

		expect(answer).toBe("node");
		expect(asked).toBe(0);
	});

	it("is nobody's where the node hashed other words", async () => {
		const other = JSON.stringify({ v: 1, words: "review everything" });

		expect(await startAskedByPerson(other, ROOM, NOW, says())).toBe("other");
	});

	it("is nobody's where the seed is none a node would hash", async () => {
		expect(await startAskedByPerson("review it", ROOM, NOW, says())).toBe(
			"node",
		);
		expect(await startAskedByPerson(undefined, ROOM, NOW, says())).toBe("node");
	});

	it("is nobody's where the node says none", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, async () => undefined),
		).toBe("node");
	});

	it("lapses a day after it was asked", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, says(23 * HOUR)),
			"within the day",
		).toMatchObject({ from: "home" });
		expect(await startAskedByPerson(RAW, ROOM, NOW, says(25 * HOUR))).toBe(
			"lapsed",
		);
	});

	it("takes a clock a few minutes ahead, and none further", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, says(-2 * 60 * 1000)),
			"two minutes ahead",
		).toMatchObject({ from: "home" });
		expect(await startAskedByPerson(RAW, ROOM, NOW, says(-HOUR))).toBe(
			"lapsed",
		);
	});

	it("is nobody's where the node can't be asked", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, async () => {
				throw new Error("no socket");
			}),
		).toBe("node");
	});
});

describe("a start a cell asked for a line it says the person typed, held to its seed", () => {
	/** A node that stamps the cell's ask an hour ago, the line typed `before` that. */
	const typedSays = (before: number) => async () => ({
		at: NOW - HOUR,
		words: HASH,
		from: "home",
		typed: {
			cell: "CELL42",
			line: "b".repeat(64),
			at: NOW - HOUR - before,
			changes: ["acme/world#281"],
		},
	});

	it("is the person's, with whose word it is and what it reaches", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, typedSays(60 * 1000)),
		).toMatchObject({
			from: "home",
			typed: { cell: "CELL42", changes: ["acme/world#281"] },
		});
	});

	it("lapses where the line was typed more than a day before the start was asked", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, typedSays(23 * HOUR)),
			"within the day",
		).toMatchObject({ from: "home" });
		expect(await startAskedByPerson(RAW, ROOM, NOW, typedSays(25 * HOUR))).toBe(
			"lapsed",
		);
	});

	it("lapses where the line is said typed after the start it began was asked", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, typedSays(-2 * 60 * 1000)),
			"two minutes ahead, as two clocks drift",
		).toMatchObject({ from: "home" });
		expect(await startAskedByPerson(RAW, ROOM, NOW, typedSays(-HOUR))).toBe(
			"lapsed",
		);
	});

	it("holds a seat that started again to the same, with no age that ends it", async () => {
		expect(
			await seatAskedByPerson(RAW, ROOM, NOW + 9 * 24 * HOUR, typedSays(HOUR)),
		).toMatchObject({ typed: { cell: "CELL42" } });
		expect(await seatAskedByPerson(RAW, ROOM, NOW, typedSays(25 * HOUR))).toBe(
			"lapsed",
		);
	});
});

describe("whether a seat's node says the person asked its seed, however long ago", () => {
	const DAY = 24 * HOUR;

	it("is the person's where the node says so of this very seed, nine days on", async () => {
		expect(await seatAskedByPerson(RAW, ROOM, NOW, says(9 * DAY))).toEqual({
			at: NOW - 9 * DAY,
			words: HASH,
			from: "home",
		});
	});

	it("asks the worker socket the machine names", async () => {
		const asked: string[] = [];

		await seatAskedByPerson(RAW, ROOM, NOW, async (socket) => {
			asked.push(socket);
			return undefined;
		});

		expect(asked).toEqual(["/run/node/worker.sock"]);
	});

	it("is nobody's on a machine with no worker socket, which is asked nothing", async () => {
		let asks = 0;

		const answer = await seatAskedByPerson(RAW, {}, NOW, async () => {
			asks += 1;
			return { at: NOW - HOUR, words: HASH, from: "home" };
		});

		expect(answer).toBe("node");
		expect(asks, "times a node was asked").toBe(0);
	});

	it("is nobody's of a seed that hashes to nothing, and asks no node", async () => {
		let asks = 0;

		const answer = await seatAskedByPerson(
			"not a seed",
			ROOM,
			NOW,
			async () => {
				asks += 1;
				return { at: NOW - HOUR, words: HASH, from: "home" };
			},
		);

		expect(answer).toBe("node");
		expect(asks, "times a node was asked").toBe(0);
	});

	it("is nobody's where the node says they asked with other words", async () => {
		expect(
			await seatAskedByPerson(RAW, ROOM, NOW, says(9 * DAY, "d".repeat(64))),
		).toBe("other");
	});

	it("is nobody's where the node says none, or can't be asked", async () => {
		expect(await seatAskedByPerson(RAW, ROOM, NOW, async () => undefined)).toBe(
			"node",
		);
		expect(
			await seatAskedByPerson(RAW, ROOM, NOW, async () => {
				throw new Error("no node");
			}),
		).toBe("node");
	});

	it("takes no ask stamped further ahead than two clocks drift", async () => {
		expect(await seatAskedByPerson(RAW, ROOM, NOW, says(-HOUR))).toBe("lapsed");
	});
});

/** An answer a case gives when it chooses to. */
const later = <T>() => {
	let give: (value: T) => void = () => {};
	const answer = new Promise<T>((resolve) => {
		give = resolve;
	});
	return { answer, give };
};

describe("the ask a seat that started again takes up from its seed", () => {
	const TEXT = "heavily review https://chat.example/p1";
	const PERSON = { at: NOW - HOUR, words: HASH, from: "home" };
	let seats = 0;
	const seat = () => {
		seats += 1;
		const id = `seat-${seats}`;
		return { sessionManager: { getSessionId: () => id } };
	};

	it("is the seed's words on its node's word, once the node has said", async () => {
		const session = seat();

		const asking = askSeatsNode(session, RAW, async () => PERSON);

		expect(seatsAsk(session), "before the node has said").toBeUndefined();
		await asking;
		expect(seatsAsk(session)).toEqual({ text: TEXT, ...PERSON });
	});

	it("keeps whose word it is where a cell asked the start for a typed line", async () => {
		const session = seat();
		const typed = {
			cell: "CELL42",
			line: "b".repeat(64),
			at: NOW - 2 * HOUR,
			changes: ["acme/world#281"],
		};

		await askSeatsNode(session, RAW, async () => ({ ...PERSON, typed }));

		expect(seatsAsk(session)?.typed).toEqual(typed);
	});

	it("hands the node's asker the seed as it came", async () => {
		const asked: string[] = [];

		await askSeatsNode(seat(), RAW, async (raw) => {
			asked.push(raw);
			return PERSON;
		});

		expect(asked).toEqual([RAW]);
	});

	it.each(["node", "other", "lapsed"] as const)(
		"is none where its node says %s, kept with why and the seed's words",
		async (why) => {
			const session = seat();

			await askSeatsNode(session, RAW, async () => why);

			expect(seatsAsk(session)).toBeUndefined();
			expect(startUnasked(session)).toBe(why);
			expect(startWords(session)).toBe(TEXT);
		},
	);

	// Whoever writes a session's log would choose the words a bare typed
	// line of the person's then takes up.
	it.each(["node", "other", "lapsed"] as const)(
		"is none where its node says %s of a seed read from the log, kept with why and no words",
		async (why) => {
			const session = seat();

			await askSeatsNode(session, RAW, async () => why, "log");

			expect(seatsAsk(session)).toBeUndefined();
			expect(startUnasked(session)).toBe(why);
			expect(startWords(session)).toBeUndefined();
		},
	);

	it("is the person's where its node vouches for a seed read from the log", async () => {
		const session = seat();

		await askSeatsNode(session, RAW, async () => PERSON, "log");

		expect(seatsAsk(session)?.text).toBe(TEXT);
	});

	it("is none where asking throws, as where the node can't be asked", async () => {
		const session = seat();

		await askSeatsNode(session, RAW, async () => {
			throw new Error("no node");
		});

		expect(seatsAsk(session)).toBeUndefined();
		expect(startUnasked(session)).toBe("node");
	});

	it("is none of a seed that asks for nothing, and asks no node", async () => {
		const session = seat();
		let asks = 0;

		await askSeatsNode(session, "not a seed", async () => {
			asks += 1;
			return PERSON;
		});

		expect(seatsAsk(session)).toBeUndefined();
		expect(asks, "times a node was asked").toBe(0);
	});

	it("asks the node again where it couldn't be asked, as the seat next waits on it", async () => {
		const session = seat();
		let asks = 0;
		await askSeatsNode(session, RAW, async () => {
			asks += 1;
			return asks === 1 ? "node" : PERSON;
		});

		await seatsAskSettled(session);

		expect(seatsAsk(session)).toEqual({ text: TEXT, ...PERSON });
		expect(startUnasked(session), "why it was nobody's").toBeUndefined();
		expect(startWords(session), "words left for a typed line").toBeUndefined();
	});

	it("asks no node again that said the person asked with other words", async () => {
		const session = seat();
		let asks = 0;
		await askSeatsNode(session, RAW, async () => {
			asks += 1;
			return "other";
		});

		await seatsAskSettled(session);

		expect(asks, "times a node was asked").toBe(1);
	});

	it("waits for a node that has yet to say, and no longer than it is told", async () => {
		const session = seat();
		const node = later<typeof PERSON>();
		void askSeatsNode(session, RAW, () => node.answer);

		await seatsAskSettled(session, 20);
		expect(seatsAsk(session), "once the wait is over").toBeUndefined();
		node.give(PERSON);
		await seatsAskSettled(session, 5_000);

		expect(seatsAsk(session)).toEqual({ text: TEXT, ...PERSON });
	});

	it("is forgotten as the session becomes another, a late answer included", async () => {
		const session = seat();
		const node = later<typeof PERSON>();
		const asking = askSeatsNode(session, RAW, () => node.answer);

		forgetStartedAsk(session);
		node.give(PERSON);
		await asking;

		expect(seatsAsk(session)).toBeUndefined();
		expect(startUnasked(session)).toBeUndefined();
	});
});

describe("an ask kept from a start until its first words arrive", () => {
	const SLOT = Symbol.for("pi:review-started-ask");
	const session = { sessionManager: { getSessionId: () => "sess-1" } };
	const ask: StartedAsk = {
		text: "heavily review https://chat.example/p1",
		at: NOW,
		from: "home",
		words: HASH,
		firstWords: "This session was sprouted, and quest Q is made.",
	};
	let dir: string;

	// Each taking names its clock: an ask's file lapses a day after it
	// was asked, so a taking by the machine's own clock clears the file
	// of an ask stamped NOW once that day has gone by.
	beforeEach(() => {
		delete (globalThis as Record<symbol, unknown>)[SLOT];
		dir = mkdtempSync(join(tmpdir(), "started-asks-"));
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	it("is taken when exactly its first words arrive", () => {
		keepStartedAsk(session, ask);

		expect(takeStartedAsk(session, ask.firstWords, dir, NOW)).toEqual(ask);
	});

	it("is not taken by other words, and stays for its own", () => {
		keepStartedAsk(session, ask);

		expect(takeStartedAsk(session, "a peer's message", dir)).toBeUndefined();
		expect(takeStartedAsk(session, ask.firstWords, dir, NOW)).toEqual(ask);
	});

	it("is taken once", () => {
		keepStartedAsk(session, ask);
		takeStartedAsk(session, ask.firstWords, dir, NOW);

		expect(takeStartedAsk(session, ask.firstWords, dir, NOW)).toBeUndefined();
	});

	it("is taken by nobody once another process took the same ask", () => {
		keepStartedAsk(session, ask);
		takeStartedAsk(session, ask.firstWords, dir, NOW);
		// A second pi in the same hold, started with the same seed, is
		// answered the same by its node.
		delete (globalThis as Record<symbol, unknown>)[SLOT];
		keepStartedAsk(session, ask);

		expect(takeStartedAsk(session, ask.firstWords, dir, NOW)).toBeUndefined();
		expect(startUnasked(session), "why it is nobody's now").toBe("taken");
		expect(
			startWords(session),
			"what they asked with stays, for a line typed there to take up",
		).toBe(ask.text);
	});

	it("is taken by nobody where its use can't be written down", () => {
		keepStartedAsk(session, ask);

		expect(
			takeStartedAsk(session, ask.firstWords, join(dir, "none\0such")),
		).toBeUndefined();
		expect(startUnasked(session), "why it is nobody's now").toBe("unwritten");
		expect(startWords(session), "what they asked with stays").toBe(ask.text);
	});

	it("clears away what was taken more than a day before, which guards nothing", () => {
		const DAY = 24 * HOUR;
		const old = `${NOW - DAY - HOUR}-${"a".repeat(64)}`;
		const recent = `${NOW - HOUR}-${"b".repeat(64)}`;
		for (const name of [old, recent, "notes.txt"]) {
			writeFileSync(join(dir, name), "");
		}
		keepStartedAsk(session, ask);

		takeStartedAsk(session, ask.firstWords, dir, NOW);

		expect(readdirSync(dir).sort()).toEqual(
			[`${ask.at}-${ask.words}`, recent, "notes.txt"].sort(),
		);
	});

	it("is nothing where none was kept", () => {
		expect(takeStartedAsk(session, ask.firstWords, dir, NOW)).toBeUndefined();
	});

	it("says a start was nobody's ask only once that is noted", () => {
		expect(startUnasked(session), "before").toBeUndefined();

		noteStartUnasked(session);

		expect(startUnasked(session), "after").toBe("node");

		noteStartUnasked(session, "lapsed");

		expect(startUnasked(session), "with why").toBe("lapsed");
	});

	it("keeps what a start that is nobody's ask was asked with, until the session becomes another", () => {
		expect(startWords(session), "before").toBeUndefined();

		noteStartUnasked(session, "node", "heavily review https://chat.example/p1");

		expect(startWords(session), "kept").toBe(
			"heavily review https://chat.example/p1",
		);

		noteStartUnasked(session, "other");

		expect(startWords(session), "a note with no words keeps none").toBe(
			undefined,
		);

		noteStartUnasked(session, "node", "review it");
		forgetStartedAsk(session);

		expect(startWords(session), "forgotten").toBeUndefined();
		expect(startUnasked(session), "with why it was nobody's").toBeUndefined();
	});
});

describe("a pi started with a cell's words on its command line and no seed", () => {
	const FIRST =
		'The cell CELL42 sprouted this session from its words: "review it".';
	const FIRST_HASH = createHash("sha256")
		.update(`${FIRST}\n`, "utf8")
		.digest("hex");
	const typed = {
		cell: "CELL42",
		line: "b".repeat(64),
		at: NOW - HOUR - 60 * 1000,
		changes: ["acme/world#281"],
	};
	const cells =
		(more: object = {}) =>
		async () => ({
			at: NOW - HOUR,
			words: FIRST_HASH,
			from: "home",
			typed,
			...more,
		});
	let dir: string;
	let count = 0;
	const fresh = () => {
		count += 1;
		return { sessionManager: { getSessionId: () => `typed-start-${count}` } };
	};

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "typed-start-"));
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	it("keeps the ask its node says a cell made for a line typed there", async () => {
		const session = fresh();

		await keepTypedStart(session, FIRST, ROOM, NOW, cells());

		expect(takeStartedAsk(session, FIRST, dir, NOW)).toEqual({
			text: FIRST,
			at: NOW - HOUR,
			from: "home",
			words: FIRST_HASH,
			firstWords: FIRST,
			typed,
		});
	});

	it("asks the worker socket the machine names, once", async () => {
		const asked: string[] = [];

		await keepTypedStart(fresh(), FIRST, ROOM, NOW, async (socket) => {
			asked.push(socket);
			return undefined;
		});

		expect(asked).toEqual(["/run/node/worker.sock"]);
	});

	it("asks no node where pi was started with no words, or off a node", async () => {
		let asked = 0;
		const counts = async () => {
			asked += 1;
			return undefined;
		};

		await keepTypedStart(fresh(), undefined, ROOM, NOW, counts);
		await keepTypedStart(fresh(), "", ROOM, NOW, counts);
		await keepTypedStart(fresh(), FIRST, {}, NOW, counts);

		expect(asked).toBe(0);
	});

	// A start with no seed that its node stamps with no cell's word is
	// no road a person's ask comes by: a relayed one always has a seed.
	it("keeps nothing where its node says no cell's word of a typed line", async () => {
		const session = fresh();

		await keepTypedStart(session, FIRST, ROOM, NOW, async () => ({
			at: NOW - HOUR,
			words: FIRST_HASH,
			from: "home",
		}));

		expect(takeStartedAsk(session, FIRST, dir, NOW)).toBeUndefined();
	});

	it("keeps nothing where the node's word is of other words than pi was handed", async () => {
		const session = fresh();
		const trimmed = createHash("sha256").update(FIRST, "utf8").digest("hex");

		await keepTypedStart(session, FIRST, ROOM, NOW, cells({ words: trimmed }));

		expect(takeStartedAsk(session, FIRST, dir, NOW)).toBeUndefined();
	});

	// A seat whose review then waits can say why: its node spoke of a
	// cell's ask, and which bound it missed.
	// Read one after another: off a host every session shares one cell.
	it("notes why a cell's ask its node spoke of was not kept", async () => {
		const session = fresh();
		const trimmed = createHash("sha256").update(FIRST, "utf8").digest("hex");

		await keepTypedStart(session, FIRST, ROOM, NOW, cells({ words: trimmed }));
		const other = startUnasked(session);
		forgetStartedAsk(session);
		await keepTypedStart(
			session,
			FIRST,
			ROOM,
			NOW,
			cells({ at: NOW - 25 * HOUR }),
		);
		const old = startUnasked(session);
		forgetStartedAsk(session);
		await keepTypedStart(
			session,
			FIRST,
			ROOM,
			NOW,
			cells({ typed: { ...typed, at: NOW - 26 * HOUR } }),
		);
		const apart = startUnasked(session);
		forgetStartedAsk(session);

		expect([other, old, apart]).toEqual(["other", "lapsed", "lapsed"]);
	});

	it("notes that its node couldn't be asked, and nothing where no cell asked", async () => {
		const session = fresh();

		await keepTypedStart(session, FIRST, ROOM, NOW, async () => {
			throw new Error("no node");
		});
		const unasked = startUnasked(session);
		forgetStartedAsk(session);
		await keepTypedStart(session, FIRST, ROOM, NOW, async () => undefined);
		const plain = startUnasked(session);
		forgetStartedAsk(session);

		expect([unasked, plain]).toEqual(["node", undefined]);
	});

	it("keeps nothing where the start was asked a day ago or is stamped ahead", async () => {
		const old = fresh();
		const ahead = fresh();

		// Each line typed a minute before its start, so only the start's
		// own age or stamp keeps it out.
		const beside = (at: number) => ({
			at,
			typed: { ...typed, at: at - 60 * 1000 },
		});
		await keepTypedStart(old, FIRST, ROOM, NOW, cells(beside(NOW - 25 * HOUR)));
		await keepTypedStart(ahead, FIRST, ROOM, NOW, cells(beside(NOW + HOUR)));

		expect(takeStartedAsk(old, FIRST, dir, NOW)).toBeUndefined();
		expect(takeStartedAsk(ahead, FIRST, dir, NOW)).toBeUndefined();
	});

	it("keeps nothing where the line was typed a day before the start, or after it", async () => {
		const old = fresh();
		const after = fresh();

		await keepTypedStart(
			old,
			FIRST,
			ROOM,
			NOW,
			cells({ typed: { ...typed, at: NOW - 26 * HOUR } }),
		);
		await keepTypedStart(
			after,
			FIRST,
			ROOM,
			NOW,
			cells({ typed: { ...typed, at: NOW - HOUR + 6 * 60 * 1000 } }),
		);

		expect(takeStartedAsk(old, FIRST, dir, NOW)).toBeUndefined();
		expect(takeStartedAsk(after, FIRST, dir, NOW)).toBeUndefined();
	});

	it("keeps nothing where its node can't be asked", async () => {
		const session = fresh();

		await keepTypedStart(session, FIRST, ROOM, NOW, async () => {
			throw new Error("no node");
		});

		expect(takeStartedAsk(session, FIRST, dir, NOW)).toBeUndefined();
	});

	// The words of such a start are a cell's, so where its ask is taken
	// already they are left for no typed line to take up as the person's.
	it("leaves a cell's words for no typed line to take up where the ask is taken", async () => {
		const session = fresh();
		await keepTypedStart(session, FIRST, ROOM, NOW, cells());
		expect(takeStartedAsk(session, FIRST, dir, NOW)?.typed).toEqual(typed);
		// The same start's ask, kept again as a second pi on it would.
		await keepTypedStart(session, FIRST, ROOM, NOW, cells());

		expect(takeStartedAsk(session, FIRST, dir, NOW)).toBeUndefined();

		expect(startUnasked(session)).toBe("taken");
		expect(
			startWords(session),
			"a cell's words are not theirs",
		).toBeUndefined();
	});
});
