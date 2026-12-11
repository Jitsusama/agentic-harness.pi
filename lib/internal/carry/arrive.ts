/**
 * Arriving with a session another machine carried here: its done file
 * waited for, each of its trees put in place, and its file placed where
 * `pi --session <id>` finds it.
 *
 * mycelium starts `pi-carry arrive ... && exec pi --session <id>` on the
 * machine a quest goes to, so nothing may start half arrived. The share
 * may land after the start, so the done file, and every file it names,
 * is waited for, saying so every half minute: ten minutes for the done
 * file, and for what it names as long as the bytes it says are still to
 * come may take. Each tree is then put in
 * place as [`arrive-tree.ts`](arrive-tree.ts) says, cloned or fetched,
 * and refused, never written over, where something of its own stands.
 * Each one made is written down in the work broker's records as held
 * by the session ([`arrival-holds.ts`](arrival-holds.ts)), so a carry
 * onward from here takes it.
 *
 * The session is placed for its own folder only where a tree it brought
 * holds that folder, and otherwise for its quest's scratch, so it never
 * starts in a folder of the person's that no tree brought; `pi-carry
 * where` says which, for mycelium's shell to enter before pi starts.
 */

import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import type { Exec } from "../../core/exec/index.ts";
import { reasonWords } from "../../core/exec/spawn.ts";
import type { FenceKind } from "../../mesh/presence.ts";
import { isQuest } from "../quest/workspace/above.ts";
import { cutTreeDir, treeRecordDir } from "../work-records.ts";
import { aboveIn, layAbove } from "./above.ts";
import { arrivalMemory, carryOf, holdArrived } from "./arrival-holds.ts";
import {
	arriveTree,
	CATCHING_UP,
	secondsLeft,
	type TreeLine,
} from "./arrive-tree.ts";
import { keepArrivedWants } from "./arrived-wants.ts";
import { namedIn, owedFor, waitsUntil } from "./crossing.ts";
import { notOwnEarlier, type Working } from "./earlier-tree.ts";
import {
	doneFileOf,
	type HandedTree,
	type Handover,
	readHandover,
	underHome,
} from "./handover.ts";
import { keepArrivedLooks } from "./looks-along.ts";
import { messageOf } from "./message.ts";
import type { CarriedNote } from "./notes.ts";
import {
	keptBefore,
	type OlderLogs,
	olderLogsAside,
	putBackBefore,
} from "./older-logs.ts";
import { isReadForm, type Placing, placeSession } from "./place-session.ts";
import type { Room } from "./room-tree.ts";
import { type Stopwatch, type Timed, timedAct } from "./timings.ts";

/**
 * How long a done file is waited for: the share may land late. The
 * files it names are waited for no less.
 */
export const ARRIVAL_WAIT_MS = 10 * 60_000;

/** How often waiting says it still waits. */
export const WAITING_SAID_MS = 30_000;

/** How often the handover folder is looked at while waiting. */
const LOOK_MS = 1000;

/** Time, as arriving reads and spends it; a test gives a fake one. */
export interface Clock {
	now(): number;
	sleep(ms: number): Promise<void>;
}

/** One line arriving says, as `pi-carry arrive` prints it. */
export type ArrivalLine =
	| {
			readonly kind: "waiting";
			readonly file: string;
			readonly waited: number;
			readonly lacking: readonly string[];
			/**
			 * The bytes still to come of the files it lacks, where the done
			 * file sizes any of them.
			 */
			readonly owed?: number;
	  }
	| TreeLine
	| { readonly kind: "failed"; readonly why: string }
	| {
			readonly kind: "sessions";
			readonly sessions: readonly { id: string; cwd: string }[];
			/**
			 * The fence the session ran under, for the node to start it under
			 * again; absent when an older harness carried it.
			 */
			readonly fence?: FenceKind;
			/**
			 * The session's older logs in pi's store, each by the name it was
			 * put aside under, so `pi --session` opens only the one placed
			 * (older-logs.ts); absent where it had none, and where the arrival
			 * isn't whole, which puts none aside.
			 */
			readonly aside?: readonly string[];
			/**
			 * Each older log a whole arrival left where it was, and why:
			 * `pi --session` in its folder still opens it in place of the one
			 * placed.
			 */
			readonly notAside?: readonly string[];
			/**
			 * Each place in pi's store a whole arrival couldn't look at, and
			 * why: a folder that may hold an older log, or a file that may be
			 * one. None is known to be a log, so none is counted as one left.
			 */
			readonly unseen?: readonly string[];
			/**
			 * The log that stood where the one that came is placed, by the
			 * name it was kept under first, where it held a message that one
			 * doesn't or couldn't be held against it: what it took here
			 * since is there to read. Said too where that copy then couldn't
			 * be placed and the log couldn't be left as it was found.
			 */
			readonly before?: string;
	  };

/** What arriving needs; its scratch, sessions and unzip bound place the session. */
export interface Arriving extends Placing {
	readonly exec: Exec;
	/** The handover folder the carrying machine wrote: `handover/<machine>/`. */
	readonly from: string;
	/** The session (or quest) whose done file this is. */
	readonly session: string;
	/** This machine's home, under which paths within home are made whole. */
	readonly home: string;
	readonly clock: Clock;
	readonly say: (line: ArrivalLine) => void;
	/**
	 * Takes how long arriving took, step by step, once it ends, whole,
	 * failed or thrown, for the timings log.
	 */
	readonly timed: (timed: Timed) => undefined;
	/** Adds the quest's carried facts that this machine lacks, answering how many. */
	readonly takeNotes: (
		quest: string,
		notes: readonly CarriedNote[],
	) => Promise<number>;
	/**
	 * The quests' scratches, beside which the READMEs of the quests above
	 * its own are laid (above.ts). Given on a room alone: a machine with
	 * the person's desk holds its own quests, and a room, which may have
	 * read a stranger's page, wrote the done file that comes back to it,
	 * so there the done file's are passed over and none is laid.
	 */
	readonly aboveInto?: string;
	/**
	 * Hears why the READMEs of the quests above its own weren't laid.
	 * The arrival is whole without them, and says no line for them.
	 */
	readonly aboveLeft?: (why: string) => void;
	/**
	 * Where this machine keeps what each session waits on its person for
	 * (arrived-wants.ts); its state's own folder unless a test names one.
	 */
	readonly wantsInto?: string;
	/** This machine's looks folder (looks-along.ts); a test names one. */
	readonly looksInto?: string;
	/**
	 * Hears why what the session waits on, or a look it has standing,
	 * wasn't kept here. The arrival is whole without it, and says no
	 * line for it.
	 */
	readonly wantsLeft?: (why: string) => void;
	/** Where the work tool cuts trees; its own folder unless a test names one. */
	readonly trees?: string;
	/** The work broker's records; its own folder unless a test names one. */
	readonly records?: string;
	/**
	 * On a room, the trees folder its sessions share and the store they
	 * borrow, where a tree placed in that folder is made; left out on any
	 * other machine, which takes no tree there.
	 */
	readonly room?: Room;
	/**
	 * What works in a folder, asked before a returning session's earlier
	 * tree on a room is put aside; what the machine says unless a test
	 * says otherwise.
	 */
	readonly working?: Working;
	/**
	 * Whether a pi on this machine runs the arriving session by now,
	 * asked before its earlier tree on a room is put aside, which then
	 * stays. Left out, one counts as running, so a caller that never
	 * says puts no tree aside, and never moves one from under its pi.
	 */
	readonly runsHere?: () => boolean;
	/**
	 * Hears of a tree for which a folder was moved, put aside or left
	 * astray, as soon as its tree came and before the records are
	 * asked of it, which can wait a minute on their locks: an arrival
	 * killed there would leave what the session left here where
	 * nothing says. Its line is said after, as every tree's.
	 */
	readonly moved?: (line: TreeLine) => void;
	/**
	 * Stops the wait for the done file once it aborts, so an arrival
	 * told to stop still ends, refused at the wait, and is timed. It is
	 * read before each look, so a stop wins over a done file already
	 * whole. Once the wait has ended, the steps' own git reads it, and it
	 * is read again once the trees are brought, once the notes are taken
	 * up and once the session is placed, so a stop then fails the arrival
	 * rather than ending whole.
	 */
	readonly signal?: AbortSignal;
	/**
	 * Why the logs `session` left on this machine can't be renamed, or
	 * nothing where it is known that no pi here writes them and no holder
	 * starts them by their path (log-in-use.ts). Where it says why, each
	 * is left where it is and said with that why. Left out, none is put
	 * aside, since nothing then says a rename is safe.
	 */
	readonly inUse?: (session: string) => string | undefined;
	/**
	 * Hears where the log that stood at the session's place is kept,
	 * the moment the one that came stands there and before the session's
	 * older logs are read, which may take long: an arrival killed in
	 * that stretch has said no line yet, and no later arrival finds such
	 * a log again. It must not throw.
	 */
	readonly kept?: (at: string) => void;
}

/**
 * Resolves once the event loop has looked for what came in since, so
 * a stop told meanwhile has aborted its signal: a signal's listener
 * runs only there, never between steps that only read and write
 * files. Two turns, since the first may follow a look made before
 * the stop was told.
 */
function heardSince(): Promise<void> {
	return new Promise((heard) => setImmediate(() => setImmediate(heard)));
}

/**
 * Arrives with the session; answers whether everything came and stands.
 * However it ends, whole, failed or thrown, it hands `timed` how long
 * each step took, naming the first that failed.
 */
export function arrive(arriving: Arriving): Promise<boolean> {
	return timedAct(arriving.clock, arriving.timed, (watch) =>
		arriveTimed(arriving, watch),
	);
}

/** Arrives as {@link arrive} does, each step timed on `watch`. */
async function arriveTimed(
	arriving: Arriving,
	watch: Stopwatch,
): Promise<boolean> {
	const { from, home, say } = arriving;
	const handover = await watch.step("wait", () => waitForHandover(arriving));
	if (handover === undefined) {
		watch.fail("wait");
		return false;
	}
	const trees = arriving.trees ?? cutTreeDir();
	const brought: HandedTree[] = [];
	// Trees carried under the quest's own id are ones no session held:
	// its README names them, and no session's record does. And a done
	// file lies where a fenced command can write one, so the session it
	// names is written down only where it is the one asked to arrive.
	const sessions = handover.session !== handover.quest;
	const asked = handover.session === arriving.session;
	const records = arriving.records ?? treeRecordDir();
	const holding =
		!sessions || !asked
			? undefined
			: {
					records,
					trees,
					home,
					session: handover.session,
					carry: carryOf(handover.at),
					// One for the whole arrival, so each tree's askings open
					// only the records that changed since the last.
					memory: arrivalMemory(records, handover.session),
				};
	for (const tree of handover.trees) {
		const line = await watch.step("tree", async () => {
			const { stood, ...came } = await arriveTree(arriving.exec, tree, from, {
				home,
				trees,
				left: secondsLeft(arriving.clock, CATCHING_UP),
				room: arriving.room,
				notOwn:
					holding === undefined
						? undefined
						: (named, at, seen, builtOn) =>
								notOwnEarlier(
									holding,
									named,
									at,
									arriving.runsHere ?? (() => true),
									arriving.working,
									seen,
									builtOn,
								),
			});
			if (came.earlier !== undefined || came.stranded !== undefined) {
				arriving.moved?.(came);
			}
			if (came.did === "refused") return came;
			if (holding === undefined) {
				return sessions
					? {
							...came,
							unheld: `Its done file names session ${handover.session}, not ${arriving.session}, the one asked to arrive, so the work tool's records were left as they are and a carry onward from here leaves it behind.`,
						}
					: came;
			}
			const unheld = await holdArrived(
				holding,
				came.path,
				came.did !== "fetched",
				stood,
			);
			return unheld === undefined ? came : { ...came, unheld };
		});
		say(line);
		if (line.did === "refused") watch.fail("tree");
		else brought.push(tree);
	}
	if (stoppedWhile(arriving, watch, "tree")) return false;
	const noted = await watch.step("notes", () => notesTaken(arriving, handover));
	if (!noted) watch.fail("notes");
	if (stoppedWhile(arriving, watch, "notes")) return false;
	aboveLaid(arriving, handover);
	const whole = brought.length === handover.trees.length && noted;
	const { sessionFile } = handover;
	if (sessionFile === undefined) {
		say({ kind: "sessions", sessions: [] });
		return whole;
	}
	// Before its log is placed, so no start of it here finds them unkept;
	// and only for the session asked to arrive, whose name the file takes.
	if (asked) {
		keepArrivedWants(handover, arriving.wantsInto, arriving.wantsLeft);
		keepArrivedLooks(handover, arriving.looksInto, arriving.wantsLeft);
	}
	const placed = await watch.step("place", () =>
		placeArrived(arriving, handover, sessionFile, brought, whole),
	);
	if (!placed) watch.fail("place");
	if (stoppedWhile(arriving, watch, "place")) {
		// As every place that fails, it says no session stands here.
		if (placed) say({ kind: "sessions", sessions: [] });
		return false;
	}
	return whole && placed;
}

/** What arriving was doing at each step a stop is read after. */
const DOING = {
	tree: "bringing its trees",
	notes: "taking up its notes",
	place: "placing its session",
} as const;

/**
 * Whether arriving was told to stop by the end of `step`, saying so and
 * failing it there: a stop the wait didn't see still keeps the arrival
 * from ending whole, so the node starts no pi for it.
 */
function stoppedWhile(
	arriving: Arriving,
	watch: Stopwatch,
	step: keyof typeof DOING,
): boolean {
	const { signal, say } = arriving;
	if (!signal?.aborted) return false;
	say({
		kind: "failed",
		why: `Stopped while ${DOING[step]}: ${reasonWords(signal.reason)}.`,
	});
	watch.fail(step);
	return true;
}

/**
 * Places the carried session's file `sessionFile` for the folder it
 * arrives in, `brought` being the trees that came, saying which sessions
 * now stand here; answers whether it was placed. The logs it left here
 * in other folders are put aside where the arrival is `whole` so far.
 */
async function placeArrived(
	arriving: Arriving,
	handover: Handover,
	sessionFile: string,
	brought: readonly HandedTree[],
	whole: boolean,
): Promise<boolean> {
	const { from, home, say } = arriving;
	const cwd = arrivalFolder(
		{ ...handover, trees: brought },
		home,
		arriving.scratch,
	);
	if (!isReadForm(sessionFile)) {
		say({
			kind: "failed",
			why: `${sessionFile} is in a form this machine's harness can't read, so it wasn't placed: this harness is likely older than the carrying machine's, and arriving again once it is updated places it.`,
		});
		say({ kind: "sessions", sessions: [] });
		return false;
	}
	mkdirSync(cwd, { recursive: true });
	let placed: string | undefined;
	// A session that comes back to the folder it ran in is placed under
	// the name its log there has: what that log took here meanwhile is
	// kept under another name before it is written over.
	let before: string | undefined;
	let stood: string | undefined;
	try {
		// pi finds a session in the folder it derives from where it runs, as
		// its real path, though the node's shell enters `cwd` through any
		// link in it, as a home under /home linked to /var/home is.
		placed = await placeSession(
			handover.session,
			join(from, sessionFile),
			realpathSync(cwd),
			arriving,
			(path, coming) => {
				before = keptBefore(path, coming, arriving.clock.now(), {
					asked: arriving.session,
				});
				stood = path;
			},
		);
	} catch (error) {
		// Nothing was placed, so the log kept under a second name for it
		// is left as it was found; one that can't be is said, with where
		// it lies.
		const lies =
			before === undefined || stood === undefined
				? undefined
				: putBackBefore(before, stood);
		say({
			kind: "failed",
			why: `${sessionFile} couldn't be placed: ${messageOf(error)}${lies === undefined ? "" : ` The log that stood there was kept under another name first and couldn't be left as it was (${lies.why}), so it lies at ${lies.at}.`}`,
		});
		say({
			kind: "sessions",
			sessions: [],
			...(lies === undefined ? {} : { before: lies.at }),
		});
		return false;
	}
	if (placed === undefined) {
		say({
			kind: "failed",
			why: `${sessionFile} doesn't hold session ${handover.session}, so it wasn't placed.`,
		});
		say({ kind: "sessions", sessions: [] });
		return false;
	}
	if (before !== undefined) arriving.kept?.(before);
	const older = whole
		? await olderAside(arriving, handover, placed)
		: NONE_OLDER;
	// The node starts pi itself, so it, not this environment, sets the
	// fence the session arrives under (KP0L6A [35567865]).
	say({
		kind: "sessions",
		sessions: [{ id: handover.session, cwd }],
		...(handover.fence === undefined ? {} : { fence: handover.fence }),
		...(older.aside.length === 0 ? {} : { aside: older.aside }),
		...(older.kept.length === 0 ? {} : { notAside: older.kept }),
		...(older.unseen.length === 0 ? {} : { unseen: older.unseen }),
		...(before === undefined ? {} : { before }),
	});
	return true;
}

/** No older log put aside, and none said to be left. */
const NONE_OLDER: OlderLogs = { aside: [], kept: [], unseen: [] };

/**
 * Puts aside the logs the session left here in other folders than the
 * one its log was `placed` for: each is older than that one, and pi
 * would open it there before it. It is done only for an arrival whole
 * so far that wasn't told to stop, since any other starts no pi and is
 * tried again, and until then a start on the old log is turned away
 * saying where the session is. It is done only for the session this
 * arrival was asked for: the done file is another machine's to write,
 * and a fenced command's, and one naming another session would hide
 * that session's logs. Where a pi here may still write them, or a
 * holder start them by their path, each is left and said with why.
 *
 * Each is held against the log that came first: one that holds a
 * message that log lacks, as where a person opened it here meanwhile,
 * or that couldn't be held against it, is left and said. Any other is
 * put aside, kept whole under the name the line says.
 */
async function olderAside(
	arriving: Arriving,
	handover: Handover,
	placed: string,
): Promise<OlderLogs> {
	if (handover.session !== arriving.session) return NONE_OLDER;
	if (arriving.inUse === undefined) return NONE_OLDER;
	let held: string | undefined;
	try {
		held = arriving.inUse(handover.session);
	} catch (error) {
		// Short of knowing, so each is left: the log that came is placed,
		// and its arrival doesn't fail for a question that couldn't be asked.
		held = `what uses it here couldn't be asked (${messageOf(error)})`;
	}
	// A stop told while the log was placed, or while what uses it was
	// asked, puts none aside: its arrival fails, and a later one asks
	// again. Placing a log that isn't gzipped and asking what uses it
	// only read and write files, so the stop is given its turn to be
	// heard here. One told while they are put aside is seen only once
	// they are, so that arrival fails with them named in a line it said.
	await heardSince();
	if (arriving.signal?.aborted) return NONE_OLDER;
	// Each log's fault is caught and said with that log, so nothing is
	// thrown from here once the session's log is placed.
	const older = olderLogsAside(
		handover.session,
		placed,
		arriving.sessions,
		arriving.clock.now(),
		held === undefined ? {} : { held },
	);
	// Each was read whole, so a stop told meanwhile is heard before the
	// arrival is asked whether it was stopped.
	await heardSince();
	return older;
}

/**
 * Takes up the done file's notes, answering whether that went; a store
 * that can't take them is said, and arriving again tries once more.
 */
async function notesTaken(
	arriving: Arriving,
	handover: Handover,
): Promise<boolean> {
	if (handover.notes === undefined || handover.notes.length === 0) return true;
	try {
		await arriving.takeNotes(handover.quest, handover.notes);
		return true;
	} catch (error) {
		arriving.say({
			kind: "failed",
			why: `The quest's ${handover.notes.length} notes weren't taken up: ${messageOf(error)}`,
		});
		return false;
	}
}

/**
 * Lays the READMEs of the quests above the carried one, as the done
 * file names them, beside the scratches its own lies in (above.ts),
 * so the session wakes inside its lead's orchestration. None is laid
 * where the arrival names no place for them, as off a room, or where
 * the done file names another quest than the one whose scratch it
 * arrived in: one quest's handover never sets another's rules. A done
 * file that says none, as an older harness's, leaves what an earlier
 * carry laid, and is told as that: a pi runs the harness it was
 * started with, so one started before carries took these along still
 * writes such a file, and the session it carried arrives outside its
 * lead's orchestration. Trees no session held are asked to arrive
 * under their quest's own id, which no done file chooses: none is
 * laid, taken away or said for them, whatever their done file names.
 * A session's done file sets them for its quest whether or not the
 * session's own file came, since every session of the quest here
 * reads them, and why one wasn't laid is told either way: whoever
 * asked decides whom it reaches, a pi that starts or a record alone.
 * Each that isn't laid is then told to whoever
 * asked and fails nothing: a session without its lead's rules still
 * starts. What is told reaches the session as the machine's words, so
 * another quest a done file names is said only where it is a quest's
 * id: its parser holds the name to plain characters, at any length.
 */
function aboveLaid(arriving: Arriving, handover: Handover): void {
	const { aboveInto } = arriving;
	const arrivedFor = basename(arriving.scratch);
	if (aboveInto === undefined || arriving.session === arrivedFor) return;
	const left = arriving.aboveLeft;
	if (handover.above === undefined) {
		// Every session's carry says which it took, none among them, since
		// they were taken along: only a done file from before says nothing.
		left?.(
			`Its done file names no README of the quests above ${arrivedFor}, as a harness from before carries took them along writes one: a pi runs the harness it was started or last reloaded with, whatever was laid on its machine since. So none was laid; a carry of it from a machine that holds them, by a pi started or reloaded since, brings them.`,
		);
		return;
	}
	if (handover.quest !== arrivedFor) {
		const named = isQuest(handover.quest)
			? handover.quest
			: "another quest, by a name that is no quest's id and so isn't said here";
		left?.(
			`Its done file names ${named}, not ${arrivedFor} it arrived for, so the READMEs of the quests above it weren't laid.`,
		);
		return;
	}
	try {
		const above = aboveIn(handover.above);
		if (above !== undefined) layAbove(aboveInto, arrivedFor, above);
	} catch (error) {
		left?.(
			`The READMEs of the quests above ${arrivedFor} weren't laid: ${messageOf(error)}`,
		);
	}
}

/**
 * The folder a carried session arrives in: its own, where it lies
 * within a tree it brought; or its quest's scratch, so it never starts
 * in a folder of the person's own that no tree brought, such as their
 * checkout, whose rules and state belong to nothing carried. Only trees
 * travel, so a folder within one the tree didn't hold may yet be made.
 * `handover`'s trees are those that came: a refused one brought nothing.
 */
export function arrivalFolder(
	handover: Handover,
	home: string,
	scratch: string,
): string {
	const cwd = underHome(handover.cwd, home);
	const brought = handover.trees.some((tree) =>
		liesWithin(cwd, underHome(tree.path, home)),
	);
	return brought ? cwd : scratch;
}

/**
 * The folder the session `session`, carried into the handover folder
 * `from`, arrived in once {@link arrive} went through whole, so every
 * tree its done file names came; or nothing when no done file there
 * names a session to arrive.
 */
export function arrivedIn(
	from: string,
	session: string,
	home: string,
	scratch: string,
): string | undefined {
	const handover = readHandover(doneFileOf(from, session));
	if (handover?.sessionFile === undefined) return undefined;
	return arrivalFolder(handover, home, scratch);
}

/** Whether `path` is `folder` or lies beneath it. */
function liesWithin(path: string, folder: string): boolean {
	const inside = relative(folder, path);
	return !(
		inside === ".." ||
		inside.startsWith(`..${sep}`) ||
		isAbsolute(inside)
	);
}

/**
 * The done file, once it and every file it names are here, or nothing
 * once the wait for them has passed. The done file is given
 * {@link ARRIVAL_WAIT_MS}. The files it names are given that at the
 * least, and otherwise as long as {@link waitsUntil} gives the bytes
 * the done file says are still to come, counted from when the done
 * file was first read or one of them last came.
 */
async function waitForHandover(
	arriving: Arriving,
): Promise<Handover | undefined> {
	const { from, session, clock, say, signal } = arriving;
	const file = doneFileOf(from, session);
	const start = clock.now();
	let saidAt: number | undefined;
	// When the done file was first read, or a file it names last came.
	let came = start;
	// The most bytes it lacked at any look.
	let most = 0;
	let lacked: readonly string[] | undefined;
	// The done file as it last read, and when. A look that can't read
	// it goes on by this one for LOST_LOOK_MS: a second carry of the
	// session takes the earlier done file aside before it writes its
	// own, and past ten minutes one such look would end a wait that had
	// half an hour left. Longer gone, it is a carry taken back, and the
	// wait is the one for a done file that never came.
	let last: Handover | undefined;
	let lastAt = start;
	for (;;) {
		if (signal?.aborted) {
			say({
				kind: "failed",
				why: `Stopped while waiting for ${file}: ${reasonWords(signal.reason)}.`,
			});
			return undefined;
		}
		const read = readHandover(file);
		const now = clock.now();
		if (read !== undefined) {
			last = read;
			lastAt = now;
		} else if (now - lastAt > LOST_LOOK_MS) {
			last = undefined;
		}
		const handover = last;
		const names =
			handover === undefined ? undefined : lackingIn(handover, from);
		// Whole only by a done file that reads now: one gone since may be
		// a carry taken back.
		if (read !== undefined && names?.length === 0) return read;
		if (
			names !== undefined &&
			(lacked === undefined || lacked.some((one) => !names.includes(one)))
		) {
			came = now;
		}
		lacked = names;
		const owed =
			handover === undefined || names === undefined
				? undefined
				: owedFor(handover, names);
		const lacking = [
			...(read === undefined ? [file] : []),
			...(names ?? []).map((name) => join(from, name)),
		];
		most = Math.max(most, owed ?? 0);
		const least = ARRIVAL_WAIT_MS;
		const wait =
			names === undefined
				? { until: start + least, longest: false }
				: waitsUntil({ start, came, least, owed: owed ?? 0, most });
		if (now >= wait.until) {
			const gaveUp =
				owed === undefined
					? `Nothing whole came to ${file} in ${minutes(now - start)} minutes`
					: wait.longest
						? `Waited ${minutes(now - start)} minutes, the most an arrival waits, with ${mib(owed)} MiB still to come`
						: `No file came to ${from} in ${minutes(now - came)} minutes, with ${mib(owed)} MiB still to come`;
			say({
				kind: "failed",
				why: `${gaveUp}; still lacking ${lacking.join(", ")}.`,
			});
			return undefined;
		}
		if (saidAt === undefined || now - saidAt >= WAITING_SAID_MS) {
			saidAt = now;
			say({
				kind: "waiting",
				file,
				waited: Math.round((now - start) / 1000),
				lacking,
				...(owed === undefined ? {} : { owed }),
			});
		}
		await clock.sleep(LOOK_MS);
	}
}

/**
 * How long a done file that stopped reading still stands for what it
 * named: the swap a second carry makes lasts seconds.
 */
const LOST_LOOK_MS = 60_000;

/** Whole minutes in `ms`. */
function minutes(ms: number): number {
	return Math.floor(ms / 60_000);
}

/** `bytes` in MiB, to one place. */
function mib(bytes: number): string {
	return (bytes / (1024 * 1024)).toFixed(1);
}

/**
 * What `session`'s arrival from `from` still lacks, by name: its done
 * file where that isn't there or doesn't hold up, and otherwise each
 * file it names that isn't.
 */
export function lackingOf(from: string, session: string): string[] {
	const file = doneFileOf(from, session);
	const handover = readHandover(file);
	return handover === undefined ? [basename(file)] : lackingIn(handover, from);
}

/** Each file `handover` names that isn't in `from`, by name. */
function lackingIn(handover: Handover, from: string): string[] {
	return namedIn(handover).filter((name) => !existsSync(join(from, name)));
}
