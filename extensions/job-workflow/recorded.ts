/**
 * Each running bash job of a session, recorded beside what its call
 * keeps on disk (lib/internal/shell/kept-jobs.ts), so the session takes
 * it up again when its pi or its host is killed outright, which carries
 * nothing through the log.
 *
 * A job's work is asked for each time the registry changes. A call
 * handed off the moment it started may not have written its shell's pid
 * yet, and has nothing to record until it has, so one not yet
 * recordable is asked again a second on, for a minute at most. A record
 * names its session, so one rolled over to another is recorded again
 * under the new one, and its pi, so no other pi takes up a call this one
 * still holds. A session's close for good stops its calls, so it takes
 * their records back first (`forget`): no reaper spares what it stops.
 *
 * Started again, the session takes up each recorded call still running,
 * or ended with its status, that nothing else has taken up
 * (`recordedCarry`), as a move's would be (moved.ts).
 *
 * Every running job, of any kind, is also noted by session (running.ts),
 * so a session killed while it waited on jobs nothing can take up, a
 * fleet or a review round, is told they ended with it. A hand-off to
 * another runtime, as at a reload or a rollover, takes the note back
 * (`handOff`), since the runtime taking the jobs notes them again.
 * Each is noted with since when it runs, from its work's own start
 * where it carries one (a command, a fleet), or else from when this
 * recorder first saw it, and a command with a time limit with when that
 * limit ends it. A command waiting its turn in the machine's queue has
 * no end until its turn begins, so while one waits its note is written
 * again every {@link QUEUED_AGAIN_MS}, which gives it its end within
 * that of its turn's start: noted only as the registry changed, it
 * never had one (1OGSE7's round on #2680, 3 December). Each note
 * written or taken back is also said as the session's waits, which its
 * presence carries to a node judging whether it is idle.
 */

import {
	deadlineOf,
	isCarriedShell,
	turnsRead,
} from "../../lib/internal/shell/carried.ts";
import {
	forgetKeptJob,
	type KeptJob,
	keptJobsOf,
	recordKeptJob,
} from "../../lib/internal/shell/kept-jobs.ts";
import type { JobWait } from "../../lib/jobs/waits.ts";
import type { JobEntry, Jobs } from "./jobs.ts";
import type { Carried } from "./moved.ts";
import {
	forgetRunning,
	type NotedJob,
	noteRunning,
	type RunningNote,
	thisPi,
} from "./running.ts";

/** How long to wait before asking a job not yet recordable again. */
export const RECORD_AGAIN_MS = 1000;

/** How long a job not yet recordable is asked for, from its first ask. */
export const RECORD_FOR_MS = 60_000;

/** How often the note is written again while a command waits its turn. */
export const QUEUED_AGAIN_MS = 15_000;

/** What records a session's jobs. */
export interface JobRecorder {
	/** The registry changed: record what is running and not yet recorded. */
	changed(): void;
	/** Stop asking again; a later change records again. */
	stop(): void;
	/** Stop for good, taking back every record this recorder wrote. */
	forget(): void;
	/**
	 * The jobs go to another runtime, which notes them again: take back
	 * the note, keeping each call's record, which names this same pi.
	 */
	handOff(): void;
}

/** How a recorder writes and waits, for tests to stand in for. */
interface RecorderOptions {
	readonly write?: (job: KeptJob) => void;
	readonly forget?: (keep: string) => void;
	readonly later?: (ms: number, run: () => void) => () => void;
	readonly now?: () => number;
	/** The pi holding the jobs, by its pid; this process by default. */
	readonly owner?: number;
	/** When that pi started, in seconds; this process's by default. */
	readonly started?: number;
	/** Note a session's running jobs, of every kind (running.ts). */
	readonly note?: (session: string, note: RunningNote) => void;
	/** Take a session's note back. */
	readonly unnote?: (session: string) => void;
	/** When a queued command's turn began, by its mark; none while it waits. */
	readonly began?: (path: string) => number | undefined;
	/** Told what a session waits on each time its note is written or taken back. */
	readonly said?: (session: string, waits: readonly JobWait[]) => void;
}

/** A noted job as a presence says what its session waits on. */
function waitOf({ id, label, since, until }: NotedJob): JobWait {
	return {
		job: id,
		label,
		...(since !== undefined ? { since } : {}),
		...(until !== undefined ? { until } : {}),
	};
}

/**
 * `ms` as an ISO time, or nothing when no date can say it: a model may
 * give a timeout so large its deadline lies past the last date there
 * is, and the throw that would make, inside the registry's change,
 * would stop a job's start.
 */
function timeOf(ms: number | undefined): string | undefined {
	if (ms === undefined) return undefined;
	const date = new Date(ms);
	return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** A running job as its note names it, and whether it waits its turn. */
interface Noted {
	readonly job: NotedJob;
	readonly queued: boolean;
}

/**
 * A running job as its note names it: since its work started, where it
 * says, else since `seen`, and until its command's time limit, each left
 * out when no date can say it. A command still waiting its turn, whose
 * limit hasn't begun, is `queued`.
 */
function notedJob(
	job: JobEntry,
	seen: number,
	began: (path: string) => number | undefined,
): Noted {
	const work = job.spec.carry?.what();
	const shell = isCarriedShell(work) ? work : undefined;
	const started = work?.startedAt;
	const since =
		timeOf(typeof started === "number" ? started : undefined) ?? timeOf(seen);
	const deadline = shell === undefined ? undefined : deadlineOf(shell, began);
	const until = timeOf(deadline);
	return {
		job: {
			id: job.id,
			label: job.spec.label,
			...(since !== undefined ? { since } : {}),
			...(until !== undefined ? { until } : {}),
		},
		queued: shell?.turn !== undefined && deadline === undefined,
	};
}

/**
 * The calls `session` recorded that it can take up and doesn't hold, as
 * a carry taken up `at`; nothing when there are none. `held` are the ids
 * already taken up, from a move's log above all.
 */
export function recordedCarry(
	session: string,
	held: ReadonlySet<string>,
	at: number,
	read: (session: string) => readonly KeptJob[] = keptJobsOf,
): Carried | undefined {
	const jobs = read(session)
		.filter((job) => !held.has(job.id))
		.map(({ id, kind, label, toolCallId, work }) => ({
			id,
			kind,
			label,
			...(toolCallId !== undefined ? { toolCallId } : {}),
			work,
		}));
	return jobs.length === 0 ? undefined : { at, jobs, results: [] };
}

/** Ask again once, `ms` on, without holding the process open. */
function laterOnce(ms: number, run: () => void): () => void {
	const timer = setTimeout(run, ms);
	timer.unref();
	return () => clearTimeout(timer);
}

/**
 * Record the running bash jobs of `jobs()` for `session`, each once, and
 * note every running job of any kind. A session with no id can't be
 * found again, so nothing is recorded.
 */
export function recordJobs(
	jobs: () => Pick<Jobs, "list"> | undefined,
	session: () => string | undefined,
	options: RecorderOptions = {},
): JobRecorder {
	const write = options.write ?? recordKeptJob;
	const forget = options.forget ?? forgetKeptJob;
	const later = options.later ?? laterOnce;
	const now = options.now ?? Date.now;
	const pi = options.owner === undefined ? thisPi() : options;
	const owner = pi.owner ?? process.pid;
	const started = pi.started;
	const said = options.said ?? (() => undefined);
	const writeNote = options.note ?? noteRunning;
	const takeNote = options.unnote ?? forgetRunning;
	// Each note written or taken back is said as the session's waits, so
	// its presence says the same jobs as its note (lib/jobs/waits.ts).
	const note = (id: string, written: RunningNote) => {
		writeNote(id, written);
		said(id, written.jobs.map(waitOf));
	};
	const unnote = (id: string) => {
		takeNote(id);
		said(id, []);
	};
	// Read as a watch reads them, so a mark the queue has since deleted
	// with its job still gives the call its end (turnsRead, carried.ts).
	const began = options.began ?? turnsRead(now).began;
	// Each job's kept path, by its session and id, once recorded there.
	const recorded = new Map<string, string>();
	const firstAsked = new Map<string, number>();
	// When this recorder first saw each job running, by its id.
	const firstSeen = new Map<string, number>();
	let cancel: (() => void) | undefined;
	let forgotten = false;
	// The note this recorder wrote last, by session, and what it said.
	let noted: { session: string; said: string } | undefined;

	// Only a note this recorder wrote is taken back: a session that comes
	// back reads the one its last pi left before its jobs change.
	const noteNow = (id: string, running: RunningNote["jobs"]) => {
		if (noted !== undefined && noted.session !== id) {
			unnote(noted.session);
			noted = undefined;
		}
		if (running.length === 0) {
			if (noted !== undefined) unnote(id);
			noted = undefined;
			return;
		}
		const said = JSON.stringify(running);
		if (noted?.said === said) return;
		note(id, {
			owner,
			...(started !== undefined ? { started } : {}),
			jobs: running,
		});
		noted = { session: id, said };
	};

	const record = () => {
		cancel = undefined;
		const id = session();
		const held = jobs();
		if (forgotten || id === undefined || held === undefined) return;
		const running = held.list().filter((job) => job.state === "running");
		for (const seen of firstSeen.keys()) {
			if (!running.some((job) => job.id === seen)) firstSeen.delete(seen);
		}
		const listed = running.map((job) => {
			const seen = firstSeen.get(job.id) ?? now();
			firstSeen.set(job.id, seen);
			return notedJob(job, seen, began);
		});
		noteNow(
			id,
			listed.map((each) => each.job),
		);
		let waiting = false;
		for (const job of held.list()) {
			if (job.state !== "running" || !job.spec.carry) continue;
			const key = `${id}\n${job.id}`;
			if (recorded.has(key)) continue;
			const work = job.spec.carry.what();
			if (isCarriedShell(work)) {
				const { kind, label, toolCallId } = job.spec;
				write({
					session: id,
					id: job.id,
					kind,
					label,
					...(toolCallId !== undefined ? { toolCallId } : {}),
					owner,
					work,
				});
				recorded.set(key, work.keep);
				continue;
			}
			// Work of another kind is never a call's to record.
			if (work !== undefined) continue;
			const first = firstAsked.get(job.id) ?? now();
			firstAsked.set(job.id, first);
			if (now() - first < RECORD_FOR_MS) waiting = true;
		}
		if (waiting) cancel = later(RECORD_AGAIN_MS, record);
		else if (listed.some((each) => each.queued))
			cancel = later(QUEUED_AGAIN_MS, record);
	};

	return {
		changed() {
			cancel?.();
			record();
		},
		stop() {
			cancel?.();
			cancel = undefined;
		},
		forget() {
			forgotten = true;
			cancel?.();
			cancel = undefined;
			for (const keep of new Set(recorded.values())) forget(keep);
			recorded.clear();
			if (noted !== undefined) unnote(noted.session);
			noted = undefined;
		},
		handOff() {
			// The taking runtime keeps the note now, so no ask of this one's
			// may write it again under this pi.
			cancel?.();
			cancel = undefined;
			if (noted !== undefined) unnote(noted.session);
			noted = undefined;
		},
	};
}
