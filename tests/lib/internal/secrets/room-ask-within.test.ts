/**
 * A room's ask whose command nests to more reading than is read of a
 * stranger's words is refused unseen and told so, a read and a change
 * alike: the ask is another machine's, and what it costs to read is
 * spent on the machine the person works at.
 */

import { describe, expect, it } from "vitest";
import { refusedUnseen } from "../../../../lib/internal/secrets/room-ask-command.ts";
import {
	reachesProduction,
	saidAhead,
} from "../../../../lib/internal/secrets/room-ask-production.ts";
import {
	COSTS_MORE,
	changeWithin,
	commandOf,
} from "../../../../lib/internal/secrets/room-ask-within.ts";

const JUDGED = { projects: [{ id: "prod-project", number: "123456789012" }] };
const DELETE = ["gcloud", "projects", "delete", "prod-project"];
const LIST = ["gcloud", "projects", "list"];

/** `call` behind a row of `eval`, each of which bash reads again. */
function nested(evals: number, call: readonly string[]): string[] {
	return [...Array<string>(evals).fill("eval"), ...call];
}

describe("a room's ask that nests to more reading than is read", () => {
	it.each([
		["a change", DELETE],
		["a read", LIST],
	])("is refused unseen as unread, %s alike", (_, call) => {
		const argv = nested(24, call);

		expect(saidAhead(argv, JUDGED, "SECRET")).toEqual(COSTS_MORE);
		expect(reachesProduction(argv, JUDGED, "SECRET")).toEqual(COSTS_MORE);
		expect(refusedUnseen(argv, JUDGED, "SECRET")?.why).toContain(COSTS_MORE);
	});

	it("says what it is in the words an ask is told", () => {
		expect(COSTS_MORE).toContain("nests to more reading than is read");
		expect(COSTS_MORE).toContain("so what it would do can't be read");
	});

	it("is judged by its call where it is read whole, a dozen deep", () => {
		expect(saidAhead(nested(12, DELETE), JUDGED, "SECRET")).toEqual(
			"its command would change a production project",
		);
		expect(saidAhead(nested(12, LIST), JUDGED, "SECRET")).toBeUndefined();
		expect(
			reachesProduction(nested(12, LIST), JUDGED, "SECRET"),
		).toBeUndefined();
	});
});

// A word a server reads from its numbers is judged with its braces
// escaped, as curl takes them, and read again as they are for the
// project it may name: so it is read as they are within the budget
// too, where a row of `eval` in braces is words to bash.
describe("a room's ask that nests only as a server reads it", () => {
	const numbered = (evals: number) =>
		encodeURIComponent(`"\${ ${"eval ".repeat(evals)}x; }"`);

	it("is refused unseen as unread, though as written it is one cheap call", () => {
		const argv = ["gsutil", "ls", "eval", numbered(30)];

		expect(saidAhead(argv, JUDGED, "SECRET")).toEqual(COSTS_MORE);
		expect(reachesProduction(argv, JUDGED, "SECRET")).toEqual(COSTS_MORE);
	});

	it("is let by where the same words nest a few deep", () => {
		const argv = ["gsutil", "ls", "eval", numbered(4)];

		expect(saidAhead(argv, JUDGED, "SECRET")).toBeUndefined();
		expect(reachesProduction(argv, JUDGED, "SECRET")).toBeUndefined();
	});
});

describe("whether a command changes production, within what is read", () => {
	it("is yes for a change, no for a read, and neither where unread", () => {
		expect(changeWithin(commandOf(DELETE), JUDGED)).toEqual(true);
		expect(changeWithin(commandOf(LIST), JUDGED)).toEqual(false);
		expect(changeWithin(commandOf(nested(24, LIST)), JUDGED)).toBeUndefined();
		expect(changeWithin(commandOf(nested(24, DELETE)), JUDGED)).toBeUndefined();
	});

	it("counts the projects named beside the command as named in it", () => {
		const sent = "curl -X DELETE https://example.com/v1/things/1";

		expect(changeWithin(sent, JUDGED)).toEqual(false);
		expect(changeWithin(sent, JUDGED, ["prod-project"])).toEqual(true);
	});
});

describe("the command a shell would run as an ask's words", () => {
	it("keeps a plain word and quotes any other, a quote within it too", () => {
		expect(commandOf(["sh", "-c", "echo it's"])).toEqual(
			"sh -c 'echo it'\\''s'",
		);
	});
});
