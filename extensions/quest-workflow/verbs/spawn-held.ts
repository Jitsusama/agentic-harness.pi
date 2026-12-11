/**
 * Spawn on a chosen machine: the session is started held by the
 * machine's mycelium node (Jitsusama/mycelium), through that machine's
 * own node when it is another, and a terminal here is opened on the
 * words the node answers that join it. Closing that window leaves the
 * session running, and the words join it again from any terminal.
 *
 * The window is an ordinary terminal driver's, running those words, so
 * no terminal driver knows of mycelium. A held session's own terminal is
 * its holder rather than kitty, so a session it spawns in turn opens a
 * new window rather than a tab beside it.
 *
 * Spawn can also say what the machine must be rather than which it is:
 * the node is asked where that goes first, since spawn must know the
 * machine to choose between resuming here and starting fresh, and the
 * start then names the machine chosen. A dry run asks only where.
 *
 * A spawn that names neither asks the node too, so work goes where there
 * is room: on 15 November 115 sessions ran on optimus and 3 on the work
 * Mac while the node would have picked the Mac (WCJQSG [66388615]). One
 * started on another machine has its quest shared there first, carries
 * its first words in the start, since the file spawn leaves here names
 * nothing there, and opens no window, even when asked: one opened here
 * for a session there lands on Joel's screen (WM4KSZ [a124c9cb]; Joel,
 * 18:45 on 15 November).
 *
 * Each ask of the node says the fence the session declares it runs in
 * (fence-declaration.ts), which the node judges where it may go by; a
 * fresh session whose fence was declared starts with `PI_SANDBOX` set
 * to it.
 *
 * Long because a held start's whole road is one decision read in one
 * place: which machine, what the node is asked, which names a re-ask
 * keeps, and every refusal's words with the way round it names. Split
 * by step, each piece would carry the others' state across files.
 */

import { randomBytes } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { hostname } from "node:os";
import { join, posix, relative, resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { type Exec, spawnExec } from "../../../lib/core/exec/index.ts";
import { shellQuote } from "../../../lib/core/internal/terminal/drivers/shared.ts";
import { isRoom } from "../../../lib/internal/away/room.ts";
import {
	type DeclaredFence,
	FENCE_TESTS,
	type FenceDeclaration,
} from "../../../lib/internal/fence/fence-declaration.ts";
import { declaredSandbox } from "../../../lib/internal/fence/fence-lifted.ts";
import { STAGE_VARIABLE } from "../../../lib/internal/fence/fence-stage.ts";
import type { CwdSource } from "../../../lib/internal/quest/reopening/reopen.ts";
import {
	FIRST_TEXT_VARIABLE,
	FIRST_WORDS_VARIABLE,
} from "../../../lib/internal/quest/sessions/first-words.ts";
import type { SessionView } from "../../../lib/internal/quest/sessions/session-liveness.ts";
import { uuidv7 } from "../../../lib/internal/session/uuidv7.ts";
import { questAddress, sessionAddress } from "../../../lib/mesh/address.ts";
import {
	agentIsPi,
	agentsAt,
	type NodeStart,
	type NodeStarted,
	nodeSocket,
	placeAt,
	placeToStartAt,
	type StartAnswer,
	startAt,
} from "../../../lib/mesh/node.ts";
import {
	type Need,
	namesOtherMachine,
	needFrom,
	needWords,
	type PlaceAnswer,
} from "../../../lib/mesh/placement.ts";
import { NOTHING_SHOWN, shownLines } from "../../../lib/mesh/shown-line.ts";
import {
	describePlan,
	type OpenedTerminal,
	type OpenOptions,
	openTerminal,
	type TerminalLayout,
} from "../../../lib/terminal/index.ts";

/** What a held spawn is asked: where, what, and how its window opens. */
export interface HeldSpawn {
	/** The machine to start on, as its node names it. */
	readonly machine: string;
	/** What the machine was chosen for, if the node chose it. */
	readonly needs: readonly Need[];
	/** The fence the session declares it runs in, told to the node. */
	readonly fence?: FenceDeclaration;
	/**
	 * The sandbox its commands run in, as `PI_SANDBOX` names it, when a
	 * fresh session's fence was declared (`sandboxFor`).
	 */
	readonly sandbox?: DeclaredFence;
	/**
	 * The token the stage lists a fresh spawn by (`STAGE_VARIABLE`), for a
	 * start held on this machine, whose stage it is (council 000144, D).
	 */
	readonly stage?: string;
	/** The shell command the session runs, as spawn resolved it. */
	readonly command: string;
	/**
	 * The command naming the session it starts as `id`, for a fresh pi of
	 * the spawn's own: it is given the start's own name. A start so named
	 * that may still land isn't asked again while its name is kept, since
	 * an older node would start a second pi on its log (council 000052, A;
	 * 000123, A; 000157, A and B).
	 */
	readonly namesSession?: (id: string) => string;
	/**
	 * The session a command of the caller's own resumes, which an earlier
	 * start of it that may still land holds just as a named one does
	 * (council 000187, C).
	 */
	readonly resumes?: string;
	/** The folder spawn resolved, on this machine. */
	readonly cwd: string;
	/**
	 * What chose that folder. The call itself chose it for the machine it
	 * starts on where it named it, or where the session it reopens ran
	 * there: pi finds a session only among the logs of the folder it
	 * starts in, so a reopen in a folder of its own would open a pi with
	 * no session, where a node that hasn't the folder says so. Any other,
	 * or none said, is a folder spawn resolved here, the asker's own or
	 * its quest's tree, which another machine holds only by chance.
	 */
	readonly cwdSource?: CwdSource | "given";
	/** The person's home here. */
	readonly home: string;
	/** The quest the new session loads. */
	readonly questId: string;
	/**
	 * The token naming the first words spawn left for the session, when
	 * it left some (lib/internal/quest/sessions/first-words.ts).
	 */
	readonly firstWords?: string;
	/**
	 * The first words themselves, for a session on another machine, where
	 * no file this machine left can reach it.
	 */
	readonly firstText?: string;
	/**
	 * The address of the cell that asked for the session, said to the
	 * node with the start; the spawning session's own, where it asks for
	 * itself.
	 */
	readonly madeBy?: string;
	/**
	 * Says a line in the quest's journal, where the person reads it: that
	 * sharing the quest lifted a taking back of his; whether it was
	 * written, so the answer says where it wasn't. Absent, it is said in
	 * the answer alone.
	 */
	readonly journal?: (line: string) => boolean;
	/**
	 * Draws what the marks around a quote of mycelium's words are made
	 * of; twelve random hex digits unless a test names its own.
	 */
	readonly mark?: () => string;
	readonly layout?: TerminalLayout;
	readonly options: OpenOptions;
}

/** What came of a held spawn, for spawn to say. */
export type HeldSpawnOutcome =
	| {
			readonly ok: false;
			readonly refusal: string;
			/**
			 * No node was reached to ask, and no earlier start under this
			 * ask's name may land, so a window here would be the only pi.
			 * A node's own refusal is its ruling and never this.
			 */
			readonly noNodeAsked?: true;
			/**
			 * The start may still land, so no other way of starting it may be
			 * offered: that would be a second pi for one session.
			 */
			readonly mayStillStart?: true;
	  }
	| {
			readonly ok: true;
			readonly planned: boolean;
			readonly message: string;
			readonly details: Record<string, unknown>;
			/** The session it started under, and the command naming it, where `namesSession` named one. */
			readonly named?: { readonly sessionId: string; readonly command: string };
	  };

/** How a held spawn asks a node to start; the machine's node by default. */
export type StartOnNode = (
	start: Parameters<typeof startAt>[1],
) => Promise<StartAnswer>;

const askTheNode: StartOnNode = (start) => startAt(nodeSocket(), start);

/**
 * How long a start the node never answered is asked again under its
 * name: it lands within the node's own patience or not at all, and a
 * spawn asked again after this is meant afresh.
 */
const UNANSWERED_FOR_MS = 10 * 60_000;

/**
 * The names this process gives the starts it asks of a node: each start
 * a name of its own, but a start asked again while one just like it went
 * unanswered takes that one's name, so the node answers the start that
 * may still be landing rather than starting a second (KP0L6A, 19
 * November: a start answered after 45 s landed, and the retry started
 * another).
 */
export interface StartNames {
	/** The name to ask `start` under. */
	nameFor(start: Omit<NodeStart, "once">): string;
	/**
	 * Whether `name`, still being asked, was an earlier start's, which may
	 * yet land whatever this ask is answered.
	 */
	reused(name: string): boolean;
	/** Hears how the start asked under `name` was answered. */
	heard(name: string, answer: StartAnswer): void;
}

/**
 * A start as spawn asks it, as a key for one just like it. The keys a
 * spawn here leaves its first words and its stage's listing under are
 * new each time, so they are left out: a start asked again is told as
 * the first was (council 000017, B).
 */
function likeness(start: Omit<NodeStart, "once">): string {
	return JSON.stringify([
		start.machine,
		start.needs ?? [],
		start.fence ?? null,
		start.folder ?? null,
		start.command.filter(
			(word) =>
				!(
					word.startsWith(`${FIRST_WORDS_VARIABLE}=`) ||
					word.startsWith(`${STAGE_VARIABLE}=`)
				),
		),
	]);
}

/** Start names kept in memory, judged by the clock `now`. */
export function startNames(now: () => number = Date.now): StartNames {
	// Each start still being asked, by name, with its likeness; a start
	// just like one in flight is another start, so it is named afresh.
	const asking = new Map<
		string,
		{ like: string; reused: boolean; at: number | undefined }
	>();
	// Each start the node took and never answered, or answered in words
	// this harness can't read, by likeness, till it is asked again or its
	// time is up.
	const unanswered = new Map<string, { name: string; at: number }>();
	return {
		nameFor(start) {
			for (const [like, one] of unanswered) {
				if (now() - one.at >= UNANSWERED_FOR_MS) unanswered.delete(like);
			}
			const like = likeness(start);
			const earlier = unanswered.get(like);
			// A session's own kind of id, since a start may name its session by it.
			const name = earlier?.name ?? uuidv7();
			unanswered.delete(like);
			asking.set(name, {
				like,
				reused: earlier !== undefined,
				at: earlier?.at,
			});
			return name;
		},
		reused(name) {
			return asking.get(name)?.reused ?? false;
		},
		heard(name, answer) {
			const one = asking.get(name);
			asking.delete(name);
			if (one === undefined || answer.ok) return;
			if (!answer.nothingStarted) {
				unanswered.set(one.like, { name, at: now() });
			} else if (one.reused && one.at !== undefined) {
				// Unheard, or refused by a node that may know no start names,
				// this ask says nothing of the earlier start under its name,
				// which may still land: it is kept, as long as it was to be
				// kept, for the next ask (council 000017, A).
				unanswered.set(one.like, { name, at: one.at });
			}
		},
	};
}

const namesHere = startNames();

/** How spawn asks a node where work goes; the machine's node by default. */
export type PlaceOnNode = (
	needs: readonly Need[],
	fence?: FenceDeclaration,
) => Promise<PlaceAnswer>;

/**
 * Where, counting nothing: work placed with needs starts through the
 * node's own start wherever it goes, which counts it there.
 */
const askWhere: PlaceOnNode = (needs, fence) =>
	placeAt(nodeSocket(), needs, undefined, fence);

/**
 * Where, for a spawn that starts here itself when the node answers this
 * machine: the node counts that answer as a start, so the next spawn of
 * a burst weighs it rather than being told the same machine before the
 * session shows.
 */
const askToStart: PlaceOnNode = (needs, fence) =>
	placeToStartAt(nodeSocket(), needs, undefined, fence);

/**
 * How a spawn shares its quest with the machines this one links with,
 * giving it to `machine`, the one it starts on: a worker room is served
 * only a quest it was given. With `seated`, it is given as a seat's
 * own: to write as well as read, as a room's lane writes its own record
 * home (WCJQSG [5e2254ac], 4 December), with the files a read share
 * sends and no more. Before, a room's journal reached home only relayed
 * by hand; and `share --write`, which this asked until 5 December,
 * sends the quest's whole scratch handover with the grant, 133 MB over
 * the home line for one seat that day (KP0L6A [c85a3cbc]). `readOnly`
 * says a mycelium from before `share --seat` gave it to read alone,
 * or, on a share that failed, that only such a share could be asked.
 * `lifted` says the share lifted a taking back of the quest from that
 * machine, and is when that taking back was made, or the empty string
 * where its line named a lift with no time that reads, as the node says
 * it on the share's own line whatever came of the share after: a person's
 * taking back is no ban on a later spawn, so it must be said where he
 * reads it (the security desk, 7 December), which is the spawn's answer
 * and the quest's journal. `said` is what a share that worked said to
 * the person on its stderr, quoted where its line gives no time for a
 * lift: where it says none, as an older node's does, and where it
 * names one at no time that reads, since those words may say when.
 */
export type ShareQuest = (
	questId: string,
	machine: string,
	seated?: boolean,
) => Promise<
	| {
			readonly ok: true;
			readonly readOnly?: true;
			readonly said?: string;
			readonly lifted?: string;
	  }
	| {
			readonly ok: false;
			reason: string;
			readonly readOnly?: true;
			readonly lifted?: string;
	  }
>;

/**
 * What a mycelium from before `share --seat` says of the word, as a
 * room's mycelium said it on 5 December, exiting 64. Read with its
 * exit, never from a version: the word is what is asked for.
 */
const SEAT_UNKNOWN = /unexpected argument '--seat'/;

/** What a session is told whose quest reached its room to read only. */
const READ_ONLY_TOLD =
	"Your quest is shared with this room to read only, since the machine that started you has a mycelium from before share --seat. What you write of its record here, a tick or a journal line, stays on this room and reaches no other machine.";

/** The most characters quoted of why a quest couldn't be shared. */
const MOST_SHARE_SAID = 200;

/**
 * What opens a line mycelium says to the person, on its stderr, beside
 * its progress and its answer.
 */
const SAID_TO_PERSON = "mycelium: ";

/** The most characters quoted of what a share that worked said. */
const MOST_SHARE_TOLD = 600;

/** The most characters quoted of why the node placed a spawn nowhere. */
const MOST_PLACE_SAID = 500;

/** How long sharing a quest may take before the spawn goes on without. */
const SHARE_PATIENCE_MS = 60_000;

/**
 * How many seconds a share waits for the machine to hold the quest: long
 * enough for its record, which lands first, and short of a scratch's
 * bundles, which go on landing as the session starts.
 */
const SHARE_LANDING_S = 20;

/**
 * A time as the node writes one (RFC 3339), whole, so nothing else a
 * line holds there is ever said as when a taking back was made.
 */
const A_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?(Z|[+-]\d\d:\d\d)$/;

/** How a spawn says that what follows of mycelium's stands between two marks. */
const BETWEEN_MARKS = "between two marks drawn after its words were read";

/**
 * `said`, which is mycelium's and may relay a peer's words, between
 * two of one mark, so it ends where the spawn ends it and the spawn's
 * own words go on after. The mark is drawn by `draw` once the words
 * are in hand, and drawn longer while they hold it: a mark known
 * before the words were read can be written into them, as our own
 * council wrote the fixed one this had, inside another and in other
 * letters, and what follows it then reads as the spawn's.
 */
function betweenMarks(said: string, draw: () => string): string {
	let drawn = draw();
	while (said.includes(`[mark ${drawn}]`)) drawn += draw();
	const mark = `[mark ${drawn}]`;
	return `${mark} ${said} ${mark}`;
}

/**
 * Whether what a share's line says under `lifted_taking_back` names a
 * lift: anything but the ways a line says there was none, which are
 * null, false, zero, and an empty string, list or record.
 */
function namesALift(made: unknown): boolean {
	if (made === null || made === undefined || made === false) return false;
	if (typeof made === "string") return made.trim() !== "";
	if (typeof made === "number") return made !== 0;
	// A list is a record of its places, so an empty one has none.
	if (typeof made === "object") return Object.keys(made).length > 0;
	return true;
}

/** When a taking back was made, as a spawn says it: `lifted`, or that its line gave no time. */
function madeAt(lifted: string): string {
	return lifted === ""
		? "made at a time the share's line didn't give"
		: `made at ${lifted}`;
}

/** What mycelium's own line on stdout says of a share. */
interface ShareLine {
	/**
	 * The quest was given and is still landing: its record, which is
	 * what the session loads, is there or on its way, so the spawn
	 * counts it as shared.
	 */
	readonly behind: boolean;
	/**
	 * When the taking back this share lifted was made
	 * (`lifted_taking_back`, from 7 December's node on), said whatever
	 * came of the share after, since the gift stands either way. The
	 * empty string where the line names a lift and no time that reads:
	 * taken for no lift, it was said nowhere.
	 */
	readonly lifted?: string;
}

/** What mycelium's answer on `stdout` says of the share, read line by line. */
function shareLine(stdout: string): ShareLine {
	let behind = false;
	let lifted: string | undefined;
	for (const line of stdout.split("\n")) {
		try {
			const said: unknown = JSON.parse(line);
			if (typeof said !== "object" || said === null) continue;
			if ("reason" in said && said.reason === "behind") behind = true;
			if (!("lifted_taking_back" in said)) continue;
			const made = said.lifted_taking_back;
			if (!namesALift(made)) continue;
			const time =
				typeof made === "string" && A_TIME.test(made) ? made : undefined;
			// A time one line gave stands over another line's that doesn't read.
			lifted = time ?? lifted ?? "";
		} catch {
			// A line that isn't JSON is words, which the reason quotes instead.
		}
	}
	return lifted === undefined ? { behind } : { behind, lifted };
}

/** Shares `questId` through mycelium, saying why when it couldn't. */
export function shareThrough(exec: Exec): ShareQuest {
	return async (questId, machine, seated = false) => {
		const words = [
			"share",
			questId,
			"--to",
			machine,
			"--wait",
			"--within",
			String(SHARE_LANDING_S),
		];
		let answer = await exec("mycelium", seated ? [...words, "--seat"] : words);
		// A mycelium that doesn't know the word gives the quest to read, as
		// every share did before it, rather than not at all. It is not
		// asked for `--write` in its place, which sends the whole scratch.
		const readOnly =
			seated &&
			answer.code !== 0 &&
			SEAT_UNKNOWN.test(stripVTControlCharacters(answer.stderr));
		// The first share's line is read before it is asked again: one that
		// lifted a taking back and then failed leaves none for the second
		// to lift, so its line would say nothing of it.
		const first = readOnly ? shareLine(answer.stdout).lifted : undefined;
		if (readOnly) answer = await exec("mycelium", words);
		const { code, stdout, stderr } = answer;
		// Read before the exit is, since a share that lifted a taking back
		// says so whatever came of it after.
		const read = shareLine(stdout);
		// A time that reads stands over one that doesn't, whichever
		// share's line gave it, as it does between one share's lines.
		// With no time from either, the second line's own word stands,
		// else the first's that there was a lift.
		const kept = read.lifted || first;
		const line = kept === undefined ? read : { ...read, lifted: kept };
		const lifted = line.lifted === undefined ? {} : { lifted: line.lifted };
		if (code === 0 || line.behind) {
			// Its stderr is quoted where its line gives no time for a lift:
			// where it says none, as an older node's, and where it names one
			// at no time that reads, since those words may say when. Never
			// for one still landing, which says there only how far it got.
			const said =
				code === 0 && !line.lifted
					? shownLines(stderr, MOST_SHARE_TOLD, SAID_TO_PERSON)
					: "";
			return {
				ok: true,
				...(readOnly ? { readOnly: true as const } : {}),
				...(said ? { said } : {}),
				...lifted,
			};
		}
		// Quoted as it shows, since what share relays may be a peer's: its
		// stderr's lines, cause and hint both, else its stdout's, else that
		// it said nothing that shows, so withheld words never read as none.
		const said =
			shownLines(stderr, MOST_SHARE_SAID) ||
			shownLines(stdout, MOST_SHARE_SAID);
		// A failed share's hint names the share this mycelium can run.
		const asked = { ...(readOnly ? { readOnly } : {}), ...lifted };
		if (said) return { ok: false, reason: said, ...asked };
		const wrote = stderr.trim() || stdout.trim();
		return {
			ok: false,
			...asked,
			reason: wrote
				? `mycelium share exited ${code} and said ${NOTHING_SHOWN}`
				: `mycelium share exited ${code}`,
		};
	};
}

const shareByMycelium: ShareQuest = shareThrough(
	spawnExec({ timeoutMs: SHARE_PATIENCE_MS }),
);

/**
 * How a spawn makes the folder a lane works in on a cloud room, before
 * its start names it: a room's node takes a folder a start names only
 * where it is one there already.
 */
export type MakeRoomFolder = (
	machine: string,
	folder: string,
) => Promise<{ readonly ok: true } | { readonly ok: false; reason: string }>;

/** How long making a lane's folder may take before the spawn goes on without. */
const MAKE_PATIENCE_MS = 60_000;

/** The most characters quoted of why a lane's folder couldn't be made. */
const MOST_MAKE_SAID = 200;

/** The shell a room's run names by its path, as every room's system has it. */
const ROOM_SHELL = "/run/current-system/sw/bin/bash";

/**
 * What makes the folder named as `$0` and says so: a folder already
 * there counts only when it is a real one the run's own account owns, as
 * a start asked again under its kept name finds the one it made.
 */
const MAKES_FOLDER =
	'mkdir -- "$0" 2>/dev/null; [ -d "$0" ] && [ ! -L "$0" ] && [ -O "$0" ] && echo "folder-ready $0"';

/**
 * What mycelium said of `machine` itself, where it said why each
 * machine of the realm wasn't taken: a run nothing takes answers one
 * line naming every machine, 8,444 bytes of it on 4 December, with why
 * the one asked for refused ("not yet keyed and at main") far past what
 * a reason quotes (PUR3W9 [0828d25e]). All it said where no part of it
 * opens with the machine.
 */
function saidOf(machine: string, said: string): string {
	const own = said
		.split(";")
		.map((part) => part.trim())
		.filter((part) => part.startsWith(`${machine} `));
	return own.length > 0 ? own.join("; ") : said;
}

/**
 * Makes `folder` on `machine` through a mycelium run begun in the
 * room's trees, as start-world makes a lane's (PUR3W9 [237c8138]): the
 * run lands as the room's worker, so the folder is the worker's, which
 * the node's own account can enter and the lane can write.
 */
export function makeFolderThrough(exec: Exec): MakeRoomFolder {
	return async (machine, folder) => {
		const { code, stdout, stderr } = await exec("mycelium", [
			"run",
			"--need",
			`machine=${machine}`,
			"--folder",
			ROOM_TREES,
			"--",
			ROOM_SHELL,
			"-c",
			MAKES_FOLDER,
			folder,
		]);
		const ready = stdout
			.split("\n")
			.some((line) => line.trim() === `folder-ready ${folder}`);
		if (code === 0 && ready) return { ok: true };
		const said =
			shownLines(saidOf(machine, stderr), MOST_MAKE_SAID) ||
			shownLines(stdout, MOST_MAKE_SAID);
		return {
			ok: false,
			reason: said || `mycelium run exited ${code} and said ${NOTHING_SHOWN}`,
		};
	};
}

const makeFolderByMycelium: MakeRoomFolder = makeFolderThrough(
	spawnExec({ timeoutMs: MAKE_PATIENCE_MS }),
);

/** What a spawn may reopen, and what it tells the node because of it. */
export interface Reopening<R> {
	/** It resumes here, so the node is not asked. */
	readonly holds: boolean;
	/** The fence told the node, which covers whatever then starts. */
	readonly claim: FenceDeclaration;
	/** What reopens once it is known whether the spawn lands here. */
	readonly reopens: (here: boolean) => R | undefined;
	/** The idle session left behind because the spawn starts elsewhere. */
	readonly leaves: (here: boolean) => LeftIdle | undefined;
}

/** An idle session a spawn left behind, and where its log is found. */
export interface LeftIdle {
	readonly id: string;
	readonly cwd?: string;
}

/**
 * What a spawn reopens, and the fence it claims for it.
 *
 * Only a live session holds a spawn on this machine. An idle one is
 * yesterday's work, so the node is asked as for any fresh start, and a
 * spawn placed on another machine starts fresh there rather than
 * reopening here. On 22 November nearly every quest had an idle session,
 * so every spawn stayed on an optimus the node had already called over
 * and named the Mac for (9T2BBY [1f965feb]).
 *
 * A reopen runs with no sandbox, so the claim covers it wherever one
 * may happen. An idle session whose reopen would claim another fence
 * than a fresh start, as under a strict fence, holds the spawn here
 * just as a live one does: the node is told the reopen's claim, and the
 * session reopens as it did before, rather than a fresh start losing
 * its history to place a rare strict quest.
 */
export function whatReopens<R extends object>(
	resumable: R | undefined,
	sessions: readonly Pick<SessionView, "id" | "liveness" | "cwd">[],
	claimFor: (resumes: boolean) => FenceDeclaration,
): Reopening<R> {
	const id =
		resumable !== undefined &&
		"id" in resumable &&
		typeof resumable.id === "string"
			? resumable.id
			: undefined;
	const session = sessions.find((each) => each.id === id);
	const live = session?.liveness === "live";
	const reopenClaimsOther =
		id !== undefined && claimFor(true).kind !== claimFor(false).kind;
	const holds = id !== undefined && (live || reopenClaimsOther);
	const claim = claimFor(holds);
	const reopens = (here: boolean): R | undefined =>
		here ? resumable : undefined;
	return {
		holds,
		claim,
		reopens,
		leaves: (here) =>
			id === undefined || here || live
				? undefined
				: { id, ...(session?.cwd ? { cwd: session.cwd } : {}) },
	};
}

/** What a spawn already asked for, which keeps it on this machine. */
export interface StaysAsked {
	/** A live session of the quest's resumes here, with its history. */
	readonly resumes: boolean;
	/**
	 * An idle session of the quest it would reopen, which a holder may
	 * still run quietly or keep parked: placed here, it reopens as before,
	 * settled first, since a second pi on one log would split it.
	 */
	readonly reopens?: boolean;
	/** A host the call named, which is this machine's. */
	readonly host?: string;
	/** A command the call named, of the caller's own. */
	readonly command?: string;
	/** Only a plan is asked for, so nothing starts to be counted. */
	readonly dryRun?: boolean;
	/** The fence it declares, which the node places it by. */
	readonly fence?: FenceDeclaration;
	/**
	 * Told why, as it shows, where no cloud machine took a spawn naming
	 * neither a machine nor a need and it was placed as plain work: the
	 * node's reasons, or why the spawn can't use the one the node chose.
	 */
	readonly noCloud?: (why: string, machine: string) => void;
	/**
	 * Why this spawn can't use `machine`, a cloud machine the node chose
	 * for it, or nothing where it can. One it can't use counts as none:
	 * the need was the harness's own, so it refuses nothing the caller
	 * asked for.
	 */
	readonly cloudRefuses?: (machine: string) => string | undefined;
}

/**
 * The machine a spawn starts on once `machineFor` chose `machine` for
 * `needs`: that one, or with neither, wherever the node places work that
 * needs a cloud machine, so it starts as a held cell of the node rather
 * than in a bare window or a pi host (Joel, 1 December: agents "need to
 * be running in mycelium, not stranded pi hosts"). It says the need
 * because a node weighs how new a machine's kit is only for work that
 * needs a cloud machine: asked with no needs it placed a start on
 * whichever had headroom, an old one among them (10 December). Where no
 * cloud machine takes it, it goes wherever the node places work that
 * needs nothing, this machine included, and `noCloud` is told why: a
 * realm with no cloud machine still starts its work. A
 * session that resumes here, a host or a command the call named go as
 * they say, and a node that doesn't answer leaves it to a window here. An
 * idle session it reopens, placed here, reopens as before rather than
 * held, so whatever holds it is settled first. A quest needing Joel's
 * screen, Linux or KVM says so in its needs, which the node was asked.
 *
 * Only a reopen placed here starts itself, so only it asks to start
 * (`askToStart`); every other spawn starts through the node's start,
 * which counts it, so asks where alone.
 */
export async function machineByDefault(
	machine: string | undefined,
	needs: readonly Need[],
	asked: StaysAsked,
	place: PlaceOnNode = asked.reopens && !asked.dryRun ? askToStart : askWhere,
	name: string = hostname(),
): Promise<string | undefined> {
	if (machine !== undefined || needs.length > 0) return machine;
	if (asked.resumes || asked.host?.trim() || asked.command?.trim()) {
		return undefined;
	}
	// An idle session to reopen stays where the node places plain work,
	// this machine included: asked for a cloud machine it could never be
	// reopened here.
	const cloud = asked.reopens ? undefined : await place([CLOUD], asked.fence);
	const unusable = cloud?.ok ? asked.cloudRefuses?.(cloud.machine) : undefined;
	if (cloud?.ok && unusable === undefined) return cloud.machine;
	// No node was there to ask, so asking again is the same wait for the
	// same nothing.
	if (cloud !== undefined && !cloud.ok && cloud.unreached) return undefined;
	const answer = await place([], asked.fence);
	if (!answer.ok) return undefined;
	const why = cloud?.ok ? unusable : cloud?.reason;
	// The node's line may relay another machine's words, so it is said
	// as it shows.
	if (why !== undefined)
		asked.noCloud?.(
			shownLines(why, MOST_PLACE_SAID) || NOTHING_SHOWN,
			answer.machine,
		);
	return asked.reopens && isThisMachine(answer.machine, name)
		? undefined
		: answer.machine;
}

/** The need a spawn naming neither a machine nor a need says. */
const CLOUD: Need = { kind: "cloud" };

/** The machine a spawn starts on, and what it was chosen for. */
export type Chosen =
	| { readonly ok: false; readonly refusal: string }
	| {
			readonly ok: true;
			readonly machine: string | undefined;
			readonly needs: readonly Need[];
	  };

/**
 * The machine a spawn asking `machine` and needing `words` starts on:
 * the one asked when it needs nothing more, else wherever the node
 * places work needing all of them, the machine asked among them.
 */
export async function machineFor(
	machine: string | undefined,
	words: readonly string[],
	place: PlaceOnNode = askWhere,
	fence?: FenceDeclaration,
): Promise<Chosen> {
	const needs: Need[] = [];
	for (const word of words) {
		const read = needFrom(word.trim());
		if (!read.ok) return { ok: false, refusal: `${read.reason}.` };
		needs.push(read.need);
	}
	const other =
		machine === undefined
			? undefined
			: needs.find((need) => namesOtherMachine(need, machine));
	if (machine !== undefined && other !== undefined) {
		return {
			ok: false,
			refusal: `machine names ${machine} but needs names ${needWords(other)}, and a session starts on one machine; name it once.`,
		};
	}
	if (needs.length === 0) return { ok: true, machine, needs };
	const all: Need[] =
		machine === undefined
			? needs
			: [...needs, { kind: "machine", value: machine }];
	const answer = await place(all, fence);
	if (!answer.ok) {
		return {
			ok: false,
			// Quoted as it shows, since the node's words may relay a peer's.
			refusal: `Nothing was started, since mycelium's node placed it nowhere: ${shownLines(answer.reason, MOST_PLACE_SAID) || NOTHING_SHOWN}.`,
		};
	}
	return { ok: true, machine: answer.machine, needs };
}

/** How spawn asks which command starts an agent session on each machine. */
export type AgentsOnNode = () => Promise<
	ReadonlyMap<string, string> | undefined
>;

/** The agent command each machine in this session's realm declares. */
export const askAgents: AgentsOnNode = () => agentsAt(nodeSocket());

/**
 * Whether any machine in `agents` starts another agent in pi's place, so
 * a spawn asked where it runs, before it is known where, can't vouch for
 * a fence only pi keeps.
 */
export function swapsAgent(
	agents: ReadonlyMap<string, string> | undefined,
): boolean {
	return [...(agents?.values() ?? [])].some((agent) => !agentIsPi(agent));
}

/**
 * The agents started in pi's place, each once, as words: on `machine`
 * alone when a spawn names where it runs, else on any of the realm's,
 * since it is not yet known where it lands. Empty when none is.
 */
export function swappedAgents(
	agents: ReadonlyMap<string, string> | undefined,
	machine?: string,
): string {
	const starting =
		machine === undefined
			? [...(agents?.values() ?? [])]
			: [agents?.get(machine) ?? "pi"];
	const swapped = new Set(starting.filter((agent) => !agentIsPi(agent)));
	return [...swapped].join(" and ");
}

/**
 * `command` as `machine` starts an agent session in this session's realm:
 * spawn's own `pi`, fresh or resuming, becomes the command the machine's
 * node declares, which is pi-claude in the realm Joel's own Claude plan
 * works in, so a session there stays off the work mesh. A command the
 * call named, a machine that declares none, and a node that doesn't
 * answer all keep the command as it is.
 */
export async function agentCommand(
	command: string,
	machine: string,
	agents: AgentsOnNode = askAgents,
): Promise<string> {
	if (command !== "pi" && !command.startsWith("pi ")) return command;
	const agent = (await agents())?.get(machine);
	// A path to pi is swapped in too, and stays pi: runsAsAsked reads it so,
	// for the model it carries and the fence it claims.
	return agent && agent !== "pi" ? `${agent}${command.slice(2)}` : command;
}

/**
 * Whether a command opens with the word `pi`, alone or with flags: the
 * word a node's agent takes the place of, and what a holder's `--` must
 * be followed by. Not whether a fence reaches what it runs, which
 * spawn-stage.ts's `runsPi` answers more strictly.
 */
function opensWithPi(command: string): boolean {
	const [program = ""] = command.trim().split(/\s+/);
	return agentIsPi(program);
}

/**
 * Programs that start the command after their `--` in place of
 * themselves, so a pi there is the session the spawn starts.
 */
const HOLDERS = new Set(["mycelium"]);

/**
 * Whether a command ends up starting pi: pi itself, or pi after a
 * holder's `--`, as `mycelium --realm work hold -- pi --model ...`. On
 * 11-07 two sessions spawned that way were never told their notes.
 */
export function startsPi(command: string): boolean {
	if (opensWithPi(command)) return true;
	const [program] = command.trim().split(/\s+/);
	if (!program || !HOLDERS.has(program)) return false;
	const after = command.indexOf(" -- ");
	return after >= 0 && opensWithPi(command.slice(after + 4).trim());
}

/** What a spawn's machine was chosen for, as a sentence, or nothing. */
function chosenFor(asked: HeldSpawn): string {
	if (asked.needs.length === 0) return "";
	return `The node chose ${asked.machine} for ${asked.needs.map(needWords).join(", ")}. `;
}

/** Whether `machine` names this one, as its node names it by default. */
export function isThisMachine(
	machine: string,
	name: string = hostname(),
): boolean {
	return machine === name.split(".")[0];
}

/**
 * Where a room lays what every room holds alike, its repositories, and
 * World's checkout itself, which a start may name as it is.
 */
const ROOM_ROOT = "/world";

/** What a folder under the room's root opens with. */
const ROOM_FOLDERS = `${ROOM_ROOT}/`;

/** Where a room keeps each repository's own checkout, by its name. */
const ROOM_CHECKOUTS = "/world/src";

/**
 * Where a room keeps each lane's own folder, the room's worker's, which
 * the node's account can enter though it can't enter the worker's home.
 */
const ROOM_TREES = "/world/trees";

/** Where repositories are checked out under a home here. */
const HOME_CHECKOUTS = "src";

/**
 * Whether a spawn starts on a cloud room, by its needs or its machine:
 * one naming a room, or placed on one by the node, is a room's though
 * it said no cloud need (council 000001, A).
 */
function startsOnRoom(asked: HeldSpawn): boolean {
	return (
		asked.needs.some((need) => need.kind === "cloud") || isRoom(asked.machine)
	);
}

/**
 * The repository a folder here is the work of, by its checkout's name
 * under ~/src: a worktree cut from it, whose `.git` file names the
 * checkout's git folder, or else the checkout itself. A worktree is read
 * first, so one laid beside its checkout under ~/src names the checkout
 * rather than itself (council 000001, C). None for anything else.
 */
export function repositoryOf(
	cwd: string,
	home: string,
	gitFile: (path: string) => string | undefined = readGitFile,
): string | undefined {
	const checkouts = join(home, HOME_CHECKOUTS);
	const named = (folder: string) => {
		const within = relative(checkouts, folder);
		return within !== "" && !within.startsWith("..") && !within.includes("/")
			? within
			: undefined;
	};
	const gitdir = /^gitdir: (.+)$/m
		.exec(gitFile(join(cwd, ".git")) ?? "")?.[1]
		?.trim();
	if (gitdir === undefined) return named(posix.normalize(cwd));
	// <checkout>/.git/worktrees/<tree>, as git lays a worktree's folder,
	// read from the tree's own folder when git wrote it relative
	// (worktree.useRelativePaths; council 000001, B).
	const parts = resolve(cwd, gitdir).split("/");
	if (parts.at(-2) !== "worktrees" || parts.at(-3) !== ".git") {
		return undefined;
	}
	return named(parts.slice(0, -3).join("/"));
}

/** A `.git` file's words, or none where it is a folder or missing. */
function readGitFile(path: string): string | undefined {
	try {
		return statSync(path).isFile() ? readFileSync(path, "utf8") : undefined;
	} catch {
		// No .git there: the folder is no repository's.
		return undefined;
	}
}

/**
 * The folder a start names on a cloud room for work here in a repository
 * checked out under ~/src: that repository's own checkout on the room,
 * where its node cuts the session a tree of its own and seats it there
 * (KP0L6A, 2 December), since a strict session on a room can work only
 * in the tree it is seated in (ACZWX5, room 16). None where the folder
 * is no such repository's, and the start names its folder as before.
 */
export function roomFolderFor(
	cwd: string,
	home: string,
	gitFile?: (path: string) => string | undefined,
): string | undefined {
	const repository = repositoryOf(cwd, home, gitFile);
	return repository === undefined
		? undefined
		: `${ROOM_CHECKOUTS}/${repository}`;
}

/**
 * The folder a lane started on a room works in, under the room's trees,
 * named as start-world names one: its quest's short id, the minute and
 * second its start was named (month to second, UTC), and the last eight
 * characters of that name. `once` is the start's own name, a session's
 * kind of id, so a start asked again under its kept name names the same
 * folder. Only lowercase letters, digits and hyphens reach the name.
 */
export function roomLaneFor(questId: string, once: string): string {
	const plain = (word: string) => word.toLowerCase().replace(/[^a-z0-9]/g, "");
	const hex = once.replace(/-/g, "");
	const at = new Date(Number.parseInt(hex.slice(0, 12), 16));
	const two = (n: number) => String(n).padStart(2, "0");
	const stamp = Number.isNaN(at.getTime())
		? ""
		: [
				at.getUTCMonth() + 1,
				at.getUTCDate(),
				at.getUTCHours(),
				at.getUTCMinutes(),
				at.getUTCSeconds(),
			]
				.map(two)
				.join("");
	const parts = [
		plain(questId.split("-").pop() ?? ""),
		stamp,
		plain(hex.slice(-8)),
	].filter((part) => part !== "");
	return `${ROOM_TREES}/${parts.join("-") || "lane"}`;
}

/** Whether `folder` is one a room holds: its root, or a path beneath it. */
function isRoomFolder(folder: string | undefined): folder is string {
	return (
		folder !== undefined &&
		(folder === ROOM_ROOT || folder.startsWith(ROOM_FOLDERS))
	);
}

/** Whether `folder` is a lane's own on a room: a path beneath its trees. */
function isRoomLane(folder = ""): boolean {
	return (
		folder.startsWith(`${ROOM_TREES}/`) && folder.length > ROOM_TREES.length + 1
	);
}

/** A word a shell reads as itself, so it is the same told word for word. */
const BARE_WORD = /^[A-Za-z0-9._/@:=+,-]+$/;

/**
 * A pi command's words as a room's launcher takes them, or none for
 * any other command. A room's node runs every held start through its
 * launcher (run-as-worker.sh), which hands one to the room's own start
 * of a session only where the command's first word, after at most `env`
 * and its variables, is `pi`. Any other command, `sh -c pi` among them,
 * it runs as the worker inside the fence, where the room's pi asks sudo
 * and is refused: on 4 December three starts sent through `sh` were
 * each held, answered as started, and never became a pi (85PKB2
 * [955c7747]). So a room's pi goes word for word, which needs every
 * word to be one a shell reads as itself.
 */
export function roomPiWords(command: string): string[] | undefined {
	const words = command.trim().split(/\s+/);
	return words[0] === "pi" && words.every((word) => BARE_WORD.test(word))
		? words
		: undefined;
}

/**
 * Why a pi a spawn would start on a cloud room is refused here, before
 * its node is asked. A room starts every session at its own fence
 * level, its launcher's, and none strict: handed strict, a room of
 * 4 December's morning refused it as it began, with exit 64, after its
 * start already answered as started (the room bar's pi-session-home),
 * so two starts that nobody declared a fence for, and a strict spawner
 * made strict, ended unseen (WCJQSG [db847c30]); a later image passes
 * the word over and starts it at fence, looser than it was declared.
 * Nothing is declared for it, since the fence is a claim about the work
 * only its spawner can make (ISXEG8's tests). A pi the room's launcher
 * can't take word for word is refused too, since it would be held and
 * never start (roomPiWords). None for a spawn handed the fence; none
 * for one handed nothing, as a reopen is, which keeps its own (council
 * 000002 on #2809, F1); and none for a command of the caller's own,
 * which the room runs as a command, not as a session of its own.
 */
function roomRefuses(asked: HeldSpawn): string | undefined {
	if (!startsPi(asked.command)) return undefined;
	if (asked.sandbox === "strict") {
		return `Nothing was started: ${asked.machine} is a cloud room, which starts every session at its own fence level and none strict: handed strict, it either ends the session as it begins, though its start still answers as started, or starts it at fence all the same. This one would start strict: it was declared so, or nothing was declared and its spawner is strict. Declare fence: "fence" on the spawn, or on its quest with need-add. ${FENCE_TESTS} Work that fails either test starts on optimus: name optimus as its machine, with no cloud need.`;
	}
	if (roomPiWords(asked.command) === undefined) {
		return `Nothing was started: ${asked.machine} is a cloud room, which starts a session only for pi named bare with plain words, told word for word. Any other command it runs as its worker inside the fence, where the room's pi can't start, though the start still answers as started. This command isn't that: ${asked.command}. Spawn it as pi with options a shell reads as themselves, its first words given as the spawn's note, or start it on optimus: name optimus as its machine, with no cloud need.`;
	}
	return undefined;
}

/**
 * The folder a start names for `machine`: this machine's own folder as
 * it is, or for another the folder's place within home, since that
 * machine's home is elsewhere (/home/joel here is /Users/joel on a
 * Mac). A room's own folder, under `/world`, is the same on every room,
 * so it is named as it is, though a lane's own under a room's trees is
 * one room's alone and is the caller's to leave out (spawnHeld). Any
 * other folder outside home names nothing there, so its node begins
 * the session in its home.
 */
export function folderFor(
	cwd: string,
	home: string,
	here: boolean,
): string | undefined {
	if (here) return cwd;
	const resolved = posix.normalize(cwd);
	if (resolved === ROOM_ROOT || resolved.startsWith(ROOM_FOLDERS)) {
		return resolved;
	}
	const within = relative(home, cwd);
	if (within === "" || within.startsWith("..") || within.startsWith("/")) {
		return undefined;
	}
	return within;
}

/**
 * The words a node runs: the command through `sh`, with the quest to
 * load, and the token naming its first words when spawn left some, said
 * in its environment, since the node's environment is not this
 * session's. `onRoom`, a pi goes word for word in place of through
 * `sh`, as a room's launcher takes one (roomPiWords).
 */
export function heldWords(
	command: string,
	questId: string,
	firstWords?: string,
	firstText?: string,
	sandbox?: DeclaredFence,
	stage?: string,
	onRoom = false,
): string[] {
	const bare = onRoom ? roomPiWords(command) : undefined;
	return [
		"env",
		`QUEST_WORKFLOW_AUTOLOAD_ID=${questId}`,
		...(firstWords ? [`${FIRST_WORDS_VARIABLE}=${firstWords}`] : []),
		...(firstText ? [`${FIRST_TEXT_VARIABLE}=${firstText}`] : []),
		...(stage ? [`${STAGE_VARIABLE}=${stage}`] : []),
		...Object.entries(declaredSandbox(sandbox)).map(
			([name, value]) => `${name}=${value}`,
		),
		...(bare ?? ["sh", "-c", command]),
	];
}

/**
 * The address of the cell a spawn is asked by, where no mesh says what
 * the spawning session signs with: its loaded quest's, which it signs
 * with unless another live session holds it, else its own; none where
 * neither is known.
 */
export function askingCellOf(
	loaded: string | null | undefined,
	session: string | undefined,
): string | undefined {
	if (loaded) return questAddress(loaded);
	return session ? sessionAddress(session) : undefined;
}

/** The node's attach words as a line a login shell runs as given. */
export function joinLine(attach: readonly string[]): string {
	return attach.map(shellQuote).join(" ");
}

/**
 * Starts the session held on `asked.machine` and opens a terminal here
 * joined to it, or, on a dry run, says what it would do and asks the
 * node nothing.
 */
export async function spawnHeld(
	asked: HeldSpawn,
	start: StartOnNode = askTheNode,
	share: ShareQuest = shareByMycelium,
	names: StartNames = namesHere,
	makeFolder: MakeRoomFolder = makeFolderByMycelium,
): Promise<HeldSpawnOutcome> {
	const here = isThisMachine(asked.machine);
	const onRoom = startsOnRoom(asked) && !here;
	if (onRoom) {
		const refusal = roomRefuses(asked);
		if (refusal !== undefined) return { ok: false, refusal };
	}
	const resolved =
		(onRoom ? roomFolderFor(asked.cwd, asked.home) : undefined) ??
		folderFor(asked.cwd, asked.home, here);
	// A lane's folder under a room's trees is one room's alone, so one
	// spawn resolved here is the asker's own, which no other machine
	// holds: a room's node began a pi in the worker's home for it and
	// answered as started, and a node that refuses a folder it hasn't
	// starts nothing. Only a lane the call itself chose is named as it is.
	const chose = asked.cwdSource === "given" || asked.cwdSource === "reopened";
	const asks = !here && !chose && isRoomLane(resolved) ? undefined : resolved;
	// Said, since a command written for that folder runs elsewhere.
	const aside =
		asks === resolved
			? ""
			: ` ${resolved} is a folder of this machine's alone, so the start named none of it; a folder that stands on ${asked.machine}, given as cwd, is named as it is.`;
	// A room's node runs as its own account, which can't enter the
	// worker's home, where a start naming no folder of the room's begins:
	// its holder ended there with "Permission denied" before the room's
	// level check or pi (PUR3W9 [682afd64], from a room's journal on
	// 4 December). And a room begins a session only in a folder under its
	// trees, in the worker's home otherwise (its pi-session-home), while a
	// repository's checkout there is one the room may not hold: a start
	// naming /world/src/joel.gerber.pi fell to the worker's home the same
	// day (85PKB2 [955c7747]). So a pi on a room begins in the folder it
	// asks for only where that is under the room's trees, and otherwise in
	// a lane's folder of its own made there. Any other command begins in
	// the folder it asks for where that is the room's, else in the trees.
	const pi = startsPi(asked.command);
	const makes = onRoom && pi && !isRoomLane(asks);
	const begins = onRoom && (makes || !isRoomFolder(asks)) ? ROOM_TREES : asks;
	const where = makes
		? `a folder of its own made under ${ROOM_TREES}`
		: (begins ?? "its home");
	const window = here;
	// A room's lane writes its own quest's record, which comes home.
	const writing = onRoom ? " --seat" : "";
	if (asked.options.dryRun) {
		const sharing = here
			? ""
			: `run mycelium share ${asked.questId} --to ${asked.machine}${writing}, then `;
		if (!window) {
			return {
				ok: true,
				planned: true,
				message: `${chosenFor(asked)}Would ${sharing}ask ${asked.machine}'s mycelium node to start a held session in ${where}, running: ${asked.command}, and open no window. Nothing was started.${aside}`,
				details: {
					machine: asked.machine,
					needs: asked.needs.map(needWords),
					fence: asked.fence ?? null,
					folder: begins ?? null,
					command: asked.command,
				},
			};
		}
		const planned = await openTerminal(
			{ ...(asked.layout ? { layout: asked.layout } : {}), cwd: asked.home },
			asked.options,
		);
		return {
			ok: true,
			planned: true,
			message: `${chosenFor(asked)}Would ${sharing}ask ${asked.machine}'s mycelium node to start a held session in ${where}, running: ${asked.command}; then open a ${planned.plan.layout} through ${describePlan(planned.plan)} on the words it answers. Nothing was started.${aside}`,
			details: {
				machine: asked.machine,
				needs: asked.needs.map(needWords),
				fence: asked.fence ?? null,
				folder: begins ?? null,
				command: asked.command,
				plan: planned.plan,
			},
		};
	}
	// Its record and scratch go first, so the session finds its quest as it
	// loads; one that can't be shared still starts, and says so.
	const shared: Awaited<ReturnType<ShareQuest>> = here
		? { ok: true }
		: await share(asked.questId, asked.machine, onRoom);
	// Whether the lift is in the quest's journal: nothing where there is
	// no lift or no journal to write.
	let noted: boolean | undefined;
	if (shared.lifted !== undefined && asked.journal !== undefined) {
		try {
			// True whatever comes of the share and the start after it.
			noted = asked.journal(
				`A spawn onto ${asked.machine} asked mycelium to share this quest there, which lifted the taking back of it from ${asked.machine} ${madeAt(shared.lifted)}: ${asked.machine} is served it again.`,
			);
		} catch {
			// A journal that can't be written leaves the answer to say it.
			noted = false;
		}
	}
	// The lift in the spawn's own words where the share's line said it;
	// then what the share said to the person, between two marks, since it
	// may relay a peer's words and the spawn's own go on after it.
	const draw = asked.mark ?? (() => randomBytes(6).toString("hex"));
	const liftSaid =
		shared.lifted !== undefined
			? ` Sharing it lifted the taking back of ${asked.questId} from ${asked.machine} ${madeAt(shared.lifted)}, so ${asked.machine} is served it again.${noted === false ? " That could not be written in the quest's journal, so it is said here alone." : ""}`
			: "";
	const sharedSaid =
		shared.ok && shared.said
			? `${liftSaid} As its quest was shared there, mycelium said, ${BETWEEN_MARKS}: ${betweenMarks(shared.said, draw)}`
			: liftSaid;
	const unshared = shared.ok
		? `${
				shared.readOnly
					? ` Its quest was shared there to read only, since this machine's mycelium has no share --seat, so what the session writes of its record stays on ${asked.machine}.`
					: ""
			}${sharedSaid}`
		: ` Its quest wasn't shared there, mycelium saying why ${BETWEEN_MARKS} (${betweenMarks(shared.reason, draw)}), so it starts without the quest's record; run mycelium share ${asked.questId} --to ${asked.machine} --wait${shared.readOnly ? "" : writing} to give it one.${sharedSaid}`;
	const words = (command: string, firstText = asked.firstText) =>
		heldWords(
			command,
			asked.questId,
			asked.firstWords,
			here ? undefined : firstText,
			asked.sandbox,
			here ? asked.stage : undefined,
			onRoom,
		);
	// Told apart from an earlier start by its command before the session is
	// named, since the name it is given is that start's when it is a re-ask.
	// A lane's own folder is named after the start, so the start is told
	// apart by the trees it is made under, and asked again it names the
	// folder it made.
	const alike = {
		machine: asked.machine,
		needs: asked.needs,
		...(asked.fence ? { fence: asked.fence } : {}),
		...(begins !== undefined ? { folder: begins } : {}),
		command: words(asked.command),
	};
	const once = names.nameFor(alike);
	const reused = names.reused(once);
	const namedCommand = asked.namesSession?.(once);
	const named =
		namedCommand !== undefined && namedCommand !== asked.command
			? { sessionId: once, command: namedCommand }
			: undefined;
	// The session its log is, once the start names one or resumes one.
	const onLog = named?.sessionId ?? asked.resumes;
	// A start that named its session and may still land is never asked
	// again while its name is kept: an older node, knowing no start names,
	// would put a second pi on its log under that name, or under none, a
	// session nothing settles (council 000123, A; 000157, A and B). Its
	// name is kept, so an ask after its time starts afresh. A resume of the
	// caller's own is held to the same rule (council 000187, C).
	if (reused && onLog !== undefined) {
		names.heard(once, {
			ok: false,
			reason: "asked again while it may still land",
			nothingStarted: true,
		});
		return {
			ok: false,
			refusal: `An earlier start of this session on ${asked.machine} gave no answer and may still land there, as session ${onLog}, so it isn't asked again: a second start could put two pis on its log. Look for it there; spawned again more than ten minutes after that start's answer, it ${named ? "starts afresh under a new name" : "is asked again, resuming the same log, so look for it there first"}.${unshared}`,
			mayStillStart: true,
		};
	}
	// The lane's folder is made once the start is sure to be asked. One
	// that can't be made leaves the start in the room's trees, which the
	// node's account can enter too, and the lane told to make its own.
	const lane = makes ? roomLaneFor(asked.questId, once) : undefined;
	const made =
		lane === undefined ? undefined : await makeFolder(asked.machine, lane);
	const unmade =
		lane === undefined || made === undefined || made.ok
			? ""
			: ` Its folder ${lane} couldn't be made there (${made.reason}), so it begins in ${ROOM_TREES} and is told to make its own.`;
	const folder = lane !== undefined && unmade === "" ? lane : begins;
	const begun =
		unmade === "" || asked.firstText === undefined
			? asked.firstText
			: `${asked.firstText}\n\nNo folder of your own could be made on this room before you started. As your first act make one under ${ROOM_TREES} (mkdir ${lane}), work only in it, and name it in your hello.`;
	// A session given first words is told itself where its quest came to
	// read only: its ticks and journal lines would stay on the room unsaid.
	const told =
		begun !== undefined && shared.ok && shared.readOnly
			? `${begun}\n\n${READ_ONLY_TOLD}`
			: begun;
	const starting = {
		...alike,
		...(folder !== undefined ? { folder } : {}),
		command: words(asked.command, told),
	};
	const answer = await start({
		...starting,
		...(named ? { command: words(named.command, told) } : {}),
		once,
		...(asked.madeBy !== undefined ? { madeBy: { cell: asked.madeBy } } : {}),
	});
	names.heard(once, answer);
	if (!(answer.ok || answer.nothingStarted)) {
		const came = answer.mayLand
			? "No answer came"
			: "No answer this harness can read came";
		return {
			ok: false,
			refusal: onLog
				? `${came} from ${asked.machine}'s start: ${answer.reason}. It may still start there, as session ${onLog}, so look for it there. Spawned again from this session within ten minutes of this answer, it is refused rather than asked again, since a second start could put two pis on its log.${unshared}`
				: `${came} from ${asked.machine}'s start: ${answer.reason}. It may still start there, so look for it there before spawning it again. Spawned again within ten minutes, it is asked under the same name, which a node that knows start names answers with that start rather than starting another; an older node starts another.${unshared}`,
			mayStillStart: true,
		};
	}
	if (!answer.ok) {
		// A re-ask under a kept name that no node heard, or that a node
		// refused, says nothing of the start the name was kept for, which may
		// still land (council 000144, A, and 000017, A).
		const earlier = reused
			? ` An earlier start under the same name may still land there, so look for it there before spawning it again.${unshared}`
			: undefined;
		return {
			ok: false,
			refusal:
				earlier === undefined
					? `Nothing was started on ${asked.machine}: ${answer.reason}.${unshared}`
					: answer.unreached
						? `No node answered ${asked.machine}'s start: ${answer.reason}.${earlier}`
						: `${asked.machine}'s node started nothing for this ask: ${answer.reason}.${earlier}`,
			...(reused ? { mayStillStart: true as const } : {}),
			...(answer.unreached && !reused ? { noNodeAsked: true as const } : {}),
		};
	}
	const outcome = window
		? await joined(asked, answer.started, here)
		: leftHeld(asked, answer.started);
	return outcome.ok
		? {
				...outcome,
				message: `${outcome.message}${aside}${unmade}${unshared}`,
				...(named ? { named } : {}),
			}
		: { ...outcome, refusal: `${outcome.refusal}${unmade}${unshared}` };
}

/**
 * Says where a session started held on another machine runs, with no
 * window opened: one opened here would land on Joel's screen.
 */
function leftHeld(asked: HeldSpawn, started: NodeStarted): HeldSpawnOutcome {
	const line = joinLine(started.attach);
	return {
		ok: true,
		planned: false,
		message: `${chosenFor(asked)}Started a held session on ${started.machine} (${started.machine} holds it as ${started.held}, begun in ${started.folder || "its home"}). No window was opened; join it with: ${line}.${unfencedOnRoom(asked)}`,
		details: {
			machine: started.machine,
			needs: asked.needs.map(needWords),
			fence: asked.fence ?? null,
			held: started.held,
			folder: started.folder,
			attach: started.attach,
			how: "held",
		},
	};
}

/**
 * What a cloud start handed no fence should know. A pi starts at the
 * room's fence level, as every session there does: its node raises a
 * start handed none to the fence and runs it through that fence's
 * launcher, whose level the session takes (run-as-worker.sh, read on
 * 4 December), with a cloud need or sent to a room by name: three
 * spawns naming their room were told nothing of it that day. A
 * command of the caller's own is told what
 * it was before: its room runs it strict, where its commands reach no
 * repository, as the fence's own guard refuses one whose git folder it
 * can't keep read-only. Nothing is declared for either, since the
 * fence is a claim about the work only its spawner can make. It is
 * judged by the sandbox handed on, which a room keeps, not by the fence
 * told the node, which a start held elsewhere settles to unfenced
 * whatever was declared.
 */
function unfencedOnRoom(asked: HeldSpawn): string {
	if (!startsOnRoom(asked) || asked.sandbox !== undefined) return "";
	if (startsPi(asked.command)) {
		return " A cloud room starts every session at its own fence level, this one too, though nobody declared it. Work that reads a stranger's text or holds credentials starts on optimus instead: name optimus as its machine, with no cloud need.";
	}
	return ' A cloud room runs a command nobody declared a fence for strict, where it reaches no repository. Work that reads no stranger\'s text and holds no credentials can declare fence: "fence".';
}

/** Opens a terminal here on the words that join a session started held. */
async function joined(
	asked: HeldSpawn,
	started: NodeStarted,
	here: boolean,
): Promise<HeldSpawnOutcome> {
	const line = joinLine(started.attach);
	const held = `${started.machine} holds it as ${started.held}, begun in ${started.folder || "its home"}`;
	let opened: OpenedTerminal;
	try {
		opened = await openTerminal(
			{
				...(asked.layout ? { layout: asked.layout } : {}),
				command: line,
				cwd: here ? asked.cwd : asked.home,
			},
			asked.options,
		);
	} catch (err) {
		// It runs, so it is no refusal: one would invite a second spawn.
		return {
			ok: true,
			planned: false,
			message: `${chosenFor(asked)}Started a held session on ${started.machine} (${held}), but its window didn't open: ${err instanceof Error ? err.message : String(err)}. It runs all the same; join it from a terminal with: ${line}.`,
			details: {
				machine: started.machine,
				needs: asked.needs.map(needWords),
				fence: asked.fence ?? null,
				held: started.held,
				folder: started.folder,
				attach: started.attach,
				how: "held",
				windowOpened: false,
			},
		};
	}
	const noted = opened.notes.map((note) => ` Note: ${note}.`).join("");
	return {
		ok: true,
		planned: false,
		message: `${chosenFor(asked)}Started a held session on ${started.machine} (${held}) and opened a ${opened.plan.layout} joined to it through ${describePlan(opened.plan)}. Closing the window leaves it running; join it again with: ${line}.${noted}`,
		details: {
			machine: started.machine,
			needs: asked.needs.map(needWords),
			fence: asked.fence ?? null,
			held: started.held,
			folder: started.folder,
			attach: started.attach,
			driver: opened.plan.terminal,
			layout: opened.plan.layout,
			how: opened.how,
		},
	};
}
