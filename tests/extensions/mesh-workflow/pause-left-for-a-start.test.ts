/**
 * A Pause left for a session that isn't running, as the launcher leaves
 * one on a parked row: a pause wakes nothing, so it waits in the steer
 * inbox, and a session first takes its inbox three seconds after it
 * starts. What the start catches up on meanwhile must not start a run
 * on a session its person paused, so a start reads what waits in the
 * inbox, without taking it, before it hands anything over.
 */

import {
	chmodSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { NOTED } from "../../../extensions/mesh-workflow/delivery.ts";
import { SESSION_WOKEN } from "../../../lib/internal/session/park.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { homeOf } from "../../../lib/mesh/group.ts";
import { ENVELOPE, type Message } from "../../../lib/mesh/message.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { writeAtomically } from "../../../lib/mesh/transport.ts";
import { quietFor, until } from "../../support/until.ts";
import {
	fixture,
	fromElsewhere,
	session,
	startSession,
} from "./support/mesh.ts";

/**
 * A question put to the session's home ten minutes before now, or a
 * message of another `intent`.
 */
function asked(
	text = "are you still on the lock?",
	intent: Message["intent"] = "question",
): Message {
	const stamp = Date.now() - 10 * 60 * 1000;
	const pid = process.pid + 1;
	const message: Message = {
		v: ENVELOPE,
		id: `${stamp}-85PKB2-${pid}-0a1b2c3d`,
		at: new Date(stamp).toISOString(),
		from: "85PKB2",
		to: [homeOf(sessionAddress(session))],
		intent,
		text,
		pid,
	};
	writeAtomically(
		join(fixture.paths.mesh, "messages"),
		`${message.id}.json`,
		JSON.stringify(message),
	);
	return message;
}

/** The session's steer inbox, named in the fixture's paths. */
function itsInbox(): string {
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	return inboxOf(steer, sessionAddress(session));
}

/** Steers left in the session's inbox before it starts, in this order. */
function left(...steers: Record<string, string>[]): void {
	const inbox = itsInbox();
	mkdirSync(inbox, { recursive: true });
	const from = Date.now() - 60 * 1000;
	steers.forEach((body, at) => {
		const name = join(inbox, `${from + at}-0a1${at}.json`);
		const said = { at: new Date(from + at).toISOString(), ...body };
		writeFileSync(`${name}.tmp`, JSON.stringify(said));
		renameSync(`${name}.tmp`, name);
	});
}

/**
 * The session started, idle, and what the mesh handed it since; `woken`
 * where parking says, before it starts, that a message woke it.
 */
async function started(woken = false) {
	const { sent, said, fire, restart } = await startSession(
		{},
		{ isIdle: () => true },
		[],
		undefined,
		undefined,
		(emit) => {
			if (woken) emit(SESSION_WOKEN, { session });
		},
	);
	const handed = () =>
		sent
			.filter(({ message }) => message.customType === NOTED)
			.map(({ message, options }) => [String(message.content), options]);
	return Object.assign(handed, { said, fire, restart });
}

/**
 * Takes back the Pause left for the session and waits out its first
 * look: a stop a cell signed does nothing, and its going says the look
 * has taken the inbox.
 */
async function pauseTakenBack(): Promise<void> {
	const inbox = itsInbox();
	for (const name of readdirSync(inbox)) rmSync(join(inbox, name));
	left({ act: "stop", from: "WCJQSG" });
	await until(
		"the first look",
		() => !readdirSync(inbox).some((name) => name.endsWith("-0a10.json")),
		10_000,
	);
}

/** What was handed over asking a turn, of all `handed` holds. */
const turnsAsked = (handed: () => unknown[][]) =>
	handed().filter(
		([, options]) => (options as { triggerTurn?: boolean }).triggerTurn,
	);

/** The question handed over, with whether it asked a turn. */
const question = (turn: boolean) => [
	[
		expect.stringContaining("are you still on the lock?"),
		{ triggerTurn: turn },
	],
];

describe("what a start catches up on, while steers wait in its inbox", () => {
	it("starts no run where the person's Pause waits there", async () => {
		left({ act: "pause", from: "joel" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
	});

	it("starts no run where the Pause is slow to read, waiting on it", async () => {
		// Far longer to read than the one message is to catch up on.
		left({ act: "pause", from: "joel", text: "x".repeat(30_000_000) });
		asked();

		const handed = await started();

		// Longer than the first look is in coming, when the start waits on
		// the read no more and the question would ask its turn.
		await vi.waitFor(() => expect(handed()).toEqual(question(false)), {
			timeout: 4000,
		});
	});

	it("asks its turn at a start after one a Pause waited for", async () => {
		left({ act: "pause", from: "joel" });
		asked();
		const handed = await started();
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
		// Ended before its first look, and the Pause taken back since.
		await handed.fire("session_shutdown");
		const inbox = itsInbox();
		for (const name of readdirSync(inbox)) rmSync(join(inbox, name));
		fromElsewhere({
			to: [homeOf(sessionAddress(session))],
			intent: "question",
			text: "and now?",
		});

		await handed.restart();

		await vi.waitFor(() =>
			expect(handed()).toContainEqual([
				expect.stringContaining("and now?"),
				{ triggerTurn: true },
			]),
		);
	});

	it("starts no run where a cell's words came after the person's Pause", async () => {
		left({ act: "pause", from: "joel" }, { text: "carry on", from: "WCJQSG" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
	});

	it("starts no run where a cell's hold waits there", async () => {
		left({ act: "pause", from: "WCJQSG" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
	});

	it("asks its turn where the person's Resume came after their Pause", async () => {
		left({ act: "pause", from: "joel" }, { act: "resume", from: "joel" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(true)));
	});

	it("asks its turn where another's words came after a cell's hold", async () => {
		left({ act: "pause", from: "WCJQSG" }, { text: "go on", from: "85PKB2" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(true)));
	});

	it("asks its turn where nothing waits there", async () => {
		left();
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(true)));
	});

	// any time: a session first looks at its inbox three seconds after it
	// starts, and the wait for that look may take its ten.
	it("lets a cell's words from before the Pause start their run, as they did", {
		timeout: 20_000,
	}, async () => {
		left({ text: "go on", from: "WCJQSG" }, { act: "pause", from: "joel" });

		const handed = await started();

		await until("the cell's words", () => handed.said.length > 0, 10_000);
		expect(handed.said).toEqual([expect.stringContaining("go on")]);
	});

	// any time: as above, the first look comes three seconds in.
	it("asks its turn again once its first look found the Pause gone", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		asked();
		const handed = await started();
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
		// Taken back before it was read, as by whoever left it; a stop a
		// cell signed does nothing, and its going says the look is over.
		const inbox = itsInbox();
		for (const name of readdirSync(inbox)) rmSync(join(inbox, name));
		left({ act: "stop", from: "WCJQSG" });
		await until(
			"the first look",
			() => !readdirSync(inbox).some((name) => name.endsWith("-0a10.json")),
			10_000,
		);

		// The look is over a moment after its last steer is taken, so the
		// question is put again until one asks its turn.
		let put = 0;
		let last = 0;
		await until(
			"a question that asks its turn",
			() => {
				if (Date.now() - last > 300) {
					last = Date.now();
					put += 1;
					fromElsewhere({
						to: [homeOf(sessionAddress(session))],
						intent: "question",
						text: `and now? (${put})`,
					});
				}
				return handed().some(
					([said, options]) =>
						String(said).includes("and now?") &&
						(options as { triggerTurn?: boolean }).triggerTurn === true,
				);
			},
			10_000,
		);
	});

	// any time: as above, the first look comes three seconds in.
	it("asks the turn it held once its first look found the Pause gone", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		asked();
		const handed = await started();
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));

		await pauseTakenBack();

		// Nothing more is said to it: the question it holds gets its turn.
		await until("the held turn", () => turnsAsked(handed).length > 0, 5000);
		expect(turnsAsked(handed)).toEqual([
			[
				expect.stringContaining("No pause holds this session"),
				{ triggerTurn: true },
			],
		]);
	});

	// any time: as above, the first look comes three seconds in.
	it("asks the turn it held once, where a message woke it from parking", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		asked();
		const handed = await started(true);
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));

		await pauseTakenBack();

		await until("the held turn", () => turnsAsked(handed).length > 0, 5000);
		// Each look of the test's clock is one a second turn would show in.
		await quietFor(50, 6);
		expect(turnsAsked(handed)).toHaveLength(1);
	});

	// any time: as above, the first look comes three seconds in.
	it("asks no turn it held where the Pause landed", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" }, { act: "stop", from: "WCJQSG" });
		asked();
		const handed = await started();
		const inbox = itsInbox();

		await until(
			"the first look",
			() => !readdirSync(inbox).some((name) => /-0a1\d\.json$/.test(name)),
			10_000,
		);

		await quietFor(50, 6);
		expect(handed()).toEqual(question(false));
	});

	// any time: as above, the first look comes three seconds in.
	it("asks no turn at its first look for what no pause held", {
		timeout: 20_000,
	}, async () => {
		left({ act: "stop", from: "WCJQSG" });
		asked("the lock is free", "fyi");
		const handed = await started();
		await vi.waitFor(() =>
			expect(handed()).toEqual([
				[expect.stringContaining("the lock is free"), { triggerTurn: false }],
			]),
		);
		const inbox = itsInbox();

		await until(
			"the first look",
			() => !readdirSync(inbox).some((name) => /-0a1\d\.json$/.test(name)),
			10_000,
		);

		await quietFor(50, 6);
		expect(turnsAsked(handed)).toEqual([]);
	});

	// any time: as above, the first look comes three seconds in.
	it("asks no turn for news alone that a Pause since gone held nothing of", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		asked("the lock is free", "fyi");
		const handed = await started();
		await vi.waitFor(() =>
			expect(handed()).toEqual([
				[expect.stringContaining("the lock is free"), { triggerTurn: false }],
			]),
		);

		await pauseTakenBack();

		await quietFor(50, 6);
		expect(turnsAsked(handed)).toEqual([]);
	});

	// any time: as above, the first look comes three seconds in.
	it("asks no turn beside the one his Resume starts at that look", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		asked();
		const handed = await started();
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
		// Pressed in the three seconds before the look, which takes both.
		left({ act: "resume", from: "joel" });

		await until("his Resume's turn", () => handed.said.length > 0, 10_000);

		await quietFor(50, 6);
		expect(handed.said).toHaveLength(1);
		expect(turnsAsked(handed)).toEqual([]);
	});

	// any time: as above, the first look comes three seconds in.
	it("asks no turn beside the one his talk starts at that look", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		asked();
		const handed = await started();
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
		// Written in the three seconds before the look, which takes both.
		left({ text: "go on", from: "joel" });

		await until("his talk's turn", () => handed.said.length > 0, 10_000);

		await quietFor(50, 6);
		expect(handed.said).toHaveLength(1);
		expect(turnsAsked(handed)).toEqual([]);
	});

	// any time: as above, the first look comes three seconds in.
	it("asks the turn it held where a Resume at that look found no pause to lift", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		asked();
		const handed = await started();
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
		const inbox = itsInbox();
		for (const name of readdirSync(inbox)) rmSync(join(inbox, name));
		left({ act: "resume", from: "joel" });

		await until("the held turn", () => turnsAsked(handed).length > 0, 10_000);

		expect(handed.said, "a Resume with no pause to lift says nothing").toEqual(
			[],
		);
		expect(turnsAsked(handed)).toEqual([
			[
				expect.stringContaining("No pause holds this session"),
				{ triggerTurn: true },
			],
		]);
	});

	// any time: two starts' first looks, three seconds each.
	it("asks the turn a start held though his talk started one in the start before", {
		timeout: 30_000,
	}, async () => {
		// Named before the start, so the session has inboxes to look in.
		itsInbox();
		const handed = await started();
		left({ text: "go on", from: "joel" });
		await until("his talk's turn", () => handed.said.length > 0, 10_000);
		await handed.fire("session_shutdown");
		left({ act: "pause", from: "joel" });
		asked();
		await handed.restart();
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));

		await pauseTakenBack();

		await until("the held turn", () => turnsAsked(handed).length > 0, 10_000);
		expect(turnsAsked(handed)).toEqual([
			[
				expect.stringContaining("No pause holds this session"),
				{ triggerTurn: true },
			],
		]);
	});

	// any time: the look reads nothing here, so nothing says it is over;
	// it is waited out past its three seconds.
	it.skipIf(process.getuid?.() === 0)(
		"asks no turn where its first look couldn't read the inbox the Pause waits in",
		{ timeout: 20_000 },
		async () => {
			left({ act: "pause", from: "joel" });
			asked();
			const handed = await started();
			await vi.waitFor(() => expect(handed()).toEqual(question(false)));
			const inbox = itsInbox();
			chmodSync(inbox, 0o000);
			try {
				await quietFor(100, 36);
			} finally {
				chmodSync(inbox, 0o755);
			}

			expect(readdirSync(inbox), "the Pause still waits").toHaveLength(1);
			expect(turnsAsked(handed)).toEqual([]);
		},
	);

	// any time: an ended session's look takes nothing, so nothing says it
	// is over; it is waited out past its three seconds.
	it("asks no turn of a session that ended before its first look", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		asked();
		const handed = await started();
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
		const inbox = itsInbox();
		for (const name of readdirSync(inbox)) rmSync(join(inbox, name));

		await handed.fire("session_shutdown");

		await quietFor(100, 36);
		expect(turnsAsked(handed)).toEqual([]);
	});

	// any time: as above, with the earlier start's look waited out too.
	it("asks no turn of a later start at the look of the one that held it", {
		timeout: 20_000,
	}, async () => {
		left({ act: "pause", from: "joel" });
		asked();
		const handed = await started();
		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
		// Ended before its first look, and the Pause taken back since.
		await handed.fire("session_shutdown");
		const inbox = itsInbox();
		for (const name of readdirSync(inbox)) rmSync(join(inbox, name));
		left({ act: "stop", from: "WCJQSG" });
		fromElsewhere({
			to: [homeOf(sessionAddress(session))],
			intent: "fyi",
			text: "the lock is free",
		});
		await handed.restart();
		await vi.waitFor(() =>
			expect(handed()).toContainEqual([
				expect.stringContaining("the lock is free"),
				{ triggerTurn: false },
			]),
		);

		// The earlier start's look comes first, and takes the inbox.
		await until(
			"the earlier start's look",
			() => !readdirSync(inbox).some((name) => /-0a1\d\.json$/.test(name)),
			10_000,
		);
		// The later start's own look then finds nothing to take, so nothing
		// says it is over: it is waited out past its three seconds.
		await quietFor(100, 36);

		expect(turnsAsked(handed)).toEqual([]);
	});
});
