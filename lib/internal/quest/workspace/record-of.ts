/**
 * Where this machine keeps a quest's record: the folder its README,
 * Journey, documents and attachments live in, which what a quest
 * shares with its other machines is written beside
 * (`lib/internal/carry/shared-notes.ts`, `shared-runs.ts`).
 */

import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	parseQuestWorkflowConfig,
	QUEST_WORKFLOW_SLUG,
	resolveQuestsRoot,
} from "../../../core/quest/config.ts";
import { resolveScope } from "../../../memory/index.ts";
import { getSection, loadPackageConfig } from "../../config/loader.ts";
import { dataDir } from "../../paths.ts";

/** A session's quest, and the folder its record is kept in. */
export interface QuestRecord {
	readonly quest: string;
	readonly dir: string;
}

/**
 * The session's quest and where this machine keeps its record, by the
 * config as it reads now; undefined for a session on no quest. A
 * config that won't load, or whose section won't parse, reads as an
 * empty one, as the quest workflow reads it, so both look for the
 * record in the same place.
 */
export async function questRecordOf(
	ctx: ExtensionContext,
): Promise<QuestRecord | undefined> {
	const scope = resolveScope(ctx);
	return scope.kind === "quest" ? questRecordFor(scope.id) : undefined;
}

/** Where this machine keeps `quest`'s record, as `questRecordOf` finds it. */
export async function questRecordFor(quest: string): Promise<QuestRecord> {
	const loaded = await loadPackageConfig();
	const section = loaded.ok
		? getSection(loaded.config, QUEST_WORKFLOW_SLUG, parseQuestWorkflowConfig)
				.value
		: {};
	const root = resolveQuestsRoot(section, dataDir("quest-workflow"));
	return { quest, dir: join(root, quest) };
}
