/**
 * What this session's peer says it is doing: busy or listening, its
 * step, its usage, the jobs it waits on, paused, parked or ended, and
 * what it waits on its person for.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parkedPresence, wokenPresence } from "../../../../lib/mesh/parked.ts";
import { localPeer, STEP_MS } from "../../../../lib/mesh/peer.ts";
import {
	createPresences,
	type Presence,
	presenceFileName,
	rewritePresence,
} from "../../../../lib/mesh/presence.ts";
import { localDay, noUsage } from "../../../../lib/mesh/usage.ts";
import { wantId } from "../../../../lib/mesh/want.ts";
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

	it("publishes only when something in its presence changed", () => {
		// Presence follows events, never a clock: a peer at rest writes nothing.
		const kept = createPresences(join(root, "presence"));
		const written: Presence[] = [];
		const presences = {
			...kept,
			publish: (one: Presence) => {
				written.push(one);
				kept.publish(one);
			},
		};
		const peer = localPeer({ ...surroundings(), presences });

		peer.refresh();
		peer.refresh();
		peer.setBusy(false);
		expect(written).toHaveLength(1);
		peer.setBusy(true);
		expect(written.map((one) => one.busy)).toEqual([false, true]);
		expect(kept.of(session)).toMatchObject({ busy: true });
	});

	it("names the file its holder wakes it on while it's parked, and not before", () => {
		// 8 November: a node steering a parked session found no wake in its
		// presence, only in the park marker, so it couldn't wake it (KP0L6A).
		const at = surroundings();
		const peer = localPeer(at);
		peer.refresh();
		expect(at.presences.of(session)).not.toHaveProperty("wake");

		peer.park("/run/user/1000/mycelium/work.held/54960192.wake");

		expect(at.presences.of(session)).toMatchObject({
			state: "parked",
			wake: "/run/user/1000/mycelium/work.held/54960192.wake",
		});
	});

	it("reads as up again once a park that failed part-way is taken back", () => {
		const at = surroundings();
		const peer = localPeer(at);
		peer.park("/run/user/1000/mycelium/work.held/54960192.wake");

		peer.unpark();

		const presence = at.presences.of(session);
		expect(presence?.state).not.toBe("parked");
		expect(presence).not.toHaveProperty("wake");
		peer.end();
		expect(at.presences.of(session), "it ends as a session up").toHaveProperty(
			"ended",
		);
	});

	it("says when it ended for good, so a session put down reads apart from one that crashed", () => {
		// 15 November: health counted 24 sessions put down on purpose as
		// agents that died, since their presence read as a crash's (80ECO2).
		const at = {
			...surroundings(),
			now: () => Date.parse("2026-11-15T23:02:00Z"),
		};
		const peer = localPeer(at);
		peer.refresh();
		expect(at.presences.of(session), "a running peer").not.toHaveProperty(
			"ended",
		);

		peer.end();

		expect(at.presences.of(session)).toMatchObject({
			ended: "2026-11-15T23:02:00.000Z",
		});
	});

	it("says no end once parked, since a parked session is still there to wake", () => {
		const at = surroundings();
		const peer = localPeer(at);
		peer.park();

		peer.end();

		expect(at.presences.of(session)).toMatchObject({ state: "parked" });
		expect(at.presences.of(session), "a parked peer").not.toHaveProperty(
			"ended",
		);
	});

	it("says what it is doing: since when a run began, and its step at most every 30 s", () => {
		let clock = Date.parse("2026-10-26T06:00:00Z");
		const at = { ...surroundings(), now: () => clock };
		const peer = localPeer(at);
		const seen = () => at.presences.of(session);

		expect(seen()).toMatchObject({ state: "listening" });
		peer.setBusy(true);
		peer.setStep("bash");
		expect(seen()).toMatchObject({
			state: "busy",
			since: "2026-10-26T06:00:00.000Z",
			step: "bash",
		});

		clock += STEP_MS - 1;
		peer.setStep("edit");
		expect(seen()?.step).toBe("bash");
		clock += 1;
		peer.setStep("edit");
		expect(seen()?.step).toBe("edit");

		peer.setBusy(false);
		expect(seen()).toMatchObject({ state: "listening" });
		expect(seen()?.since).toBeUndefined();
		expect(seen()?.step).toBeUndefined();
	});

	it("says when it last changed: its first presence and each start and end of a run, and nothing else", () => {
		// A node tells whether a lane moved between two looks by this, so a
		// publish that is no start or end of a run must leave it (KP0L6A).
		let clock = Date.parse("2026-12-05T19:00:00Z");
		const at = { ...surroundings(), now: () => clock };
		const peer = localPeer(at);
		const seen = () => at.presences.of(session);
		const first = seen()?.changed;

		clock += 60_000;
		peer.setPaused(true);
		const paused = seen();
		peer.setPaused(false);
		peer.setBusy(false);
		const idle = seen()?.changed;
		// Every other way a presence is said again while idle.
		clock += 1000;
		peer.join("#harness");
		const joined = seen();
		peer.want({
			id: wantId("approval", "2026-12-05T19:01:01.000Z"),
			kind: "approval",
			since: "2026-12-05T19:01:01.000Z",
			said: "git push origin main",
		});
		const wanting = seen();
		peer.sense({
			id: "sense@2026-12-05T19:01:01.000Z",
			kind: "sense",
			since: new Date(clock).toISOString(),
			said: "changes/git.example/jsama/tern/12",
		});
		const sensing = seen();
		peer.park("/run/wake");
		const parked = seen();
		peer.unpark();
		const woken = seen();
		peer.setBusy(true);
		const began = seen()?.changed;
		clock += STEP_MS;
		peer.setBusy(true);
		peer.setStep("bash");
		const running = seen();
		clock += 1000;
		peer.setBusy(false);
		const ended = seen()?.changed;

		expect(first).toBe("2026-12-05T19:00:00.000Z");
		expect(paused).toMatchObject({ state: "paused", changed: first });
		expect(idle, "idle said again is no change").toBe(first);
		expect(joined).toMatchObject({ groups: ["#harness"], changed: first });
		expect(wanting?.wanting, "the want was said").toHaveLength(1);
		expect(sensing?.wanting, "the sense was said").toHaveLength(2);
		expect([wanting?.changed, sensing?.changed]).toEqual([first, first]);
		expect(parked).toMatchObject({ state: "parked", changed: first });
		expect(woken?.changed).toBe(first);
		expect(began).toBe("2026-12-05T19:01:01.000Z");
		expect(running).toMatchObject({ step: "bash", changed: began });
		expect(ended).toBe("2026-12-05T19:01:32.000Z");
	});

	it("stamps its change anew when a peer is made on a session that had a presence, as a start or a reload does", () => {
		let clock = Date.parse("2026-12-05T19:00:00Z");
		const at = { ...surroundings(), now: () => clock };
		localPeer(at);

		clock += 3_600_000;
		const again = localPeer(at);
		const made = at.presences.of(session)?.changed;
		// A run the new peer never saw begin: it said idle since it was
		// made, so the end it hears moves nothing it said.
		clock += 60_000;
		again.setBusy(false);

		expect(made).toBe("2026-12-05T20:00:00.000Z");
		expect(at.presences.of(session)?.changed).toBe(made);
	});

	it("reads when a presence changed only where it says a time", () => {
		const dir = join(root, "presence");
		mkdirSync(dir, { recursive: true });
		const said = (changed: unknown) =>
			writeFileSync(
				join(dir, presenceFileName("s-2")),
				JSON.stringify({ ...presence({ session: "s-2" }), changed }),
			);

		const read = (changed: unknown) => {
			said(changed);
			return createPresences(dir).of("s-2");
		};

		expect(read("2026-12-05T19:00:00.000Z")?.changed).toBe(
			"2026-12-05T19:00:00.000Z",
		);
		// Written the one way, so two compare as text.
		expect(read("2026-12-05T14:00:00-05:00")?.changed).toBe(
			"2026-12-05T19:00:00.000Z",
		);
		expect(read("a while ago")).not.toHaveProperty("changed");
		expect(read(2026)).not.toHaveProperty("changed");
		// Each parses as a date, and two machines would place the last
		// at different instants.
		expect(read("2026")).not.toHaveProperty("changed");
		expect(read("2026-12-05T19:00:00")).not.toHaveProperty("changed");
	});

	it("says a step begun inside the window once the window ends, unless the run ended first", () => {
		// A long bash begun 5 s after a short read must not read as "read"
		// for the whole of it.
		vi.useFakeTimers();
		try {
			let clock = Date.parse("2026-10-26T06:00:00Z");
			const at = { ...surroundings(), now: () => clock };
			const peer = localPeer(at);
			const step = () => at.presences.of(session)?.step;

			peer.setBusy(true);
			peer.setStep("read");
			clock += 5_000;
			vi.advanceTimersByTime(5_000);
			peer.setStep("bash");
			expect(step()).toBe("read");

			clock += STEP_MS - 5_000;
			vi.advanceTimersByTime(STEP_MS - 5_000);
			expect(step()).toBe("bash");

			clock += 1_000;
			peer.setStep("edit");
			peer.setBusy(false);
			clock += STEP_MS;
			vi.advanceTimersByTime(STEP_MS);
			expect(step()).toBeUndefined();
		} finally {
			vi.useRealTimers();
		}
	});

	it("says its step in full: the tool and what it is about, thinking, or waiting on its person", () => {
		vi.useFakeTimers();
		try {
			saysItsStepInFull();
		} finally {
			vi.useRealTimers();
		}
	});

	const saysItsStepInFull = () => {
		let clock = Date.parse("2026-11-06T22:00:00Z");
		const at = { ...surroundings(), now: () => clock };
		const peer = localPeer(at);
		const seen = () => at.presences.of(session);

		peer.setBusy(true);
		peer.setThinking();
		expect(seen()).toMatchObject({
			step: "thinking",
			stepDetail: {
				kind: "thinking",
				name: "",
				detail: "",
				since: "2026-11-06T22:00:00.000Z",
			},
		});

		// Begun inside the window, it is said when the window ends, with
		// the time it began rather than the time it was said.
		clock += 10_000;
		vi.advanceTimersByTime(10_000);
		peer.setStep("bash", "pnpm check");
		expect(seen()?.stepDetail?.kind).toBe("thinking");
		clock += STEP_MS - 10_000;
		vi.advanceTimersByTime(STEP_MS - 10_000);
		expect(seen()).toMatchObject({
			step: "bash",
			stepDetail: {
				kind: "tool",
				name: "bash",
				detail: "pnpm check",
				since: "2026-11-06T22:00:10.000Z",
			},
		});

		peer.want({
			id: wantId("approval", "2026-11-06T22:01:00.000Z"),
			kind: "approval",
			since: "2026-11-06T22:01:00.000Z",
			said: "git push origin main",
		});
		expect(seen()).toMatchObject({
			step: "bash",
			stepDetail: {
				kind: "waiting",
				name: "approval",
				detail: "git push origin main",
				since: "2026-11-06T22:01:00.000Z",
			},
		});

		peer.setBusy(false);
		expect(seen()?.stepDetail).toBeUndefined();
	};

	it("says its usage with the next presence it writes, and carries today's into its next start", () => {
		let clock = Date.parse("2026-11-06T22:00:00");
		const at = { ...surroundings(), now: () => clock };
		const peer = localPeer(at);
		const usage = {
			...noUsage(localDay(new Date(clock))),
			turns: { today: 3 },
			"pi.cost.usd": { last: 0.5, today: 1.25 },
		};

		peer.setBusy(true);
		peer.setUsage(usage);
		expect(at.presences.of(session)?.usage).toBeUndefined();
		peer.setBusy(false);
		expect(at.presences.of(session)?.usage).toEqual(usage);

		expect(localPeer(at).usage).toEqual(usage);

		// Past midnight today's counts start afresh, keeping only a last
		// call, and say they began at this start, not with the day.
		clock = Date.parse("2026-11-07T00:01:00");
		expect(localPeer(at).usage).toEqual({
			...noUsage("2026-11-07"),
			since: new Date(clock).toISOString(),
		});
	});

	it("says the jobs it waits on at once, leaves them out while none runs, and carries none into its next start", () => {
		// 3 December: the node's idle notice read only this machine's running
		// notes, so a lane on another machine waiting on a job read as idle.
		const kept = surroundings().presences;
		const written: Presence[] = [];
		const at = {
			...surroundings(),
			presences: {
				...kept,
				publish: (one: Presence) => {
					written.push(one);
					kept.publish(one);
				},
			},
		};
		const peer = localPeer(at);
		peer.refresh();
		expect(at.presences.of(session)).not.toHaveProperty("waits");

		const waits = [
			{
				job: "j3",
				label: "pnpm check",
				since: "2026-12-03T11:00:00.000Z",
				until: "2026-12-03T12:00:00.000Z",
			},
			{ job: "j4", label: "council", since: "2026-12-03T11:05:00.000Z" },
		];
		peer.setWaits(waits);
		expect(at.presences.of(session)?.waits).toEqual(waits);

		const started = localPeer(at);
		started.refresh();
		expect(
			at.presences.of(session),
			"its host says them again at each start",
		).not.toHaveProperty("waits");

		started.setWaits(waits);
		started.setWaits([]);
		expect(at.presences.of(session)).not.toHaveProperty("waits");
		expect(
			written.filter((one) => "waits" in one).map((one) => one.waits),
			"never written as an empty list, which a node counts as a wait",
		).toEqual([waits, waits]);
	});

	it("says each job's label without its credentials, on one line and cut short, and at most twelve jobs", () => {
		// A shell job's label is its command as typed, which every peer and
		// node reads from the presence for as long as the job runs.
		const token = `ghp_${"a1B2".repeat(9)}`;
		const kept = surroundings().presences;
		const written: Presence[] = [];
		const at = {
			...surroundings(),
			presences: {
				...kept,
				publish: (one: Presence) => {
					written.push(one);
					kept.publish(one);
				},
			},
		};
		const peer = localPeer(at);
		peer.refresh();
		peer.setWaits([
			{
				job: "j1",
				label: `curl -H "token ${token}"\nx`,
				since: "2026-12-03T11:00:00.000Z",
			},
			{ job: "j2", label: "y".repeat(200) },
			...Array.from({ length: 20 }, (_, n) => ({ job: `k${n}`, label: "z" })),
		]);
		// As written, since a node reads the file raw, not through our reader.
		const said = written.at(-1)?.waits ?? [];
		expect(said[0]?.label).not.toContain(token);
		expect(said[0]?.label).not.toContain("\n");
		expect(said[0]?.since, "its times are kept").toBe(
			"2026-12-03T11:00:00.000Z",
		);
		expect([...(said[1]?.label ?? "")].length).toBeLessThanOrEqual(83);
		expect(said.map((one) => one.job)).toHaveLength(12);
	});

	it("says no jobs once its session has ended, whatever its job host said last", () => {
		const at = surroundings();
		const peer = localPeer(at);
		peer.refresh();
		peer.setWaits([{ job: "j3", label: "pnpm check" }]);
		peer.end();
		expect(at.presences.of(session)?.ended).toBeDefined();
		expect(at.presences.of(session)).not.toHaveProperty("waits");
	});

	it("reads only well-formed waits from a presence, each label on one line", () => {
		const dir = join(root, "presence");
		mkdirSync(dir, { recursive: true });
		const said = (waits: unknown) =>
			writeFileSync(
				join(dir, presenceFileName("s-2")),
				JSON.stringify({ ...presence({ session: "s-2" }), waits }),
			);
		said([
			{ job: "j1", label: "one\ntwo", since: "2026-12-03T11:00:00.000Z" },
			{ job: "j2" },
			{ job: "j5", label: "x", until: 5 },
			{
				job: "j6",
				label: "y",
				since: "soon",
				until: "2026-12-03T12:00:00.000Z",
			},
			{
				job: "j7",
				label: "z",
				since: "2026-12-03T11:00:00.000Z",
				until: "later",
			},
		]);
		expect(createPresences(dir).of("s-2")?.waits).toEqual([
			{ job: "j1", label: "one two", since: "2026-12-03T11:00:00.000Z" },
			// A time that says no time is left out; the job still waits.
			{ job: "j6", label: "y", until: "2026-12-03T12:00:00.000Z" },
			{ job: "j7", label: "z", since: "2026-12-03T11:00:00.000Z" },
		]);

		said([{ job: "j2" }]);
		expect(createPresences(dir).of("s-2")).not.toHaveProperty("waits");
	});

	it("is paused over all else, and still paused after a reload", () => {
		const at = surroundings();
		const peer = localPeer(at);
		peer.setBusy(true);
		peer.setPaused(true);
		expect(at.presences.of(session)?.state).toBe("paused");

		const reloaded = localPeer(at);
		expect(reloaded.paused, "the peer is still paused after a reload").toBe(
			true,
		);
		reloaded.setPaused(false);
		expect(at.presences.of(session)?.state).toBe("listening");
	});

	it("says which cell's steer holds it paused, through a reload, until its person pauses it or it is resumed", () => {
		const at = surroundings();
		const peer = localPeer(at);
		peer.setPaused(true, "85PKB2");
		expect(at.presences.of(session)).toMatchObject({
			state: "paused",
			pausedBy: "85PKB2",
		});

		const reloaded = localPeer(at);
		expect(reloaded.pausedBy, "the hold is the person's after a reload").toBe(
			"85PKB2",
		);
		reloaded.setPaused(true);
		expect(reloaded.pausedBy, "the person's pause is a cell's").toBeUndefined();
		expect(at.presences.of(session)).not.toHaveProperty("pausedBy");

		reloaded.setPaused(true, "85PKB2");
		reloaded.setPaused(false, "85PKB2");
		expect(reloaded.pausedBy, "a resumed peer is held").toBeUndefined();
		expect(at.presences.of(session)).not.toHaveProperty("pausedBy");
	});

	// A session parks once idle, and a paused one is idle: the pause is
	// its person's to lift, never a park's and the wake after it.
	it("is still paused once woken from a park, by its person or by the cell that held it", () => {
		const at = surroundings();
		const peer = localPeer(at);
		peer.setPaused(true);
		peer.park("/run/wake");
		expect(at.presences.of(session)).toMatchObject({
			state: "parked",
			paused: true,
		});
		expect(at.presences.of(session)).not.toHaveProperty("pausedBy");

		const woken = localPeer(at);
		expect(woken.paused, "the peer woke paused").toBe(true);
		expect(woken.pausedBy, "its person's pause is a cell's").toBeUndefined();
		woken.setPaused(true, "85PKB2");
		woken.park("/run/wake");

		const again = localPeer(at);
		expect(again.pausedBy).toBe("85PKB2");
		again.setPaused(false);
		again.park("/run/wake");
		expect(at.presences.of(session)).not.toHaveProperty("paused");
		expect(
			localPeer(at).paused,
			"a parked peer nobody paused woke paused",
		).toBe(false);
	});

	// A host speaks for its conversation's presence as it wakes it, before
	// the woken pi reads it, and rests one whose pi ended without parking:
	// the first run of #2906's council found the pause lost at both.
	it("is still paused once its host woke it from a park, and once its host rested it", () => {
		const at = surroundings();
		const dir = join(root, "presence");
		const peer = localPeer(at);
		peer.setPaused(true, "85PKB2");
		peer.park("/run/wake");

		rewritePresence(dir, session, (parked) =>
			wokenPresence(parked, new Date()),
		);
		const woken = localPeer(at);

		expect(woken.paused, "woken by its host, the peer is paused").toBe(true);
		expect(woken.pausedBy).toBe("85PKB2");
		rewritePresence(dir, session, (left) =>
			parkedPresence(left, "/run/other", new Date()),
		);
		expect(at.presences.of(session)).toMatchObject({
			state: "parked",
			paused: true,
			pausedBy: "85PKB2",
		});
		expect(localPeer(at).paused, "rested by its host").toBe(true);
	});

	it("reads a pause in a presence only as said whole, and only of a parked one", () => {
		const dir = join(root, "presence");
		mkdirSync(dir, { recursive: true });
		const put = (name: string, over: Record<string, unknown>) =>
			writeFileSync(
				join(dir, presenceFileName(name)),
				JSON.stringify({ ...presence({ session: name }), ...over }),
			);
		put("s-parked", { state: "parked", paused: true, pausedBy: "85pkb2" });
		put("s-odd", { state: "parked", paused: "yes", pausedBy: "85PKB2" });
		put("s-busy", { state: "busy", paused: true });

		const presences = createPresences(dir);

		expect(presences.of("s-parked")).toMatchObject({
			paused: true,
			pausedBy: "85PKB2",
		});
		expect(presences.of("s-odd")).not.toHaveProperty("paused");
		expect(presences.of("s-odd")).not.toHaveProperty("pausedBy");
		expect(presences.of("s-busy")).not.toHaveProperty("paused");
	});

	it("reads who holds a presence only as an address, and only while it is paused", () => {
		const dir = join(root, "presence");
		mkdirSync(dir, { recursive: true });
		const put = (name: string, over: Record<string, unknown>) =>
			writeFileSync(
				join(dir, presenceFileName(name)),
				JSON.stringify({ ...presence({ session: name }), ...over }),
			);
		put("s-held", { state: "paused", pausedBy: "85pkb2" });
		put("s-forged", { state: "paused", pausedBy: "the person, truly" });
		put("s-person", { state: "paused", pausedBy: "person" });
		put("s-machine", { state: "paused", pausedBy: "machine" });
		put("s-busy", { state: "busy", pausedBy: "85PKB2" });

		const presences = createPresences(dir);

		expect(presences.of("s-held")?.pausedBy).toBe("85PKB2");
		expect(presences.of("s-forged")).not.toHaveProperty("pausedBy");
		expect(presences.of("s-person")).not.toHaveProperty("pausedBy");
		expect(presences.of("s-machine")).not.toHaveProperty("pausedBy");
		expect(presences.of("s-busy")).not.toHaveProperty("pausedBy");
	});

	it("is waiting when idle with a want standing, and busy while it runs", () => {
		const at = surroundings();
		const peer = localPeer(at);
		peer.want({
			id: wantId("question", "2026-10-26T06:00:00Z"),
			kind: "question",
			said: "Which launcher?",
			since: "2026-10-26T06:00:00Z",
		});

		expect(at.presences.of(session)?.state).toBe("waiting");
		peer.setBusy(true);
		expect(at.presences.of(session)?.state).toBe("busy");
	});

	it("says that a want is a call held while its person is away", () => {
		const peer = localPeer(surroundings());
		const since = "2026-10-22T07:50:00.000Z";

		peer.want({
			id: wantId("approval", since),
			kind: "approval",
			since,
			said: "Holds a call for you: Open PR #1",
			held: true,
		});

		const kept = surroundings().presences.of(session);
		expect(kept?.wants).toMatchObject({ held: true });
		expect(kept?.wanting).toMatchObject([{ held: true, forPerson: true }]);
	});

	it("says what it waits on its person for, longest first, until each is settled", () => {
		const peer = localPeer(surroundings());
		const asked = {
			id: wantId("question", "2026-10-22T08:00:00.000Z"),
			kind: "question" as const,
			since: "2026-10-22T08:00:00.000Z",
			said: "Which launcher?",
		};
		const held = {
			id: wantId("approval", "2026-10-22T07:50:00.000Z"),
			kind: "approval" as const,
			since: "2026-10-22T07:50:00.000Z",
			said: "Push to main?",
		};
		const kept = () => surroundings().presences.of(session)?.wants;
		// A look to read, standing longest: a launcher takes its session as
		// wanting nothing, so it is said only while nothing else asks.
		const look = {
			id: wantId("approval", "2026-10-22T07:40:00.000Z"),
			kind: "approval" as const,
			since: "2026-10-22T07:40:00.000Z",
			said: "Look: the page",
			ask: { choices: [{ value: "seen", label: "Just See" }] },
		};
		peer.want(look);
		expect(kept()).toEqual(look);
		peer.want(asked);
		expect(kept(), "the question over the older look").toEqual(asked);
		expect(peer.wants, "as the peer itself reads it").toEqual(asked);
		peer.settle("approval");

		peer.want(asked);
		expect(kept()).toEqual(asked);
		peer.want(held);
		expect(kept()).toEqual(held);
		expect(peer.settle("approval"), "the standing approval is settled").toBe(
			true,
		);
		expect(kept()).toEqual(asked);
		expect(peer.settle("approval"), "no approval is left to settle").toBe(
			false,
		);
		expect(peer.settle("question"), "the standing question is settled").toBe(
			true,
		);
		expect(kept()).toBeUndefined();
	});

	it("never says a secret ask sent home as what it waits on its person for, however long it stands", () => {
		const at = surroundings();
		const peer = localPeer(at);
		const sent = {
			id: wantId("secret-ask", "2026-10-22T07:00:00.000Z"),
			kind: "secret-ask" as const,
			since: "2026-10-22T07:00:00.000Z",
			said: "A secret ask sent to Joel's own machine",
		};
		const asked = {
			id: wantId("question", "2026-10-22T08:00:00.000Z"),
			kind: "question" as const,
			since: "2026-10-22T08:00:00.000Z",
			said: "Which launcher?",
		};
		const kept = () => surroundings().presences.of(session);

		peer.want(sent);
		expect(kept()?.wants, "with the ask alone standing").toBeUndefined();
		expect(kept()?.state, "with the ask alone standing").not.toBe("waiting");
		peer.want(asked);
		expect(kept()?.wants, "the question, though the ask stood first").toEqual(
			asked,
		);
		expect(
			kept()?.wanting?.map((want) => [
				want.kind,
				"forPerson" in want && want.forPerson,
			]),
			"every want standing, each saying whether it is the person's",
		).toEqual([
			["secret-ask", false],
			["question", true],
		]);
	});

	it("waits on nothing after a start, whatever its presence said", () => {
		const peer = localPeer(surroundings());
		peer.want({
			id: wantId("blocked", "2026-10-22T08:00:00.000Z"),
			kind: "blocked",
			since: "2026-10-22T08:00:00.000Z",
			said: "Blocked: needs Joel's say on the launcher",
		});

		const again = localPeer(surroundings());

		expect(again.wants).toBeUndefined();
		expect(surroundings().presences.of(session)?.wants).toBeUndefined();
	});
});
