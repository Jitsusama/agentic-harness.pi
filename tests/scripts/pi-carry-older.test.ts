/**
 * An arrival of a session that left a log on the arriving machine, in
 * another folder than it arrives in, held to what pi's own session
 * manager then opens: pi opens an id's log in the folder it is started
 * in before any other, so that older log opened in place of the one
 * that came. The arrival puts it aside, and leaves it, saying so,
 * where this machine's own record, in whichever realm keeps it, says a
 * pi here still runs the session, or its own marker that the session
 * is held parked, or where it holds a message the one that came
 * doesn't. The session that arrived is told of a log left, unless a
 * copy of it here would take that word in its place, and its arrival's
 * record says what became of the word of who carried it. A log the one
 * that came is placed over is renamed first where it holds such a
 * message, and the session told of it, whole arrival or not.
 */

import { execFile, spawnSync } from "node:child_process";
import {
	appendFileSync,
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { doneFileOf, handoverOf } from "../../lib/internal/carry/handover.ts";
import { PARKED_HERE, RUNS_HERE } from "../../lib/internal/carry/log-in-use.ts";
import { HOLDS_MORE, READ_THERE } from "../../lib/internal/carry/older-logs.ts";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { sessionFolderOf } from "../../lib/internal/quest/reopening/carried.ts";
import {
	currentProcessIdentity,
	type ProcessIdentity,
} from "../../lib/internal/quest/sessions/process-liveness.ts";
import {
	closeRecord,
	openRecord,
} from "../../lib/internal/quest/sessions/session-registry.ts";
import { writeParked } from "../../lib/internal/session/park.ts";
import { sessionAddress } from "../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../lib/mesh/steer.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
	removeAll,
} from "../lib/internal/carry/support/machines.ts";
import {
	leavingWith,
	linesOf,
	machineIn,
	piCarry,
	piCarrySaid,
} from "./support/carry-machines.ts";

const run = promisify(execFile);
/** `pi --session <id>` as pi's own session manager opens it. */
const PI_RESUME = join(import.meta.dirname, "fixtures", "pi-resume.mts");
const QUEST = "QEST-20261107-CARRY6";
const SESSION = "01a19111-pi-older";

const made: string[] = [];
afterEach(() => removeAll(made));

/** What a log left where it was costs, as each line and steer says it. */
const UNTIL =
	"Until such a log is renamed to end otherwise than .jsonl, once nothing uses it, pi started in its folder opens it in place of the one that came, and a carry of the session at rest may take it for the session's log.";

/** This process, as a record names the pi that runs a session. */
function thisProcess(): ProcessIdentity {
	const itsPi = currentProcessIdentity();
	if (itsPi === undefined) throw new Error("this process can't be named");
	return itsPi;
}

/**
 * A pi's record of the session in `registry`, started in `cwd`, naming
 * `process`: open, or closed as its own pi closes it on a quit.
 */
function recorded(
	registry: string,
	cwd: string,
	process: ProcessIdentity,
	stands: "open" | "quit" = "open",
): void {
	const open = openRecord({
		sessionId: SESSION,
		instanceId: "i-1",
		cwd,
		process,
		now: new Date(),
	});
	mkdirSync(registry, { recursive: true });
	writeFileSync(
		join(registry, `${SESSION}.json`),
		JSON.stringify(
			stands === "open" ? open : closeRecord(open, "quit", new Date()),
		),
	);
}

/** A process of this machine that has ended, as the record of the pi it was names it. */
function endedProcess(): ProcessIdentity {
	const { pid } = spawnSync("true");
	if (pid === 0) throw new Error("no process could be started");
	return { ...thisProcess(), pid };
}

/** A process on a machine of another name, which can't be asked after here. */
const ELSEWHERE = { ...thisProcess(), hostId: "another-desk" };

/** Why a log is left where its record names {@link ELSEWHERE}. */
const UNASKED = `its record here names a process on another-desk and this machine is ${hostname()}, so that process can't be asked after here and whether a pi here runs this session isn't known`;

/** What `pi --session <id>` opens where it is started in `cwd`, or why it opens none. */
function piOpensIn(env: NodeJS.ProcessEnv, cwd: string) {
	return run(
		"node",
		[
			"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
			PI_RESUME,
			"--session",
			SESSION,
		],
		{ env, cwd },
	).then(
		(done) => ({ file: JSON.parse(done.stdout).file as string }),
		(failed: { stderr?: string }) => ({ why: failed.stderr ?? "" }),
	);
}

/**
 * The session carried from one machine, and the machine it goes to,
 * where it once ran in `~/before` and left a log there.
 */
async function carriedToWhereItRan() {
	const cache = folder(made, "cache");
	const from = await leavingWith(made, cache, QUEST, SESSION);
	const to = machineIn(made, "arriving", cache);
	const before = join(to.home, "before");
	const sessions = join(to.home, ".pi", "agent", "sessions");
	const store = sessionFolderOf(sessions, before);
	mkdirSync(before);
	mkdirSync(store, { recursive: true });
	const older = join(store, `2026-11-01T10-00-00-000Z_${SESSION}.jsonl`);
	writeFileSync(
		older,
		`${JSON.stringify({ type: "session", id: SESSION, cwd: before })}\n`,
	);
	const carried = await piCarry(from.env, QUEST, "--to", "elsewhere-machine");
	expect(carried.code, "it left whole").toBe(0);
	const arrive = (...more: string[]) =>
		piCarrySaid(
			to.env,
			"arrive",
			QUEST,
			"--from",
			thisMachine(),
			"--session",
			SESSION,
			...more,
		);
	const tree = join(to.home, "src", "app");
	const workspaces = join(cache, "pi", "agentic-harness.pi", "quest-workspace");
	const state = (of: string) =>
		join(to.home, ".local", "state", "pi", "agentic-harness.pi", of);
	return {
		/** The done file the session's carry wrote, which the arrival reads. */
		done: doneFileOf(handoverOf(workspaces, QUEST, thisMachine()), SESSION),
		/** What the arrival's record keeps of who carried the session. */
		kept: () =>
			JSON.parse(
				readFileSync(
					join(workspaces, QUEST, "arrivals", `${SESSION}.json`),
					"utf8",
				),
			).carried,
		/** Marks the session held parked here, on the log at `sessionFile`. */
		parked: (sessionFile: string) =>
			writeParked(
				{
					session: SESSION,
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
					sessionAddress(SESSION),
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

describe("pi-carry, arriving where the session left an older log in another folder", () => {
	it("puts it aside, so pi started in that folder opens it no more and names the one that came", {
		timeout: 60_000,
	}, async () => {
		const { to, state, before, older, arrive, tree, placed, told } =
			await carriedToWhereItRan();
		// As it was left here: its pi recorded that it quit, and is gone.
		recorded(
			join(state("quest-workflow"), "sessions"),
			before,
			endedProcess(),
			"quit",
		);
		const opened = await piOpensIn(to.env, before);

		const arrived = await arrive();

		expect(opened, "before the arrival pi opens it there").toEqual({
			file: older,
		});
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			aside: [expect.stringMatching(/\.jsonl\.aside-\d{8}T\d{9}Z$/u)],
		});
		expect(await piOpensIn(to.env, before)).toEqual({
			why: `Session found in different project: ${tree}, where pi asks to fork it into ${before}\n`,
		});
		const came = await piOpensIn(to.env, tree);
		expect(
			"file" in came ? dirname(came.file) : came.why,
			"in the folder it arrived in pi opens the one placed for it",
		).toBe(placed);
		expect(arrived.stderr).toBe("");
		expect(told(), "with none left, the session is told nothing").toEqual([]);
	});

	// A pi writes its log by its path, so one renamed under it leaves a
	// log with no start under the old name. That pi answers the
	// session's address, so a steer of the log left would go to it.
	it("leaves it where this machine's record says a pi here runs the session, saying so on both streams and steering nothing", {
		timeout: 60_000,
	}, async () => {
		const { state, before, older, arrive, tree, told } =
			await carriedToWhereItRan();
		recorded(join(state("quest-workflow"), "sessions"), before, thisProcess());

		const arrived = await arrive();

		const left = `${older}: ${RUNS_HERE}`;
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			notAside: [left],
		});
		const [first, second, ...more] = arrived.stderr.split("\n");
		expect(first).toBe(
			`pi-carry: an older log of ${SESSION} is left where it was: ${left}. ${UNTIL}`,
		);
		expect(second).toMatch(
			new RegExp(
				`^pi-carry: ${SESSION} isn't steered of the older logs left, since a copy of it here may answer its address: its arrival's record names them, \\S+/arrivals/${SESSION}\\.json\\.$`,
				"u",
			),
		);
		expect(more, "nothing more on standard error").toEqual([""]);
		expect(existsSync(older), "it is left where it was").toBe(true);
		expect(told(), "the copy here would take the word").toEqual([]);
	});

	// Nothing reads an arrival's streams once its hold ends, so the
	// session that arrived is the one reader that can put it right.
	it("tells the session of a log left where no copy of it here is known to answer its address", {
		timeout: 60_000,
	}, async () => {
		const { state, before, older, arrive, told } = await carriedToWhereItRan();
		recorded(join(state("quest-workflow"), "sessions"), before, ELSEWHERE);

		const arrived = await arrive();

		const left = `${older}: ${UNASKED}`;
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(arrived.stderr).toBe(
			`pi-carry: an older log of ${SESSION} is left where it was: ${left}. ${UNTIL}\n`,
		);
		expect(told()).toEqual([
			expect.objectContaining({
				from: "machine",
				by: "pi-carry",
				text: `This session arrived here, and 1 older log of it on this machine was left where it was: ${left}. ${UNTIL} Carry on where you left off, and say so to the person where it matters to what they do next.`,
			}),
		]);
	});

	// The session arrived: what couldn't be told to it is said, and pi starts.
	it("arrives whole, saying so, where the session can't be told of the log left", {
		timeout: 60_000,
	}, async () => {
		const { state, before, older, arrive, tree } = await carriedToWhereItRan();
		recorded(join(state("quest-workflow"), "sessions"), before, ELSEWHERE);
		// A plain file where the steer inboxes would be made.
		writeFileSync(state("steer"), "no folder");

		const arrived = await arrive();

		expect(arrived.code, "it arrived whole").toBe(0);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			notAside: [`${older}: ${UNASKED}`],
		});
		expect(arrived.stderr).toContain(
			"pi-carry: couldn't tell the session of the older logs left: ",
		);
		expect(existsSync(older), "it is left where it was").toBe(true);
	});

	// A realm unseen may keep the record of a pi that runs it.
	it("leaves it where the realms this machine keeps records for can't be listed, saying why", {
		timeout: 60_000,
	}, async () => {
		const { state, older, arrive, tree } = await carriedToWhereItRan();
		mkdirSync(dirname(state("realms")), { recursive: true });
		writeFileSync(state("realms"), "no folder");

		const arrived = await arrive();

		expect(arrived.code, "it arrived whole").toBe(0);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			notAside: [
				expect.stringMatching(
					/\.jsonl: the realms this machine keeps records for couldn't all be named \(the realms at .+\/realms can't be looked at: ENOTDIR: .+\), so whether a pi here runs this session isn't known$/u,
				),
			],
		});
		expect(existsSync(older), "it is left where it was").toBe(true);
	});

	// pi's store is the machine's, and each realm keeps its own records:
	// the log may be open in a pi of another realm than the arrival's.
	it("leaves it where another realm's record on this machine says a pi here runs the session", {
		timeout: 60_000,
	}, async () => {
		const { state, before, older, arrive, tree } = await carriedToWhereItRan();
		recorded(
			join(state("realms"), "other", "quest-workflow", "sessions"),
			before,
			thisProcess(),
		);

		const arrived = await arrive();

		expect(arrived.code, "it arrived whole").toBe(0);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			notAside: [`${older}: ${RUNS_HERE}`],
		});
		expect(existsSync(older), "it is left where it was").toBe(true);
	});

	// Its holder starts it again by its log's path, and would start an
	// empty session where that path held no file; and starts it on a
	// steer, so one of the log left would wake it on that very log.
	// A steer of who carried it goes to the same address: the copy here
	// would read it as its own carry, and a parked one wake for it.
	it("tells the session nothing of who carried it either where a copy of it here is held parked, saying so", {
		timeout: 60_000,
	}, async () => {
		const { parked, older, arrive, told } = await carriedToWhereItRan();
		parked(older);

		const arrived = await arrive(
			"--by",
			"Z9Y8X7",
			"--why",
			"its camera work\nneeds the Mac",
		);

		expect(arrived.code, "it arrived whole").toBe(0);
		expect(told(), "its holder would start it on the log left").toEqual([]);
		const said = new RegExp(
			`^pi-carry: ${SESSION} isn't steered of who carried it, since a copy of it here may answer its address and would take that word as its own: it was carried by Z9Y8X7, for its camera work needs the Mac, as its arrival's record keeps, (\\S+/arrivals/${SESSION}\\.json)\\.$`,
			"mu",
		).exec(arrived.stderr);
		// Standard error dies with the hold that ran this: the record is
		// where who carried it, and why, can still be read.
		expect(JSON.parse(readFileSync(said?.[1] ?? "", "utf8")).carried).toEqual({
			by: "Z9Y8X7",
			why: "its camera work\nneeds the Mac",
			steer: "withheld",
		});
	});

	// No other log of it was found here, so no copy a holder wakes is
	// known to be on one: the word of who carried it is given.
	it("tells the session who carried it where it is held parked and no other log of it is found", {
		timeout: 60_000,
	}, async () => {
		const { parked, kept, older, arrive, told } = await carriedToWhereItRan();
		rmSync(older);
		parked(older);

		const arrived = await arrive("--by", "Z9Y8X7", "--why", "its camera work");

		expect(arrived.code, "it arrived whole").toBe(0);
		expect(arrived.stderr).toBe("");
		expect(told().map((steer) => steer.text)).toEqual([
			expect.stringMatching(
				/^This session was carried here from \S+ by Z9Y8X7, for its camera work\. /u,
			),
		]);
		expect(kept()).toEqual({
			by: "Z9Y8X7",
			why: "its camera work",
			steer: "given",
		});
	});

	// An arrival that placed no log asked nothing of what uses the
	// session's logs, so it looks before it steers: the copy held parked
	// here would be woken, on the log it has, for a carry it never made.
	it("keeps who carried it from a copy held parked here where the arrival placed no log and so never looked", {
		timeout: 60_000,
	}, async () => {
		const { parked, kept, done, older, arrive, told } =
			await carriedToWhereItRan();
		const { sessionFile: _none, ...handover } = JSON.parse(
			readFileSync(done, "utf8"),
		);
		writeFileSync(done, JSON.stringify(handover));
		parked(older);

		const arrived = await arrive("--by", "Z9Y8X7", "--why", "its camera work");

		expect(arrived.code, "it arrived whole").toBe(0);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [],
		});
		expect(told(), "the copy held parked would take it").toEqual([]);
		expect(arrived.stderr).toContain(
			`pi-carry: ${SESSION} isn't steered of who carried it, since a copy of it here may answer its address`,
		);
		expect(kept()).toEqual({
			by: "Z9Y8X7",
			why: "its camera work",
			steer: "withheld",
		});
	});

	// A place that couldn't be looked at may hold the log the copy here
	// is on. Root lists any folder, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"keeps who carried it from a copy held parked here where a place couldn't be looked at, saying both",
		{ timeout: 60_000 },
		async () => {
			const { parked, kept, older, arrive, told } = await carriedToWhereItRan();
			const shut = join(dirname(dirname(older)), "--shut--");
			mkdirSync(shut, { mode: 0o000 });
			rmSync(older);
			parked(older);

			try {
				const arrived = await arrive(
					"--by",
					"Z9Y8X7",
					"--why",
					"its camera work",
				);

				expect(arrived.code, "it arrived whole").toBe(0);
				expect(told(), "the copy held parked would take it").toEqual([]);
				expect(arrived.stderr).toContain(
					`pi-carry: ${SESSION} isn't steered of the places that couldn't be looked at, since a copy of it here may answer its address`,
				);
				expect(arrived.stderr).toContain(
					`pi-carry: ${SESSION} isn't steered of who carried it, since`,
				);
				expect(kept()).toMatchObject({ steer: "withheld" });
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(shut, 0o700);
			}
		},
	);

	// An arrival that isn't whole starts no pi here and steers nothing:
	// its record says so, where it would else read as a word given.
	it("records that who carried it was steered to nobody where the arrival didn't come whole", {
		timeout: 60_000,
	}, async () => {
		const { kept, arrive, tree, told } = await carriedToWhereItRan();
		// Another repository where its tree would go: that tree is refused.
		await cloneAt(await bareOrigin(made), tree);

		const arrived = await arrive("--by", "Z9Y8X7", "--why", "its camera work");

		expect(arrived.code, "it didn't arrive whole").toBe(1);
		expect(told()).toEqual([]);
		expect(kept()).toEqual({
			by: "Z9Y8X7",
			why: "its camera work",
			steer: "none",
		});
	});

	// What the person took here while the session was away is in no
	// copy that came: put aside unsaid, nothing would say where it went.
	it("leaves a log that holds a message the one that came doesn't, telling the session", {
		timeout: 60_000,
	}, async () => {
		const { older, arrive, tree, told } = await carriedToWhereItRan();
		appendFileSync(
			older,
			`${JSON.stringify({
				type: "message",
				id: "a1b2c3d4",
				timestamp: new Date(Date.now() + 60_000).toISOString(),
				message: { role: "user", content: "one more thing" },
			})}\n`,
		);

		const arrived = await arrive();

		const left = `${older}: ${HOLDS_MORE}`;
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			notAside: [left],
		});
		expect(arrived.stderr).toBe(
			`pi-carry: an older log of ${SESSION} is left where it was: ${left}. ${UNTIL}\n`,
		);
		expect(told().map((steer) => steer.text)).toEqual([
			expect.stringContaining(`was left where it was: ${left}. `),
		]);
	});

	// A folder that can't be listed may hold the log pi opens first. It
	// is no log left, so it is said apart, with what puts a place right.
	// Root lists any folder, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"says a folder of pi's store it couldn't list apart from the logs left, on both streams and to the session",
		{ timeout: 60_000 },
		async () => {
			const { older, arrive, tree, told } = await carriedToWhereItRan();
			const shut = join(dirname(dirname(older)), "--shut--");
			mkdirSync(shut, { mode: 0o000 });

			try {
				const arrived = await arrive();

				const unseen = new RegExp(
					`^${shut}: this folder of pi's store couldn't be listed \\(EACCES: .+\\), so whether it holds an older log of the session isn't known$`,
					"u",
				);
				expect(arrived.code, "it arrived whole").toBe(0);
				expect(linesOf(arrived.stdout).at(-1)).toEqual({
					kind: "sessions",
					sessions: [{ id: SESSION, cwd: tree }],
					aside: [expect.stringContaining(`${older}.aside-`)],
					unseen: [expect.stringMatching(unseen)],
				});
				expect(arrived.stderr).toMatch(
					new RegExp(
						`^pi-carry: a place in pi's store couldn't be looked at for an older log of ${SESSION}: ${shut}: .+ isn't known\\. An older log there is one pi started in its folder opens in place of the one that came: .+\\n$`,
						"u",
					),
				);
				expect(told().map((steer) => steer.text)).toEqual([
					expect.stringMatching(
						/^This session arrived here, and 1 place in pi's store here couldn't be looked at: /u,
					),
				]);
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(shut, 0o700);
			}
		},
	);

	// With no copy here to take it, the word of who carried it goes.
	it("tells the session who carried it where a log is left and no copy of it here is known to answer", {
		timeout: 60_000,
	}, async () => {
		const { state, before, kept, arrive, told } = await carriedToWhereItRan();
		recorded(join(state("quest-workflow"), "sessions"), before, ELSEWHERE);

		const arrived = await arrive("--by", "Z9Y8X7", "--why", "its camera work");

		expect(arrived.code, "it arrived whole").toBe(0);
		// Two written in one millisecond are read in no order of their own.
		const texts = told()
			.map((steer) => steer.text)
			.sort();
		expect(texts).toHaveLength(2);
		expect(texts[0]).toMatch(/^This session arrived here, and 1 older log /u);
		expect(texts[1]).toMatch(
			/^This session was carried here from \S+ by Z9Y8X7, for its camera work\. /u,
		);
		expect(kept()).toMatchObject({ steer: "given" });
	});

	/** A message's line, as pi writes one a person typed. */
	const typed = `${JSON.stringify({
		type: "message",
		id: "a1b2c3d4",
		timestamp: "2026-11-07T09:00:00.000Z",
		message: { role: "user", content: "one more thing" },
	})}\n`;

	/**
	 * The session arrived once already, so its log stands where the one
	 * that comes is placed, and took a message there since: answers that
	 * log, and what the arrival says of one renamed before it is written.
	 * Where its tree is `refused`, another repository stands where that
	 * would go, so each arrival places its log for the quest's scratch
	 * and none is whole.
	 */
	async function cameBackToItsLog(refused = false) {
		const there = await carriedToWhereItRan();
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
		appendFileSync(log, typed);
		const renamed = new RegExp(
			`^pi-carry: the log of ${SESSION} that stood where the one that came was placed held a message it doesn't, so it was renamed first: (${log}\\.aside-\\d{8}T\\d{9}Z)\\. ${READ_THERE}$`,
			"mu",
		);
		const steered = (before: string) =>
			`This session arrived here, and the log of it that stood where this one was placed held a message this one doesn't, so it was renamed before this one was written: ${before}. ${READ_THERE} Carry on where you left off, and say so to the person where it matters to what they do next.`;
		return { ...there, log, renamed, steered };
	}

	// A session that comes back to the folder it ran in is placed under
	// the name its log there has: what that log took here meanwhile
	// would be gone with the write.
	it("renames the log the one that came is placed over where it holds a message that one doesn't, saying so on both streams and to the session", {
		timeout: 90_000,
	}, async () => {
		const { arrive, tree, told, log, renamed, steered } =
			await cameBackToItsLog();

		const arrived = await arrive();

		const before = renamed.exec(arrived.stderr)?.[1] ?? "";
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(arrived.stderr.split("\n")).toHaveLength(2);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			before,
		});
		expect(readFileSync(before, "utf8")).toContain("one more thing");
		expect(readFileSync(log, "utf8"), "the one that came").not.toContain(
			"one more thing",
		);
		expect(told().map((steer) => steer.text)).toEqual([steered(before)]);
	});

	// Its holder starts it by its log's path, which is the one that
	// came by now: no copy woken is on another log, so it is told.
	it("tells the session of the log renamed first though it is held parked here, where no other log of it is left", {
		timeout: 90_000,
	}, async () => {
		const { parked, arrive, told, log, renamed, steered } =
			await cameBackToItsLog();
		parked(log);

		const arrived = await arrive();

		const before = renamed.exec(arrived.stderr)?.[1] ?? "";
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(arrived.stderr).not.toContain("isn't steered of");
		expect(told().map((steer) => steer.text)).toEqual([steered(before)]);
	});

	// An arrival that isn't whole starts no pi, and the one after finds
	// the copy this one placed where the renamed log stood: nothing
	// would ever say where the person's turns went.
	it("tells the session of the log renamed first though the arrival didn't come whole, once, however many follow", {
		timeout: 120_000,
	}, async () => {
		const { arrive, told, renamed, steered } = await cameBackToItsLog(true);

		const refused = await arrive();
		const again = await arrive();

		const before = renamed.exec(refused.stderr)?.[1] ?? "";
		expect(refused.code, "it didn't arrive whole").toBe(1);
		expect(again.code, "nor the one after").toBe(1);
		expect(again.stderr, "which renamed none").not.toContain("renamed first");
		expect(told().map((steer) => steer.text)).toEqual([steered(before)]);
	});

	it("leaves it where this machine's marker says the session is held parked, steering nothing", {
		timeout: 60_000,
	}, async () => {
		const { parked, older, arrive, tree, told } = await carriedToWhereItRan();
		parked(older);

		const arrived = await arrive();

		expect(arrived.code, "it arrived whole").toBe(0);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			notAside: [`${older}: ${PARKED_HERE}`],
		});
		expect(existsSync(older), "it is left where it was").toBe(true);
		expect(arrived.stderr).toContain(
			`pi-carry: ${SESSION} isn't steered of the older logs left, since a copy of it here may answer its address`,
		);
		expect(told(), "its holder would start it on the log left").toEqual([]);
	});
});
