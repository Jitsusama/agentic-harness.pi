/**
 * The quests that stand at the top of the launcher, the void among them,
 * kept up by the attended host, which holds the conversations Joel
 * watches. A window session lives only as long as its window, and a
 * reboot ends it with nothing to open it again but Joel (on 29 November
 * the void stayed down from the 18:36 reboot until he started it by
 * hand at 23:52). A session a host holds is on its roster, so each start
 * after takes it up again.
 *
 * So once the host's start has resumed what it held and said it is
 * ready, each quest whose README says `stands-at-top` and that has no
 * live session has its newest session adopted from its log, or a fresh
 * one opened, told nothing, in that session's folder when none can be.
 * A session pi ended as it shut down reads detached, as the void's did
 * after the reboot, so detached ones are adopted too (F1 on #2532),
 * though never one another quest holds, whose log is that quest's.
 *
 * Every session's process is probed, detached ones included, and the one
 * to adopt is probed again just before, so a log is never adopted beside
 * a pi still writing it (F3, F22). One that may still run, read unknown,
 * idle or conflicted, leaves its quest alone; the next start looks
 * again. Nothing waits on a timer: the start's last step does it.
 */

import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { buildSessionSnapshot } from "../../extensions/quest-workflow/liveness.ts";
import {
	resumeInHost,
	spawnInHost,
} from "../../extensions/quest-workflow/verbs/spawn-host.ts";
import type { QuestResult } from "../../lib/core/quest/verbs/shared.ts";
import { dataDir, sessionsDir } from "../../lib/internal/paths.ts";
import { discoverQuests } from "../../lib/internal/quest/discovery/discovery.ts";
import {
	deriveLiveness,
	type SessionLiveness,
	type SessionView,
	sessionActivity,
} from "../../lib/internal/quest/sessions/session-liveness.ts";
import { isSealedStatus } from "../../lib/internal/quest/status.ts";
import type { QuestSession } from "../../lib/quest/index.ts";

/** A quest that stands at the top, with its sessions as they stand now. */
export interface StandingQuest {
	readonly questId: string;
	/** Each session's liveness as its process reads, detached or not. */
	readonly sessions: readonly SessionView[];
}

/** What keeping one standing quest up did. */
export interface Kept {
	readonly questId: string;
	readonly did: "live" | "waits" | "adopted" | "opened" | "refused";
	readonly said: string;
}

/** What keeping standing quests up reads and asks of the host. */
export interface StandingDeps {
	/** The quests that stand at the top, with their sessions' liveness. */
	readonly standing: () => Promise<readonly StandingQuest[]>;
	/** Whether a session has a log on this machine for a host to adopt. */
	readonly hasLog: (id: string) => boolean;
	/** A session's liveness read again, just before it is adopted. */
	readonly recheck: (session: SessionView) => Promise<SessionLiveness>;
	/** Whether a folder is on this machine, for a fresh session to open in. */
	readonly folderHere: (cwd: string) => boolean;
	/** Adopt a quest's session from its log into the host. */
	readonly adopt: (
		questId: string,
		session: SessionView,
	) => Promise<QuestResult>;
	/** Open a fresh session of the quest in the host, in `cwd`, told nothing. */
	readonly open: (questId: string, cwd: string) => Promise<QuestResult>;
}

/** Livenesses that say a session may still run, so its log has a writer. */
const MAY_RUN = new Set<SessionLiveness>(["unknown", "idle", "conflicted"]);
/** Livenesses a session ended in, whose log nothing writes. */
const ENDED = new Set<SessionLiveness>(["dead", "detached"]);

/**
 * Bring up each standing quest that has no live session, as the module
 * says, saying each as it is done, so one that throws costs only its own
 * (F10, F17, F26).
 */
export async function keepStanding(
	deps: StandingDeps,
	say: (kept: Kept) => void = () => {},
): Promise<Kept[]> {
	const kept: Kept[] = [];
	for (const quest of await deps.standing()) {
		let one: Kept;
		try {
			one = await keepOne(quest, deps);
		} catch (error) {
			one = {
				questId: quest.questId,
				did: "refused",
				said: `${quest.questId} couldn't be kept up: ${error instanceof Error ? error.message : String(error)}`,
			};
		}
		kept.push(one);
		say(one);
	}
	return kept;
}

async function keepOne(
	quest: StandingQuest,
	deps: StandingDeps,
): Promise<Kept> {
	const { questId, sessions } = quest;
	const live = sessions.find((one) => one.liveness === "live");
	if (live) {
		return {
			questId,
			did: "live",
			said: `${questId} stands with session ${live.id} live${live.heldBy ? ` in the ${live.heldBy} host` : ""}`,
		};
	}
	const unsure = sessions.find((one) => MAY_RUN.has(one.liveness));
	if (unsure) return waits(questId, unsure.id, unsure.liveness);
	const newest = newestFirst(sessions);
	// Only one with a log here, so one from another machine or with no log
	// never stops its quest coming back (F18).
	const ended = newest.find(
		(one) => ENDED.has(one.liveness) && deps.hasLog(one.id),
	);
	if (ended) {
		const now = await deps.recheck(ended);
		if (!ENDED.has(now)) return waits(questId, ended.id, now);
		const adopted = await deps.adopt(questId, ended);
		return adopted.ok
			? { questId, did: "adopted", said: adopted.message }
			: { questId, did: "refused", said: adopted.guidance };
	}
	const folder = newest.find(
		(one) => one.cwd && isAbsolute(one.cwd) && deps.folderHere(one.cwd),
	)?.cwd;
	if (!folder) {
		return {
			questId,
			did: "waits",
			said: `${questId} has no session with a log or a folder here to come back from`,
		};
	}
	const opened = await deps.open(questId, folder);
	return opened.ok
		? { questId, did: "opened", said: opened.message }
		: { questId, did: "refused", said: opened.guidance };
}

/** A quest left as it stands, since `id` reads `liveness` and may still run. */
function waits(questId: string, id: string, liveness: SessionLiveness): Kept {
	return {
		questId,
		did: "waits",
		said: `${questId} is left as it stands, since session ${id} reads ${liveness} and may still run`,
	};
}

/** Sessions by when they started, the newest first; unstarted ones last. */
function newestFirst(sessions: readonly SessionView[]): SessionView[] {
	return [...sessions].sort((a, b) =>
		(b.started ?? "").localeCompare(a.started ?? ""),
	);
}

/** Whether a README's `stands-at-top` names the quest's place at the top. */
export function standsAtTop(said: unknown): boolean {
	if (typeof said !== "object" || said === null) return false;
	const name: unknown = Reflect.get(said, "name");
	return typeof name === "string" && name.trim() !== "";
}

/** A standing quest's sessions, as its README records them. */
export interface StandingRecord {
	readonly questId: string;
	/**
	 * Its sessions, each to be probed as attached, leaving out a detached
	 * one another quest holds, since its log is that quest's now.
	 */
	readonly sessions: readonly QuestSession[];
	/** Sessions two or more quests hold attached, which read conflicted. */
	readonly conflicted: ReadonlySet<string>;
}

/** The open quests under `questsRoot` whose README says `stands-at-top`. */
export function standingIn(questsRoot: string): StandingRecord[] {
	const { index } = discoverQuests(questsRoot);
	const quests = [...index.quests.values()].map(({ doc }) => doc.frontMatter);
	const holders = new Map<string, number>();
	for (const quest of quests)
		for (const one of quest.sessions ?? [])
			if (one.status !== "detached")
				holders.set(one.id, (holders.get(one.id) ?? 0) + 1);
	const conflicted = new Set(
		[...holders].filter(([, count]) => count > 1).map(([id]) => id),
	);
	return quests
		.filter(
			(quest) =>
				!isSealedStatus(quest.status) &&
				standsAtTop(quest._extra?.["stands-at-top"]),
		)
		.map((quest) => ({
			questId: quest.id,
			sessions: (quest.sessions ?? [])
				.filter((one) => one.status !== "detached" || !holders.has(one.id))
				.map((one) => ({ ...one, status: "active" as const })),
			conflicted,
		}));
}

/**
 * Keep this machine's standing quests up in its attended host, as the
 * module says, writing what each came to with `say`.
 */
export async function keepStandingHere(options: {
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly say: (line: string) => void;
	readonly questsRoot?: string;
}): Promise<void> {
	const { env, say } = options;
	const root = options.questsRoot ?? join(dataDir("quest-workflow"), "quests");
	const logs = sessionsDir();
	const probe = async (
		sessions: readonly QuestSession[],
		conflicted: ReadonlySet<string>,
	) => {
		const snapshot = await buildSessionSnapshot(sessions, { conflicted });
		return sessions.map((one) => deriveLiveness(one, snapshot));
	};
	await keepStanding(
		{
			standing: async () =>
				Promise.all(
					standingIn(root).map(async ({ questId, sessions, conflicted }) => ({
						questId,
						sessions: await probe(sessions, conflicted),
					})),
				),
			hasLog: (id) => sessionActivity(id, logs) !== undefined,
			recheck: async (session) => {
				const [now] = await probe([session], new Set());
				return now?.liveness ?? "unknown";
			},
			folderHere: (cwd) => existsSync(cwd),
			adopt: (questId, session) => resumeInHost({ questId, session, env }),
			// Told nothing, as the launcher's own start is, so a standing
			// quest opened with nobody there waits for words (F2, F23).
			open: (questId, cwd) =>
				spawnInHost({
					kind: "attended",
					questId,
					cwd,
					chosenBy: "its newest session's folder",
					untold: true,
					env,
				}),
		},
		(one) => say(`keeps standing: ${one.said}`),
	);
}
