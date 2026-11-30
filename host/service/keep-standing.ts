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
 * live session has its newest attached session adopted from its log, or
 * a fresh one opened in that session's folder when it has none attached.
 * A session that may still run, read unknown, idle or conflicted, is
 * left alone, since adopting its log beside it would give the log two
 * writers; the next start looks again. Nothing waits on a timer: the
 * start's last step does it.
 */

import { join } from "node:path";
import { buildSessionSnapshot } from "../../extensions/quest-workflow/liveness.ts";
import {
	resumeInHost,
	spawnInHost,
} from "../../extensions/quest-workflow/verbs/spawn-host.ts";
import type { QuestResult } from "../../lib/core/quest/verbs/shared.ts";
import { dataDir } from "../../lib/internal/paths.ts";
import { discoverQuests } from "../../lib/internal/quest/discovery/discovery.ts";
import {
	deriveLiveness,
	type SessionView,
} from "../../lib/internal/quest/sessions/session-liveness.ts";
import { isSealedStatus } from "../../lib/internal/quest/status.ts";
import type { QuestSession } from "../../lib/quest/index.ts";

/** A quest that stands at the top, with its sessions as they stand now. */
export interface StandingQuest {
	readonly questId: string;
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
	/** Adopt a quest's session from its log into the host. */
	readonly adopt: (
		questId: string,
		session: SessionView,
	) => Promise<QuestResult>;
	/** Open a fresh session of the quest in the host, in `cwd`. */
	readonly open: (questId: string, cwd: string) => Promise<QuestResult>;
}

/** Livenesses that say a session may still run, so its log has a writer. */
const MAY_RUN = new Set(["unknown", "idle", "conflicted"]);

/** Bring up each standing quest that has no live session, as the module says. */
export async function keepStanding(deps: StandingDeps): Promise<Kept[]> {
	const kept: Kept[] = [];
	for (const quest of await deps.standing()) {
		kept.push(await keepOne(quest, deps));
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
	if (unsure) {
		return {
			questId,
			did: "waits",
			said: `${questId} is left as it stands, since session ${unsure.id} reads ${unsure.liveness} and may still run`,
		};
	}
	const newest = newestFirst(sessions);
	const attached = newest.find((one) => one.liveness === "dead");
	if (attached) {
		const adopted = await deps.adopt(questId, attached);
		return adopted.ok
			? { questId, did: "adopted", said: adopted.message }
			: { questId, did: "refused", said: adopted.guidance };
	}
	const folder = newest.find((one) => one.cwd?.startsWith("/"))?.cwd;
	if (!folder) {
		return {
			questId,
			did: "waits",
			said: `${questId} has no session whose folder a fresh one could open in`,
		};
	}
	const opened = await deps.open(questId, folder);
	return opened.ok
		? { questId, did: "opened", said: opened.message }
		: { questId, did: "refused", said: opened.guidance };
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

/** The open quests under `questsRoot` whose README says `stands-at-top`. */
export function standingIn(
	questsRoot: string,
): { questId: string; sessions: readonly QuestSession[] }[] {
	const { index } = discoverQuests(questsRoot);
	return [...index.quests.values()]
		.filter(
			({ doc: { frontMatter } }) =>
				!isSealedStatus(frontMatter.status) &&
				standsAtTop(frontMatter._extra?.["stands-at-top"]),
		)
		.map(({ doc: { frontMatter } }) => ({
			questId: frontMatter.id,
			sessions: frontMatter.sessions ?? [],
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
	const kept = await keepStanding({
		standing: async () => {
			const quests = standingIn(root);
			const snapshot = await buildSessionSnapshot(
				quests.flatMap(({ sessions }) => sessions),
			);
			return quests.map(({ questId, sessions }) => ({
				questId,
				sessions: sessions.map((one) => deriveLiveness(one, snapshot)),
			}));
		},
		adopt: (questId, session) => resumeInHost({ questId, session, env }),
		open: (questId, cwd) =>
			spawnInHost({
				kind: "attended",
				questId,
				cwd,
				chosenBy: "its newest session's folder",
				env,
			}),
	});
	for (const one of kept) say(`keeps standing: ${one.said}`);
}
