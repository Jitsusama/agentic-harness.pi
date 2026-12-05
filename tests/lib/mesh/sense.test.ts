import { describe, expect, it } from "vitest";
import {
	SENSE_BYTES,
	SENSES_MOST,
	senseFrom,
	senseOf,
	senseRefusal,
	sensesIn,
} from "../../../lib/mesh/sense.ts";

const ONE_CHANGE = "changes/git.example/jsama/tern/12";

describe("what a sense may say", () => {
	it("takes a unit alone, and a unit with its terms", () => {
		expect(senseRefusal(ONE_CHANGE)).toBeUndefined();
		expect(
			senseRefusal(`${ONE_CHANGE} on=checks,state checks=passing,failing`),
		).toBeUndefined();
		expect(senseRefusal("changes/git.example/jsama/tern")).toBeUndefined();
	});

	// Slack's ids are upper case and a thread goes by its parent's ts,
	// digits around a dot: the grammar made for changes must take both.
	it("takes Slack's units: a channel, a thread by its parent's ts, and one person's mentions", () => {
		expect(
			senseRefusal("slack/acme/channels/C0123ABCD on=latest"),
		).toBeUndefined();
		expect(
			senseRefusal(
				"slack/acme/channels/C0123ABCD/1796497200.000200 on=latest,replies",
			),
		).toBeUndefined();
		expect(
			senseRefusal("slack/acme/mentions/U0123ABCD on=latest,where"),
		).toBeUndefined();
	});

	it("refuses a unit with no part, a source that isn't lowercase letters, and a part of dots", () => {
		expect(senseRefusal("changes")).toMatch(/1 to 8 parts/);
		expect(senseRefusal("Changes/a/b")).toMatch(/source/);
		expect(senseRefusal("changes/a/../b")).toMatch(/part/);
		expect(senseRefusal("changes/a//b")).toMatch(/part/);
		expect(senseRefusal("changes/a/b c")).toMatch(/term/);
	});

	it("refuses more than 8 parts, 8 terms or 8 values, and a key named twice", () => {
		const parts = Array.from({ length: 9 }, (_, at) => `p${at}`).join("/");
		expect(senseRefusal(`changes/${parts}`)).toMatch(/1 to 8 parts/);
		const terms = "abcdefghi"
			.split("")
			.map((key) => `${key}=1`)
			.join(" ");
		expect(senseRefusal(`${ONE_CHANGE} ${terms}`)).toMatch(/at most 8 terms/);
		expect(senseRefusal(`${ONE_CHANGE} on=1,2,3,4,5,6,7,8,9`)).toMatch(
			/1 to 8 values/,
		);
		expect(senseRefusal(`${ONE_CHANGE} on=state on=checks`)).toMatch(
			/named twice/,
		);
	});

	// Tightened after mycelium's own review (b1224fc5): a dash can't open
	// a part or a value, where a program reading one would take an option.
	it("refuses a part or a value that opens with a dash, and an `on` that names no field", () => {
		expect(senseRefusal("changes/h/-o/n")).toMatch(/no dash/);
		expect(senseRefusal(`${ONE_CHANGE} state=-open`)).toMatch(/no dash/);
		expect(senseRefusal(`${ONE_CHANGE} on=Checks`)).toMatch(/on names fields/);
		expect(senseRefusal(`${ONE_CHANGE} on=checks/all`)).toMatch(
			/on names fields/,
		);
		expect(senseRefusal("changes/h/o-1/n_2.x")).toBeUndefined();
	});

	it("refuses a value outside its letters, and a line past its bytes", () => {
		expect(senseRefusal(`${ONE_CHANGE} state=open;rm`)).toMatch(/value/);
		expect(senseRefusal(`${ONE_CHANGE} state=`)).toMatch(/value/);
		const long = `${ONE_CHANGE} failed=${"a".repeat(100)},${"b".repeat(100)},${"c".repeat(100)}`;
		expect(long.length).toBeGreaterThan(SENSE_BYTES);
		expect(senseRefusal(long)).toMatch(/256 bytes/);
	});
});

describe("a sense as its presence says it", () => {
	const now = new Date("2026-12-04T23:40:00.000Z");

	it("is named by when it began, with one space between its unit and each term", () => {
		const made = senseOf(`  ${ONE_CHANGE}   on=checks `, now, []);

		expect(made).toEqual({
			id: "sense@2026-12-04T23:40:00.000Z",
			kind: "sense",
			since: "2026-12-04T23:40:00.000Z",
			said: `${ONE_CHANGE} on=checks`,
		});
	});

	it("takes a later stamp where one of that instant stands, so no two share an id", () => {
		const first = senseOf(ONE_CHANGE, now, []);
		if (typeof first === "string") throw new Error(first);

		const second = senseOf("changes/git.example/jsama/tern/13", now, [first]);

		expect(second).toMatchObject({ id: "sense@2026-12-04T23:40:00.001Z" });
	});

	it("refuses one said already, one past the most a cell may hold, and one malformed", () => {
		const first = senseOf(ONE_CHANGE, now, []);
		if (typeof first === "string") throw new Error(first);
		expect(senseOf(ONE_CHANGE, now, [first])).toMatch(/already/);

		const full = Array.from({ length: SENSES_MOST }, (_, at) => {
			const one = senseOf(`changes/h/o/n/${at}`, new Date(at), []);
			if (typeof one === "string") throw new Error(one);
			return one;
		});
		expect(senseOf(ONE_CHANGE, now, full)).toMatch(/16/);
		expect(senseOf("changes", now, [])).toMatch(/parts/);
	});

	it("is read back from a presence's wanting list, any other kind passed over", () => {
		const sense = senseOf(ONE_CHANGE, now, []);
		const read = sensesIn([
			{ id: "question@x", kind: "question", since: "x", said: "why?" },
			sense,
			{ ...(sense as object), said: "not a unit" },
			{ ...(sense as object), id: "sense@two\u0007" },
			{ ...(sense as object), id: "sense@two(2)" },
			{ ...(sense as object), id: "sense@" },
			null,
		]);

		expect(read).toEqual([sense]);
		expect(senseFrom({ kind: "sense" })).toBeUndefined();
		expect(sensesIn(undefined)).toEqual([]);
	});

	it("is read back as a watch's where it was said for one, and as the conversation's otherwise", () => {
		const sense = senseOf(ONE_CHANGE, now, []);
		if (typeof sense === "string") throw new Error(sense);

		expect(senseFrom({ ...sense, watch: true })).toEqual({
			...sense,
			watch: true,
		});
		expect(senseFrom({ ...sense, watch: "yes" })).toEqual(sense);
		expect(senseFrom({ ...sense, watch: false })).toEqual(sense);
	});
});
