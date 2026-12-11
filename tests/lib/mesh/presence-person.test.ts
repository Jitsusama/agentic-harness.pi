/**
 * The person's word in a seat's presence: whether they said in it that
 * they left or are back, since when and for what, held to its shape as
 * it is said and as it is read.
 */
import { describe, expect, it } from "vitest";
import {
	GOAL_CHARS,
	personSaid,
	personToSay,
	seatsSaying,
} from "../../../lib/mesh/presence-person.ts";

const LEFT = "2026-12-11T08:00:00.000Z";

describe("the person's word a seat says in its presence", () => {
	it("says the side, since when and the goal on one line", () => {
		expect(
			personToSay({
				mark: "away",
				since: LEFT,
				goal: "land the three heads\nand rest",
			}),
		).toEqual({
			mark: "away",
			since: LEFT,
			goal: "land the three heads and rest",
		});
		expect(personToSay({ mark: "here", since: LEFT })).toEqual({
			mark: "here",
			since: LEFT,
		});
	});

	it("cuts a long goal, and says none with a credential whole", () => {
		const long = personToSay({
			mark: "away",
			since: LEFT,
			goal: "a ".repeat(GOAL_CHARS),
		});
		const keyed = personToSay({
			mark: "away",
			since: LEFT,
			goal: "use ghp_0123456789abcdefghijklmnopqrstuvwxyzAB to push",
		});

		expect(long?.goal?.length, "the goal's length").toBeLessThanOrEqual(
			GOAL_CHARS + 1,
		);
		expect(keyed?.goal, "the goal said").not.toContain(
			"ghp_0123456789abcdefghijklmnopqrstuvwxyzAB",
		);
	});

	it("says nothing for a side that is neither, or a time that is none", () => {
		expect(personToSay({ mark: "gone", since: LEFT })).toBe(undefined);
		expect(personToSay({ mark: "away", since: "noon" })).toBe(undefined);
		expect(personToSay({ mark: "away", since: "2026-12-11T08:00:00" })).toBe(
			undefined,
		);
		expect(personToSay({ mark: "away" })).toBe(undefined);
		expect(personToSay(undefined)).toBe(undefined);
	});

	it("says a time in another zone as the same instant in UTC", () => {
		expect(
			personToSay({ mark: "here", since: "2026-12-11T03:00:00-05:00" }),
		).toEqual({ mark: "here", since: LEFT });
	});
});

describe("the person's word read from a presence", () => {
	it("is read back as it was said", () => {
		const said = { mark: "away", since: LEFT, goal: "carry on" };

		expect(personSaid(said)).toEqual({ person: said });
	});

	it("is nothing where the presence holds none, or one out of shape", () => {
		expect(personSaid(undefined)).toEqual({});
		expect(personSaid("away")).toEqual({});
		expect(personSaid({ mark: "away", since: 5 })).toEqual({});
		expect(personSaid({ mark: true, since: LEFT })).toEqual({});
	});

	it("leaves out a goal that is no words", () => {
		expect(personSaid({ mark: "away", since: LEFT, goal: 7 })).toEqual({
			person: { mark: "away", since: LEFT },
		});
	});
});

describe("the seats on other machines that say the person's word", () => {
	const person = { mark: "away" as const, since: LEFT };

	it("are those a node wrote here that say one, by the machine each lives on", () => {
		expect(
			seatsSaying([
				{ session: "seat-1", machine: "room-a", person },
				{ session: "seat-2", machine: "link", relayedFrom: "room-b", person },
			]),
		).toEqual([
			{ session: "seat-1", machine: "room-a", person },
			{ session: "seat-2", machine: "room-b", person },
		]);
	});

	it("are none of this machine's own, nor one that says nothing", () => {
		expect(
			seatsSaying([
				{ session: "own", person },
				{ session: "seat-1", machine: "room-a" },
			]),
		).toEqual([]);
	});
});
