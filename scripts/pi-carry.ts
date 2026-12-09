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
 * session ran under for the node to start it under again. It adds the
 * quest's carried notes this machine's memory lacks, and appends how
 * long each step took, whole or failed, to mycelium's timings log
 * (lib/internal/carry/timings.ts). Given `--by` and `--why`, which
 * the mycelium node passes only for a carry an orchestrator ordered,
 * one the session asked of itself (its own address), or one the node
 * of the machine it left chose (`node@<that machine>`), it
 * then tells the session, by a steer from this machine's pi-carry, who
 * carried it and why (lib/internal/carry/ordered.ts), so it never takes
 * the carry for its person's. Where it doesn't come whole it leaves why,
 * and the files it lacked, in the handover as `<session>.arrival.json`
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
	sayArrivalHome,
	sayArriving,
} from "../lib/internal/carry/arrival-home.ts";
import {
	leaveArrival,
	recordArrival,
} from "../lib/internal/carry/arrival-record.ts";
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
import { messageOf } from "../lib/internal/carry/message.ts";
import { keepingHolds, takeNotes } from "../lib/internal/carry/notes.ts";
import { carriedBy, tellCarried } from "../lib/internal/carry/ordered.ts";
import {
	questHere,
	runsAgain,
	runsHere,
} from "../lib/internal/carry/quest-here.ts";
import { carryRest } from "../lib/internal/carry/rest.ts";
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
import { markArrived } from "../lib/internal/fence/brought-code.ts";
import { isMachineName, thisMachine } from "../lib/internal/machine/machine.ts";
import { dataDir, roomShared, sessionsDir } from "../lib/internal/paths.ts";
import { isId } from "../lib/internal/quest/creation/id.ts";
import { sessionRegistryDir } from "../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../lib/internal/quest/workspace/workspace-root.ts";
import { isParked } from "../lib/internal/session/park.ts";
import { treeRecordDir } from "../lib/internal/work-records.ts";
import { logHeld } from "../lib/memory/held-log.ts";
import { memoryDbPath, openMemoryStore } from "../lib/memory/index.ts";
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
		clock: {
			now: () => Date.now(),
			sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
		},
		brought: (tree, brought) => {
			try {
				return markArrived(tree, brought);
			} catch (error) {
				// The tree's line says it too, but only to the arriving session.
				process.stderr.write(
					`pi-carry: what the carry brought to ${tree} of its .pi code couldn't be marked (${messageOf(error)}), so a plain pi started there loads its .pi as pi's trust store says.\n`,
				);
				throw error;
			}
		},
		signal,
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
	// A held start's output dies with its hold, so what it said is kept;
	// a record that can't be written never stops the session starting.
	const at = new Date().toISOString();
	try {
		recordArrival(scratch, session, {
			at,
			from,
			whole,
			said,
			...(unlaid === undefined ? {} : { unlaid }),
		});
	} catch (error) {
		process.stderr.write(
			`pi-carry: couldn't record this arrival: ${messageOf(error)}\n`,
		);
	}
	// That record stays here, and the hold ends with an arrival that
	// isn't whole, so the machine it left reads why in the handover.
	let lacking: string[] = [];
	try {
		lacking = whole ? [] : lackingOf(handover, session);
		leaveArrival(handover, session, { at, whole, said }, lacking);
	} catch (error) {
		process.stderr.write(
			`pi-carry: couldn't leave word of this arrival: ${messageOf(error)}\n`,
		);
	}
	// A worker's scratch rides nowhere, so the same goes home by its
	// node's outbox, whole or not, where the window it left reads it.
	if (onRoom()) {
		try {
			sayArrivalHome(scratch, session, { at, whole, said }, lacking);
		} catch (error) {
			process.stderr.write(
				`pi-carry: couldn't say home how this arrival ended: ${messageOf(error)}\n`,
			);
		}
	}
	// Its work is in place and home was told so: a note that can't be
	// written never has a carry that arrived read as one that didn't.
	if (whole && carrier !== undefined && why !== undefined) {
		try {
			tellCarried(steerRoot(), {
				session,
				from,
				by: carrier,
				why: why.trim(),
			});
		} catch (error) {
			process.stderr.write(
				`pi-carry: couldn't tell the session who carried it: ${messageOf(error)}\n`,
			);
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
const config = await loadPackageConfig();
const section = config.ok
	? getSection(config.config, QUEST_WORKFLOW_SLUG, parseQuestWorkflowConfig)
	: { value: {} };
const here = questHere(
	quest,
	{
		registry: sessionRegistryDir(),
		quests: resolveQuestsRoot(section.value, dataDir("quest-workflow")),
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
	say,
	clock: Date,
	timed: (subject, timed) =>
		logTiming({ act: "handover", subject, from: thisMachine(), to }, timed),
});
process.exit(whole ? 0 : 1);
