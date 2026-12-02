/**
 * A session's part in a quest's shared notes
 * (`lib/internal/carry/shared-notes.ts`): where the session's quest
 * keeps its record, and what the session says and logs of each write
 * and each taking.
 *
 * A write or a taking never fails the tool that asked for it: memory
 * on this machine works whether or not the quest's notes reached its
 * record. What went wrong is said in the tool's answer, where the agent
 * can mend it, and in the quest's harness log, once for each change,
 * where the person finds it later.
 */

import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	parseQuestWorkflowConfig,
	QUEST_WORKFLOW_SLUG,
	resolveQuestsRoot,
} from "../../lib/core/quest/config.ts";
import {
	type Shared,
	shareNotes,
	type Taken,
	takeSharedNotes,
} from "../../lib/internal/carry/shared-notes.ts";
import {
	getSection,
	loadPackageConfig,
} from "../../lib/internal/config/loader.ts";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { dataDir } from "../../lib/internal/paths.ts";
import { appendHarnessLog } from "../../lib/internal/quest/documents/harness-log.ts";
import { type MemoryStore, resolveScope } from "../../lib/memory/index.ts";

/** A session's quest, and the folder its record is kept in. */
export interface QuestRecord {
	readonly quest: string;
	readonly dir: string;
}

/**
 * The session's quest and where this machine keeps its record, by the
 * config as it reads now; undefined for a session on no quest, or
 * where the config can't say where quests are kept.
 */
export async function questRecordOf(
	ctx: ExtensionContext,
): Promise<QuestRecord | undefined> {
	const scope = resolveScope(ctx);
	if (scope.kind !== "quest") return undefined;
	const loaded = await loadPackageConfig();
	if (!loaded.ok) return undefined;
	const section = getSection(
		loaded.config,
		QUEST_WORKFLOW_SLUG,
		parseQuestWorkflowConfig,
	);
	if (section.warning !== undefined) return undefined;
	const root = resolveQuestsRoot(section.value, dataDir("quest-workflow"));
	return { quest: scope.id, dir: join(root, scope.id) };
}

/** What a write said, for the agent: undefined when all is well. */
export function sharedSays(shared: Shared): string | undefined {
	const unwritten = "This quest's notes for other machines were not written";
	switch (shared.kind) {
		case "held": {
			const facts = shared.facts.map((id) => `#${id}`).join(", ");
			const reads = shared.facts.length === 1 ? "reads" : "read";
			return `${unwritten}: ${shared.facts.length === 1 ? "fact" : "facts"} ${facts} ${reads} as holding a credential (${shared.kinds.join(", ")}). Amend or invalidate each with memory_edit, and the notes are written at the next change.`;
		}
		case "too-many":
			return `${unwritten}: ${shared.why}.`;
		default:
			return undefined;
	}
}

/** What a taking said, for the agent: undefined when there is nothing to say. */
export function takenSays(taken: Taken): string | undefined {
	switch (taken.kind) {
		case "taken":
			return taken.added === 0
				? undefined
				: `Took ${taken.added} of the ${taken.of} notes this quest's sessions kept on ${taken.from}.`;
		case "dropped":
			return `This quest's notes from another machine were not taken: the file beside its record was dropped whole, since ${taken.why}.`;
		default:
			return undefined;
	}
}

/** A failure in a sentence's own words, without its closing period. */
function failureOf(error: unknown): string {
	const said = error instanceof Error ? error.message : String(error);
	return said.trim().replace(/\.$/, "");
}

/** What a session's sharing needs from outside it. */
export interface SharingDeps {
	/** The session's quest and record; `questRecordOf` unless given. */
	readonly record?: (ctx: ExtensionContext) => Promise<QuestRecord | undefined>;
	/** This machine's name; `thisMachine` unless given. */
	readonly machine?: () => string;
	/** Appends a line to a quest's harness log; the real one unless given. */
	readonly log?: (questDir: string, line: string) => void;
}

/** A session's writes and takings of its quest's shared notes. */
export interface Sharing {
	/**
	 * Writes the session's quest's notes beside its record, answering
	 * what the agent should hear of it, if anything.
	 */
	share(store: MemoryStore, ctx: ExtensionContext): Promise<string | undefined>;
	/**
	 * Takes the session's quest's notes from beside its record,
	 * answering what the agent should hear of it, if anything.
	 */
	take(store: MemoryStore, ctx: ExtensionContext): Promise<string | undefined>;
}

/**
 * One session's sharing: each write and each taking, with what went
 * wrong logged to the quest once per change rather than at every call.
 */
export function createSharing(deps: SharingDeps = {}): Sharing {
	const record = deps.record ?? questRecordOf;
	const machine = deps.machine ?? thisMachine;
	const log = deps.log ?? appendHarnessLog;
	/**
	 * The last line logged for each quest's writes and for its takings,
	 * so one trouble is logged once and a mended one is logged anew if
	 * it comes back.
	 */
	const logged = new Map<string, string>();

	const keep = (
		at: QuestRecord,
		side: "share" | "take",
		line: string | undefined,
	): void => {
		const key = `${side} ${at.quest}`;
		if (line === undefined) {
			logged.delete(key);
			return;
		}
		if (logged.get(key) === line) return;
		logged.set(key, line);
		try {
			log(at.dir, line);
		} catch {
			// A record this session may only read keeps no log of ours;
			// the tool's answer has said it already.
		}
	};

	return {
		async share(store, ctx) {
			const at = await record(ctx);
			if (at === undefined) return undefined;
			let says: string | undefined;
			try {
				says = sharedSays(
					await shareNotes({
						store,
						quest: at.quest,
						questDir: at.dir,
						machine: machine(),
					}),
				);
			} catch (error) {
				says = `This quest's notes for other machines were not written: ${failureOf(error)}.`;
			}
			keep(at, "share", says);
			return says;
		},
		async take(store, ctx) {
			const at = await record(ctx);
			if (at === undefined) return undefined;
			let says: string | undefined;
			let failed = false;
			try {
				const taken = await takeSharedNotes({
					store,
					quest: at.quest,
					questDir: at.dir,
					machine: machine(),
				});
				says = takenSays(taken);
				failed = taken.kind === "dropped";
			} catch (error) {
				says = `This quest's notes from another machine were not taken: ${failureOf(error)}.`;
				failed = true;
			}
			keep(at, "take", failed ? says : undefined);
			return says;
		},
	};
}
