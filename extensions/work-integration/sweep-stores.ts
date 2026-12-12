/**
 * What the hourly sweeper says of the stores its sweep doesn't
 * judge: what the host engine's folders hold, what each bounded pass
 * last took, how many quests' scratch folders stand and whose, and
 * the one pass it carries itself, over the engine's folders.
 *
 * Most passes run in whichever pi starts next, which has no journal
 * of its own: what each took stood only in its stamp. The sweeper
 * has a journal and runs every hour, so each is said there, read
 * from the disk as it stands. The engine's folders are no session's
 * to age, since a host that holds none of them never starts one, so
 * their pass rides here: every run marks the folders it sees unheld,
 * and a run at a moment that may carry a pass takes what may go
 * (engine-pass.ts, engine-pass-when.ts).
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { agedResultsStamp } from "../../lib/core/result/aging.ts";
import { RESULT_ROOT } from "../../lib/core/result/location.ts";
import { roundTranscriptsDir } from "../../lib/core/review/ask/transcripts-dir.ts";
import {
	countEngineFolders,
	engineFoldersLine,
} from "../../lib/core/session/engine-folders.ts";
import {
	type EngineHold,
	type EnginePassOptions,
	engineFoldersStamp,
	type NoEnginePass,
	sightEngineFolders,
	takeEngineFolders,
} from "../../lib/core/session/engine-pass.ts";
import {
	lastSwitched,
	SWITCH_LINKS,
	whyNoEnginePass,
} from "../../lib/core/session/engine-pass-when.ts";
import { armedAct } from "../../lib/core/work/sweep-armed.ts";
import { readMachineWord } from "../../lib/internal/away/machine.ts";
import { agedCompiledStamp } from "../../lib/internal/fence/compile-cache-aging.ts";
import {
	passesLine,
	type StampedPass,
} from "../../lib/internal/files/pass-said.ts";
import { everyRealmsDir, stateDir } from "../../lib/internal/paths.ts";
import { discoverQuests } from "../../lib/internal/quest/discovery/discovery.ts";
import {
	countQuestScratch,
	questScratchLine,
} from "../../lib/internal/quest/workspace/scratch-count.ts";
import { runsSweptStamp } from "../../lib/subagent/artifacts.ts";
import { fleetStateDir } from "../../lib/subagent/fleet-reach.ts";

/**
 * Each store a bounded pass ages, the stamp its pass leaves, and the
 * counts that pass writes there with the words for each: a count is
 * said only where it is named here, under these words.
 */
export function storePasses(): StampedPass[] {
	return [
		{
			what: "review rounds",
			stamp: runsSweptStamp(roundTranscriptsDir()),
			counts: [["removed", "rounds removed"]],
		},
		{
			what: "fleet runs",
			stamp: runsSweptStamp(fleetStateDir()),
			counts: [["removed", "runs removed"]],
		},
		{
			what: "tool results",
			stamp: agedResultsStamp(RESULT_ROOT),
			counts: [
				["folders", "folders read"],
				["payloads", "payloads removed"],
			],
		},
		{
			what: "compiled code",
			stamp: agedCompiledStamp(stateDir("node-compile-cache")),
			counts: [
				["removed", "entries removed"],
				["folders", "empty folders removed"],
			],
		},
		{
			what: "engine folders",
			stamp: engineFoldersStamp(),
			counts: [
				["taken", "folders taken"],
				["storeless", "taken with no store"],
				["held", "held by a roster and left"],
				["unknown", "rosters unread and left"],
				["recent", "written within seven days and left"],
				["undated", "not yet seen unheld seven days and left"],
				["odd", "not a plain folder and left"],
				["holding", "store still holding work and left"],
				["holdingBytes", "bytes of those still holding work"],
				["untold", "store that can't be read and left"],
				["untoldBytes", "bytes of those that can't be read"],
				["queuedMore", "left for an input queued and not named"],
			],
		},
	];
}

/** How long a pass over the engine's folders may go on taking. */
const ENGINE_PASS_MS = 60_000;

/**
 * The least time between two passes over the engine's folders: one
 * an hourly run, less the minutes by which a run may begin sooner
 * after the last than the hour, so that every second run isn't held
 * off by the one before it.
 */
const ENGINE_PASS_EVERY_MS = 55 * 60_000;

/** What a run's pass over the engine's folders is asked with. */
export interface EnginePassAsking {
	/** When the sweep this run made began. */
	readonly began: number;
	readonly env: NodeJS.ProcessEnv;
	/**
	 * Whether the person is on a call now, as the run can ask it;
	 * nothing where it can't be asked.
	 */
	readonly onCall: () => Promise<boolean | undefined>;
	/** Where the pass reads; this machine's unless a test says. */
	readonly pass?: EnginePassOptions;
	/** Whether the person's word says they are away; read here unless given. */
	readonly away?: boolean;
	/** The links a switch or an install moves; the machine's unless given. */
	readonly links?: readonly string[];
}

/**
 * Mark the engine's folders seen unheld, then take what may go where
 * this moment may carry a pass, and give one line for the journal:
 * the folders taken, the bytes freed on the disk and the seconds it
 * took, or why none was taken. Never rejects.
 */
export async function enginePassLine(
	asking: EnginePassAsking,
): Promise<string> {
	try {
		return await enginePassSaid(asking);
	} catch (error) {
		// What asks about a call is the caller's, and may fail.
		const why = error instanceof Error ? error.message : String(error);
		return none(`the pass failed (${why})`);
	}
}

/** Why a pass walked nothing, as a run's line says it. */
const NO_PASS: Record<NoEnginePass, string> = {
	"held-off": "a pass began within 55 minutes",
	"no-folder": "no engine folder stands",
	unread: "the engine's folder can't be read",
};

/** Why no folder goes under the hold, naming its file whole. */
function heldBy(hold: EngineHold): string {
	return hold.unread === undefined
		? `held by ${hold.file}, until that file is removed`
		: `whether the hold's file ${hold.file} stands can't be read (${hold.unread})`;
}

/** What a pass's line ends with where a call couldn't be asked about. */
const CALL_UNASKED = "whether the person is on a call couldn't be asked";

/** The line of a run that takes no engine folder, with why. */
function none(why: string): string {
	return `engine folders: none taken this run: ${why}`;
}

async function enginePassSaid(asking: EnginePassAsking): Promise<string> {
	// The run goes by the hold its sighting ran under: read again, a
	// file removed since would have the pass stamp over a key the
	// sighting left unsighted. Said before any other reason, and
	// before a call is asked about: under the hold the moment is not
	// what keeps the folders.
	const hold = await sightEngineFolders(asking.pass);
	if (hold !== undefined) return none(heldBy(hold));
	const why = whyNoEnginePass({
		began: asking.began,
		now: Date.now(),
		away: asking.away ?? readMachineWord()?.away !== undefined,
		armed: armedAct(asking.env, Date.now()),
		switched: lastSwitched(asking.links ?? SWITCH_LINKS),
	});
	if (why !== undefined) return none(why);
	// Asked last, and only where a pass would otherwise run: it starts
	// a program.
	const onCall = await asking.onCall();
	if (onCall) return none("the person is on a call");
	const from = Date.now();
	const took = await takeEngineFolders({
		until: from + ENGINE_PASS_MS,
		everyMs: ENGINE_PASS_EVERY_MS,
		...asking.pass,
	});
	if (typeof took === "string") return none(NO_PASS[took]);
	// Laid since the sighting read none: the pass took nothing either.
	if (!("taken" in took)) return none(heldBy(took.heldBy));
	const seconds = ((Date.now() - from) / 1000).toFixed(1);
	// Laid under the pass, or its name no longer to be looked at: it
	// took what it says and stopped there.
	const stopped =
		took.heldBy === undefined
			? ""
			: took.heldBy.unread === undefined
				? `, stopped by the hold at ${took.heldBy.file}`
				: `, stopped, since ${heldBy(took.heldBy)}`;
	return [
		`engine folders: took ${took.taken}, ${took.bytes} bytes freed on the disk, in ${seconds} s${took.full ? ", stopped full" : ""}${stopped}`,
		`of those taken, with no store ${took.storeless}`,
		`left: held by a roster ${took.held}`,
		`rosters unread ${took.unknown}`,
		`written within seven days ${took.recent}`,
		`not yet seen unheld seven days ${took.undated}`,
		`not a plain folder ${took.odd}`,
		`store still holding work ${took.holding} (${took.holdingBytes} bytes)`,
		`store that can't be read ${took.untold} (${took.untoldBytes} bytes)${took.untoldWhy === undefined ? "" : `, the first ${took.untoldWhy}`}`,
		...(took.queued.length === 0
			? []
			: [
					`left for an input still queued: ${took.queued.join(", ")}${took.queuedMore > 0 ? ` and ${took.queuedMore} more` : ""}`,
				]),
		// Said where it took through a call it had no way to see.
		...(onCall === undefined ? [CALL_UNASKED] : []),
	].join("; ");
}

/**
 * Every quest's status by its id, over every realm's quests, the
 * first realm to hold an id saying it; nothing where no realm has a
 * folder of quests to read, which says nothing of whose a scratch
 * folder is.
 */
export function questStatuses(
	realms: readonly string[] = everyRealmsDir("data", "quest-workflow"),
): Map<string, string> | undefined {
	const statuses = new Map<string, string>();
	let read = false;
	for (const realm of realms) {
		const quests = join(realm, "quests");
		if (!existsSync(quests)) continue;
		read = true;
		for (const [id, quest] of discoverQuests(quests).index.quests) {
			if (!statuses.has(id)) statuses.set(id, quest.doc.frontMatter.status);
		}
	}
	return read ? statuses : undefined;
}

/**
 * The lines for the journal: the engine folders' count, the passes'
 * stamps, and quests' scratch folders' count, the two counts read
 * until `until` by the clock. None rejects.
 */
export async function storeLines(until: number): Promise<string[]> {
	return [
		engineFoldersLine(await countEngineFolders({ until })),
		await passesLine(storePasses()),
		questScratchLine(
			await countQuestScratch({ statuses: questStatuses(), until }),
		),
	];
}
