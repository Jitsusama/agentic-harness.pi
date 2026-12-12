/**
 * A session's footer in its presence: said at once when it changes,
 * moving nothing else, never carried across a start, gone once the
 * session ends, and read back by whoever reads presences.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import {
	createPresences,
	presenceFileName,
} from "../../../../lib/mesh/presence.ts";
import { presence, session, surroundingsAt } from "./support/presences.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-footer-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const noon = Date.parse("2026-12-05T17:00:00.000Z");

const footer = {
	drawn: true,
	left: [
		{ text: "~/work", rank: 0 },
		{ text: "opus", rank: 110 },
	],
	right: [{ text: "main", rank: 80 }],
};

describe("a session's footer in its presence", () => {
	it("is said at once and read back by another reader, each time it changes", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		// Read as another process would, from the file.
		const read = () => createPresences(join(root, "presence")).of(session);
		expect(read()).not.toHaveProperty("footer");

		peer.setFooter(footer);
		const said = read()?.footer;
		peer.setFooter({ ...footer, right: [] });

		expect(said).toEqual(footer);
		expect(read()?.footer).toEqual({ ...footer, right: [] });
	});

	it("is said held to its shape, a part that can't be said left out", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);

		peer.setFooter({
			drawn: true,
			left: [
				{ text: "two\nlines", rank: 0 },
				{ text: "", rank: 1 },
			],
			right: [{ text: "main", rank: 300 }],
		});

		expect(at.presences.of(session)?.footer).toEqual({
			drawn: true,
			left: [{ text: "two lines", rank: 0 }],
			right: [],
		});
	});

	it("leaves when the session last changed as it was, since a line drawn is no start or end of a run", () => {
		let clock = noon;
		const at = { ...surroundingsAt(root), now: () => clock };
		const peer = localPeer(at);
		const made = at.presences.of(session)?.changed;

		clock += 60_000;
		peer.setFooter(footer);

		expect(at.presences.of(session)).toMatchObject({
			footer,
			changed: made,
		});
	});

	it("stays through whatever else the presence says", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		peer.setFooter(footer);

		peer.setBusy(true);
		peer.setPaused(true);

		expect(at.presences.of(session)).toMatchObject({
			state: "paused",
			footer,
		});
	});

	it("is not said for a session that ended, which draws no line", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		peer.setFooter(footer);

		peer.end();

		const ended = at.presences.of(session);
		expect(ended, "its presence is still read").toHaveProperty("ended");
		expect(ended).not.toHaveProperty("footer");
	});

	// Its pi has gone until it is woken, so nothing draws the line, and
	// a meter from before the park would read as now for days.
	it("is not said for a parked session, and is said again if the park is taken back", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		peer.setFooter(footer);

		peer.park();
		const parked = at.presences.of(session);
		peer.unpark();

		expect(parked, "its presence is still read").toMatchObject({
			state: "parked",
		});
		expect(parked).not.toHaveProperty("footer");
		expect(at.presences.of(session)).toMatchObject({ footer });
	});

	it("is not carried by a peer made again, which is told it anew", () => {
		const at = surroundingsAt(root);
		localPeer(at).setFooter(footer);

		// As a start or a reload: whoever draws the footer says it again.
		localPeer(at);

		expect(at.presences.of(session)).not.toHaveProperty("footer");
	});

	it("is read from another machine's presence only where it reads as a footer", () => {
		const dir = join(root, "presence");
		mkdirSync(dir, { recursive: true });
		const read = (said: unknown) => {
			writeFileSync(
				join(dir, presenceFileName("s-2")),
				JSON.stringify({ ...presence({ session: "s-2" }), footer: said }),
			);
			return createPresences(dir).of("s-2");
		};

		expect(
			read({ ...footer, left: [...footer.left, { text: "no rank" }] })?.footer,
		).toEqual(footer);
		expect(read("~/work  main")).not.toHaveProperty("footer");
		expect(read({ left: [], right: [] })).not.toHaveProperty("footer");
	});
});
