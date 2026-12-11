/**
 * pi-carry: the harness's half of carrying a quest from one of the
 * person's machines to another (`mycelium carry <quest> --to <machine>`
 * is the other half). Node runs it as it stands, stripping the types,
 * and it prints one JSON line for each thing it does:
 *
 *   node scripts/pi-carry.ts <quest> --to <machine>
 *   node scripts/pi-carry.ts arrive <quest> --from <machine> --session <id>
 *       [--by <address>|node@<machine> --why <reason>]
 *   node scripts/pi-carry.ts where <quest> --from <machine> --session <id>
 *   node scripts/pi-carry.ts fence <quest> --from <machine> --session <id>
 *   node scripts/pi-carry.ts settle <quest> --session <id>
 *   node scripts/pi-carry.ts begins --session <id>
 *   node scripts/pi-carry.ts takes
 *
 * The first, run on the machine the quest leaves once its steered
 * sessions have carried their own, carries the rest into the quest's
 * handover: the sessions no pi runs and the trees no session holds
 * (lib/internal/carry/rest.ts). It ends with `{"kind": "done", "files"}`,
 * having appended how long each done file's carry took, whole or failed,
 * to mycelium's timings log (lib/internal/carry/timings.ts).
 *
 * The second, run on the machine it goes to, waits for one session's
 * done file, puts its trees in place and places its file for
 * `pi --session <id>` (lib/internal/carry/arrive.ts), ending with
 * `{"kind": "sessions", "sessions", "fence"}`, the fence naming what the
 * session ran under for the node to start it under again. A whole
 * arrival's line names under `aside` each older log of the session it
 * renamed so pi opens only the one placed, under `notAside` each it
 * left, with why, and under `unseen` each place in pi's store it
 * couldn't look at for one (lib/internal/carry/older-logs.ts), each of
 * which it says on stderr too; and any arrival's line names under
 * `before` the log the one that came was placed over, where that one
 * held a message it doesn't, or couldn't be held against it, and so
 * was kept under another name first, or where it lies if the log that
 * came then couldn't be placed and it couldn't be left as it was. One
 * no session is steered of is carried on in the arrival's record
 * under `untold`, from each arrival to the next, and written there
 * before any steer is, so an arrival that ends between the two has
 * it told twice rather than never; once a steer names it, the record
 * keeps it under `told`. It adds the
 * quest's carried notes this machine's memory lacks, and appends how
 * long each step took, whole or failed, to mycelium's timings log
 * (lib/internal/carry/timings.ts). Given `--by` and `--why`, which
 * the mycelium node passes only for a carry an orchestrator ordered,
 * one the session asked of itself (the address it goes by), or one the node
 * of the machine it left chose (`node@<that machine>`), it
 * then tells the session, by a steer from this machine's pi-carry, who
 * carried it and why (lib/internal/carry/ordered.ts), so it never takes
 * the carry for its person's. Where it doesn't come whole it leaves why,
 * the files it lacked and what a hand types to try it again, in the
 * handover as `<session>.arrival.json`
 * (lib/internal/carry/arrival-record.ts); on a worker it also puts in
 * the quest's outbox, which its node takes home, that it is under way
 * and then how it ended, whole or not, for the window the session left
 * (lib/internal/carry/arrival-home.ts). It exits 1 when a tree was refused,
 * the done file never came or it was stopped while waiting for it, so
 * `pi-carry arrive ... && exec pi --session <id>` starts nothing half
 * arrived.
 *
 * The third, run once the second has gone through, prints the folder
 * the session arrived in and nothing else, for the shell to enter before
 * it starts pi there: its own folder where a tree it brought holds it,
 * else its quest's scratch. It exits 1, printing nothing but a failed
 * line on stderr, when no done file names a session to arrive.
 *
 * The fourth prints what to set `PI_SANDBOX` to for the session to start
 * under the fence it ran under (`fence`, `strict`, or `off` for none),
 * or nothing when an older harness carried it without saying, since the
 * node's shell starts pi and can't read JSON (KP0L6A [ce41f2b6]). It
 * exits 1 as the third does.
 *
 * The fifth, run on the machine a session left once its arrival is
 * confirmed and its carry has passed the Carried day, lets go of each
 * worktree its done file names that holds only what went
 * (lib/internal/carry/settle.ts), ending with `{"kind": "settled"}`.
 * It exits 1, letting none go, when any holds work the carry lacks or
 * something live here stands in one, or a pi runs the session here
 * again (KP0L6A [e034b3f1], [893e1f9f]).
 *
 * The sixth, asked by a room's launcher as it starts a session again
 * by its id, prints the folder that session's record says it runs in
 * and nothing else, where the record lies as a carry laid it: beneath
 * pi's sessions folder, in the folder pi keeps for where it arrived
 * (lib/internal/carry/begins.ts). The launcher begins there and names
 * that folder, as it did at the arrival. It prints nothing, and exits
 * 0, where a plain start reads what there is. Where a record of the
 * session lies beneath that folder and no one folder can be told, it
 * prints `{"kind": "failed", "why"}` and exits 65: a plain start
 * misses that record, and the line says why. A launcher takes an
 * answer only at exit 0, as one line that is a whole path, and starts
 * as it always did on anything else.
 *
 * The seventh prints one line saying what this pi-carry's arrival
 * takes on the machine it is run on, and nothing else
 * (lib/internal/carry/arrival-takes.ts). Whoever lays a pi-carry on a
 * room writes that line into the room's declaration, so a machine a
 * session would leave for the room is told, while the session still
 * runs, whether a tree bound for the room's shared trees is made
 * there. It reads none of the person's state.
 *
 * Each exits 64 when it was asked wrongly. `--help` says how to ask it,
 * on stdout, before any of the person's state is read.
 */

import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type Exec, spawnExec } from "../lib/core/exec/index.ts";
import { stoppedBySignals } from "../lib/core/exec/stopped-by-signals.ts";
import {
	parseQuestWorkflowConfig,
	QUEST_WORKFLOW_SLUG,
	resolveQuestsRoot,
} from "../lib/core/quest/config.ts";
import { createTreeMemory } from "../lib/core/work/memory.ts";
import { onRoom } from "../lib/internal/away/room.ts";
import {
	type AboveTold,
	readFromCopies,
	tellOfAbove,
} from "../lib/internal/carry/above-copied.ts";
import {
	sayArrivalHome,
	sayArriving,
} from "../lib/internal/carry/arrival-home.ts";
import {
	arrivalRecordOf,
	type CarriedSteer,
	leaveArrival,
	recordArrival,
	recordKeptFirst,
	tellOfKept,
	triedAgainBy,
	untoldOf,
} from "../lib/internal/carry/arrival-record.ts";
import { takesSaid } from "../lib/internal/carry/arrival-takes.ts";
import { arrive, arrivedIn, lackingOf } from "../lib/internal/carry/arrive.ts";
import { arrivingHere } from "../lib/internal/carry/arriving-here.ts";
import { beginsOf } from "../lib/internal/carry/begins.ts";
import { sandboxAsking } from "../lib/internal/carry/fence.ts";
import { gitInEnglish } from "../lib/internal/carry/git-english.ts";
import {
	doneFileOf,
	handoverOf,
	readHandover,
} from "../lib/internal/carry/handover.ts";
import {
	ASKED_WRONGLY,
	asksForHelp,
	CARRY_HELP,
	NO_BEGINNING,
} from "../lib/internal/carry/help.ts";
import {
	keepingLooks,
	logInUseAmong,
	onAnotherLog,
} from "../lib/internal/carry/log-in-use.ts";
import { messageOf } from "../lib/internal/carry/message.ts";
import { keepingHolds, takeNotes } from "../lib/internal/carry/notes.ts";
import {
	keptFirst,
	READ_THERE,
	tellLeft,
	UNTIL_RENAMED,
	UNTIL_SEEN,
} from "../lib/internal/carry/older-logs.ts";
import { carriedBy, tellCarried } from "../lib/internal/carry/ordered.ts";
import {
	questHere,
	runsAgain,
	runsHere,
} from "../lib/internal/carry/quest-here.ts";
import { carryRest } from "../lib/internal/carry/rest.ts";
import { roomLeftFor } from "../lib/internal/carry/room-git.ts";
import {
	holderIn,
	type ProcessCwd,
	processCwds,
	settle,
} from "../lib/internal/carry/settle.ts";
import {
	type Act,
	keepTiming,
	type Timed,
} from "../lib/internal/carry/timings.ts";
import {
	getSection,
	loadPackageConfig,
} from "../lib/internal/config/loader.ts";
import { isMachineName, thisMachine } from "../lib/internal/machine/machine.ts";
import {
	dataDir,
	everyRealmsDir,
	roomShared,
	sessionsDir,
	whyRealmsUnlisted,
} from "../lib/internal/paths.ts";
import { isId } from "../lib/internal/quest/creation/id.ts";
import { sessionRegistryDir } from "../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../lib/internal/quest/workspace/workspace-root.ts";
import { isParked } from "../lib/internal/session/park.ts";
import { treeRecordDir } from "../lib/internal/work-records.ts";
import { logHeld } from "../lib/memory/held-log.ts";
import { memoryDbPath, openMemoryStore } from "../lib/memory/index.ts";
import { oneLine } from "../lib/mesh/one-line.ts";
import { steerRoot } from "../lib/mesh/steer-root.ts";
import { nodeMachine } from "../lib/mesh/steer-who.ts";

/** A session's id as a done file's name may hold it. */
const SESSION_ID = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

function say(line: object): void {
	process.stdout.write(`${JSON.stringify(line)}\n`);
}

function refuse(why: string): never {
	say({ kind: "failed", why });
	process.exit(ASKED_WRONGLY);
}

/**
 * Appends `act`'s line to the timings log, saying one line on stderr
 * where it couldn't, since the carry goes on either way.
 */
function logTiming(act: Act, timed: Timed): undefined {
	return keepTiming("pi-carry", act, timed);
}

/** This machine's quests, where a session's own pi reads them. */
async function questsRoot(): Promise<string> {
	const config = await loadPackageConfig();
	const section = config.ok
		? getSection(config.config, QUEST_WORKFLOW_SLUG, parseQuestWorkflowConfig)
		: { value: {} };
	return resolveQuestsRoot(section.value, dataDir("quest-workflow"));
}

if (asksForHelp(process.argv.slice(2))) {
	process.stdout.write(CARRY_HELP);
	process.exit(0);
}

const { values, positionals } = (() => {
	try {
		return parseArgs({
			args: process.argv.slice(2),
			allowPositionals: true,
			options: {
				to: { type: "string" },
				from: { type: "string" },
				session: { type: "string" },
				by: { type: "string" },
				why: { type: "string" },
			},
		});
	} catch (error) {
		return refuse(messageOf(error));
	}
})();

if (positionals[0] === "takes") {
	const more = Object.values(values).some((word) => word !== undefined);
	if (positionals.length > 1 || more) refuse("Say it alone: pi-carry takes.");
	process.stdout.write(`${takesSaid()}\n`);
	process.exit(0);
}

if (positionals[0] === "begins") {
	const { session, to, from, by, why } = values;
	const more = [to, from, by, why].some((word) => word !== undefined);
	if (
		positionals.length > 1 ||
		more ||
		session === undefined ||
		!SESSION_ID.test(session)
	) {
		refuse(
			"Say which session's start made again it is, alone: pi-carry begins --session <id>.",
		);
	}
	const begins = beginsOf(sessionsDir(homedir()), session);
	if (begins === undefined) process.exit(0);
	if ("why" in begins) {
		console.log(
			JSON.stringify({
				kind: "failed",
				why: `No start made again is led to ${session}: ${begins.why}.`,
			}),
		);
		process.exit(NO_BEGINNING);
	}
	process.stdout.write(`${begins.folder}\n`);
	process.exit(0);
}

const settling = positionals[0] === "settle";
const arriving =
	positionals[0] === "arrive" ||
	positionals[0] === "where" ||
	positionals[0] === "fence";
const quest = arriving || settling ? positionals[1] : positionals[0];
if (
	quest === undefined ||
	!isId(quest) ||
	positionals.length > (arriving || settling ? 2 : 1)
) {
	refuse(
		"Say which quest: pi-carry <quest> --to <machine>, pi-carry arrive (or where, or fence) <quest> --from <machine> --session <id>, or pi-carry settle <quest> --session <id>.",
	);
}

// git says why in English whatever this machine's language; nothing else.
// Each command runs in a group of its own, out of reach of a Ctrl-C or a
// SIGTERM sent to this script, so its stop is passed on: otherwise a
// killed arrival's clone runs on into a folder nobody takes out. Each
// command then ends aborted, and the carry refuses and cleans up as it
// does for any failed git, a settle's tree removal stopped part-way too.
const signal = stoppedBySignals();
const exec: Exec = gitInEnglish(
	spawnExec({ env: { LC_ALL: "C" }, signal }),
	spawnExec({ signal }),
);
const home = homedir();
const workspaces = questWorkspacesRoot();

if (settling) {
	const { session } = values;
	if (session === undefined || !SESSION_ID.test(session)) {
		refuse("Say which session's old place to let go, with --session.");
	}
	let cwds: Promise<ProcessCwd[]> | undefined;
	const settled = await settle({
		exec,
		from: handoverOf(workspaces, quest, thisMachine()),
		session,
		home,
		runsHere: runsAgain(sessionRegistryDir(), session),
		holderOf: (folder) =>
			holderIn(folder, {
				brokerHolds: async (tree) =>
					(await createTreeMemory(treeRecordDir()).otherHolders(tree)).length,
				// Read once a settle, since lsof on a Mac takes about a second.
				cwds: () => {
					cwds ??= processCwds(exec);
					return cwds;
				},
				self: process.pid,
			}),
		forget: (folder) => createTreeMemory(treeRecordDir()).forget(folder),
		say,
		room: roomShared(),
	});
	process.exit(settled ? 0 : 1);
}

if (arriving) {
	const { from, session, by, why } = values;
	if (!isMachineName(from))
		refuse("Say which machine it comes from, with --from.");
	if (session === undefined || !SESSION_ID.test(session)) {
		refuse("Say which session arrives, with --session.");
	}
	const ordered = by !== undefined || why !== undefined;
	const carrier = by === undefined ? undefined : carriedBy(by, from);
	if (carrier === undefined && nodeMachine(by ?? "") !== undefined) {
		refuse(
			`--by ${by} names a node other than node@${from}, as written: only the node of the machine it left, by the name it goes by, chooses to carry a session from there.`,
		);
	}
	if (
		ordered &&
		(carrier === undefined || why === undefined || why.trim() === "")
	) {
		refuse(
			"Say who carried it and why together, with --by <the address of the orchestrator that ordered it, or the session's own where it asked the carry itself> or --by node@<the machine it left>, and --why <reason>, or neither.",
		);
	}
	const handover = handoverOf(workspaces, quest, from);
	const scratch = join(workspaces, quest);
	const noDoneFile = (): never => {
		process.stderr.write(
			`${JSON.stringify({ kind: "failed", why: `No done file in ${handover} names session ${session} to arrive.` })}\n`,
		);
		process.exit(1);
	};
	if (positionals[0] === "where") {
		const folder = arrivedIn(handover, session, home, scratch);
		if (folder === undefined) noDoneFile();
		process.stdout.write(`${folder}\n`);
		process.exit(0);
	}
	if (positionals[0] === "fence") {
		const done = readHandover(doneFileOf(handover, session));
		if (done?.sessionFile === undefined) noDoneFile();
		if (done?.fence !== undefined) {
			process.stdout.write(`${sandboxAsking(done.fence)}\n`);
		}
		process.exit(0);
	}
	// Why the READMEs above its quest weren't laid, kept in its record.
	let unlaid: string | undefined;
	// The room, whether a pi here runs the session, and the telling of
	// its trees as its lines are said: made where a test holds each.
	const here = arrivingHere({
		session,
		registry: sessionRegistryDir(),
		steers: steerRoot(),
		records: treeRecordDir(),
		room: roomShared(),
		say,
		warn: (line) => process.stderr.write(`pi-carry: ${line}\n`),
	});
	const { said } = here;
	const sayKept = here.arriving.say;
	// On a worker, home is told this arrival is under way before it is
	// told how it ended: one started again for the same carry would
	// otherwise be given up on at home for the first one's end.
	if (onRoom()) {
		try {
			sayArriving(scratch, session, new Date().toISOString());
		} catch (error) {
			process.stderr.write(
				`pi-carry: couldn't say home that this arrival is under way: ${messageOf(error)}\n`,
			);
		}
	}
	// Whether a copy of the session here answers its address, or may, as
	// any look at what holds its logs said. pi's store is the machine's,
	// so every realm's records are asked.
	const looks = keepingLooks((one) =>
		logInUseAmong(
			one,
			everyRealmsDir("state", "quest-workflow").map((of) =>
				join(of, "sessions"),
			),
			whyRealmsUnlisted("state"),
		),
	);
	// The logs earlier arrivals kept before a copy was written over them
	// and told nobody of: read before this arrival's record replaces
	// the one that names them.
	const carriedOn = untoldOf(scratch, session, sessionsDir(home));
	const whole = await arrive({
		exec,
		from: handover,
		session,
		home,
		scratch,
		sessions: sessionsDir(home),
		...here.arriving,
		// A machine with the person's desk holds its own quests, and takes
		// no README from a done file a room wrote.
		...(onRoom() ? { aboveInto: workspaces } : {}),
		aboveLeft: (why) => {
			unlaid = why;
			process.stderr.write(`pi-carry: ${why}\n`);
		},
		wantsLeft: (why) => {
			process.stderr.write(`pi-carry: ${why}\n`);
		},
		clock: {
			now: () => Date.now(),
			sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
		},
		signal,
		inUse: looks.inUse,
		// Written down at once, as untold (recordKeptFirst says why).
		kept: (at) => {
			try {
				recordKeptFirst(
					scratch,
					session,
					{ at: new Date().toISOString(), from, said },
					carriedOn,
					at,
				);
			} catch (error) {
				// The arrival goes on, and records it again as it ends.
				process.stderr.write(
					`pi-carry: couldn't record the log kept first at once, ${oneLine(at)}: ${messageOf(error)}\n`,
				);
			}
		},
		timed: (timed) =>
			logTiming(
				{ act: "arrive", subject: session, from: thisMachine(), to: from },
				timed,
			),
		takeNotes: async (carried, notes) => {
			const store = await openMemoryStore(await memoryDbPath());
			const { judging, holds } = keepingHolds();
			try {
				return await takeNotes(store, carried, notes, judging);
			} finally {
				await store.close();
				await logHeld(holds);
			}
		},
	}).catch((error: unknown) => {
		sayKept({
			kind: "failed",
			why: `Arriving failed: ${messageOf(error)}`,
		});
		return false;
	});
	// A log left where it was is the one a start in its folder opens, and
	// nothing here looks at it again, so each is said where the other
	// things that didn't go are said, with what puts it right.
	const leftWhere: string[] = [];
	// A place that couldn't be looked at is no log left, and is put
	// right otherwise, so it is said apart.
	const unseen: string[] = [];
	// The log the one that came was placed over, where it held more.
	let before: string | undefined;
	for (const line of said) {
		if (line.kind !== "sessions") continue;
		if (line.before !== undefined) {
			before = line.before;
			process.stderr.write(
				`pi-carry: for ${session}, ${keptFirst(1)}: ${oneLine(before)}. ${READ_THERE}\n`,
			);
		}
		for (const left of line.notAside ?? []) {
			leftWhere.push(left);
			process.stderr.write(
				`pi-carry: an older log of ${session} is left where it was: ${oneLine(left)}. ${UNTIL_RENAMED}\n`,
			);
		}
		for (const place of line.unseen ?? []) {
			unseen.push(place);
			process.stderr.write(
				`pi-carry: a place in pi's store couldn't be looked at for an older log of ${session}: ${oneLine(place)}. ${UNTIL_SEEN}\n`,
			);
		}
	}
	// Whether a copy of the session here answers its address, or may: it
	// would take a steer in place of the one that came, and a kept one's
	// holder would start it for that steer. An arrival that looked at
	// none of its logs, as one that placed none does, looks now; one
	// that didn't end whole steers nothing but of a log kept before a
	// copy that came was written over it, by itself or an arrival
	// before it, so short of that it asks nothing. Only a copy that
	// may be on another log than the one that came is kept from a
	// steer (onAnotherLog says which).
	const kept = [
		...new Set([...carriedOn, ...(before === undefined ? [] : [before])]),
	];
	const looked = looks.looked();
	const answered = (whole || kept.length > 0) && looks.answered(session);
	const onAnother = onAnotherLog({
		answered,
		runs: looks.runs(),
		looked,
		whole,
		left: leftWhere.length,
		unseen: unseen.length,
	});
	const carriedAs =
		carrier === undefined || why === undefined
			? undefined
			: { by: carrier, why: why.trim() };
	// A held start's output dies with its hold, so what it said is kept;
	// a record that can't be written never stops the session starting.
	const at = new Date().toISOString();
	// One that isn't whole starts no pi, so each word of it says what a
	// hand types to try it again.
	const again = whole ? undefined : triedAgainBy(quest, from, session);
	const ended = { at, whole, said, ...(again ? { again } : {}) };
	// Whether a pi starts here for the quests above to lead: only for a
	// whole arrival that placed a session's log, never for trees alone.
	const led =
		whole &&
		said.some((line) => line.kind === "sessions" && line.sessions.length > 0);
	// The quests above whose README it reads from a carried copy, since
	// this machine's quests hold none (above-copied.ts): on a room, where
	// copies are laid, walked from the root its own pi reads them in.
	const copied =
		led && onRoom()
			? readFromCopies(await questsRoot(), workspaces, quest)
			: [];
	if (copied.length > 0) {
		process.stderr.write(
			`pi-carry: ${session} reads the README of each of ${copied.join(", ")} from a copy a carry brought, since this machine's quests hold none; sharing each with ${thisMachine()} by name cures it.\n`,
		);
	}
	// What became of each steer of the READMEs above, once it is told.
	let above: AboveTold = { failed: [] };
	// What it kept first is written with it: as untold, for the next
	// arrival to carry on, or as told, where this one's steer named it.
	const recorded = (
		steer: CarriedSteer,
		as: "untold" | "told",
	): string | undefined => {
		try {
			recordArrival(scratch, session, {
				...ended,
				from,
				...(kept.length === 0 ? {} : { [as]: kept }),
				...(unlaid === undefined ? {} : { unlaid }),
				...(copied.length === 0 ? {} : { copied }),
				...(above.unlaidSteer === undefined
					? {}
					: { unlaidSteer: above.unlaidSteer }),
				...(above.copiedSteer === undefined
					? {}
					: { copiedSteer: above.copiedSteer }),
				...(carriedAs === undefined
					? {}
					: { carried: { ...carriedAs, steer } }),
			});
			return arrivalRecordOf(scratch, session);
		} catch (error) {
			process.stderr.write(
				`pi-carry: couldn't record this arrival: ${messageOf(error)}\n`,
			);
			return undefined;
		}
	};
	const carriedSteer = !whole ? "none" : onAnother ? "withheld" : "given";
	// Written as untold before any steer is, and as told only after
	// (tellOfKept says why).
	let keptAs: "untold" | "told" = "untold";
	// Where its record lies, once one was written.
	let record: string | undefined;
	// Nothing reads these streams once the hold that ran this ends, so
	// the session that arrived is told too: it alone can put one right.
	// A copy of it here that answers its address would take that word in
	// its place, and a kept one's holder would start it on the log left;
	// one that can only be on the log that came is told. An arrival that
	// didn't end whole starts no pi here, so it tells only of the logs
	// kept first, which no later arrival finds again.
	// What a steer would tell it of, as a line that it wasn't told says.
	const what = [
		...(whole && leftWhere.length > 0 ? ["the older logs left"] : []),
		...(whole && unseen.length > 0
			? ["the places that couldn't be looked at"]
			: []),
		...(kept.length === 0
			? []
			: ["the logs kept before a copy was written over them"]),
		...(whole && unlaid !== undefined
			? ["the READMEs of the quests above its own that weren't laid"]
			: []),
		...(copied.length === 0
			? []
			: ["the READMEs above its own that it reads from carried copies"]),
	].join(" and ");
	const tell = (): void => {
		// First, since it never throws and its outcomes are kept, where
		// the steer of the logs left can throw. One that starts no pi
		// here has none for them to lead.
		if (led) {
			above = tellOfAbove(
				steerRoot(),
				session,
				{
					...(unlaid === undefined ? {} : { unlaid }),
					copied,
					machine: thisMachine(),
				},
				onAnother,
			);
			for (const line of above.failed) {
				process.stderr.write(
					`pi-carry: ${line}${record === undefined ? "" : `; its arrival's record says what it wasn't told, ${oneLine(record)}`}\n`,
				);
			}
		}
		tellLeft(steerRoot(), session, leftWhere, {
			answered: onAnother,
			whole,
			unseen,
			before: kept,
			...(record === undefined ? {} : { record }),
		});
		if (onAnother && what !== "") {
			process.stderr.write(
				`pi-carry: ${session} isn't steered of ${what}, since a copy of it here may answer its address${record === undefined ? "" : `: its arrival's record names them, ${oneLine(record)}`}.\n`,
			);
		}
	};
	try {
		// Once told, no later arrival carries them on; the record names
		// them still, as the steer says of those past its first few.
		keptAs = tellOfKept(
			kept,
			onAnother,
			(as) => {
				record = recorded(carriedSteer, as) ?? record;
				return record;
			},
			tell,
		);
	} catch (error) {
		// Its record names the logs kept first as untold still, so the
		// next arrival tells of them: the line says what went untold as
		// it was, and where that record lies.
		process.stderr.write(
			`pi-carry: couldn't tell the session of ${what === "" ? "its arrival" : what}: ${messageOf(error)}${kept.length === 0 || record === undefined ? "" : `; its arrival's record names the logs kept as untold still, ${oneLine(record)}`}\n`,
		);
	}
	// What became of those steers is kept as the record's other steer
	// is: said on these streams alone, a failure dies with the hold.
	if (above.unlaidSteer !== undefined || above.copiedSteer !== undefined) {
		record = recorded(carriedSteer, keptAs) ?? record;
	}
	// That record stays here, and the hold ends with an arrival that
	// isn't whole, so the machine it left reads why in the handover.
	let lacking: string[] = [];
	try {
		lacking = whole ? [] : lackingOf(handover, session);
		leaveArrival(handover, session, ended, lacking);
	} catch (error) {
		process.stderr.write(
			`pi-carry: couldn't leave word of this arrival: ${messageOf(error)}\n`,
		);
	}
	// A worker's scratch rides nowhere, so the same goes home by its
	// node's outbox, whole or not, where the window it left reads it.
	if (onRoom()) {
		try {
			sayArrivalHome(
				scratch,
				session,
				{
					...ended,
					...(unlaid === undefined ? {} : { unlaid }),
					...(copied.length === 0 ? {} : { copied }),
				},
				lacking,
			);
		} catch (error) {
			process.stderr.write(
				`pi-carry: couldn't say home how this arrival ended: ${messageOf(error)}\n`,
			);
		}
	}
	// Its work is in place and home was told so: a note that can't be
	// written never has a carry that arrived read as one that didn't.
	// A copy of it here on another log that answers its address would
	// take the note as its own carry, and a kept one be woken for it on
	// the log it left, so there it is said here, kept in the arrival's
	// record, and not steered.
	if (whole && carriedAs !== undefined && onAnother) {
		process.stderr.write(
			`pi-carry: ${session} isn't steered of who carried it, since a copy of it here may answer its address and would take that word as its own: it was carried by ${carriedAs.by}, for ${oneLine(carriedAs.why)}${record === undefined ? "" : `, as its arrival's record keeps, ${oneLine(record)}`}.\n`,
		);
	} else if (whole && carriedAs !== undefined) {
		try {
			tellCarried(steerRoot(), { session, quest, from, ...carriedAs });
		} catch (error) {
			process.stderr.write(
				`pi-carry: couldn't tell the session who carried it: ${messageOf(error)}\n`,
			);
			// Its record said the word was given, as it was about to be.
			recorded("failed", keptAs);
		}
	}
	// Whole or not: a tree put aside stays so, and one the records don't
	// name the session on is left behind by a carry onward from here.
	here.ended();
	process.exit(whole ? 0 : 1);
}

const { to } = values;
if (!isMachineName(to)) refuse("Say which machine it goes to, with --to.");
if (to === thisMachine()) refuse(`${quest} is on ${to} already.`);
const here = questHere(
	quest,
	{
		registry: sessionRegistryDir(),
		quests: await questsRoot(),
		treeRecords: treeRecordDir(),
		sessionStore: sessionsDir(home),
		workspaces,
	},
	{ runs: runsHere, parked: (session) => isParked(session) },
);
const whole = await carryRest({
	exec,
	into: handoverOf(workspaces, quest, thisMachine()),
	home,
	here,
	room: roomLeftFor(to, roomShared()),
	say,
	clock: Date,
	timed: (subject, timed) =>
		logTiming({ act: "handover", subject, from: thisMachine(), to }, timed),
});
process.exit(whole ? 0 : 1);
