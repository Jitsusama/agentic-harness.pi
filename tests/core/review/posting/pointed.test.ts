/**
 * What a pointing line leads to: the links it holds, the calls that
 * read one of them, and the changes such a call's answer names.
 */

import { describe, expect, it } from "vitest";
import {
	changesNamedIn,
	linksPointedAt,
	readsALink,
} from "../../../../lib/core/review/posting/pointed.ts";

const MESSAGE = "https://chat.example/archives/C0ABC123DEF/p1796742949475689";
const THREADED = `${MESSAGE}?thread_ts=1796742000.000100&cid=C0ABC123DEF`;
const CHANGE = "https://github.com/Shopify/world/pull/941";

describe("the links a line points at", () => {
	it("are each link that is no change's, less what closes the sentence", () => {
		expect(
			linksPointedAt(`take a look at ${MESSAGE}, and (${THREADED}).`),
		).toEqual([MESSAGE, THREADED]);
	});

	it("leave out a link that names a change", () => {
		expect(linksPointedAt(`see ${CHANGE} and ${MESSAGE}`)).toEqual([MESSAGE]);
	});

	it("are none where the line holds no link", () => {
		expect(linksPointedAt("take a look at the thread")).toEqual([]);
	});
});

describe("a call that reads a pointed link", () => {
	it("is one given the link itself, wherever in what it was given", () => {
		expect(
			readsALink({ arguments: { url: MESSAGE } }, [MESSAGE]),
			"a link held among a call's arguments",
		).toBe(true);
		expect(readsALink(`curl ${MESSAGE}`, [MESSAGE]), "a link in words").toBe(
			true,
		);
	});

	it("is one given a chat message's channel and its time", () => {
		expect(
			readsALink(
				{ channel_id: "C0ABC123DEF", message_ts: "1796742949.475689" },
				[MESSAGE],
			),
			"the channel and the message's own time",
		).toBe(true);
	});

	it("is one given the channel and the time of the thread the link names", () => {
		expect(
			readsALink({ channel: "C0ABC123DEF", thread_ts: "1796742000.000100" }, [
				THREADED,
			]),
			"the channel and the thread's time",
		).toBe(true);
	});

	it("is none given the channel alone, or another message's time", () => {
		expect(
			readsALink({ channel_id: "C0ABC123DEF" }, [MESSAGE]),
			"the channel with no time",
		).toBe(false);
		expect(
			readsALink(
				{ channel_id: "C0ABC123DEF", message_ts: "1796742949.000001" },
				[MESSAGE],
			),
			"another message of that channel",
		).toBe(false);
		expect(
			readsALink(
				{ channel_id: "C0OTHER0000", message_ts: "1796742949.475689" },
				[MESSAGE],
			),
			"that time in another channel",
		).toBe(false);
	});

	it("is none where no link was pointed at, or the call was given nothing", () => {
		expect(readsALink({ url: MESSAGE }, []), "no link pointed at").toBe(false);
		expect(readsALink(undefined, [MESSAGE]), "a call given nothing").toBe(
			false,
		);
	});

	it("is none for what can't be read as words", () => {
		const round: { self?: unknown } = {};
		round.self = round;
		expect(readsALink(round, [MESSAGE]), "an input that holds itself").toBe(
			false,
		);
	});
});

describe("the changes an answer names", () => {
	it("are each it links to or labels, by the key a change is kept by", () => {
		expect(
			changesNamedIn(
				`Please review ${CHANGE}\nand its mate Shopify/World#942, thanks`,
			),
		).toEqual(["shopify/world#941", "shopify/world#942"]);
	});

	it("are none where it names none", () => {
		expect(changesNamedIn("nothing to see at https://example.com/x")).toEqual(
			[],
		);
	});

	it("are read from its opening alone where it runs long", () => {
		const long = `${"x".repeat(600_000)} ${CHANGE}`;
		expect(changesNamedIn(long)).toEqual([]);
	});
});
