/**
 * A session carried to a machine it ran on before, for the tests of
 * what `pi-carry arrive` does with the logs it left there: one in
 * another folder than it arrives in, and one in the very folder it
 * comes back to, which the log that comes is placed over.
 */

import {
	appendFileSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { expect } from "vitest";
import {
	doneFileOf,
	handoverOf,
} from "../../../lib/internal/carry/handover.ts";
import {
	keptFirst,
	READ_THERE,
} from "../../../lib/internal/carry/older-logs.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { sessionFolderOf } from "../../../lib/internal/quest/reopening/carried.ts";
import {
	currentProcessIdentity,
	type ProcessIdentity,
} from "../../../lib/internal/quest/sessions/process-liveness.ts";
import {
	closeRecord,
	openRecord,
} from "../../../lib/internal/quest/sessions/session-registry.ts";
import { writeParked } from "../../../lib/internal/session/park.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../lib/mesh/steer.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
} from "../../lib/internal/carry/support/machines.ts";
import {
	leavingWith,
	linesOf,
	machineIn,
	piCarry,
	piCarrySaid,
} from "./carry-machines.ts";

/** This process, as a record names the pi that runs a session. */
export function thisProcess(): ProcessIdentity {
	const itsPi = currentProcessIdentity();
	if (itsPi === undefined) throw new Error("this process can't be named");
	return itsPi;
}

/**
 * Writes a pi's record of `session` in `registry`, started in `cwd`,
 * naming `process`: open, or closed as its own pi closes it on a quit.
 */
export function recordedFor(session: string) {
	return (
		registry: string,
		cwd: string,
		process: ProcessIdentity,
		stands: "open" | "quit" = "open",
	): void => {
		const open = openRecord({
			sessionId: session,
			instanceId: "i-1",
			cwd,
			process,
			now: new Date(),
		});
		mkdirSync(registry, { recursive: true });
		writeFileSync(
			join(registry, `${session}.json`),
			JSON.stringify(
				stands === "open" ? open : closeRecord(open, "quit", new Date()),
			),
		);
	};
}

/**
 * The session carried from one machine, and the machine it goes to,
 * where it once ran in `~/before` and left a log there.
 */
export async function carriedToWhereItRan(
	made: string[],
	quest: string,
	session: string,
) {
	const cache = folder(made, "cache");
	const from = await leavingWith(made, cache, quest, session);
	const to = machineIn(made, "arriving", cache);
	const before = join(to.home, "before");
	const sessions = join(to.home, ".pi", "agent", "sessions");
	const store = sessionFolderOf(sessions, before);
	mkdirSync(before);
	mkdirSync(store, { recursive: true });
	const older = join(store, `2026-11-01T10-00-00-000Z_${session}.jsonl`);
	writeFileSync(
		older,
		`${JSON.stringify({ type: "session", id: session, cwd: before })}\n`,
	);
	const carried = await piCarry(from.env, quest, "--to", "elsewhere-machine");
	expect(carried.code, "it left whole").toBe(0);
	const arrive = (...more: string[]) =>
		piCarrySaid(
			to.env,
			"arrive",
			quest,
			"--from",
			thisMachine(),
			"--session",
			session,
			...more,
		);
	const tree = join(to.home, "src", "app");
	const workspaces = join(cache, "pi", "agentic-harness.pi", "quest-workspace");
	const state = (of: string) =>
		join(to.home, ".local", "state", "pi", "agentic-harness.pi", of);
	/** Where the session's last arrival is recorded. */
	const recordAt = join(workspaces, quest, "arrivals", `${session}.json`);
	/** The arrival's record, whole, as its last arrival wrote it. */
	const record = () => JSON.parse(readFileSync(recordAt, "utf8"));
	return {
		/** The done file the session's carry wrote, which the arrival reads. */
		done: doneFileOf(handoverOf(workspaces, quest, thisMachine()), session),
		/** What the arrival's record keeps of who carried the session. */
		kept: () => record().carried,
		record,
		recordAt,
		/** Marks the session held parked here, on the log at `sessionFile`. */
		parked: (sessionFile: string) =>
			writeParked(
				{
					session,
					sessionFile,
					cwd: before,
					addresses: [],
					parkedAt: new Date().toISOString(),
					pid: 1,
					wake: join(state("park-workflow"), "wake"),
				},
				state("park-workflow"),
			),
		/** What the arriving machine has told the session, in the order written. */
		told: () =>
			takeSteers(
				inboxOf(
					join(to.home, ".local", "state", "pi", "agentic-harness.pi", "steer"),
					sessionAddress(session),
				),
				"1",
			).steers,
		/** What the arriving machine keeps of its sessions, by the extension that keeps it. */
		state,
		to,
		before,
		older,
		arrive,
		tree,
		placed: sessionFolderOf(sessions, tree),
	};
}

/** A message's line, as pi writes one a person typed. */
const TYPED = `${JSON.stringify({
	type: "message",
	id: "a1b2c3d4",
	timestamp: "2026-11-07T09:00:00.000Z",
	message: { role: "user", content: "one more thing" },
})}\n`;

/**
 * The session arrived once already, so its log stands where the one
 * that comes is placed, and took a message there since: answers that
 * log, and what the arrival says of one kept before it is written
 * over. Where its tree is `refused`, another repository stands where
 * that would go, so each arrival places its log for the quest's
 * scratch and none is whole.
 */
export async function cameBackToItsLog(
	made: string[],
	quest: string,
	session: string,
	refused = false,
) {
	const there = await carriedToWhereItRan(made, quest, session);
	if (refused) await cloneAt(await bareOrigin(made), there.tree);
	const first = await there.arrive();
	expect(first.code, "its first arrival").toBe(refused ? 1 : 0);
	const last = linesOf(first.stdout).at(-1) as
		| { sessions?: { cwd: string }[] }
		| undefined;
	const cwd = last?.sessions?.[0]?.cwd ?? "";
	const under = sessionFolderOf(dirname(there.placed), cwd);
	const name = readdirSync(under).find((one) => one.endsWith(".jsonl"));
	const log = join(under, name ?? "");
	appendFileSync(log, TYPED);
	/** The line on stderr that names the log kept first, capturing its name. */
	const keptAs = new RegExp(
		`^pi-carry: for ${session}, ${keptFirst(1)}: (${log}\\.aside-\\d{8}T\\d{9}Z)\\. ${READ_THERE}$`,
		"mu",
	);
	const steered = (before: string) =>
		`This session arrived here, and ${keptFirst(1)}: ${before}. ${READ_THERE} Carry on where you left off, and say so to the person where it matters to what they do next.`;
	return { ...there, log, keptAs, steered };
}
