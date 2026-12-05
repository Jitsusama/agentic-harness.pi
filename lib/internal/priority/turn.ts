/**
 * A bash call's heavy work waits for its turn in the machine's queue.
 *
 * When the command the agent runs is heavy work (see queue.ts for the
 * one map), its job is put in the queue as the shell is spawned, and the
 * shell runs a few lines first that wait for the job's turn: pi carries
 * on, and only the shell waits. Given its turn, the shell moves into the
 * cgroup the turn names, the timed one for timed work, and says how long
 * it waited when that was long enough to notice.
 *
 * When the work has run for a minute or more, its shell says as it ends
 * what room the machine had left beside it, and that independent work
 * can run at once. The queue can't start work nobody asked for, and
 * an agent that waits out one long build or test after another leaves
 * the rest of the machine idle: the result is where an agent learns
 * that, at the moment it would start the next one. Said on exit, so it
 * stays with the end of the output that a long result keeps; a command
 * that sets its own exit trap replaces it, and its exit code is kept.
 *
 * The wait gives way rather than hold work forever: when the job is
 * given up, or nobody has kept the queue for two minutes, the shell
 * runs its command as though there were no queue.
 */

import { randomBytes } from "node:crypto";
import { homedir, loadavg } from "node:os";
import { hosted, sessionCell } from "../../core/session/index.ts";
import { offeredShellEnvironment } from "../shell/environment.ts";
import { coresSaidOf } from "./cores-said.ts";
import { DUE_TO_START_VARIABLE, dueToStartOf } from "./due-to-start.ts";
import { FETCHED_FOLDER, readsMain, worldGit } from "./fetched.ts";
import { type QueueFolder, readQueue, UNKEPT_MS } from "./folder.ts";
import { planFor, planLines } from "./plan.ts";
import { PUSH_CLASS_VARIABLE, pushClassOf } from "./push-class.ts";
import { placePushHooks, pushesLine } from "./pushes.ts";
import {
	CHANGED_CHECKS_SENT_GIB,
	type Job,
	kindOf,
	leastGibOfCommand,
	NEEDS_GIB,
	needsGibOfCommand,
	PUSH_GIB,
	pushesRoomWorld,
	pushesWorld,
	type Where,
	walkOf,
	whatOf,
} from "./queue.ts";
import type { Reading } from "./room.ts";
import { SENT_VARIABLE } from "./sent-to.ts";
import { inSharedSlice, SYSTEM_ENVIRONMENT } from "./shared-slice.ts";
import {
	asksToBeTurnedAway,
	fullFor,
	keepTurnedAway,
	turnedAwayCommand,
	turnedAwayLine,
} from "./turned-away.ts";

/** What a session's queue is kept with, set while the session runs. */
export interface Queueing {
	readonly folder: QueueFolder;
	readonly session: string;
	/**
	 * The machine's room as read just before, to give a turn as it is
	 * asked for, or nothing, when the next keep gives it instead: a room
	 * is read off pi's main thread, and asking is on it.
	 */
	readonly room: () => Reading | undefined;
	readonly cgroupFor: (job: Job) => string | undefined;
	readonly now?: () => number;
	/**
	 * The machine's load over the last minute, which a run that asks to
	 * be turned away is weighed by (turned-away.ts); the machine's own
	 * where left out.
	 */
	readonly load1?: () => number;
	/**
	 * Whether a command run from a folder, for the quest its session has
	 * loaded, sends its whole run to another machine (send.ts's
	 * `sendsWholeRun`).
	 */
	readonly sendsWholeRun?: (
		command: string,
		cwd: string,
		quest: string | undefined,
	) => boolean;
}

/**
 * The line a shell given its turn beside a VM check runs: its Nix builds
 * read `capped.conf` first, then the files Nix would read anyway, so the
 * person's own nix.conf still holds and only the cap overrides it. A
 * setting file rather than flags, since the work is often a `nix build`
 * inside a loop or a script no flag reaches; an inline `NIX_CONFIG`
 * with access tokens leaves it, as one naming max-jobs would not. Said
 * in the output, so a VM check failing beside it can be traced to it.
 * The settings themselves are the queue's, read from the job's own
 * `.capped`, since a quick job is held tighter than a build and a VM
 * failing beside a capped build lowers them; a `.capped` left empty, as
 * a session on an older harness writes it, means `capped.conf`.
 *
 * cargo is held to the same cores, through `CARGO_BUILD_JOBS`: the cap
 * reached only Nix, so a cargo build given its turn beside a VM check
 * still ran a rustc for every core. A `-j` on the command still wins,
 * as cargo lets it.
 */
const CAPPING = [
	'[ -e "$__queue/$__job.capped" ] && {',
	' __cap="$__queue/$__job.capped"; [ -s "$__cap" ] || __cap="$__queue/capped.conf";',
	` export NIX_USER_CONF_FILES="$__cap:\${NIX_USER_CONF_FILES:-\${XDG_CONFIG_HOME:-$HOME/.config}/nix/nix.conf:$(printf '%s' "\${XDG_CONFIG_DIRS:-/etc/xdg}" | sed 's#:#/nix/nix.conf:#g; s#$#/nix/nix.conf#')}";`,
	` __cores=$(sed -n 's/^cores = //p' "$__cap"); [ -n "$__cores" ] && export CARGO_BUILD_JOBS="$__cores";`,
	` printf 'Runs beside a VM check, so its Nix builds are held to %s at once, of %s cores each, and cargo to %s jobs.\\n' "$(sed -n 's/^max-jobs = //p' "$__cap")" "$__cores" "$__cores" >&2; unset __cores __cap; }`,
].join("");

/**
 * The variable that names the quest a command's work is for, as
 * quest-workflow offers it to every command (its `QUEST_ENV`).
 */
const QUEST_VARIABLE = "PI_QUEST";

/** Seconds a wait lasts before the shell says it waited. */
export const SAID_AFTER_S = 5;

/** Seconds work runs before its shell says the room left as it ends. */
export const ROOM_SAID_AFTER_S = 60;

/**
 * Seconds between two looks of a waiting shell, a second apart, that
 * mean the machine slept between them. A loaded machine can stall a
 * shell for a few seconds, which costs only a grace nobody needs.
 */
const JUMP_S = 5;

/**
 * Seconds a waiting shell gives the queue's keepers to write queue.json
 * once it has seen the clock jump. They keep it every two seconds.
 */
const GRACE_S = 10;

/**
 * What the shell says of the room left; `%s` is the room, as words. It
 * sits in single quotes in the shell, so it holds none.
 */
export const ROOM_SAID =
	"The machine has room for %s right now. Builds and tests independent of each other can run at once, each as its own bash call with background: true, and each takes its own turn.";

/**
 * Where a session's queue is kept with: one per process on plain pi, one
 * per conversation on a host, so each conversation's work is its own and
 * one conversation ending leaves the others' queueing in place.
 */
const QUEUEING = "agentic-harness.priority.queueing";

/**
 * The process whose end ends a job's claim on the queue: the host on a
 * host, since a conversation's shells are the host's children, and this
 * pi otherwise.
 */
function ownerPid(): number {
	return hosted()?.owner.pid ?? process.pid;
}

/**
 * Puts the session's heavy work through the queue from now on; the
 * answer undoes it. Called within the session, as its start runs.
 */
export function queueHeavyWork(queueing: Queueing): () => void {
	const cell = sessionCell<Queueing>(QUEUEING);
	cell.set(queueing);
	return () => {
		if (cell.get() === queueing) cell.clear();
	};
}

/**
 * A command the queue takes no job for, given the queue's push hooks
 * where it pushes World from a cloud room's own layout of it, and as it
 * was otherwise. The queue reads World as the home's `world`, which a
 * room's is not, so its pushes kept an LFS scan that sat 5 to 11
 * minutes fetching blobs a push holding no LFS file never needed
 * (three seats on one room, 5 December). It waits for no turn: a push
 * spared its scan walks no packs, and the queue's hold on walks was
 * made for a person's machine. Without the hooks placed it runs them
 * as it would.
 *
 * The line that sets the hooks goes before the command inside its
 * wrap, unlike the home's, which goes outside it. A fenced command's
 * runtime folder holds none of the queue's (fence.ts), and git told of
 * a hooks folder that isn't there runs no hook at all, which for a push
 * is worse than a slow one. The line looks for the folder before it
 * sets it, so that look is made where git runs: a command that can't
 * see the folder runs the repository's own hooks as they are.
 */
function behindRoomHooks(dir: string, command: string, where: Where): string {
	const hooks =
		pushesRoomWorld(command, where) && placePushHooks(dir)
			? pushesLine(dir)
			: undefined;
	return hooks === undefined ? command : `${hooks}\n${command}`;
}

/**
 * `command`, run in `cwd`, waiting first for its turn when it is heavy
 * work and a queue is kept here. As it was when it is not, or the queue
 * can't take the job. Without `cwd`, a walk of World's objects is read
 * only from the folders the command names.
 *
 * `wrap` changes how the command itself runs, as a sandbox does, once its
 * turn has come. The queue reads the command as it was given, so wrapped
 * work is weighed as the same work, and the lines that wait for its turn
 * run outside the wrap, where the queue's folder is.
 */
export function queuedCommand(
	command: string,
	cwd?: string,
	wrap: (run: string) => string = (run) => run,
): string {
	const queueing = sessionCell<Queueing>(QUEUEING).get();
	const where = { ...(cwd ? { cwd } : {}), home: homedir() };
	const read = queueing ? kindOf(command, where) : undefined;
	if (!queueing) return wrap(command);
	// A room's push runs behind its hooks whatever else the command is
	// and whether or not the rest of it waits a turn; any other command
	// is `own` as it was given.
	const own = behindRoomHooks(queueing.folder.dir, command, where);
	if (!read) return wrap(own);
	const wait = waitsForTurn(queueing.folder.dir);
	if (!wait) return wrap(own);
	const now = queueing.now?.() ?? Date.now();
	const what = whatOf(command);
	const kind = queueing.folder.kindFor(read, what);
	// What it held the last time it ran, when it has run: a guess for its
	// kind only for work never seen. A walk of World's objects is held to
	// its kind's at least: its scope is charged only the pack pages it
	// read in first, and another walk's evicted pages are what it maps.
	// A run that sends itself to a builder, as a committed changed-checks
	// or a `nix-offload there --here-when-idle` does, holds what
	// deciding to send it takes here: what its runs held, once seen, up
	// to what one never seen is held to, since a run the builder turned
	// away ran here whole and says nothing of a send.
	const seen = queueing.folder.peakFor(what);
	const offered = offeredShellEnvironment();
	const quest = offered[QUEST_VARIABLE];
	const sent =
		kind !== "world-walk" &&
		cwd !== undefined &&
		(queueing.sendsWholeRun?.(command, cwd, quest) ?? false);
	const walk = kind === "world-walk" ? walkOf(command, where) : undefined;
	// The class World's push gate will rank it by, so it waits among the
	// walks by the same: from the command, else the environment its shell
	// starts with, pi's own with what extensions offer laid over it.
	const pushClass =
		kind === "world-walk"
			? pushClassOf(
					command,
					where,
					offered[PUSH_CLASS_VARIABLE] ?? process.env[PUSH_CLASS_VARIABLE],
				)
			: undefined;
	// A push of World leaves out its LFS scan when it holds no LFS file
	// (pushes.ts), chained after a rebase or not; without the hooks placed
	// it runs them as it would.
	const hooks =
		walk !== undefined &&
		pushesWorld(command, where) &&
		placePushHooks(queueing.folder.dir)
			? pushesLine(queueing.folder.dir)
			: undefined;
	// A command of pushes alone that leave out their scan walks no packs,
	// so it is held to what it uses rather than to a walk's (needs.ts's
	// `PUSH_GIB`), and goes quick. A push after a rebase is held to the
	// rebase's walk.
	const lightPush = walk === "push" && hooks !== undefined;
	const walkGib = lightPush
		? Math.max(PUSH_GIB, seen ?? 0)
		: Math.max(NEEDS_GIB[kind], seen ?? 0);
	// A step that runs a zone's evaluation tests holds the command to
	// theirs at least, since earlier runs may have stopped short of them.
	const needsGib = Math.max(
		leastGibOfCommand(command),
		kind === "world-walk"
			? walkGib
			: sent
				? Math.min(seen ?? CHANGED_CHECKS_SENT_GIB, CHANGED_CHECKS_SENT_GIB)
				: (seen ?? needsGibOfCommand(kind, command)),
	);
	// A step past the one named that needs more, as changed-checks after a
	// check's build does, is no seconds-long job, whatever the first is.
	const quick =
		lightPush ||
		(needsGib <= NEEDS_GIB[kind] && queueing.folder.quickFor(kind, what));
	const lastRanS = queueing.folder.ranFor(what);
	// The cores it says it will use, from the command alone: what its
	// shell was given is every command's alike.
	const cores = coresSaidOf(command, where);
	// A build of checks is asked what it will build before its turn, since
	// its text can't say whether a VM runs (plan.ts); quick work is cached.
	const plan =
		!quick && (kind === "build" || kind === "vm-check")
			? planFor(command)
			: undefined;
	const asked: Job = {
		id: `${now.toString(36)}-${randomBytes(4).toString("hex")}`,
		kind,
		what,
		needsGib,
		...(lastRanS !== undefined ? { lastRanS } : {}),
		...(quick ? { quick: true as const } : {}),
		...(walk ? { walk } : {}),
		...(pushClass !== undefined ? { pushClass } : {}),
		...(cores !== undefined ? { cores } : {}),
		...(sent ? { sent: true as const } : {}),
		...(quest ? { quest } : {}),
		...(plan ? { planning: true as const } : {}),
		owner: { session: queueing.session, pid: ownerPid() },
		since: new Date(now).toISOString(),
		cappable: true,
	};
	// When it is due to start, read as its class is: from the command,
	// else the environment its shell starts with.
	const job: Job = {
		...asked,
		dueToStart: dueToStartOf(
			command,
			asked,
			where,
			offered[DUE_TO_START_VARIABLE] ?? process.env[DUE_TO_START_VARIABLE],
		),
	};
	const away = turnedAway(queueing, command, where, job, now);
	if (away !== undefined) return away;
	try {
		queueing.folder.ask(job);
		const reading = queueing.room();
		if (reading) queueing.folder.keep(reading, now, queueing.cgroupFor);
	} catch {
		// A queue that can't be written to holds nobody's work back.
		return wrap(own);
	}
	const fetches = walk === "main-fetch" ? worldGit() : undefined;
	const waits = wait(job.id, plan ? planLines(plan) : [], fetches);
	const before = hooks ? `${waits}\n${hooks}\n` : `${waits}\n`;
	// Every walk the queue takes runs where the agents' disk target holds
	// (shared-slice.ts), measured with the lines that go before it, since
	// others wait on each: one holding a walk's place holds every other
	// walk, and a quick push, which holds none (job.ts's `isQuick`), holds
	// World's push gate, which takes pushes one at a time. A walk runs as
	// it was only where the slice can't take it, as `inSharedSlice` says
	// (no slice named, no systemd to reach, or a form too long), or where
	// the queue couldn't take it, above.
	const run =
		kind === "world-walk"
			? inSharedSlice(wrap(own), SYSTEM_ENVIRONMENT, Buffer.byteLength(before))
			: wrap(own);
	return `${before}${run}`;
}

/**
 * What the shell runs in place of `command` where it asked to be
 * turned away and the machine's cores are taken (turned-away.ts): a
 * line saying so and the ending a sender reads as "try elsewhere",
 * with `job` never asked for. Nothing where it waits as any run does,
 * as when it didn't ask, said no cores, sends its whole run elsewhere,
 * fits, or can't be kept as turned away for the record to list. The
 * queue is kept first where the room is in hand, so it is weighed by
 * the runs here now and not by one that ended since the last keep.
 */
function turnedAway(
	queueing: Queueing,
	command: string,
	where: Parameters<typeof asksToBeTurnedAway>[1],
	job: Job,
	now: number,
): string | undefined {
	if (job.cores === undefined || job.sent) return undefined;
	if (!asksToBeTurnedAway(command, where)) return undefined;
	const { dir } = queueing.folder;
	const kept = () => {
		try {
			const reading = queueing.room();
			if (reading) queueing.folder.keep(reading, now, queueing.cgroupFor);
		} catch {
			// The next keep does.
		}
	};
	kept();
	const load1 = queueing.load1?.() ?? loadavg()[0] ?? 0;
	const full = fullFor(job.cores, readQueue(dir, now), load1);
	if (full === undefined) return undefined;
	const turned = {
		id: job.id,
		what: job.what,
		cores: job.cores,
		inHand: full.inHand,
		load: full.load,
		session: job.owner.session,
		at: job.since,
	};
	try {
		keepTurnedAway(dir, turned);
	} catch {
		return undefined;
	}
	// Again, so the record lists it now.
	kept();
	return turnedAwayCommand(turnedAwayLine(turned, full.machine));
}

/**
 * The lines a shell runs to wait for job `id`'s turn in the queue kept
 * at `dir`, or nothing for a folder that can't be quoted plainly. They
 * leave `$?` at 0 and no variable behind but the one they export, the
 * file its sender says a machine in (sent-to.ts). Given World's
 * repository, the
 * job fetches its main (fetched.ts): answered, the shell puts the
 * queue's `git` first on its PATH; otherwise it reads `origin/main` as
 * its run begins and as it ends, to say whether the fetch moved it.
 */
export function waitsForTurn(
	dir: string,
	saidAfterS: number = SAID_AFTER_S,
	roomSaidAfterS: number = ROOM_SAID_AFTER_S,
):
	| ((id: string, plan?: readonly string[], world?: string) => string)
	| undefined {
	if (dir.includes("'")) return undefined;
	return (id, plan = [], given) => {
		const world = given?.includes("'") ? undefined : given;
		const fetching = world
			? [
					`if [ -e "$__queue/$__job.fetched" ]; then PATH="$__queue/${FETCHED_FOLDER}:$PATH"; else ${readsMain(world, `'${dir}/${id}.main-before'`)}; fi`,
				]
			: [];
		const ended = world
			? `${readsMain(world, `'${dir}/${id}.main-after'`)}; `
			: "";
		return [
			`__queue='${dir}' __job='${id}' __since=$SECONDS`,
			`printf '%s\\n' "$$" 2>/dev/null > "$__queue/$__job.pid"`,
			// What it will build, asked before its place in line is given.
			...plan,
			// It waits while nobody has given up its job and somebody keeps the
			// queue, by queue.json's age. Nobody writes that while the machine
			// sleeps, so a clock that jumped gives the keepers a grace to
			// wake and write it before its age counts. The age is read with
			// GNU's stat, else a Mac's, which refuses -c and wants -f %m; with
			// neither, no wait on a Mac ever waited (87KI6A, 15 November).
			// Once a keep finds the job late it writes a line saying where it
			// stands (late.ts), which the wait prints once.
			"__then=$(date +%s) __grace=0 __told=",
			`while [ ! -e "$__queue/$__job.turn" ] && [ -e "$__queue/$__job.job" ] && { __now=$(date +%s); [ $(( __now - __then )) -gt ${JUMP_S} ] && __grace=$(( __now + ${GRACE_S} )); __then=$__now; [ $(( __now - $(stat -c %Y "$__queue/queue.json" 2>/dev/null || stat -f %m "$__queue/queue.json" 2>/dev/null || echo 0) )) -lt ${UNKEPT_MS / 1000} ] || [ "$__now" -lt "$__grace" ]; }; do [ -n "$__told" ] || [ ! -s "$__queue/$__job.late" ] || { __late=$(cat "$__queue/$__job.late" 2>/dev/null) && [ -n "$__late" ] && { printf '%s\\n' "$__late" >&2; __told=1; }; }; sleep 1; done`,
			// The mark its time limit starts from (clock.ts): the run begins
			// here, whether its turn was given or the wait gave way.
			`{ : > "$__queue/$__job.began"; } 2>/dev/null || :`,
			...fetching,
			`__into=$(cat "$__queue/$__job.turn" 2>/dev/null)`,
			`[ -n "$__into" ] && { printf '%s\\n' "$$" 2>/dev/null > "$__into/cgroup.procs" || :; }`,
			CAPPING,
			"__since=$(( SECONDS - __since ))",
			`[ "$__since" -ge ${saidAfterS} ] && printf 'Waited %ss for its turn in the machine queue.\\n' "$__since" >&2`,
			// Where what hands its run to another machine says which
			// (sent-to.ts), for the work and every program it starts.
			`export ${SENT_VARIABLE}='${dir}/${id}.sent'`,
			"__ran=$SECONDS",
			`trap "__end=\\$?; ${ended}printf '%s\\\\n' \\"\\$__end\\" 2>/dev/null > '${dir}/${id}.end'; __room=\\$(cat '${dir}/room' 2>/dev/null); [ \\$(( SECONDS - $__ran )) -ge ${roomSaidAfterS} ] && [ -n \\"\\$__room\\" ] && printf '${ROOM_SAID}\\\\n' \\"\\$__room\\" >&2" EXIT`,
			"unset __queue __job __since __into __ran __then __now __grace __told __late; :",
		].join("\n");
	};
}
