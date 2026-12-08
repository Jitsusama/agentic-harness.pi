/**
 * Sprouting a cell from inside pi: new work fed in as words or a link,
 * started by the node as a session of its own, tied to the cell that
 * asked.
 *
 * It asks through `mycelium sprout` rather than the node's socket, as
 * the rest of node.ts does, because the program judges the folder on
 * this machine's disk before it asks, falls back to a plain start on an
 * older node, and is what the launcher and a terminal ask through, so
 * pi starts work exactly as they do. Its JSON answer is the node's own
 * reply, read as a start's is (node.ts).
 *
 * A session a worker's account runs reaches its node through the worker
 * socket, and the program asks less of it there: its words, a folder, a
 * machine beside its own and a name for the start, never the cell it
 * comes from, which its node knows. What begins is a lane, answered by
 * its hold and its machine alone.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isRecord } from "../internal/record.ts";
import {
	START_PATIENCE_MS,
	type StartAnswer,
	startedFrom,
	unreadAnswer,
} from "./node.ts";
import { NOTHING_SHOWN, replyIn, shownLines } from "./shown-line.ts";

/** New work to sprout, as the person or the session says it. */
export interface Sprouting {
	/** The work: a link alone, or words. */
	readonly words: string;
	/** The repository's folder it works in; mycelium finds one otherwise. */
	readonly folder?: string;
	/** The machine it starts on, by its node's name; this one otherwise. */
	readonly on?: string;
	/** The cell it comes from, by address, which its quest is tied to. */
	readonly from?: string;
	/**
	 * A name for this one start, given again when asking again after no
	 * answer came, so a lane already beginning is joined, not begun
	 * twice. Mycelium takes one only from a worker's session that names
	 * a machine, so it is passed on nowhere else.
	 */
	readonly once?: string;
	/**
	 * This ask is itself an ask again, under a name an earlier answer
	 * gave. Where it too may have started, a third ask would join the
	 * same lane and be answered the same, at up to five minutes a lap,
	 * so it is sent to look and to tell the person, not round again.
	 */
	readonly again?: boolean;
	/**
	 * A worker's session asks: one that reaches its node through the
	 * worker socket. Mycelium refuses its whole ask where it names the
	 * cell it comes from, since its node ties the lane to the session's
	 * own cell itself.
	 */
	readonly worker?: boolean;
}

/** A lane a worker's sprout began: its machine, and its hold there. */
export interface Lane {
	readonly machine: string;
	/** The id its holder keeps it by there. */
	readonly held: string;
}

/** A start that didn't begin, or may have, and why. */
type Unstarted = Extract<StartAnswer, { readonly ok: false }>;

/** What a sprout comes to: a start's answer, or the lane a worker's began. */
export type SproutAnswer =
	| Extract<StartAnswer, { readonly ok: true }>
	| { readonly ok: true; readonly sprouted: Lane }
	| (Unstarted & {
			/**
			 * The name it was asked under, where mycelium took one and ran,
			 * and the node didn't itself say nothing started: its ask may
			 * have reached the node, and only an ask under this name is sure
			 * to begin no second lane. The node's own refusal began nothing,
			 * so what is mended and asked afresh is another start.
			 */
			readonly under?: string;
	  });

/**
 * Whether `text` has the shape of a name: a start's, a hold's or a
 * machine's. A far machine's words and a model's are said on to
 * mycelium and into a conversation only in this shape.
 */
export function shapedAsName(text: string): boolean {
	return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u.test(text);
}

/** What running a program came to. */
export interface Ran {
	/** Its exit code, or nothing when it never ran or was stopped. */
	readonly code: number | null;
	readonly stdout: string;
	readonly stderr: string;
	/** There is no such program here. */
	readonly missing?: boolean;
	/** The folder it was to run in is gone, so it never ran. */
	readonly noFolder?: boolean;
	/** It ran past its patience and was stopped. */
	readonly timedOut?: boolean;
	/** Whoever asked for it stopped it first. */
	readonly stopped?: boolean;
	/** Why it couldn't be started, as the system said, so it never ran. */
	readonly neverRan?: string;
}

/** Runs a program with its arguments, never through a shell. */
export type RunProgram = (
	program: string,
	args: readonly string[],
	options: {
		readonly cwd: string;
		readonly timeoutMs: number;
		readonly signal?: AbortSignal;
		/** Its whole environment, when not this process's own. */
		readonly env?: NodeJS.ProcessEnv;
	},
) => Promise<Ran>;

/**
 * How long `mycelium sprout` has: the node's own start patience, and a
 * little beside it for the program to judge the folder and say so.
 */
export const SPROUT_PATIENCE_MS = START_PATIENCE_MS + 10_000;

/**
 * How long a worker's sprout onto a machine beside its own has. That
 * machine cuts a tree of its own before the lane starts: on 7 December
 * such starts answered in 44 to 50 s where the tree's repository was
 * warm and in about three minutes where it was cold, past what a start
 * here has, so a cold one was told as answering nothing.
 */
export const BESIDE_PATIENCE_MS = 5 * 60_000;

/**
 * The most characters of mycelium's own words a refusal says: the lines
 * it wrote on stderr as they show (shownLines), the cause first and any
 * hint last, since what it relays may come from a node or a peer.
 */
const MOST_SAID = 500;

/**
 * How `mycelium sprout` opens each line it says of a start itself: the
 * name it asked under, and where it started. Beside an answer that
 * says what to do next, only these are kept, since any other line on
 * stderr may relay a node's or a peer's words, which would then read
 * as part of what to do.
 */
const ITS_OWN = "mycelium sprout: ";

/**
 * What a sprout that may have started says to do where it was asked
 * under no name to join it by, so another ask starts a second cell.
 */
const LOOK_FIRST =
	"look for it in the launcher's Agents before asking again, since another ask starts a second cell";

/**
 * The same from a worker's session asked under no name: its machine has
 * no launcher, and what it can look at is the mesh, which a lane joins
 * as it starts.
 */
const LOOK_ON_THE_MESH =
	"look for it on the mesh before asking again, since another ask begins a second lane";

/**
 * The same from a worker's session asked under no name on a machine
 * beside its own: there mycelium names the start itself and says so
 * before it waits, so the name it said is the one to ask again under.
 */
const ITS_NAME_OR_LOOK =
	"ask again under the name mycelium said it asked under, where it said one, and otherwise look for it on the mesh first, since an ask under no name begins a second lane";

/** What an ask that was itself an ask again says to do, where it too may have started. */
const LOOK_AND_TELL =
	"look for it on the mesh, and tell the person where it isn't there, rather than asking again: this ask was itself asked again under its name, and another would be answered the same";

/**
 * What a lane the node says began is said as where its hold or its
 * machine isn't in a name's shape: a far machine's words, quoted
 * nowhere.
 */
const NO_NAMES_SHAPE =
	"the node answered that a lane began, with a hold or a machine that isn't shaped as a name and isn't said here";

/** Whether a worker's session asks for a lane on a machine beside its own. */
function beside(sprouting: Sprouting): boolean {
	return sprouting.worker === true && Boolean(sprouting.on?.trim());
}

/** The name `sprouting` is asked under, where mycelium takes one. */
function nameOf(sprouting: Sprouting): string | undefined {
	return beside(sprouting) ? sprouting.once?.trim() || undefined : undefined;
}

/**
 * What a named start whose answer can't be read says to do: asked again
 * under its name it would join the same lane and be answered the same,
 * so it is sent to look, not round again.
 */
const LOOK_NOT_AGAIN =
	"look for it on the mesh before asking again, since an ask under the same name would be answered the same";

/**
 * What a sprout of `sprouting` that may have started says to do, or one
 * whose answer came and is `unread`.
 */
function lookFirst(sprouting: Sprouting, unread = false): string {
	const name = nameOf(sprouting);
	if (name && sprouting.again) return LOOK_AND_TELL;
	if (name && unread) return LOOK_NOT_AGAIN;
	if (name) {
		return `ask again under its name, ${name}, which joins the lane if it began and begins no second`;
	}
	if (beside(sprouting)) return ITS_NAME_OR_LOOK;
	return sprouting.worker ? LOOK_ON_THE_MESH : LOOK_FIRST;
}

/** How long `mycelium sprout` has to answer for `sprouting`. */
function patienceFor(sprouting: Sprouting): number {
	return beside(sprouting) ? BESIDE_PATIENCE_MS : SPROUT_PATIENCE_MS;
}

/**
 * The arguments `mycelium sprout` is run with: its answer as JSON, each
 * named value joined to its flag by `=`, and the words after `--`, so
 * no value a model writes that opens with a dash starts an option. A
 * worker's session names no cell it comes from, and it alone names the
 * start, where it names a machine.
 */
export function sproutArguments(sprouting: Sprouting): string[] {
	const named = (flag: string, value: string | undefined): string[] =>
		value?.trim() ? [`${flag}=${value.trim()}`] : [];
	return [
		"sprout",
		"-o",
		"json",
		...named(
			"--in",
			sprouting.folder?.trim().replace(/^~(?=\/|$)/u, homedir()),
		),
		...named("--on", sprouting.on),
		...(sprouting.worker ? [] : named("--from", sprouting.from)),
		...named("--once", nameOf(sprouting)),
		"--",
		sprouting.words.trim(),
	];
}

/**
 * Sprouts `sprouting` as asked from `cwd`, answering where it started and
 * how to join it, or why it didn't, in mycelium's or the node's words.
 */
export async function sprout(
	sprouting: Sprouting,
	cwd: string,
	run: RunProgram = runProgram,
	signal?: AbortSignal,
): Promise<SproutAnswer> {
	const unasked = refusedUnasked(sprouting);
	if (unasked) return { ok: false, reason: unasked };
	const patience = patienceFor(sprouting);
	const ran = await run("mycelium", sproutArguments(sprouting), {
		cwd,
		timeoutMs: patience,
		...(signal ? { signal } : {}),
	});
	const never = neverRan(ran, cwd);
	if (never) return { ok: false, reason: never };
	const answer = answered(ran, sprouting, patience);
	// It ran, so its ask may be with the node whatever it came to: the
	// name goes back with every ending but the node's own word that
	// nothing started, since a fresh one on the next ask would begin a
	// second lane beside one this ask did begin.
	const name = nameOf(sprouting);
	return answer.ok || !name || answer.nothingStarted
		? answer
		: { ...answer, under: name };
}

/** Why `sprouting` is refused here before mycelium is asked, if it is. */
function refusedUnasked(sprouting: Sprouting): string | undefined {
	if (!sprouting.words.trim()) {
		return "a sprout needs words or a link to start from";
	}
	const on = sprouting.on?.trim();
	if (!(on && /^~(?:\/|$)/u.test(sprouting.folder?.trim() ?? ""))) {
		return undefined;
	}
	// ~ here is this machine's home, which another's may not be, so it
	// is never sent on as this one's: the person gets the folder they
	// meant, not a path that names nothing there. A machine beside a
	// worker's takes a zone within its checkout, and what else is no
	// zone its node refuses in its own words.
	return sprouting.worker
		? `name the zone it works in on ${on} as a path of plain parts within its checkout, such as areas/reef, since ~ is read as this machine's home and a room beside this one takes a zone alone`
		: `name the folder in full as it is on ${on}, since ~ is read as this machine's home`;
}

/** Why mycelium never ran from `cwd`, where `ran` says it didn't. */
function neverRan(ran: Ran, cwd: string): string | undefined {
	if (ran.noFolder) {
		return `this session's folder, ${cwd}, is gone, so mycelium can't run from it`;
	}
	if (ran.missing) {
		return "mycelium isn't installed here, so nothing can be sprouted";
	}
	if (ran.neverRan) {
		return `mycelium sprout couldn't be started here (${ran.neverRan}), so nothing was sprouted`;
	}
	return undefined;
}

/**
 * A node's own `answer`, with what to do next added where it says the
 * ask was sent on and went unanswered, so the lane may have begun.
 */
function told(answer: SproutAnswer, then: string): SproutAnswer {
	return answer.ok || !answer.mayLand
		? answer
		: { ...answer, reason: `${answer.reason}${then}` };
}

/** What a run of `mycelium sprout` for `sprouting` that `ran` came to. */
function answered(
	ran: Ran,
	sprouting: Sprouting,
	patience: number,
): SproutAnswer {
	const look = lookFirst(sprouting);
	const said = shownLines(ran.stderr, MOST_SAID);
	// What it said itself before it was cut off is kept: asked under no
	// name, mycelium names the start itself and says so before it waits,
	// the one line that says how to ask again and begin nothing twice.
	const own = shownLines(ran.stderr, MOST_SAID, ITS_OWN);
	const aside = own ? ` (${own})` : "";
	if (ran.timedOut) {
		return {
			ok: false,
			reason: `mycelium sprout answered nothing within ${patience / 1000} s${aside}, so ${look}`,
			mayLand: true,
		};
	}
	if (ran.stopped) {
		return {
			ok: false,
			reason: `the turn was stopped before mycelium sprout answered${aside}, so ${look}`,
			mayLand: true,
		};
	}
	const line = replyIn(ran.stdout);
	// Asked again, under a name or none, it would be answered the same.
	if (line && laneIn(line) === "unshaped") {
		return {
			ok: false,
			reason: `${NO_NAMES_SHAPE}${aside}, so ${lookFirst(sprouting, true)}`,
			mayLand: true,
		};
	}
	// A failed run whose last line isn't the node's JSON says why on
	// stderr, which beats saying its stdout can't be read.
	const then = `${aside}, so ${look}`;
	if (ran.code === 0) {
		return startedOrMayLand(
			line,
			ran.stdout,
			then,
			`${aside}, so ${lookFirst(sprouting, true)}`,
		);
	}
	if (ran.code === null) {
		// What it wrote before the signal counts only when it says started
		// or refused; anything else is a run cut short.
		const answer = line ? answeredBy(line) : undefined;
		if (answer && (answer.ok || (line && refusedByNode(line)))) {
			return told(answer, then);
		}
		// Ended by a signal nobody here sent, as the OOM killer's: its ask
		// may already be with the node.
		return {
			ok: false,
			reason: `mycelium sprout was ended before it answered${aside}, so ${look}`,
			mayLand: true,
		};
	}
	// Its JSON counts only where it says started or refused; any other,
	// a bare number say, beats nothing stderr says of why it failed.
	const answer = line ? answeredBy(line) : undefined;
	if (answer && (answer.ok || (line && refusedByNode(line)) || !said)) {
		return told(answer, then);
	}
	// Quoted as written, since unreadAnswer cleans it, and cleaned twice
	// its lines would read as one, cut where its last should show.
	if (!said && shownLines(ran.stdout, 1)) return unreadAnswer(ran.stdout);
	return {
		ok: false,
		reason:
			said ||
			`mycelium sprout ended with ${ran.code ?? "no code"} and said ${ran.stderr.trim() || ran.stdout.trim() ? NOTHING_SHOWN : "nothing"}`,
	};
}

/**
 * What a sprout that ended well answered: started, or the node's own
 * refusal, else a reply this harness can't read, which may still have
 * started a cell, so the model is told `unread`: what mycelium said
 * beside it and what to do before asking again. A refusal saying the
 * ask was sent on and went unanswered is told `then` likewise. With no
 * `line`, every line of its `stdout` that shows is quoted (shownLines),
 * or it says whether it wrote nothing, or nothing shown.
 */
function startedOrMayLand(
	line: string | undefined,
	stdout: string,
	then: string,
	unread: string,
): SproutAnswer {
	const answer = line
		? answeredBy(line)
		: shownLines(stdout, 1)
			? unreadAnswer(stdout)
			: {
					ok: false as const,
					reason: `mycelium sprout ended with 0 and said ${stdout.trim() ? NOTHING_SHOWN : "nothing"}`,
				};
	if (answer.ok || (line && refusedByNode(line))) return told(answer, then);
	return {
		ok: false,
		reason: `${answer.reason}${unread}`,
		mayLand: true,
	};
}

/**
 * A sprout's answer read: the lane a worker's sprout began, which the
 * node answers as `Ok.Sprouted` with its hold and its machine and no
 * more, each taken only in a name's shape, else what a start's answer
 * reads as (node.ts).
 */
function answeredBy(line: string): SproutAnswer {
	const lane = laneIn(line);
	if (lane === "unshaped") {
		return { ok: false, reason: NO_NAMES_SHAPE, mayLand: true };
	}
	return lane ? { ok: true, sprouted: lane } : startedFrom(line);
}

/**
 * The lane `line` says began, "unshaped" where it says one began whose
 * hold or machine isn't in a name's shape, or nothing where it says no
 * lane.
 */
function laneIn(line: string): Lane | "unshaped" | undefined {
	let reply: unknown;
	try {
		reply = JSON.parse(line);
	} catch {
		// Not JSON, which a start's reader says it can't read.
	}
	if (!(isRecord(reply) && isRecord(reply.Ok) && "Sprouted" in reply.Ok)) {
		return undefined;
	}
	const lane = reply.Ok.Sprouted;
	if (
		isRecord(lane) &&
		typeof lane.machine === "string" &&
		typeof lane.held === "string" &&
		shapedAsName(lane.machine) &&
		shapedAsName(lane.held)
	) {
		return { machine: lane.machine, held: lane.held };
	}
	return "unshaped";
}

/** Whether `line` is the node's own refusal, `{ "Err": ... }`. */
function refusedByNode(line: string): boolean {
	try {
		const reply: unknown = JSON.parse(line);
		return isRecord(reply) && typeof reply.Err === "string";
	} catch {
		// Not JSON, so not the node's refusal.
		return false;
	}
}

/** Runs a program as {@link RunProgram} says, through node's execFile. */
export const runProgram: RunProgram = (program, args, options) =>
	new Promise((resolve) => {
		try {
			runFile(program, args, options, resolve);
		} catch (error) {
			// Node throws some spawn failures (ENOTDIR for a cwd that's a
			// file) rather than handing them to the callback.
			const why =
				isRecord(error) && typeof error.code === "string" ? error.code : "";
			resolve({
				code: null,
				stdout: "",
				stderr: "",
				neverRan: why || String(error),
			});
		}
	});

/** Runs `program` through execFile, resolving with what it came to. */
function runFile(
	program: string,
	args: readonly string[],
	options: Parameters<RunProgram>[2],
	resolve: (ran: Ran) => void,
): void {
	execFile(
		program,
		[...args],
		{
			cwd: options.cwd,
			timeout: options.timeoutMs,
			encoding: "utf8",
			...(options.signal ? { signal: options.signal } : {}),
			...(options.env ? { env: options.env } : {}),
		},
		(error, stdout, stderr) => {
			// A system error's code (EAGAIN, EACCES) is the spawn's own
			// failure: the program never ran. Node's own codes (ERR_...), such
			// as its kill of a run past its output's limit, come from one that
			// ran and may have asked the node.
			const failedToSpawn =
				typeof error?.code === "string" &&
				/^E[A-Z0-9]+$/u.test(error.code) &&
				error.code !== "ENOENT" &&
				error.name !== "AbortError"
					? error.code
					: undefined;
			const code =
				error === null ? 0 : typeof error.code === "number" ? error.code : null;
			resolve({
				code,
				stdout,
				stderr,
				// A folder that's gone fails as ENOENT too, never
				// running the program, which may well be installed.
				...(error?.code === "ENOENT"
					? existsSync(options.cwd)
						? { missing: true }
						: { noFolder: true }
					: {}),
				...(failedToSpawn ? { neverRan: failedToSpawn } : {}),
				...(error?.name === "AbortError"
					? { stopped: true }
					: error?.killed === true
						? { timedOut: true }
						: {}),
			});
		},
	);
}
