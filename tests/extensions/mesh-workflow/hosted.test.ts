/** Two mesh runtimes in one host exchange messages and close independently. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
	parkHeavyCalls,
	takeHeavyCalls,
} from "../../../extensions/mesh-workflow/leases.ts";
import { sessionEnv, withSession } from "../../../lib/core/session/index.ts";
import {
	isParked,
	PARKING,
	writeParked,
} from "../../../lib/internal/session/park.ts";
import { ROLLOVER_RECORD } from "../../../lib/internal/session/rollover.ts";
import { handIn } from "../../../lib/mesh/hand.ts";
import { census } from "../../../lib/mesh/liveness.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import { hosted, inHost, peer } from "./support/hosted.ts";

vi.mock("../../../lib/mesh/present.ts", () => ({
	keepPresent() {},
	whenPresent: () => () => {},
}));

it("trades a question and answer, then forgets only the closed conversation", async () => {
	const { open } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	expect((await census(presences.all())).present).toHaveLength(2);
	expect(presences.of("alpha-AAAAAAAA")?.cwd).toBe(a.ctx.cwd);
	expect(presences.of("bravo-BBBBBBBB")?.hosted).toMatchObject({
		host: "test-host",
		conversation: "bravo-BBBBBBBB",
	});
	expect(
		withSession("alpha-AAAAAAAA", () => sessionEnv().get("PI_MESH_SESSION")),
	).toBe("alpha-AAAAAAAA");
	expect(
		withSession("bravo-BBBBBBBB", () => sessionEnv().get("PI_MESH_SESSION")),
	).toBe("bravo-BBBBBBBB");
	expect(await a.call("mesh_groups", {})).toContain("BBBBBBBB");
	expect(await b.call("mesh_groups", {})).toContain("AAAAAAAA");
	expect(
		await a.call("mesh_send", {
			to: "BBBBBBBB",
			intent: "question",
			text: "Are you ready?",
		}),
	).toContain("Sent");
	await vi.waitFor(() =>
		expect(
			b.messages.some((one) => one.content.includes("Are you ready?")),
			"B hears A's question",
		).toBe(true),
	);
	const transport = folderTransport(join(hosted.paths.mesh, "messages"));
	const question = transport
		.ids()
		.map((id) => transport.read(id))
		.find((one) => one?.text === "Are you ready?");
	expect(
		question?.hosted,
		"a question sent from a hosted conversation carries the hosted stamp",
	).toBe(true);
	expect(
		await b.call("mesh_send", {
			to: "AAAAAAAA",
			intent: "fyi",
			text: "Ready now.",
			re: question?.id,
		}),
	).toContain("Sent");
	await vi.waitFor(() =>
		expect(
			a.messages.some((one) => one.content.includes("Ready now.")),
			"A hears B's answer",
		).toBe(true),
	);
	const before = presences.all();
	await b.close();
	open.delete("bravo-BBBBBBBB");
	expect(presences.of("bravo-BBBBBBBB")).toBeUndefined();
	expect((await census(before)).gone.map((one) => one.session)).toEqual([
		"bravo-BBBBBBBB",
	]);
	expect(
		(await census(presences.all())).present.map((one) => one.session),
	).toEqual(["alpha-AAAAAAAA"]);
	expect(
		await a.call("mesh_send", {
			to: "BBBBBBBB",
			intent: "question",
			text: "Still there?",
		}),
		"B spoke within the hour, so it is written to and said as showing no presence",
	).toContain("BBBBBBBB, which shows no presence here now");
});

it("names when each conversation opened in its host, which its owner's start can't", async () => {
	await inHost();
	await peer("alpha-AAAAAAAA");
	const between = Date.now();
	await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	const opened = (session: string) =>
		presences.of(session)?.hosted?.openedAt ?? Number.NaN;

	expect(opened("alpha-AAAAAAAA"), "the first before").toBeLessThanOrEqual(
		between,
	);
	expect(opened("bravo-BBBBBBBB"), "the second after").toBeGreaterThanOrEqual(
		between,
	);
});

// XY9H5C's list sorts by it, so a reload must read as opened again
// (XY9H5C [0181324d]; round 000001 on #2800, B).
it("says a conversation opened again once it reloads in its host", async () => {
	await inHost();
	const first = await peer("alpha-AAAAAAAA");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	const opened = () =>
		presences.of("alpha-AAAAAAAA")?.hosted?.openedAt ?? Number.NaN;
	const before = opened();
	await first.close("reload");
	// A clock tick between the two starts, so the second time is later.
	await new Promise((done) => setTimeout(done, 5));
	await peer("alpha-AAAAAAAA");

	expect(before, "opened once").toBeGreaterThan(0);
	expect(opened(), "opened again").toBeGreaterThan(before);
});

it("keeps a parked conversation's presence, so cadence counts it alive and a question to it wakes it", async () => {
	vi.stubEnv("XDG_STATE_HOME", join(hosted.root, "state"));
	await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	const wake = join(hosted.root, "bravo.wake");
	// As the host parks it: the marker, then the bus's word, then its end.
	writeParked({
		session: "bravo-BBBBBBBB",
		sessionFile: join(hosted.root, "bravo-BBBBBBBB.jsonl"),
		cwd: b.ctx.cwd,
		addresses: ["BBBBBBBB"],
		parkedAt: new Date().toISOString(),
		pid: process.pid,
		wake,
	});
	b.emit(PARKING, { session: "bravo-BBBBBBBB", addresses: [], wake });
	const file = join(hosted.paths.mesh, "presence", "bravo-BBBBBBBB.json");
	expect(
		JSON.parse(readFileSync(file, "utf8")).state,
		"on disk as it parks, where a sender in another process reads it",
	).toBe("parked");
	await b.close();

	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	const kept = presences.of("bravo-BBBBBBBB");
	// cadence starts a second pi on a watched session only when none of
	// these says it's there: its state, the host's pid holding it as this
	// conversation, or its marker.
	expect(kept?.state, "its presence stays, saying it parked").toBe("parked");
	expect(kept?.owner?.pid, "the host still owns it").toBe(process.pid);
	// Matched, not equal: the presence also names the words a window
	// views it by (hosted.view), which cadence doesn't read.
	expect(
		kept?.hosted,
		"the host still holds it as this conversation",
	).toMatchObject({
		host: "test-host",
		conversation: "bravo-BBBBBBBB",
	});
	expect(
		isParked("bravo-BBBBBBBB"),
		"its marker stays, which cadence reads too",
	).toBe(true);
	expect(
		await a.call("mesh_send", {
			to: "BBBBBBBB",
			intent: "question",
			text: "Awake?",
		}),
	).toContain("Sent");
	await vi.waitFor(() =>
		expect(existsSync(wake), "the question asks its host to wake it").toBe(
			true,
		),
	);
	expect(JSON.parse(readFileSync(wake, "utf8")).session).toBe("bravo-BBBBBBBB");
});

it("keeps its quest's address through a close and reopen in its host, over a peer that took it since", async () => {
	// A hosted conversation's presence goes as it ends, so a reopen or a
	// rollover found no time to keep (#2218's review, F21, F37). A host
	// turns down a restart in place, so a close and reopen is its restart.
	await inHost();
	mkdirSync(hosted.paths.sessions, { recursive: true });
	writeFileSync(
		join(hosted.paths.sessions, "alpha-AAAAAAAA.json"),
		JSON.stringify({ quest: "QEST-20261021-7M6JKG" }),
	);
	await peer("bravo-BBBBBBBB");
	const hello = (from: Awaited<ReturnType<typeof peer>>) =>
		from.call("mesh_send", { to: "BBBBBBBB", intent: "fyi", text: "hello" });
	const a = await peer("alpha-AAAAAAAA");
	expect(await hello(a)).toContain("Sent as 7M6JKG");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	const heldFrom = presences.of("alpha-AAAAAAAA")?.signsSince;
	expect(heldFrom, "it says since when it holds it").toBeDefined();

	await a.close();
	expect(
		presences.of("alpha-AAAAAAAA"),
		"its presence goes as it ends",
	).toBeUndefined();
	// Taken meanwhile by a peer whose lower id would keep it without time.
	const takenAt = new Date(Date.parse(heldFrom ?? "") + 60_000).toISOString();
	presences.publish({
		session: "0000-taker",
		addresses: ["7M6JKG"],
		signsSince: takenAt,
		groups: [],
		worksOn: "",
		owns: [],
		busy: false,
		at: takenAt,
	});

	const again = await peer("alpha-AAAAAAAA");
	expect(await hello(again)).toContain("Sent as 7M6JKG");
	expect(
		presences.of("alpha-AAAAAAAA")?.signsSince,
		"and says the time it held it from, not its reopen's",
	).toBe(heldFrom);
});

it("keeps its quest's address through a rollover in its host, over a peer that took it since", async () => {
	const { open } = await inHost();
	open.add("alpha-CCCCCCCC");
	mkdirSync(hosted.paths.sessions, { recursive: true });
	for (const id of ["alpha-AAAAAAAA", "alpha-CCCCCCCC"]) {
		writeFileSync(
			join(hosted.paths.sessions, `${id}.json`),
			JSON.stringify({ quest: "QEST-20261021-7M6JKG" }),
		);
	}
	await peer("bravo-BBBBBBBB");
	const hello = (from: Awaited<ReturnType<typeof peer>>) =>
		from.call("mesh_send", { to: "BBBBBBBB", intent: "fyi", text: "hello" });
	const a = await peer("alpha-AAAAAAAA");
	expect(await hello(a)).toContain("Sent as 7M6JKG");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	const heldFrom = presences.of("alpha-AAAAAAAA")?.signsSince;
	expect(heldFrom, "it says since when it holds it").toBeDefined();

	// pi ends the log it rolls over from before it starts the new one.
	await a.close("new");
	const takenAt = new Date(Date.parse(heldFrom ?? "") + 60_000).toISOString();
	presences.publish({
		session: "0000-taker",
		addresses: ["7M6JKG"],
		signsSince: takenAt,
		groups: [],
		worksOn: "",
		owns: [],
		busy: false,
		at: takenAt,
	});

	const rolled = await peer("alpha-CCCCCCCC", [
		{
			type: "custom",
			customType: ROLLOVER_RECORD,
			data: {
				parentSession: "alpha-AAAAAAAA",
				parentLeaf: "leaf",
				carried: { mesh: { session: "alpha-AAAAAAAA" } },
			},
		},
	]);
	expect(await hello(rolled)).toContain("Sent as 7M6JKG");
	expect(
		presences.of("alpha-CCCCCCCC")?.signsSince,
		"and says the time the session it left held it from",
	).toBe(heldFrom);
});

it("releases a closing conversation's leases on disk before it goes", async () => {
	const { open } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	const leases = join(hosted.paths.mesh, "leases", "bravo-BBBBBBBB.json");
	await a.call("mesh_send", {
		to: "BBBBBBBB",
		intent: "question",
		text: "Are you ready?",
	});
	await vi.waitFor(() =>
		expect(existsSync(leases), "B answers for the question it heard").toBe(
			true,
		),
	);

	await b.close();
	open.delete("bravo-BBBBBBBB");

	expect(existsSync(leases), "released on the host's thread").toBe(false);
});

it("keeps reload presence and heavy-call carry separate for two conversations", async () => {
	await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	await a.close("reload");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	expect(presences.of("alpha-AAAAAAAA")).toBeDefined();
	expect(presences.of("bravo-BBBBBBBB")).toBeDefined();
	withSession("alpha-AAAAAAAA", () => parkHeavyCalls([["call-a", "build"]]));
	withSession("bravo-BBBBBBBB", () => parkHeavyCalls([["call-b", "test"]]));
	expect(withSession("alpha-AAAAAAAA", takeHeavyCalls)).toEqual([
		["call-a", "build"],
	]);
	expect(withSession("alpha-AAAAAAAA", takeHeavyCalls)).toEqual([]);
	expect(withSession("bravo-BBBBBBBB", takeHeavyCalls)).toEqual([
		["call-b", "test"],
	]);
	await b.close();
});

it("reads each hosted hand's environment and uses its conversation as fallback identity", async () => {
	await inHost();
	for (const id of ["alpha-AAAAAAAA", "bravo-BBBBBBBB"]) {
		withSession(id, () => {
			sessionEnv().set("SUBAGENT_SUPERVISOR", "1");
			sessionEnv().set("PI_MESH_SESSION", "parent");
			expect(handIn()?.session).toBe(`parent.hand.${id}`);
		});
	}
});
