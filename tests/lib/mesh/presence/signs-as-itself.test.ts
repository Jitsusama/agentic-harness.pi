/**
 * What this session's peer does on a node's word that a session on a
 * machine it can't see answers to an address it signs with: it signs
 * as itself and goes on holding the address.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { questAddress } from "../../../../lib/mesh/address.ts";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import { presence, session, surroundingsAt } from "./support/presences.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-presence-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("this session's peer", () => {
	const surroundings = () => surroundingsAt(root);

	// On 5 December a room started with an old store told eight live
	// seats their names were another's, and each gave its name up whole:
	// lines put to those names reached nobody.
	it("signs as itself and still answers to its quest's address, once a node it can't see refuses words signed with it", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.signature, "its quest's, while nobody holds it").toBe("LUQ49E");

		expect(
			peer.signAsItself("HARN01"),
			"another address isn't news of its own",
		).toBe(false);
		expect(peer.signature, "another address changes nothing").toBe("LUQ49E");

		expect(peer.signAsItself("luq49e"), "its signature moved").toBe(true);
		expect(peer.signature, "its own, in any letters").toBe("24B025FE");
		expect(peer.addresses, "and its quest's still").toEqual([
			"24B025FE",
			"LUQ49E",
		]);
		expect(peer.signAsItself("LUQ49E"), "said once").toBe(false);
		peer.refresh();
		expect(at.presences.of(session), "and so it stays").toMatchObject({
			addresses: ["24B025FE", "LUQ49E"],
		});
		expect(
			at.presences.of(session)?.signsSince,
			"signing with nothing of its quest's, it says no time",
		).toBeUndefined();
	});

	it("signs as itself only for an address it signs with, not one it merely answers to", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const older = questAddress("QEST-20261122-BEFORE");
		const at = surroundings();
		at.presences.publish(
			presence({
				session,
				addresses: [older],
				at: new Date().toISOString(),
			}),
		);
		const peer = localPeer(at);

		expect(peer.signAsItself(older), "an older quest's").toBe(false);
		expect(peer.addresses).toEqual(["LUQ49E", older, "24B025FE"]);
	});

	// With no quest loaded it signs with an older quest's address; told
	// that one is held elsewhere, it went on signing with it, and each
	// word after was refused again.
	it("signs as itself for an older quest's address it signed with for want of a loaded quest", () => {
		const older = questAddress("QEST-20261122-BEFORE");
		const at = surroundings();
		at.presences.publish(
			presence({
				session,
				addresses: [older],
				at: new Date().toISOString(),
			}),
		);
		const peer = localPeer(at);
		expect(peer.signature, "an older quest's, with none loaded").toBe(older);

		expect(peer.signAsItself(older), "its signature moved").toBe(true);
		expect(peer.addresses).toEqual(["24B025FE", older]);
		expect(peer.signAsItself(older), "said once").toBe(false);
	});

	it("has nothing to sign with in place of its own address", () => {
		const peer = localPeer(surroundings());

		expect(peer.signAsItself("24B025FE"), "nothing moved").toBe(false);
		expect(peer.addresses).toEqual(["24B025FE"]);
		expect(peer.listener.unsigned, "a line it signs so is its own still").toBe(
			undefined,
		);
	});

	it("keeps its quest's address from a second session of the quest here, once it signs as itself", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		const other = "01a15f3a-2255-7463-9909-afa6ffffffff";
		for (const one of [session, other]) {
			writeFileSync(
				join(root, "sessions", `${one}.json`),
				JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
			);
		}
		const at = surroundings();
		const first = localPeer(at);
		const second = localPeer({ ...at, session: other });
		expect(second.addresses, "left to the first").toEqual(["FFFFFFFF"]);

		expect(first.signAsItself("LUQ49E"), "the first signs as itself").toBe(
			true,
		);
		second.refresh();
		first.refresh();

		expect(second.addresses, "still left to the first").toEqual(["FFFFFFFF"]);
		expect(first.addresses).toEqual(["24B025FE", "LUQ49E"]);
	});

	it("keeps its quest's address, signing as itself, from a later session that signs with it all the same", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.signAsItself("LUQ49E"), "it signs as itself").toBe(true);

		// Both hold it, so the lower session id keeps it, as between two
		// that sign with it.
		at.presences.publish(
			presence({
				session: "01a15f3a-2255-7463-9909-afa6ffffffff",
				addresses: ["LUQ49E", "FFFFFFFF"],
				at: new Date().toISOString(),
			}),
		);
		peer.refresh();

		expect(peer.addresses).toEqual(["24B025FE", "LUQ49E"]);
	});

	it("says which of its addresses it stopped signing with, and since when, to whatever judges a line its own", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const peer = localPeer({
			...surroundings(),
			now: () => Date.parse("2026-12-05T15:00:00.000Z"),
		});
		expect(peer.listener.unsigned, "none while it signs with it").toBe(
			undefined,
		);

		peer.signAsItself("LUQ49E");

		expect(peer.listener.unsigned).toEqual({
			LUQ49E: "2026-12-05T15:00:00.000Z",
		});
		peer.heldElsewhere("LUQ49E");
		expect(peer.listener.unsigned, "none of one it answers to no longer").toBe(
			undefined,
		);
	});

	it("gives up whole an address it signed as itself for, once its own node says another holds it", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.signAsItself("LUQ49E"), "it signs as itself").toBe(true);

		expect(peer.heldElsewhere("LUQ49E"), "it answered to it still").toBe(true);
		expect(peer.addresses, "only its own is left").toEqual(["24B025FE"]);
		expect(peer.answerAgain("LUQ49E"), "offered again").toBe(true);
		expect(
			peer.addresses,
			"answered to again, and still not signed with",
		).toEqual(["24B025FE", "LUQ49E"]);
	});

	it("signs with a quest it moves to, whatever it signed as itself for", () => {
		const onto = (id: string) =>
			writeFileSync(
				join(root, "sessions", `${session}.json`),
				JSON.stringify({ quest: id }),
			);
		mkdirSync(join(root, "sessions"), { recursive: true });
		onto("QEST-20261021-LUQ49E");
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.signAsItself("LUQ49E"), "it signs as itself").toBe(true);

		onto("QEST-20261021-HARN01");
		peer.refresh();

		expect(peer.signature, "judged afresh").toBe("HARN01");
	});
});
