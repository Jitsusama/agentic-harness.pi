/**
 * A session asks its node whose ask its start was, and takes only a
 * start the node says the person asked, whole.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	personAskedIn,
	personAskedStart,
	startUnattended,
	unattendedIn,
} from "../../../lib/mesh/started-own.ts";
import { dir, node, useStandInNode } from "../../support/worker-node.ts";

const HASH = "a".repeat(64);
const AT = 1_796_763_809_000;

/** What a node answers of a start the person asked at home. */
const started = (asked?: unknown) => ({
	Ok: {
		StartedOwn: {
			held: "hold-7",
			by: "unknown",
			at: AT + 40,
			relayed_from: "home",
			...(asked === undefined ? {} : { asked }),
		},
	},
});

const persons = { by: "person", at: AT, words: HASH, from: "home" };

/**
 * What a node answers of a start still going: its line is kept only
 * once the start is done, so it says the hold and nothing of when.
 */
const going = { Ok: { StartedOwn: { held: "hold-7", by: "unknown" } } };

describe("whose ask a start was, as a node's answer says", () => {
	it("is the person's where the node says so, with when, what and which machine", () => {
		expect(personAskedIn(started(persons))).toEqual({
			at: AT,
			words: HASH,
			from: "home",
		});
	});

	it.each([
		["the node says nobody asked", undefined],
		["a cell asked", { ...persons, by: { cell: "AAAAAA" } }],
		["the node can't name who", { ...persons, by: "unknown" }],
		["no machine said so", { by: "person", at: AT, words: HASH }],
		["the machine has no name", { ...persons, from: "" }],
		["the machine's name holds a space", { ...persons, from: "home now" }],
		[
			"the machine's name holds a line feed",
			{ ...persons, from: "home\nPost" },
		],
		["the machine's name holds a quote", { ...persons, from: 'home"' }],
		["the machine's name opens with a dash", { ...persons, from: "-home" }],
		["the machine's name opens with a dot", { ...persons, from: ".home" }],
		["the machine's name runs past 64", { ...persons, from: "h".repeat(65) }],
		["the hash is no hash", { ...persons, words: "review it" }],
		["the hash is in capitals", { ...persons, words: "A".repeat(64) }],
		["no second is said", { by: "person", words: HASH, from: "home" }],
		["the second is no number", { ...persons, at: "now" }],
		["the second is none a clock reads", { ...persons, at: -1 }],
		["the ask is a list", [persons]],
	])("is nobody's where %s", (_what, asked) => {
		expect(personAskedIn(started(asked))).toBeUndefined();
	});

	it.each([
		["a refusal", { Err: "not an ask of the worker socket: unknown" }],
		["another answer", { Ok: { Named: { held: "hold-7" } } }],
		["an ask handed beside the answer", { Ok: {}, asked: persons }],
		["no answer at all", undefined],
		["words", "person"],
	])("is nobody's in %s", (_what, answer) => {
		expect(personAskedIn(answer)).toBeUndefined();
	});
});

describe("a start a cell asked for a line it says the person typed", () => {
	const LINE = "b".repeat(64);
	const typed = { line: LINE, at: AT - 5_000, changes: ["acme/world#281"] };
	const of = { address: "CELL42", at: AT, words: HASH, joined: 1 };
	/** What a node answers of such a start, with `more` over it. */
	const answers = (more: object = {}) => ({
		Ok: {
			StartedOwn: {
				held: "hold-7",
				by: "unknown",
				at: AT + 40,
				typed,
				asked_of: of,
				...more,
			},
		},
	});

	it("is the person's by that cell's word, for the changes it handed on", () => {
		expect(personAskedIn(answers())).toEqual({
			at: AT,
			words: HASH,
			from: "this machine",
			typed: { cell: "CELL42", ...typed },
		});
	});

	it("says the machine whose node stamped who asked, where another's did", () => {
		expect(
			personAskedIn(answers({ asked_of: { ...of, from: "home" } }))?.from,
		).toBe("home");
	});

	it("is the node's own reading first, where it says the person asked", () => {
		expect(personAskedIn(answers({ asked: persons }))).toEqual({
			at: AT,
			words: HASH,
			from: "home",
		});
	});

	it.each([
		["the node stamped nobody", { asked_of: undefined }],
		["the cell said nothing typed", { typed: undefined }],
		["nobody was joined to the cell", { asked_of: { ...of, joined: 0 } }],
		[
			"they had left the cell",
			{
				asked_of: { ...of, joined: 0, unjoined_since: "2026-12-11T15:00:00Z" },
			},
		],
		["the count is no count", { asked_of: { ...of, joined: "1" } }],
		["the count is a part", { asked_of: { ...of, joined: 1.5 } }],
		[
			"the cell's address is no address",
			{ asked_of: { ...of, address: "a cell" } },
		],
		[
			"the cell's address is a word",
			{ asked_of: { ...of, address: "person" } },
		],
		["the seed's hash is no hash", { asked_of: { ...of, words: "review" } }],
		["no second is stamped", { asked_of: { ...of, at: undefined } }],
		["the machine's name holds a space", { asked_of: { ...of, from: "a b" } }],
		["the claim names no change", { typed: { ...typed, changes: [] } }],
		["the claim's line is no hash", { typed: { ...typed, line: "review it" } }],
		[
			"a cell is said to have asked as well",
			{ asked: { ...persons, by: { cell: "AAAAAA" } }, asked_of: undefined },
		],
	])("is nobody's where %s", (_what, more) => {
		expect(personAskedIn(answers(more))).toBeUndefined();
	});
});

describe("asking a node whose ask this session's start was", () => {
	useStandInNode();
	const socket = () => join(dir, "worker.sock");

	it("asks on a connection of its own and reads the person's ask", async () => {
		const heard = await node(() => [JSON.stringify(started(persons))]);

		const asked = await personAskedStart(socket());

		expect(asked).toEqual({ at: AT, words: HASH, from: "home" });
		expect(heard.connections.map((on) => on.said)).toEqual([
			[{ StartedOwn: {} }],
		]);
	});

	// A session that asks as it boots, before its node has kept the
	// start's line, would otherwise take the person's ask as nobody's.
	it("asks again of a start still going, and reads the person's ask once it is kept", async () => {
		let asks = 0;
		const heard = await node(() => {
			asks += 1;
			return [JSON.stringify(asks < 3 ? going : started(persons))];
		});

		const asked = await personAskedStart(socket(), 2_000, 20);

		expect(asked).toEqual({ at: AT, words: HASH, from: "home" });
		expect(heard.connections.length).toBe(3);
	});

	it("reads none of a start still going when its time is up", async () => {
		const heard = await node(() => [JSON.stringify(going)]);

		expect(await personAskedStart(socket(), 150, 20)).toBeUndefined();
		expect(heard.connections.length).toBeGreaterThan(1);
	});

	// A hold its node keeps no line of answers so for good, and a
	// session there should not wait as long as a slow node is given.
	it("stops asking of a start that never settles well before a slow node's time is up", async () => {
		await node(() => [JSON.stringify(going)]);
		const began = performance.now();

		expect(await personAskedStart(socket(), 5_000, 20, 200)).toBeUndefined();
		expect(performance.now() - began).toBeLessThan(2_000);
	});

	// Who asked is the line a node keeps once a start is done, so an
	// answer that says it is of no start still going, whatever else it
	// leaves out.
	it("asks once of an answer that says who asked and nothing of when the start was done", async () => {
		const heard = await node(() => [
			JSON.stringify({ Ok: { StartedOwn: { asked: persons } } }),
		]);

		const asked = await personAskedStart(socket(), 2_000, 20, 200);

		expect(asked).toEqual({ at: AT, words: HASH, from: "home" });
		expect(heard.connections.length).toBe(1);
	});

	it("asks once of a start that is kept and nobody the person asked", async () => {
		const heard = await node(() => [JSON.stringify(started())]);

		expect(await personAskedStart(socket(), 2_000, 20)).toBeUndefined();
		expect(heard.connections.length).toBe(1);
	});

	it("reads none from a node from before it said who asked", async () => {
		await node(() => ['{"Err":"not an ask of the worker socket: unknown"}']);

		expect(await personAskedStart(socket())).toBeUndefined();
	});

	it("reads none where nothing listens", async () => {
		expect(await personAskedStart(socket())).toBeUndefined();
	});

	it("reads none from a node that doesn't answer in time", async () => {
		await node(() => []);

		expect(await personAskedStart(socket(), 100)).toBeUndefined();
	});
});

/** What a node answers of a kept start it vouches has no person. */
const alone = (unattended: unknown, asked?: unknown) => ({
	Ok: {
		StartedOwn: {
			held: "hold-7",
			by: "unknown",
			at: AT + 40,
			...(unattended === undefined ? {} : { unattended }),
			...(asked === undefined ? {} : { asked }),
		},
	},
});

describe("whether a start has no person, as a node's answer says", () => {
	it("has none where the node says so, in a word of its own", () => {
		expect(unattendedIn(alone(true)), "the node's word").toBe(true);
	});

	it("has none beside a person's ask, which says who asked and no more", () => {
		expect(unattendedIn(alone(true, persons)), "both said").toBe(true);
	});

	it.each([
		["the node leaves it out", alone(undefined)],
		["the node says false", alone(false)],
		["the word is a string", alone("true")],
		["the word is a number", alone(1)],
		[
			"it is said inside who asked",
			alone(undefined, { ...persons, unattended: true }),
		],
		["the node refuses the ask", { Err: "not an ask of the worker socket" }],
		["the answer is no record", "unattended"],
		[
			"it is said beside the answer",
			{ unattended: true, Ok: { StartedOwn: {} } },
		],
	])("has a person where %s", (_why, answer) => {
		expect(unattendedIn(answer), "a start like any other").toBe(false);
	});
});

describe("asking a node whether this session's start has no person", () => {
	useStandInNode();
	const socket = () => join(dir, "worker.sock");

	it("asks the start's own ask and reads the node's word", async () => {
		const heard = await node(() => [JSON.stringify(alone(true))]);

		expect(await startUnattended(socket()), "the node's word").toBe(true);
		expect(heard.connections.map((on) => on.said)).toEqual([
			[{ StartedOwn: {} }],
		]);
	});

	it("asks again of a start still going, and reads the word once it is kept", async () => {
		let asks = 0;
		const heard = await node(() => {
			asks += 1;
			return [JSON.stringify(asks < 3 ? going : alone(true))];
		});

		expect(await startUnattended(socket(), 2_000, 20), "once kept").toBe(true);
		expect(heard.connections.length).toBe(3);
	});

	it("asks once of a start still going that says the word already", async () => {
		const heard = await node(() => [
			JSON.stringify({
				Ok: { StartedOwn: { held: "hold-7", by: "unknown", unattended: true } },
			}),
		]);

		expect(await startUnattended(socket(), 2_000, 20), "said early").toBe(true);
		expect(heard.connections.length).toBe(1);
	});

	it.each([
		[
			"a kept start that doesn't say so",
			() => [JSON.stringify(alone(undefined))],
		],
		["a node from before it said this", () => ['{"Err":"unknown"}']],
	])("has a person by %s", async (_why, answer) => {
		await node(answer);

		expect(await startUnattended(socket(), 150, 20), "attended").toBe(false);
	});

	// No answer is not a start with a person: the asker may ask again.
	it("says nothing where nothing listens", async () => {
		expect(await startUnattended(socket()), "unasked").toBeUndefined();
	});

	it.each([
		["doesn't answer in time", () => []],
		["answers what doesn't read", () => ["unattended: true"]],
	])("says nothing where the node %s", async (_why, answer) => {
		await node(answer);

		expect(await startUnattended(socket(), 150, 20), "unasked").toBeUndefined();
	});

	it("waits on a silent node no longer than a start still going is asked of", async () => {
		await node(() => []);
		const began = performance.now();

		expect(await startUnattended(socket()), "unasked").toBeUndefined();
		expect(performance.now() - began).toBeLessThan(4_500);
	}, 8_000);

	it("has a person by a start that never settles, well before a slow node's time", async () => {
		await node(() => [JSON.stringify(going)]);
		const began = performance.now();

		expect(await startUnattended(socket(), 5_000, 20, 200), "attended").toBe(
			false,
		);
		expect(performance.now() - began).toBeLessThan(2_000);
	});
});
