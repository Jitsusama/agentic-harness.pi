import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	GONE_FOR_MS,
	goneElsewhere,
	goneSince,
	nodeClaims,
	wentAfter,
} from "../../../lib/mesh/gone-elsewhere.ts";

let claims: string;

beforeEach(() => {
	claims = mkdtempSync(join(tmpdir(), "gone-elsewhere-"));
});

afterEach(() => {
	rmSync(claims, { recursive: true, force: true });
});

/** A linked machine's gone sessions, as the node writes them. */
function goneOn(link: string, sessions: Record<string, unknown>) {
	writeFileSync(join(claims, `${link}.gone`), JSON.stringify(sessions));
}

describe("goneElsewhere", () => {
	it("names where the latest session that went by an address lived", () => {
		goneOn("room-a", {
			s1: {
				at: 100,
				presence: { addresses: ["OISYM9", "84FECD08"], machine: "room-a" },
			},
		});
		// The newer entry is in the file that sorts later, so taking the
		// first found would name room-a.
		goneOn("zephyr", {
			s2: {
				at: 200,
				presence: {
					addresses: ["OISYM9"],
					machine: "equilibrius",
					relayedFrom: "room-b",
				},
			},
		});

		expect(goneElsewhere("OISYM9", claims)).toEqual({
			machine: "room-b",
			at: 200,
		});
		expect(goneElsewhere("84FECD08", claims)).toEqual({
			machine: "room-a",
			at: 100,
		});
	});

	it("knows none an address no gone session went by", () => {
		goneOn("room-a", {
			s1: { at: 100, presence: { addresses: ["OISYM9"] } },
		});

		expect(goneElsewhere("HBZALA", claims)).toBeUndefined();
	});

	it("takes the linked machine's name when the presence names none", () => {
		goneOn("room-a", {
			s1: { at: 100, presence: { addresses: ["OISYM9"] } },
		});

		expect(goneElsewhere("OISYM9", claims)?.machine).toBe("room-a");
	});

	it("passes over a file caught mid-write, an entry of another shape and other claims, to one beside them", () => {
		writeFileSync(join(claims, "room-a.gone"), '{"s1": {"at": 1');
		goneOn("room-b", {
			s1: { at: "soon", presence: { addresses: ["OISYM9"] } },
			s2: { at: 5, presence: { addresses: "OISYM9" } },
			s3: { at: 6 },
			s5: { at: 2, presence: { addresses: ["OISYM9"] } },
		});
		writeFileSync(
			join(claims, "room-c.ended"),
			JSON.stringify({ s4: { at: 7, presence: { addresses: ["OISYM9"] } } }),
		);

		expect(goneElsewhere("OISYM9", claims)).toEqual({
			machine: "room-b",
			at: 2,
		});
	});

	it("knows none where no node keeps a claims folder", () => {
		expect(goneElsewhere("OISYM9", join(claims, "absent"))).toBeUndefined();
	});
});

describe("wentAfter", () => {
	const gone = { machine: "room-a", at: Date.parse("2026-12-04T12:00:00Z") };

	it("says a session went after it spoke only where it went later", () => {
		expect(wentAfter(gone, "2026-12-04T11:59:59Z"), "before").toBe(true);
		expect(wentAfter(gone, "2026-12-04T12:00:00Z"), "the same time").toBe(
			false,
		);
	});

	it("takes a time it can't read as said by a session still there", () => {
		expect(wentAfter(gone, "not a time"), "a garbled time").toBe(false);
	});
});

describe("goneSince", () => {
	const gone = { machine: "room-a", at: Date.parse("2026-12-04T12:00:00Z") };
	const said = "2026-12-04T11:59:59Z";

	it("counts a session gone only once the node has kept it gone a while", () => {
		expect(
			goneSince(gone, said, gone.at + GONE_FOR_MS - 1),
			"a moment's gap",
		).toBe(false);
		expect(goneSince(gone, said, gone.at + GONE_FOR_MS), "kept gone").toBe(
			true,
		);
	});

	it("never counts a session gone before it spoke", () => {
		expect(
			goneSince(gone, "2026-12-04T12:00:01Z", gone.at + GONE_FOR_MS),
			"spoke after",
		).toBe(false);
	});
});

describe("nodeClaims", () => {
	it("is the home realm's node state, or another realm's by name", () => {
		mkdirSync(join(claims, "state"));
		const state = join(claims, "state");

		expect(
			nodeClaims({
				XDG_STATE_HOME: state,
				MYCELIUM_REALM: "work",
				PI_HOME_REALM: "work",
			}),
		).toBe(join(state, "mycelium", "claims"));
		expect(
			nodeClaims({
				XDG_STATE_HOME: state,
				MYCELIUM_REALM: "personal",
				PI_HOME_REALM: "work",
			}),
		).toBe(join(state, "mycelium", "personal", "claims"));
	});

	it("is the folder a machine names, as it names it, where it is absolute", () => {
		const env = {
			XDG_STATE_HOME: "/home/w/.local/state",
			MYCELIUM_REALM: "personal",
			PI_HOME_REALM: "work",
		};

		expect(
			nodeClaims({ ...env, MYCELIUM_CLAIMS: "/var/lib/mycelium-claims" }),
		).toBe("/var/lib/mycelium-claims");
		expect(nodeClaims({ ...env, MYCELIUM_CLAIMS: "claims" })).toBe(
			join("/home/w/.local/state", "mycelium", "personal", "claims"),
		);
		expect(nodeClaims({ ...env, MYCELIUM_CLAIMS: "" })).toBe(
			join("/home/w/.local/state", "mycelium", "personal", "claims"),
		);
	});
});
