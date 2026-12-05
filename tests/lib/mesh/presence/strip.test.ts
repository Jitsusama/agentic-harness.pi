/**
 * A session's strip in its presence: said at once when it changes,
 * moving nothing else, never carried across a start, and read back by
 * whoever reads presences.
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
	root = mkdtempSync(join(tmpdir(), "mesh-strip-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const noon = Date.parse("2026-12-05T17:00:00.000Z");

describe("a session's strip in its presence", () => {
	it("is said at once, read back by another reader, and gone once no line stands", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		// Read as another process would, from the file.
		const read = () => createPresences(join(root, "presence")).of(session);
		expect(read()).not.toHaveProperty("strip");

		peer.setStrip({
			landed: { text: "the fence fix", at: noon },
			now: { text: "the strip", at: noon + 60_000 },
		});
		const said = read()?.strip;
		peer.setStrip({ now: { text: "its tests", at: noon + 120_000 } });
		const changed = read()?.strip;
		peer.setStrip({});

		expect(said).toEqual({
			landed: { text: "the fence fix", at: "2026-12-05T17:00:00.000Z" },
			now: { text: "the strip", at: "2026-12-05T17:01:00.000Z" },
		});
		expect(changed).toEqual({
			now: { text: "its tests", at: "2026-12-05T17:02:00.000Z" },
		});
		expect(read()).not.toHaveProperty("strip");
	});

	it("leaves when the session last changed as it was, since a line said is no start or end of a run", () => {
		let clock = noon;
		const at = { ...surroundingsAt(root), now: () => clock };
		const peer = localPeer(at);
		const made = at.presences.of(session)?.changed;

		clock += 60_000;
		peer.setStrip({ now: { text: "the strip", at: clock } });

		expect(at.presences.of(session)).toMatchObject({
			strip: { now: { text: "the strip" } },
			changed: made,
		});
	});

	it("stays through whatever else the presence says", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		peer.setStrip({ waitingOn: { text: "a check run", at: noon } });

		peer.setBusy(true);
		peer.setPaused(true);

		expect(at.presences.of(session)).toMatchObject({
			state: "paused",
			strip: { waitingOn: { text: "a check run" } },
		});
	});

	it("is not carried by a peer made again, which is told it anew", () => {
		const at = surroundingsAt(root);
		localPeer(at).setStrip({ now: { text: "the strip", at: noon } });

		// As a start or a reload: whoever keeps the strip says it again.
		localPeer(at);

		expect(at.presences.of(session)).not.toHaveProperty("strip");
	});

	it("is read from another machine's presence only where its lines read as lines", () => {
		const dir = join(root, "presence");
		mkdirSync(dir, { recursive: true });
		const read = (strip: unknown) => {
			writeFileSync(
				join(dir, presenceFileName("s-2")),
				JSON.stringify({ ...presence({ session: "s-2" }), strip }),
			);
			return createPresences(dir).of("s-2");
		};

		expect(
			read({
				now: { text: "the strip", at: "2026-12-05T12:00:00-05:00" },
				landed: { text: "said with no time" },
			})?.strip,
		).toEqual({ now: { text: "the strip", at: "2026-12-05T17:00:00.000Z" } });
		expect(read("the strip")).not.toHaveProperty("strip");
		expect(read({ now: "the strip" })).not.toHaveProperty("strip");
	});
});
