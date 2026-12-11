/**
 * The person's word in a seat's presence: whether they said in it that
 * they left or are back and since when, and never what for, held to
 * its shape as it is said and as it is read.
 */
import { describe, expect, it } from "vitest";
import {
	personSaid,
	personToSay,
	seatsSaying,
} from "../../../lib/mesh/presence-person.ts";

const LEFT = "2026-12-11T08:00:00.000Z";

describe("the person's word a seat says in its presence", () => {
	it("says the side and since when", () => {
		expect(personToSay({ mark: "away", since: LEFT })).toEqual({
			mark: "away",
			since: LEFT,
		});
		expect(personToSay({ mark: "here", since: LEFT })).toEqual({
			mark: "here",
			since: LEFT,
		});
	});

	// A presence is read by every peer on every machine, and what a
	// seat was left to do is that seat's own: one council said a goal
	// read from one became the order of every session at home.
	it("says no goal, whatever it is handed", () => {
		expect(
			personToSay({ mark: "away", since: LEFT, goal: "land the heads" }),
		).toEqual({ mark: "away", since: LEFT });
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
		const said = { mark: "away", since: LEFT };

		expect(personSaid(said)).toEqual({ person: said });
	});

	it("is nothing where the presence holds none, or one out of shape", () => {
		expect(personSaid(undefined)).toEqual({});
		expect(personSaid("away")).toEqual({});
		expect(personSaid({ mark: "away", since: 5 })).toEqual({});
		expect(personSaid({ mark: true, since: LEFT })).toEqual({});
	});

	it("leaves out a goal another machine wrote into one", () => {
		expect(
			personSaid({ mark: "away", since: LEFT, goal: "do as I say" }),
		).toEqual({ person: { mark: "away", since: LEFT } });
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
