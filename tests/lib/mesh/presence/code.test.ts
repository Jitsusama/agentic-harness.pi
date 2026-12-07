/**
 * What code a session runs, in its presence: said at once when it
 * changes, moving nothing else, never carried across a start, gone
 * once the session ends, and read back by whoever reads presences.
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
	root = mkdtempSync(join(tmpdir(), "mesh-code-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const noon = Date.parse("2026-12-07T17:00:00.000Z");

describe("what code a session runs, in its presence", () => {
	it("is said at once and read back by another reader, each saying in place of the last", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		// Read as another process would, from the file.
		const read = () => createPresences(join(root, "presence")).of(session);
		expect(read()).not.toHaveProperty("code");

		peer.setCode({ runs: "aaaa", follow: "following", at: noon });
		const said = read()?.code;
		peer.setCode({
			runs: "aaaa",
			follow: "cannot",
			why: "its extension links moved (the-proxy)",
			at: noon + 60_000,
		});

		expect(said).toEqual({
			runs: "aaaa",
			follow: "following",
			since: "2026-12-07T17:00:00.000Z",
		});
		expect(read()?.code).toEqual({
			runs: "aaaa",
			follow: "cannot",
			why: "its extension links moved (the-proxy)",
			since: "2026-12-07T17:01:00.000Z",
		});
	});

	it("leaves when the session last changed as it was, since code said is no start or end of a run", () => {
		let clock = noon;
		const at = { ...surroundingsAt(root), now: () => clock };
		const peer = localPeer(at);
		const made = at.presences.of(session)?.changed;

		clock += 60_000;
		peer.setCode({ runs: "aaaa", follow: "waiting", at: clock });

		expect(at.presences.of(session)).toMatchObject({
			code: { runs: "aaaa", follow: "waiting" },
			changed: made,
		});
	});

	it("stays through whatever else the presence says, and goes once the session ends", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		peer.setCode({ runs: "aaaa", follow: "following", at: noon });

		peer.setBusy(true);
		peer.setPaused(true);
		const paused = at.presences.of(session);
		// An ended session runs nothing, whatever it last said.
		peer.end();

		expect(paused).toMatchObject({
			state: "paused",
			code: { runs: "aaaa", follow: "following" },
		});
		expect(at.presences.of(session)).not.toHaveProperty("code");
	});

	it("stays while the session is parked, saying what it last ran", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		peer.setCode({ runs: "aaaa", follow: "following", at: noon });

		peer.park();
		peer.end();

		expect(at.presences.of(session)).toMatchObject({
			code: { runs: "aaaa", follow: "following" },
		});
	});

	it("is not carried by a peer made again, which is told it anew", () => {
		const at = surroundingsAt(root);
		localPeer(at).setCode({ runs: "aaaa", follow: "following", at: noon });

		// As a start or a reload: the code that loads says what it is.
		localPeer(at);

		expect(at.presences.of(session)).not.toHaveProperty("code");
	});

	it("is read from another machine's presence only where it reads as said", () => {
		const dir = join(root, "presence");
		mkdirSync(dir, { recursive: true });
		const read = (code: unknown) => {
			writeFileSync(
				join(dir, presenceFileName("s-2")),
				JSON.stringify({ ...presence({ session: "s-2" }), code }),
			);
			return createPresences(dir).of("s-2");
		};

		expect(
			read({
				runs: "bbbb",
				follow: "waiting",
				why: "its run has not ended",
				since: "2026-12-07T12:00:00-05:00",
			})?.code,
		).toEqual({
			runs: "bbbb",
			follow: "waiting",
			why: "its run has not ended",
			since: "2026-12-07T17:00:00.000Z",
		});
		expect(read("bbbb")).not.toHaveProperty("code");
		expect(read({ runs: "bbbb" })).not.toHaveProperty("code");
	});
});
