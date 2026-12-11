/**
 * A session's looks in its presence: said at once when they change,
 * moving nothing else, and read back by whoever reads presences.
 */
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Look } from "../../../../lib/mesh/looks/looks.ts";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import { createPresences } from "../../../../lib/mesh/presence.ts";
import { session, surroundingsAt } from "./support/presences.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-looks-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const LAID = "2026-12-05T17:00:00.000Z";

/** A look this session laid, only to see unless `over` says. */
function look(over: Partial<Look> = {}): Look {
	return {
		v: 1,
		id: "look-1",
		at: LAID,
		session,
		kind: "page",
		target: "https://example.test/tour",
		title: "The Tour",
		why: "The tour is up.",
		state: "waiting",
		...over,
	};
}

describe("a session's looks in its presence", () => {
	it("are said at once, read back by another reader, and gone once none stands", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		// Read as another process would, from the file.
		const read = () => createPresences(join(root, "presence")).of(session);
		expect(read()).not.toHaveProperty("looks");

		peer.setLooks([look(), look({ id: "look-2", title: "The Diff" })]);
		const said = read()?.looks;
		peer.setLooks([look({ state: "opened" })]);
		const changed = read()?.looks;
		peer.setLooks([]);

		expect(said?.map((one) => [one.id, one.state, one.title])).toEqual([
			["look-1", "waiting", "The Tour"],
			["look-2", "waiting", "The Diff"],
		]);
		expect(changed?.map((one) => [one.id, one.state])).toEqual([
			["look-1", "opened"],
		]);
		expect(read()).not.toHaveProperty("looks");
	});

	it("leave when the session last changed as it was, and stand through whatever else it says", () => {
		let clock = Date.parse(LAID);
		const at = { ...surroundingsAt(root), now: () => clock };
		const peer = localPeer(at);
		const made = at.presences.of(session)?.changed;

		clock += 60_000;
		peer.setLooks([look()]);
		const after = at.presences.of(session)?.changed;
		peer.setBusy(true);

		expect(after).toBe(made);
		expect(at.presences.of(session)?.looks?.[0]?.id).toBe("look-1");
	});

	it("are written once where the same looks are said again, as a clock does each minute", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		peer.setLooks([look()]);
		const file = join(root, "presence", `${session}.json`);
		const before = statSync(file, { bigint: true }).mtimeNs;
		const inode = statSync(file).ino;

		peer.setLooks([look()]);
		peer.setLooks([look()]);

		expect(statSync(file, { bigint: true }).mtimeNs).toBe(before);
		expect(statSync(file).ino, "nor replaced").toBe(inode);
	});

	it("are none of an ended session's, whatever it last said", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		peer.setLooks([look()]);

		peer.end();

		expect(at.presences.of(session)).not.toHaveProperty("looks");
	});

	it("ring no bell: a look said so is no want, and the session reads as it did", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		const before = at.presences.of(session)?.state;

		peer.setLooks([look()]);

		expect(at.presences.of(session)).not.toHaveProperty("wants");
		expect(at.presences.of(session)?.state).toBe(before);
	});
});
