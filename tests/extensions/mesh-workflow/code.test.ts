/**
 * A session's presence says what code it runs and whether it follows
 * its install: what was said before the peer was made, and each saying
 * after, for its own session alone.
 *
 * On 7 December eleven sessions could not take a release, and which
 * they were was read out of the end of each one's log, low for any
 * that was busy.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { fixture, noNode, session, startSession } from "./support/mesh.ts";

const noon = Date.parse("2026-12-07T17:00:00.000Z");
const since = "2026-12-07T17:00:00.000Z";

/** This session's presence, as another reader finds it. */
const presence = () =>
	createPresences(join(fixture.paths.mesh, "presence")).of(session);

describe("the code a session's presence says it runs", () => {
	it("is what was said before the peer was made, where it was said of this session", async () => {
		await startSession(noNode(), {}, [], undefined, undefined, (emit) => {
			emit("session:code:v1", {
				session,
				code: { runs: "aaaa", follow: "following", at: noon },
			});
		});

		expect(presence()?.code).toEqual({
			runs: "aaaa",
			follow: "following",
			since,
		});
	});

	it("is none where what was said before the peer was made was another session's", async () => {
		await startSession(noNode(), {}, [], undefined, undefined, (emit) => {
			emit("session:code:v1", {
				session: "another",
				code: { runs: "aaaa", follow: "following", at: noon },
			});
		});

		expect(presence()).not.toHaveProperty("code");
	});

	it("is its own, where another session's was said after it before the peer was made", async () => {
		await startSession(noNode(), {}, [], undefined, undefined, (emit) => {
			emit("session:code:v1", {
				session,
				code: { runs: "aaaa", follow: "following", at: noon },
			});
			emit("session:code:v1", {
				session: "another",
				code: { runs: "bbbb", follow: "cannot", at: noon },
			});
		});

		expect(presence()?.code).toEqual({
			runs: "aaaa",
			follow: "following",
			since,
		});
	});

	it("follows what is said after, for its own session alone", async () => {
		const { emit } = await startSession(noNode());
		expect(presence()).not.toHaveProperty("code");

		emit("session:code:v1", {
			session,
			code: { runs: "aaaa", follow: "following", at: noon },
		});
		emit("session:code:v1", {
			session: "another",
			code: { runs: "bbbb", follow: "cannot", at: noon },
		});
		expect(presence()?.code, "another session's code").toEqual({
			runs: "aaaa",
			follow: "following",
			since,
		});

		emit("session:code:v1", {
			session,
			code: {
				runs: "aaaa",
				follow: "cannot",
				why: "its extension links moved (the-proxy)",
				at: noon,
			},
		});
		expect(presence()?.code).toEqual({
			runs: "aaaa",
			follow: "cannot",
			why: "its extension links moved (the-proxy)",
			since,
		});
	});

	it("passes on when its code loaded, said before the peer was made or after, and drops it with a saying that has none", async () => {
		const loaded = "2026-12-07T16:58:51.200Z";
		const { emit } = await startSession(
			noNode(),
			{},
			[],
			undefined,
			undefined,
			(early) => {
				early("session:code:v1", {
					session,
					code: {
						runs: "aaaa",
						follow: "following",
						at: noon - 60_000,
						loaded: noon - 68_800,
					},
				});
			},
		);
		expect(presence()?.code?.loaded, "said before the peer was made").toBe(
			loaded,
		);

		emit("session:code:v1", {
			session,
			code: {
				runs: "aaaa",
				follow: "waiting",
				why: "a run is going",
				at: noon,
				loaded: noon - 68_800,
			},
		});

		expect(presence()?.code).toEqual({
			runs: "aaaa",
			follow: "waiting",
			why: "a run is going",
			since,
			loaded,
		});

		// The mesh holds what was last said, whole: a holder of an earlier
		// version that takes the session back says no load, and inherits none.
		emit("session:code:v1", {
			session,
			code: { runs: "9999", follow: "following", at: noon },
		});

		expect(presence()?.code).toEqual({
			runs: "9999",
			follow: "following",
			since,
		});
	});
});
